#!/usr/bin/env bash
# Lokal sinov (smoke) muhitini tayyorlash — faqat dasturchi kompyuterida, serverda EMAS (docs/deploy.md «Lokal sinov»):
#
#   deploy/smoke/prepare.sh [PAPKA]      standart: /tmp/claude-$(id -u)/tarvuz-smoke
#   SMOKE_SITE=tarvuz.test deploy/smoke/prepare.sh   boshqa domen bilan (standart: haqiqiy tarvuzmarket.uz — soʻrovlar
#                                                    baribir faqat 127.0.0.1 dagi proksiga, curl --resolve bilan)
#
# Yaratadi (PAPKA, chmod 700): env (tasodifiy parollar, chmod 600), sinov CA si va hamma domenlar uchun
# sertifikat (tls/), age kalitlari (age-key.txt — yopiq), rclone.conf («boshqa joy» = offsite MinIO), Pebble
# sozlamasi. Sertifikat loyihaning letsencrypt hajmiga «Let's Encrypt bergandek» yoziladi.
# Hech qaysi parol ekranga chiqmaydi. Kerak: docker, openssl va age uchun zaxira vositalari image'i
# ($IMAGE_PREFIX/backup:latest; yoʻq boʻlsa: docker build -t tarvuz-smoke/backup:latest deploy/backup).
#
# Keyin:  export NAFIS_ENV_FILE=PAPKA/env NAFIS_COMPOSE_EXTRA=<repo>/deploy/smoke/compose.smoke.yml
set -euo pipefail

SMOKE_DIR=${1:-/tmp/claude-$(id -u)/tarvuz-smoke}
PROJECT=tarvuz-smoke
PREFIX=tarvuz-smoke
SITE=${SMOKE_SITE:-tarvuzmarket.uz}

say() { printf '==> %s\n' "$*" >&2; }
die() {
  printf 'XATO: %s\n' "$*" >&2
  exit 1
}
rand_hex() { openssl rand -hex 32; }

main() {
  local here repo
  here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
  repo=$(dirname -- "$(dirname -- "$here")")
  [[ $SMOKE_DIR == /* ]] || die "Papka toʻliq yoʻl boʻlishi kerak"
  [[ ! -e $SMOKE_DIR/env ]] || die "$SMOKE_DIR/env allaqachon bor (yangidan: avval docker compose -p $PROJECT down -v va papkani oʻchiring)"
  docker image inspect "$PREFIX/backup:latest" >/dev/null 2>&1 ||
    die "$PREFIX/backup:latest yoʻq: docker build -t $PREFIX/backup:latest $repo/deploy/backup"

  (umask 077 && mkdir -p "$SMOKE_DIR"/{tls,backups,state})
  chmod 700 "$SMOKE_DIR"
  cd "$SMOKE_DIR"

  say "Sinov CA si va sertifikat (tls/)"
  local names=("$SITE" "www.$SITE" "admin.$SITE" "api.$SITE") san
  san=$(printf 'DNS:%s,' "${names[@]}")
  (
    umask 077
    openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 30 -subj "/CN=Tarvuz smoke CA" \
      -addext basicConstraints=critical,CA:TRUE -addext keyUsage=critical,keyCertSign,cRLSign \
      -keyout tls/ca.key -out tls/ca.pem 2>/dev/null
    mkdir -p "tls/live/$SITE"
    openssl req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -subj "/CN=$SITE" \
      -keyout "tls/live/$SITE/privkey.pem" -out tls/leaf.csr 2>/dev/null
    printf 'subjectAltName=%s\nextendedKeyUsage=serverAuth\nbasicConstraints=critical,CA:FALSE\n' "${san%,}" >tls/leaf.ext
    openssl x509 -req -in tls/leaf.csr -CA tls/ca.pem -CAkey tls/ca.key -CAcreateserial -days 30 \
      -extfile tls/leaf.ext -out "tls/live/$SITE/fullchain.pem" 2>/dev/null
  )
  chmod 644 tls/ca.pem

  say "age kaliti (age-key.txt — faqat sinov uchun)"
  (umask 077 && docker run --rm --network none "$PREFIX/backup:latest" age-keygen 2>/dev/null >age-key.txt)
  local recipient
  recipient=$(sed -n 's/^# public key: //p' age-key.txt)
  [[ $recipient == age1* ]] || die "age-keygen ishlamadi"

  say "rclone.conf («boshqa joy» — offsite MinIO)"
  local offsite_password
  offsite_password=$(rand_hex)
  (
    umask 077
    cat >rclone.conf <<EOF
[offsite]
type = s3
provider = Minio
endpoint = http://offsite:9000
region = us-east-1
access_key_id = offsite
secret_access_key = $offsite_password
EOF
  )

  cat >pebble-config.json <<'EOF'
{
  "pebble": {
    "listenAddress": "0.0.0.0:14000",
    "managementListenAddress": "0.0.0.0:15000",
    "certificate": "/test/certs/localhost/cert.pem",
    "privateKey": "/test/certs/localhost/key.pem",
    "httpPort": 80,
    "tlsPort": 443,
    "ocspResponderURL": "",
    "externalAccountBindingRequired": false
  }
}
EOF

  say "env (chmod 600)"
  (
    umask 077
    cat >./env <<EOF
# Lokal sinov (deploy/smoke/prepare.sh) — serverda ishlatilmaydi
DEPLOY_ENV=production
COMPOSE_PROJECT_NAME=$PROJECT
SITE_HOST=$SITE
WWW_HOST=www.$SITE
ADMIN_HOST=admin.$SITE
API_HOST=api.$SITE
LETSENCRYPT_EMAIL=smoke@example.com
BASIC_AUTH_USER=smoke
BASIC_AUTH_PASSWORD=$(rand_hex)
POSTGRES_USER=nafis
POSTGRES_DB=nafis
POSTGRES_PASSWORD=$(rand_hex)
POSTGRES_APP_USER=nafis_app
POSTGRES_APP_PASSWORD=$(rand_hex)
REDIS_PASSWORD=$(rand_hex)
S3_ACCESS_KEY=nafis
S3_SECRET_KEY=$(rand_hex)
S3_BUCKET=nafis-media
AUTH_SECRET=$(openssl rand -base64 48)
LOG_LEVEL=log
SWAGGER_ENABLED=
TELEGRAM_BOT_TOKEN=
FEED_CACHE_SECONDS=600
PROMOTION_TICK_SECONDS=30
TELEGRAM_RECOVERY_SECONDS=30
META_PIXEL_ID=
META_APP_ID=
ALERT_TELEGRAM_BOT_TOKEN=smoke-token
ALERT_TELEGRAM_CHAT_ID=1
ALERT_TELEGRAM_API_URL=http://127.0.0.1:18081
BACKUP_DIR=$SMOKE_DIR/backups
BACKUP_AGE_RECIPIENT=$recipient
BACKUP_REMOTE=offsite:tarvuz-backup
BACKUP_REMOTE_PRUNE=true
BACKUP_RCLONE_CONFIG=$SMOKE_DIR/rclone.conf
BACKUP_KEEP=14
BACKUP_KEEP_LOCAL=3
BACKUP_KEEP_PREDEPLOY=10
DEPLOY_BRANCH=$(git -C "$repo" rev-parse --abbrev-ref HEAD)
KEEP_RELEASES=3
IMAGE_PREFIX=$PREFIX
STATE_DIR=$SMOKE_DIR/state
POSTGRES_MEM_LIMIT=512m
POSTGRES_SHARED_BUFFERS=128MB
REDIS_MEM_LIMIT=256m
REDIS_MAXMEMORY=128mb
MINIO_MEM_LIMIT=512m
API_MEM_LIMIT=768m
WEB_MEM_LIMIT=768m
ADMIN_MEM_LIMIT=64m
PROXY_MEM_LIMIT=128m
PROXY_BIND_ADDR=127.0.0.1
PROXY_HTTP_PORT=18080
PROXY_HTTPS_PORT=18443
# compose.smoke.yml
SMOKE_DIR=$SMOKE_DIR
SMOKE_SUBNET=11.78.90.0/24
SMOKE_PROXY_IP=11.78.90.250
SMOKE_OFFSITE_USER=offsite
SMOKE_OFFSITE_PASSWORD=$offsite_password
# Sinov maʼlumotlari (seed) admin paroli — faqat sinov skriptlari oʻqiydi
SEED_ADMIN_PASSWORD=$(openssl rand -hex 16)
EOF
  )

  say "Sertifikat letsencrypt hajmiga (Let's Encrypt bergandek)"
  export NAFIS_ENV_FILE=$SMOKE_DIR/env NAFIS_COMPOSE_EXTRA=$here/compose.smoke.yml
  # shellcheck source=deploy/lib.sh
  source "$repo/deploy/lib.sh"
  load_env
  validate_env
  export_compose_vars
  # shellcheck disable=SC2016 # $1 — konteyner ichidagi sh argumenti
  dc run --rm --no-deps --entrypoint sh -v "$SMOKE_DIR/tls/live/$SITE:/src:ro" certbot -c \
    'mkdir -p "/etc/letsencrypt/live/$1" && cp /src/fullchain.pem /src/privkey.pem "/etc/letsencrypt/live/$1/" && chmod 600 "/etc/letsencrypt/live/$1/privkey.pem"' \
    _ "$SITE" >/dev/null

  say "Tayyor: $SMOKE_DIR"
  printf 'export NAFIS_ENV_FILE=%s NAFIS_COMPOSE_EXTRA=%s\n' "$SMOKE_DIR/env" "$here/compose.smoke.yml"
}

main "$@"; exit $?
