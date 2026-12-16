#!/usr/bin/env bash
# Lokal sinov (smoke): ishlab turgan stekni tashqaridan — proksi orqali, haqiqiy domen nomlari bilan (curl --resolve)
# tekshiradi. Faqat dasturchi kompyuterida (docs/deploy.md «Lokal sinov»):
#
#   export NAFIS_ENV_FILE=… NAFIS_COMPOSE_EXTRA=…/deploy/smoke/compose.smoke.yml
#   deploy/smoke/checks.sh            .env dagi DEPLOY_ENV boʻyicha (production yoki staging tekshiruvlari)
#
# Har bir tekshiruv: OK yoki XATO qatori. Bittasi ham yiqilsa — chiqish kodi 1. Parollar ekranga chiqmaydi.

# Shart funksiyalari (eq, has_hdr…) check "$@" orqali chaqiriladi — shellcheck buni koʻrmaydi
# shellcheck disable=SC2329
set -uo pipefail

# shellcheck source=deploy/lib.sh
source "$(dirname -- "${BASH_SOURCE[0]}")/../lib.sh"

PASSED=0
FAILED=0
WORK=""

pass() {
  PASSED=$((PASSED + 1))
  printf '  OK    %s\n' "$*"
}
fail() {
  FAILED=$((FAILED + 1))
  printf '  XATO  %s\n' "$*"
}
section() { printf '\n== %s\n' "$*"; }

# check "nomi" shart… — shart bajarilsa OK
check() {
  local name=$1
  shift
  if "$@"; then pass "$name"; else fail "$name"; fi
}

# req URL [curl parametrlari] → $WORK/h (sarlavhalar), $WORK/b (tana); chiqish: HTTP kodi
req() {
  local url=$1
  shift
  : >"$WORK/h"
  : >"$WORK/b"
  curl -sS -m 30 --cacert "$SMOKE_DIR/tls/ca.pem" "${RESOLVE[@]}" -D "$WORK/h" -o "$WORK/b" -w '%{http_code}' \
    "$@" "$url" 2>"$WORK/err" || true
}
hdr() { grep -i "^$1:" "$WORK/h" | head -n 1 | cut -d' ' -f2- | tr -d '\r'; }
hdr_count() { grep -ci "^$1:" "$WORK/h"; }
has_hdr() { [[ $(hdr "$1") =~ $2 ]]; }
no_hdr() { ! grep -qi "^$1:" "$WORK/h"; }
eq() { [[ $1 == "$2" ]] || { printf '        kutilgan «%s», keldi «%s»\n' "$2" "$1"; return 1; }; }

S() { printf 'https://%s:%s%s' "$SITE_HOST" "$PROXY_HTTPS_PORT" "$1"; }
A() { printf 'https://%s:%s%s' "$API_HOST" "$PROXY_HTTPS_PORT" "$1"; }
M() { printf 'https://%s:%s%s' "$ADMIN_HOST" "$PROXY_HTTPS_PORT" "$1"; }

# Hamma domen 127.0.0.1 dagi proksiga (DNS oʻrniga)
resolve_args() {
  local host
  RESOLVE=()
  for host in "$SITE_HOST" "$WWW_HOST" "$ADMIN_HOST" "$API_HOST" evil.test; do
    [[ -n $host ]] || continue
    RESOLVE+=(--resolve "$host:$PROXY_HTTPS_PORT:127.0.0.1" --resolve "$host:$PROXY_HTTP_PORT:127.0.0.1")
  done
}

main() {
  check_env_file
  load_env
  export_compose_vars
  SMOKE_DIR=$(env_get SMOKE_DIR)
  [[ -n $SMOKE_DIR && -f $SMOKE_DIR/tls/ca.pem ]] || die "Bu lokal sinov .env i emas (SMOKE_DIR yoʻq) — deploy/smoke/prepare.sh"
  WORK=$(mktemp -d)
  trap 'rm -rf "$WORK"' EXIT
  resolve_args

  common_checks
  if [[ $DEPLOY_ENV == staging ]]; then
    staging_checks
  else
    production_checks
  fi

  printf '\nNatija: %d OK, %d XATO\n' "$PASSED" "$FAILED"
  ((FAILED == 0))
}

common_checks() {
  section "HTTP → HTTPS (301, yoʻl va query saqlanadi), www → asosiy domen"
  local code
  code=$(req "http://$SITE_HOST:$PROXY_HTTP_PORT/uz/catalog?utm_source=fb&x=1")
  check "http://$SITE_HOST/… → 301 https://$SITE_HOST/…" eq "$code $(hdr location)" "301 https://$SITE_HOST/uz/catalog?utm_source=fb&x=1"
  if [[ -n $WWW_HOST ]]; then
    code=$(req "http://$WWW_HOST:$PROXY_HTTP_PORT/ru/a?b=1")
    check "http://$WWW_HOST/… → bitta sakrash bilan https://$SITE_HOST/…" eq "$code $(hdr location)" "301 https://$SITE_HOST/ru/a?b=1"
    code=$(req "https://$WWW_HOST:$PROXY_HTTPS_PORT/ru/a?b=1")
    check "https://$WWW_HOST/… → 301 https://$SITE_HOST/…" eq "$code $(hdr location)" "301 https://$SITE_HOST/ru/a?b=1"
    check "https://$WWW_HOST da HSTS" has_hdr strict-transport-security 'max-age=63072000; includeSubDomains'
  fi
  code=$(req "http://$ADMIN_HOST:$PROXY_HTTP_PORT/orders?id=5")
  check "http://$ADMIN_HOST → https" eq "$code $(hdr location)" "301 https://$ADMIN_HOST/orders?id=5"
  code=$(req "http://$API_HOST:$PROXY_HTTP_PORT/health")
  check "http://$API_HOST → https" eq "$code $(hdr location)" "301 https://$API_HOST/health"
  code=$(req "http://$SITE_HOST:$PROXY_HTTP_PORT/.well-known/acme-challenge/yoq")
  check "ACME yoʻli HTTP da qoladi (yoʻnaltirilmaydi, parolsiz): 404" eq "$code" 404

  section "Notanish domen va IP"
  code=$(req "http://evil.test:$PROXY_HTTP_PORT/")
  check "http://evil.test → javobsiz yopiladi (444)" eq "$code" 000
  code=$(req "https://evil.test:$PROXY_HTTPS_PORT/")
  check "https://evil.test → TLS rad etiladi" eq "$code" 000
  code=$(curl -sk -o /dev/null -w '%{http_code}' -m 10 "https://127.0.0.1:$PROXY_HTTPS_PORT/" 2>/dev/null)
  check "https://<IP> (SNI siz) → TLS rad etiladi" eq "$code" 000

  section "TLS (faqat 1.2 va 1.3, kuchli shifrlar)"
  tls_try() { openssl s_client -connect "127.0.0.1:$PROXY_HTTPS_PORT" -servername "$SITE_HOST" "$@" </dev/null >/dev/null 2>&1; }
  check "TLS 1.3 ishlaydi" tls_try -tls1_3
  check "TLS 1.2 (ECDHE + AES-GCM) ishlaydi" tls_try -tls1_2 -cipher ECDHE-ECDSA-AES128-GCM-SHA256
  check "TLS 1.1 rad etiladi" bash -c '! "$@" </dev/null >/dev/null 2>&1' _ openssl s_client -connect "127.0.0.1:$PROXY_HTTPS_PORT" \
    -servername "$SITE_HOST" -tls1_1 -cipher 'DEFAULT:@SECLEVEL=0'
  check "TLS 1.2 da kuchsiz shifr (CBC, ECDHE siz) rad etiladi" bash -c '! "$@" </dev/null >/dev/null 2>&1' _ \
    openssl s_client -connect "127.0.0.1:$PROXY_HTTPS_PORT" -servername "$SITE_HOST" -tls1_2 -cipher AES128-SHA
  check "Sertifikat zanjiri curl da yaroqli (-k siz)" eq "$(curl -s -o /dev/null -w '%{ssl_verify_result}' \
    --cacert "$SMOKE_DIR/tls/ca.pem" "${RESOLVE[@]}" "$(S /healthz)")" 0

  section "Sogʻliq va tashqariga ochiq portlar"
  code=$(req "$(S /healthz)")
  check "sayt /healthz → 200" eq "$code" 200
  code=$(req "$(A /health/live)")
  check "API /health/live → 200" eq "$code" 200
  code=$(req "$(A /health)")
  check "API /health (baza, Redis holati) tashqaridan → 403" eq "$code" 403
  check "API /health ichkaridan (konteynerda) → sogʻlom" api_deep_health
  code=$(req "$(M /healthz)")
  check "admin /healthz → 200" eq "$code" 200
  local ports
  ports=$(docker ps --filter "label=com.docker.compose.project=$PROJECT" --format '{{.Label "com.docker.compose.service"}} {{.Ports}}' |
    grep -- '->' | sort)
  check "Faqat proxy port ochgan va faqat $PROXY_BIND_ADDR da" bash -c '
    ok=1
    while read -r svc rest; do
      [[ $svc == proxy ]] || { echo "        $svc: $rest"; ok=0; }
      [[ $rest != *0.0.0.0* && $rest != *"[::]"* ]] || { echo "        $svc: $rest"; ok=0; }
    done <<<"$1"
    ((ok))' _ "$ports"
  check "MinIO tashqaridan koʻrinmaydi (Host: minio → yopiladi)" eq "$(curl -s -o /dev/null -w '%{http_code}' -m 5 \
    -H 'Host: minio:9000' "http://127.0.0.1:$PROXY_HTTP_PORT/$S3_BUCKET/" 2>/dev/null)" 000
}

production_checks() {
  local code
  section "Sayt (https://$SITE_HOST)"
  code=$(req "$(S /uz)" -H 'Accept-Encoding: gzip')
  check "/uz → 200" eq "$code" 200
  check "gzip" has_hdr content-encoding gzip
  check "HSTS (2 yil, includeSubDomains), bitta marta" eq "$(hdr_count strict-transport-security) $(hdr strict-transport-security)" \
    "1 max-age=63072000; includeSubDomains"
  check "X-Content-Type-Options nosniff" has_hdr x-content-type-options '^nosniff$'
  check "X-Frame-Options SAMEORIGIN" has_hdr x-frame-options '^SAMEORIGIN$'
  check "Referrer-Policy" has_hdr referrer-policy 'strict-origin-when-cross-origin'
  check "Permissions-Policy" has_hdr permissions-policy 'camera=\(\)'
  check "CSP (frame-ancestors, object-src)" has_hdr content-security-policy "frame-ancestors 'self'.*object-src 'none'"
  check "X-Powered-By yoʻq, Server versiyasiz" bash -c '! grep -qi "^x-powered-by:" "$1" && grep -qi "^server: nginx.$" "$1"' _ "$WORK/h"
  check "production: X-Robots-Tag yoʻq" no_hdr x-robots-tag
  check "Pixel (META_PIXEL_ID boʻsh, admin sozlamasida yoʻq) — sahifada yoʻq" bash -c '! gunzip -c "$1" | grep -q "connect.facebook.net"' _ "$WORK/b"
  check "Kanonik manzil https://$SITE_HOST/uz" bash -c 'gunzip -c "$1" | grep -q "rel=\"canonical\" href=\"https://$2/uz\""' _ "$WORK/b" "$SITE_HOST"
  local asset
  asset=$(gunzip -c "$WORK/b" | grep -o '/_next/static/[^"]*\.js' | head -n 1)
  code=$(req "$(S "$asset")")
  check "Next statik fayli → 200, immutable" bash -c '[[ $1 == 200 ]] && grep -qi "^cache-control:.*immutable" "$2"' _ "$code" "$WORK/h"
  code=$(req "$(S "$asset")")
  check "Next statik fayli proksi keshida (X-Cache-Status: HIT)" has_hdr x-cache-status HIT
  code=$(req "$(S /)")
  check "/ → til sahifasiga (https, http emas)" bash -c '[[ $1 =~ ^30[78]$ && $2 =~ ^(https://$3)?/uz ]]' _ "$code" "$(hdr location)" "$SITE_HOST"
  code=$(req "$(S /yoq-sahifa)" -L)
  check "Notanish sahifa → (til prefiksi bilan) 404" eq "$code" 404

  section "robots.txt va sitemap (production — ochiq)"
  code=$(req "$(S /robots.txt)")
  check "robots.txt → 200, Sitemap: https://$SITE_HOST/sitemap.xml" bash -c '[[ $1 == 200 ]] && grep -qi "^sitemap: https://$2/sitemap.xml" "$3"' _ "$code" "$SITE_HOST" "$WORK/b"
  check "robots.txt: hamma sahifa yopilmagan (Disallow: / yoʻq)" bash -c '! grep -qx "Disallow: /" "$1"' _ "$WORK/b"
  code=$(req "$(S /sitemap.xml)")
  check "sitemap.xml → 200, manzillar https://$SITE_HOST" bash -c '[[ $1 == 200 ]] && grep -q "<loc>https://$2/" "$3"' _ "$code" "$SITE_HOST" "$WORK/b"

  section "Meta katalog feed (https://$SITE_HOST/feeds/meta.xml)"
  code=$(req "$(S /feeds/meta.xml)")
  check "feed → 200 XML" bash -c '[[ $1 == 200 ]] && grep -qi "^content-type:.*xml" "$2"' _ "$code" "$WORK/h"
  check "feed dagi havola https://$SITE_HOST (SITE_URL)" bash -c 'grep -q "<link>https://$1" "$2"' _ "$SITE_HOST" "$WORK/b"

  section "API (https://$API_HOST)"
  code=$(req "$(A /health/live)")
  check "HSTS bitta marta" eq "$(hdr_count strict-transport-security) $(hdr strict-transport-security)" "1 max-age=63072000; includeSubDomains"
  check "X-Robots-Tag noindex" has_hdr x-robots-tag noindex
  check "X-Powered-By yoʻq" no_hdr x-powered-by
  code=$(req "$(A /catalog/categories)" -H "Origin: https://$SITE_HOST")
  check "CORS: sayt manzili ruxsat etilgan" eq "$code $(hdr access-control-allow-origin)" "200 https://$SITE_HOST"
  code=$(req "$(A /catalog/categories)" -H 'Origin: https://evil.example')
  check "CORS: begona domen — ruxsat yoʻq" eq "$(hdr access-control-allow-origin)" ""
  code=$(req "$(A /admin/auth/me)" -X OPTIONS -H 'Origin: https://evil.example' -H 'Access-Control-Request-Method: GET')
  check "CORS preflight: begona domen — ruxsat yoʻq" eq "$(hdr access-control-allow-origin)" ""
  code=$(req "$(A /admin/auth/me)" -X OPTIONS -H "Origin: https://$ADMIN_HOST" -H 'Access-Control-Request-Method: GET')
  check "CORS preflight: admin manzili, credentials" bash -c '[[ $1 =~ ^20[04]$ && $2 == "https://$4" && $3 == true ]]' _ \
    "$code" "$(hdr access-control-allow-origin)" "$(hdr access-control-allow-credentials)" "$ADMIN_HOST"
  code=$(head -c 11534336 /dev/zero | curl -s -o /dev/null -w '%{http_code}' -m 30 --cacert "$SMOKE_DIR/tls/ca.pem" "${RESOLVE[@]}" \
    -H 'Content-Type: application/octet-stream' --data-binary @- "$(A /track/x)")
  check "11 MB soʻrov (yuklashdan boshqa joyga) → 413" eq "$code" 413

  admin_session_checks
  media_checks

  section "Admin panel (https://$ADMIN_HOST)"
  code=$(req "$(M /)")
  check "/ → 200 HTML" bash -c '[[ $1 == 200 ]] && grep -qi "<div id=\"root\"" "$2"' _ "$code" "$WORK/b"
  check "production: staging kaliti (cookie) berilmaydi" no_hdr set-cookie
  check "CSP: skriptlar faqat oʻz domenidan, API ga ulanish" has_hdr content-security-policy "script-src 'self';.*connect-src 'self' https://$API_HOST;.*frame-ancestors 'none'"
  check "HSTS bitta marta" eq "$(hdr_count strict-transport-security)" 1
  check "X-Frame-Options DENY, noindex" bash -c 'grep -qi "^x-frame-options: DENY" "$1" && grep -qi "^x-robots-tag: noindex" "$1"' _ "$WORK/h"
  local js
  js=$(grep -o '/assets/[^"]*\.js' "$WORK/b" | head -n 1)
  code=$(req "$(M "$js")")
  check "admin JS → 200, immutable" bash -c '[[ $1 == 200 ]] && grep -qi "^cache-control:.*immutable" "$2"' _ "$code" "$WORK/h"
  check "admin JS ichida API manzili https://$API_HOST" grep -q "https://$API_HOST" "$WORK/b"
  code=$(req "$(M /orders/123)")
  check "SPA marshruti (/orders/123) → 200 index.html" eq "$code" 200
}

# Admin kirishi: cookie (Secure, HttpOnly, SameSite=Strict, Path=/admin, domen yoʻq), CSRF, haqiqiy IP
admin_session_checks() {
  section "Admin kirishi (cookie, CSRF, mijoz IPʼsi)"
  local code password jar=$WORK/jar
  password=$(env_get SEED_ADMIN_PASSWORD)
  # Parol buyruq qatoriga tushmaydi: JSON stdin orqali
  code=$(P=$password jq -cn '{login: "admin", password: env.P}' |
    curl -sS -m 30 --cacert "$SMOKE_DIR/tls/ca.pem" "${RESOLVE[@]}" -D "$WORK/h" -o "$WORK/b" -w '%{http_code}' \
      -c "$jar" -H 'Content-Type: application/json' -H "Origin: https://evil.example" --data-binary @- "$(A /admin/auth/login)")
  check "Begona Origin bilan kirish → 403 (CSRF)" eq "$code" 403
  code=$(P=$password jq -cn '{login: "admin", password: env.P}' |
    curl -sS -m 30 --cacert "$SMOKE_DIR/tls/ca.pem" "${RESOLVE[@]}" -D "$WORK/h" -o "$WORK/b" -w '%{http_code}' \
      -c "$jar" -H 'Content-Type: application/json' -H "Origin: https://$ADMIN_HOST" \
      -H 'X-Forwarded-For: 6.6.6.6' -H 'X-Real-IP: 6.6.6.6' --data-binary @- "$(A /admin/auth/login)")
  check "Kirish (admin) → 200" eq "$code" 200
  local cookie
  cookie=$(grep -i '^set-cookie: nafis_admin=' "$WORK/h" | tr -d '\r')
  check "Cookie: Secure; HttpOnly; SameSite=Strict; Path=/admin; Domain yoʻq" bash -c '
    c=${1,,}; [[ $c == *"; secure"* && $c == *"; httponly"* && $c == *"samesite=strict"* && $c == *"path=/admin"* && $c != *"domain="* ]]' _ "$cookie"
  code=$(req "$(A /admin/auth/me)" -b "$jar" -H "Origin: https://$ADMIN_HOST")
  check "Cookie bilan /admin/auth/me → 200" eq "$code" 200
  cp "$jar" "$WORK/admin-jar"
  local ip gateway
  ip=$(dc exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc \
    "SELECT ip FROM admin_sessions ORDER BY created_at DESC LIMIT 1" | tr -d '[:space:]')
  gateway=$(docker network inspect "${PROJECT}_default" -f '{{(index .IPAM.Config 0).Gateway}}')
  check "Soxta X-Forwarded-For: 6.6.6.6 eʼtiborsiz — seansda nginx koʻrgan IP ($gateway)" eq "$ip" "$gateway"
}

media_checks() {
  section "Rasmlar: https://$SITE_HOST/media/… (MinIO tashqariga ochilmagan)"
  local code url key img=$WORK/smoke.png
  python3 - "$img" <<'EOF'
import struct, sys, zlib
w, h = 320, 200
rows = b"".join(b"\x00" + b"".join(bytes((x * 255 // w, y * 255 // h, 128)) for x in range(w)) for y in range(h))
def chunk(t, d): return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d) & 0xffffffff)
png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")
open(sys.argv[1], "wb").write(png)
EOF
  code=$(req "$(A /admin/media)" -b "$WORK/admin-jar" -H "Origin: https://$ADMIN_HOST" -F "files=@$img;type=image/png")
  check "Rasm yuklash (POST /admin/media) → 201" eq "$code" 201
  url=$(jq -r '.[0].url // empty' "$WORK/b" 2>/dev/null)
  check "Rasm manzili https://$SITE_HOST/media/media/…" bash -c '[[ $1 == "https://$2/media/media/"* ]]' _ "$url" "$SITE_HOST"
  [[ -n $url ]] || return 0
  key=${url#"https://$SITE_HOST"}
  code=$(req "$(S "$key")")
  check "Rasm proksi orqali → 200 image/*" bash -c '[[ $1 == 200 ]] && grep -qi "^content-type: image/" "$2"' _ "$code" "$WORK/h"
  check "MinIO sarlavhalari (x-amz-*) yashirilgan" bash -c '! grep -qi "^x-amz-" "$1"' _ "$WORK/h"
  code=$(req "$(S "$key")?versionId=boshqa&X-Amz-Credential=x")
  check "Query eʼtiborsiz (versionId/imzo MinIO ga bormaydi) → 200" eq "$code" 200
  code=$(req "$(S "$key")")
  check "Ikkinchi soʻrov proksi keshidan (HIT)" has_hdr x-cache-status HIT
  code=$(req "$(S "$key")" -X PUT --data-binary 'x')
  check "PUT rad etiladi (403/404, faqat oʻqish)" bash -c '[[ $1 == 403 || $1 == 404 ]]' _ "$code"
  code=$(req "$(S "$key")" -X DELETE)
  check "DELETE rad etiladi (403/404)" bash -c '[[ $1 == 403 || $1 == 404 ]]' _ "$code"
  code=$(req "$(S "$key")" -H 'Cache-Control: no-cache')
  check "PUT/DELETE dan keyin rasm joyida → 200" eq "$code" 200
  code=$(req "$(S /media/media/2020/01/yoq/fayl.jpg)")
  check "Yoʻq rasm → 404" eq "$code" 404
  code=$(req "$(S "/media/$S3_BUCKET/${key#/media/}")")
  check "Bucket nomi bilan toʻgʻridan-toʻgʻri → 404" eq "$code" 404
  code=$(req "$(S /media/media/)")
  check "Papka roʻyxati berilmaydi" bash -c '[[ $1 != 200 ]] && ! grep -q "ListBucketResult" "$2"' _ "$code" "$WORK/b"
  code=$(req "$(S /media/?list-type=2)")
  check "Bucket roʻyxati berilmaydi (404)" eq "$code" 404

  local enc
  enc=$(jq -rn --arg u "$url" '$u|@uri')
  code=$(req "$(S "/_next/image?url=$enc&w=640&q=75")" -H 'Accept: image/avif,image/webp,*/*')
  check "Next rasm optimizatori (/_next/image) → 200 avif/webp" bash -c '[[ $1 == 200 ]] && grep -Eqi "^content-type: image/(avif|webp)" "$2"' _ "$code" "$WORK/h"
  code=$(req "$(S "/_next/image?url=$(jq -rn '"https://evil.test/x.png"|@uri')&w=640&q=75")")
  check "Optimizator begona domenni olmaydi → 400" eq "$code" 400
}

staging_checks() {
  local code netrc=$WORK/netrc
  (umask 077 && printf 'machine %s login %s password %s\n' "$SITE_HOST" "$(env_get BASIC_AUTH_USER)" "$(env_get BASIC_AUTH_PASSWORD)" >"$netrc")
  printf 'machine %s login %s password %s\n' "$ADMIN_HOST" "$(env_get BASIC_AUTH_USER)" "$(env_get BASIC_AUTH_PASSWORD)" >>"$netrc"
  printf 'machine %s login %s password %s\n' "$API_HOST" "$(env_get BASIC_AUTH_USER)" "$(env_get BASIC_AUTH_PASSWORD)" >>"$netrc"

  section "Staging: hamma joy parol bilan yopiq"
  code=$(req "$(S /uz)")
  check "sayt parolsiz → 401 (Basic)" bash -c '[[ $1 == 401 ]] && grep -qi "^www-authenticate: basic" "$2"' _ "$code" "$WORK/h"
  code=$(req "$(S /uz)" -u 'smoke:notogri')
  check "notoʻgʻri parol → 401" eq "$code" 401
  code=$(req "$(S /uz)" --netrc-file "$netrc")
  check "parol bilan → 200" eq "$code" 200
  check "X-Robots-Tag noindex" has_hdr x-robots-tag 'noindex'
  check "Pixel (META_PIXEL_ID boʻsh) — staging sahifasida yoʻq" bash -c '! grep -q "connect.facebook.net" "$1"' _ "$WORK/b"
  code=$(req "$(S /robots.txt)" --netrc-file "$netrc")
  check "robots.txt: Disallow: / (SITE_INDEXING=false)" bash -c '[[ $1 == 200 ]] && grep -qx "Disallow: /" "$2"' _ "$code" "$WORK/b"
  code=$(req "$(M /)")
  check "admin parolsiz → 401" eq "$code" 401
  code=$(req "$(M /)" --netrc-file "$netrc")
  check "admin parol bilan → 200, noindex" bash -c '[[ $1 == 200 ]] && grep -qi "^x-robots-tag: noindex" "$2"' _ "$code" "$WORK/h"
  section "Staging: API — parolsiz faqat sayt ishlashi uchun kerak boʻlgan joylar"
  code=$(req "$(A /catalog/categories)")
  check "API toʻgʻridan-toʻgʻri (Origin siz) → 401" eq "$code" 401
  code=$(req "$(A /catalog/categories)" -H "Origin: https://$SITE_HOST")
  check "API doʻkon manzili sayt sahifasidan (Origin: sayt) → parolsiz 200" eq "$code" 200
  code=$(req "$(A /admin/auth/me)" -X OPTIONS -H "Origin: https://$ADMIN_HOST" -H 'Access-Control-Request-Method: GET')
  check "API preflight (OPTIONS + Access-Control-Request-Method) parolsiz" bash -c '[[ $1 =~ ^20[04]$ ]]' _ "$code"
  code=$(req "$(A /admin/auth/me)" -X OPTIONS -H "Origin: https://$ADMIN_HOST")
  check "OPTIONS preflight sarlavhasisiz → 401" eq "$code" 401
  local path
  for path in /admin/auth/me /docs /feeds/meta.xml /system/test-jobs/1; do
    code=$(req "$(A "$path")" -H "Origin: https://$ADMIN_HOST")
    check "Origin: admin bilan ham $path → 401 (Origin sarlavhasi parol oʻrnini bosmaydi)" eq "$code" 401
  done
  code=$(P=x jq -cn '{login: "admin", password: env.P}' |
    curl -sS -m 30 --cacert "$SMOKE_DIR/tls/ca.pem" "${RESOLVE[@]}" -o /dev/null -w '%{http_code}' \
      -H 'Content-Type: application/json' -H "Origin: https://$ADMIN_HOST" --data-binary @- "$(A /admin/auth/login)")
  check "POST /admin/auth/login (Origin: admin, parolsiz) → 401 nginx da" eq "$code" 401
  code=$(req "$(A /catalog/../admin/auth/me)" --path-as-is -H "Origin: https://$SITE_HOST")
  check "/catalog/../admin/… (Origin: sayt) — admin ochilmaydi" bash -c '[[ $1 != 200 ]]' _ "$code"
  code=$(req "$(A /admin/../catalog/categories)" --path-as-is -H "Origin: https://$SITE_HOST")
  check "/admin/../catalog/… (Origin: sayt) → 401" eq "$code" 401
  code=$(req "$(A /feeds/meta.xml)")
  check "API feed parolsiz → 401" eq "$code" 401

  section "Staging: admin panel kaliti (cookie) — admin panel API ga parolsiz"
  local jar=$WORK/gate-jar gate domain
  code=$(req "$(M /)")
  check "admin parolsiz → 401, kalit berilmaydi" bash -c '[[ $1 == 401 ]] && ! grep -qi "^set-cookie: tarvuz_staging=" "$2"' _ "$code" "$WORK/h"
  code=$(req "$(M /healthz)")
  check "admin /healthz (parolsiz) — kalit berilmaydi" bash -c '[[ $1 == 200 ]] && ! grep -qi "^set-cookie:" "$2"' _ "$code" "$WORK/h"
  code=$(req "$(M /orders/123)" --netrc-file "$netrc" -c "$jar")
  gate=$(grep -i '^set-cookie: tarvuz_staging=' "$WORK/h" | tr -d '\r')
  # Kutilgan Domain — proksi sozlamasidagi cookie qatoridan (izohlarda ham «Domain=» bor)
  domain=$(dc exec -T proxy sh -c 'sed -n "s/.*tarvuz_staging=[^;]*; *\(Domain=[^;]*\);.*/\1/p" /etc/nginx/conf.d/00-maps.conf | head -n 1' | tr -d '\r')
  check "admin parol bilan → kalit: HttpOnly; Secure; SameSite=Lax; $domain" bash -c '
    c=${1,,}; [[ $c == *"; secure"* && $c == *"; httponly"* && $c == *"samesite=lax"* && $c == *"${2,,}"* && -n $2 ]]' _ "$gate" "$domain"
  code=$(req "$(A /admin/auth/me)" -b "$jar" -H "Origin: https://$ADMIN_HOST")
  check "kalit bilan /admin/auth/me → API ning oʻz 401 (seans yoʻq), Basic soʻralmaydi" bash -c '
    [[ $1 == 401 ]] && ! grep -qi "^www-authenticate: basic" "$2"' _ "$code" "$WORK/h"
  code=$(req "$(A /admin/auth/me)" -b 'tarvuz_staging=notogri' -H "Origin: https://$ADMIN_HOST")
  check "notoʻgʻri kalit → 401 Basic" bash -c '[[ $1 == 401 ]] && grep -qi "^www-authenticate: basic" "$2"' _ "$code" "$WORK/h"
  local password session=$WORK/staging-session
  password=$(env_get SEED_ADMIN_PASSWORD)
  code=$(P=$password jq -cn '{login: "admin", password: env.P}' |
    curl -sS -m 30 --cacert "$SMOKE_DIR/tls/ca.pem" "${RESOLVE[@]}" -o /dev/null -w '%{http_code}' -b "$jar" -c "$session" \
      -H 'Content-Type: application/json' -H "Origin: https://$ADMIN_HOST" --data-binary @- "$(A /admin/auth/login)")
  check "kalit bilan admin kirishi (brauzerdagidek) → 200" eq "$code" 200
  # -c session: curl u yerga kalitni ham (jar dan) yozadi — brauzerdagidek ikkala cookie
  code=$(req "$(A /admin/auth/me)" -b "$session" -H "Origin: https://$ADMIN_HOST")
  check "kalit + seans bilan /admin/auth/me → 200" eq "$code" 200

  section "Staging: parolsiz qoladiganlar"
  code=$(req "http://$SITE_HOST:$PROXY_HTTP_PORT/.well-known/acme-challenge/yoq")
  check "ACME (HTTP) → 404, 401 emas" eq "$code" 404
  code=$(req "$(S /healthz)")
  check "sayt /healthz → 200" eq "$code" 200
  code=$(req "$(M /healthz)")
  check "admin /healthz → 200" eq "$code" 200
  code=$(req "$(A /health/live)")
  check "API /health/live → 200" eq "$code" 200
  local key
  key=$(dc exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc \
    "SELECT storage_key FROM media WHERE storage_key LIKE 'media/%' ORDER BY created_at DESC LIMIT 1" 2>/dev/null | tr -d '[:space:]')
  if [[ -n $key ]]; then
    code=$(req "$(S "/media/$key")")
    check "rasm (/media/…) parolsiz → 200 (optimizator va Meta uchun)" eq "$code" 200
  else
    fail "bazada rasm yoʻq — avval production tekshiruvi (rasm yuklash)"
  fi
}

main "$@"; exit $?
