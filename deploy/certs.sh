#!/usr/bin/env bash
# Let's Encrypt sertifikati (OPS-01: faqat HTTPS, oʻzi yangilanadi). Bitta sertifikat — hamma domenlar (SAN).
#
#   deploy/certs.sh issue              birinchi marta (DNS A yozuvlari serverga qaragach) → sertifikat → nginx reload
#   deploy/certs.sh issue --staging    Let's Encrypt sinov CA si bilan (cheklovlarga tushmaslik uchun avval shu)
#   deploy/certs.sh renew              yangilash (systemd taymer kuniga 2 marta; 30 kundan kam qolganda yangilanadi)
#   deploy/certs.sh renew --dry-run    sinov yangilash (OPS-01 TC6)
#   deploy/certs.sh status             sertifikat, domenlar va tugash sanasi
#   deploy/certs.sh reload             sertifikatni qayta ulab nginx reload
#
# issue parametrlari: --email MANZIL (yoki .env dagi LETSENCRYPT_EMAIL; ixtiyoriy — Let's Encrypt hisobining aloqa
#   manzili, 2025-yildan muddat haqida xat yubormaydi), --skip-dns-check,
#   --server URL va --no-verify-ssl — faqat sinov ACME serveri uchun (masalan, Pebble).
# Sertifikat olinguncha proksi vaqtinchalik self-signed bilan ishlaydi (brauzer ogohlantiradi). Muddat ogohlantirishi —
# renew da: 14 kundan kam qolsa Telegram. Batafsil certbot logi: certbot-log hajmida (docs/deploy.md «Muammo boʻlsa»).

# cmd_* va ularning yordamchilari main ichida "cmd_$cmd" orqali chaqiriladi (shellcheck buni koʻrmaydi)
# shellcheck disable=SC2329
set -euo pipefail

# shellcheck source=deploy/lib.sh
source "$(dirname -- "${BASH_SOURCE[0]}")/lib.sh"

RENEWED_MARKER=/etc/letsencrypt/.tarvuz-renewed

main() {
  local cmd=${1:-}
  [[ -n $cmd ]] && shift
  case $cmd in
    issue | renew | status | reload) ;;
    *)
      sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
      [[ $cmd == -h || $cmd == --help ]] && exit 0
      exit 2
      ;;
  esac
  check_env_file
  load_env
  validate_env
  require_docker
  export_compose_vars
  "cmd_$cmd" "$@"
}

hosts() {
  printf '%s\n' "$SITE_HOST"
  [[ -z $WWW_HOST ]] || printf '%s\n' "$WWW_HOST"
  printf '%s\n' "$ADMIN_HOST" "$API_HOST"
}

ensure_proxy() {
  if [[ -z $(service_containers proxy) ]]; then
    log "Proksi ishga tushirilmoqda…"
    dc up -d --no-deps proxy >/dev/null
  fi
  wait_service_healthy proxy 60 || die "Proksi ishlamayapti: deploy/dc.sh logs proxy"
}

cmd_issue() {
  local staging=0 skip_dns=0 server="" no_verify=0 email=""
  while (($#)); do
    case $1 in
      --staging) staging=1 ;;
      --skip-dns-check) skip_dns=1 ;;
      --email) email=${2:?}; shift ;;
      --server) server=${2:?}; shift ;;
      --no-verify-ssl) no_verify=1 ;;
      *) die "Nomaʼlum parametr: $1" ;;
    esac
    shift
  done
  [[ -n $email ]] || email=$(env_get LETSENCRYPT_EMAIL)
  local contact=(--register-unsafely-without-email)
  if [[ -n $email ]]; then
    [[ $email == *@*.* ]] || die "Email notoʻgʻri: $email (.env dagi LETSENCRYPT_EMAIL yoki --email)"
    contact=(--email "$email" --no-eff-email)
  fi

  local names=() name
  mapfile -t names < <(hosts)
  ensure_proxy
  ((skip_dns)) || dns_check "${names[@]}"

  local args=(certonly --webroot -w /var/www/acme --cert-name "$SITE_HOST" "${contact[@]}"
    --agree-tos --non-interactive --expand --deploy-hook "touch $RENEWED_MARKER")
  for name in "${names[@]}"; do args+=(-d "$name"); done
  ((staging)) && args+=(--test-cert)
  [[ -z $server ]] || args+=(--server "$server")
  ((no_verify)) && args+=(--no-verify-ssl)
  # Sinov (staging) sertifikatidan haqiqiysiga oʻtishda — muddatidan qatʼi nazar yangisi olinadi
  if ((!staging)) && [[ -z $server ]] &&
    dc exec -T proxy grep -qs acme-staging "/etc/letsencrypt/renewal/$SITE_HOST.conf"; then
    log "Hozirgi sertifikat sinov CA sidan — haqiqiysi olinadi"
    args+=(--force-renewal)
  else
    args+=(--keep-until-expiring)
  fi

  local ca="Let's Encrypt"
  ((staging)) && ca="Let's Encrypt staging (sinov)"
  [[ -z $server ]] || ca=$server
  log "Sertifikat soʻralmoqda ($ca): ${names[*]}"
  dc run --rm --no-deps certbot "${args[@]}" ||
    die "certbot yiqildi. Batafsil: deploy/dc.sh run --rm --entrypoint tail certbot -n 100 /var/log/letsencrypt/letsencrypt.log"
  # deploy-hook birinchi olishda ham belgi qoʻyadi — reload hozir qilinadi, keyingi renew keraksiz reload qilmasin
  dc run --rm --no-deps --entrypoint rm certbot -f "$RENEWED_MARKER" >/dev/null 2>&1 || true
  cmd_reload
  cmd_status
  # certbot sertifikatni boshqa nom bilan saqlagan boʻlsa (masalan, live/ qoʻlda oʻchirilib «-0001» yaratilgan) nginx
  # vaqtinchalik self-signed da qolib ketadi — jim muvaffaqiyat emas, aniq xato
  local used
  used=$(dc exec -T proxy readlink /etc/nginx/tls | tr -d '\r')
  [[ $used == "/etc/letsencrypt/live/$SITE_HOST" ]] ||
    die "Sertifikat olindi, lekin nginx uni ishlatmayapti ($used). Koʻring: deploy/dc.sh run --rm --entrypoint certbot certbot certificates"
  if ((!staging)) && [[ -z $server ]]; then
    verify_public_chain "${names[@]}"
  fi
}

# DNS va 80-port: tasodifiy faylni webroot'ga qoʻyib, har bir domen orqali shu serverdan soʻraydi.
# Bitta tirnoqdagi $1 — konteyner ichidagi sh ga argument (ataylab shu yerda kengaymaydi).
# shellcheck disable=SC2016
dns_check() {
  local token name ips body failed=()
  token=$(od -An -N16 -tx1 /dev/urandom | tr -d ' \n')
  dc run --rm --no-deps --entrypoint sh certbot -c \
    'mkdir -p /var/www/acme/.well-known/acme-challenge && printf %s "$1" >"/var/www/acme/.well-known/acme-challenge/$1"' _ "$token" >/dev/null
  for name in "$@"; do
    # Domen hali umuman topilmasa getent 2 qaytaradi — set -e/pipefail skriptni jim toʻxtatmasin
    ips=$({ getent ahostsv4 "$name" || true; } | awk '{print $1}' | sort -u | tr '\n' ' ')
    body=""
    [[ -z $ips ]] || body=$(curl -fsS -m 10 "http://$name/.well-known/acme-challenge/$token" 2>/dev/null || true)
    if [[ $body == "$token" ]]; then
      ok "$name → shu server (${ips% })"
    else
      failed+=("$name (DNS: ${ips:-topilmadi})")
    fi
  done
  dc run --rm --no-deps --entrypoint sh certbot -c 'rm -f "/var/www/acme/.well-known/acme-challenge/$1"' _ "$token" >/dev/null
  if ((${#failed[@]})); then
    warn "Bu domenlar hali shu serverga kelmayapti (yoki 80-port yopiq):"
    printf '    %s\n' "${failed[@]}" >&2
    die "Eskiz'dagi A yozuvlarini tekshiring va 5–30 daqiqa kuting (docs/deploy.md «DNS»). Tekshiruvsiz: --skip-dns-check"
  fi
}

cmd_renew() {
  local dry=0
  case ${1:-} in
    --dry-run) dry=1 ;;
    "") ;;
    *) die "Nomaʼlum parametr: $1" ;;
  esac
  ensure_proxy
  local args=(renew --no-random-sleep-on-renew)
  ((dry)) && args+=(--dry-run)
  if ! dc run --rm --no-deps certbot "${args[@]}"; then
    ((dry)) || notify "❌ SSL sertifikatini yangilab boʻlmadi — deploy/certs.sh renew ni qoʻlda ishga tushirib koʻring"
    die "certbot renew yiqildi. Batafsil: deploy/dc.sh run --rm --entrypoint tail certbot -n 100 /var/log/letsencrypt/letsencrypt.log"
  fi
  if ((!dry)); then
    if [[ $(dc run --rm --no-deps --entrypoint sh certbot -c "if [ -e $RENEWED_MARKER ]; then rm -f $RENEWED_MARKER; echo yes; fi") == yes ]]; then
      log "Sertifikat yangilandi — nginx reload"
      cmd_reload
    fi
    # 14 kundan kam qolgan boʻlsa (yangilash bir necha marta yiqilgan) — ogohlantirish
    if ! dc exec -T proxy openssl x509 -checkend $((14 * 86400)) -noout -in /etc/nginx/tls/fullchain.pem >/dev/null; then
      notify "⚠️ SSL sertifikati 14 kundan kam muddatda tugaydi — deploy/certs.sh status"
    fi
  fi
  if ((dry)); then ok "certbot renew --dry-run muvaffaqiyatli"; else ok "certbot renew muvaffaqiyatli"; fi
}

cmd_reload() {
  dc exec -T proxy sh -c 'tarvuz-tls && nginx -t -q && nginx -s reload'
  ok "nginx yangi sertifikat bilan qayta yuklandi"
}

cmd_status() {
  dc exec -T proxy sh -c 'echo "Ishlatilayotgan: $(readlink /etc/nginx/tls)"; openssl x509 -noout -issuer -enddate -ext subjectAltName -in /etc/nginx/tls/fullchain.pem'
}

# Brauzer kabi tekshirish (sertifikat zanjiri haqiqiy, -k siz)
verify_public_chain() {
  local name result
  for name in "$@"; do
    if result=$(curl -s -o /dev/null -w '%{ssl_verify_result}' -m 15 \
      --resolve "$name:$PROXY_HTTPS_PORT:$(proxy_addr)" "https://$name:$PROXY_HTTPS_PORT/") && [[ $result == 0 ]]; then
      ok "https://$name — sertifikat yaroqli"
    else
      warn "https://$name — sertifikat brauzerda yaroqsiz koʻrinadi (curl: ${result:-?})"
    fi
  done
}

main "$@"; exit $?
