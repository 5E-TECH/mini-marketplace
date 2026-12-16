#!/bin/sh
# Konteyner ishga tushganda (nginx image entrypoint): .env dagi domenlar bilan nginx sozlamasini yasaydi,
# staging parolini yozadi va TLS sertifikatini ulaydi. Xato boʻlsa nginx ishga tushmaydi va sababi logda.
set -eu

ME=40-tarvuz-config
fail() {
  echo "$ME: XATO: $*" >&2
  exit 1
}

HOST_RE='^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'
check_host() {
  printf '%s' "$2" | grep -Eq "$HOST_RE" || fail "$1 domen nomi notoʻgʻri: «$2» (masalan: tarvuzmarket.uz)"
}

DEPLOY_ENV=${DEPLOY_ENV:-}
case "$DEPLOY_ENV" in
  production | staging) ;;
  *) fail "DEPLOY_ENV production yoki staging boʻlishi kerak (hozir: «$DEPLOY_ENV»)" ;;
esac
check_host SITE_HOST "${SITE_HOST:-}"
check_host ADMIN_HOST "${ADMIN_HOST:-}"
check_host API_HOST "${API_HOST:-}"
WWW_HOST=${WWW_HOST:-}
[ -z "$WWW_HOST" ] || check_host WWW_HOST "$WWW_HOST"
S3_BUCKET=${S3_BUCKET:-nafis-media}
printf '%s' "$S3_BUCKET" | grep -Eq '^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$' || fail "S3_BUCKET notoʻgʻri: «$S3_BUCKET»"
export DEPLOY_ENV SITE_HOST ADMIN_HOST API_HOST WWW_HOST S3_BUCKET

# Faqat shu oʻzgaruvchilar almashtiriladi — nginx ning $host, $uri kabilari tegilmaydi (ataylab bitta tirnoqda:
# roʻyxat envsubst ga matn sifatida beriladi)
# shellcheck disable=SC2016
VARS='${DEPLOY_ENV} ${SITE_HOST} ${WWW_HOST} ${ADMIN_HOST} ${API_HOST} ${S3_BUCKET}'
rm -f /etc/nginx/conf.d/*.conf
for template in /etc/nginx/tarvuz-templates/*.conf.template; do
  name=$(basename "$template" .template)
  if [ -z "$WWW_HOST" ] && [ "$name" = "21-www.conf" ]; then
    continue
  fi
  envsubst "$VARS" <"$template" >"/etc/nginx/conf.d/$name"
done

# Staging: Basic parol (SHA-512 crypt). Production — boʻsh fayl (auth_basic off)
if [ "$DEPLOY_ENV" = staging ]; then
  [ -n "${BASIC_AUTH_USER:-}" ] && [ -n "${BASIC_AUTH_PASSWORD:-}" ] ||
    fail "staging uchun .env da BASIC_AUTH_USER va BASIC_AUTH_PASSWORD kerak"
  hash=$(printf '%s' "$BASIC_AUTH_PASSWORD" | openssl passwd -6 -stdin)
  printf '%s:%s\n' "$BASIC_AUTH_USER" "$hash" >/etc/nginx/htpasswd
else
  : >/etc/nginx/htpasswd
fi
chown root:nginx /etc/nginx/htpasswd
chmod 0640 /etc/nginx/htpasswd

/usr/local/bin/tarvuz-tls
echo "$ME: $DEPLOY_ENV — $SITE_HOST${WWW_HOST:+, $WWW_HOST}, $ADMIN_HOST, $API_HOST"
