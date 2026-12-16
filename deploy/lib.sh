# shellcheck shell=bash
# deploy/*.sh skriptlarining umumiy qismi (source qilinadi, oʻzi ishga tushirilmaydi).
#
# Sozlamalar faqat deploy/.env da (namunasi: deploy/.env.production.example). Boshqa fayl kerak boʻlsa
# (masalan, lokal sinov): NAFIS_ENV_FILE=/yoʻl/.env. Qoʻshimcha compose fayllari: NAFIS_COMPOSE_EXTRA=a.yml:b.yml.
# .env bash sifatida bajarilmaydi (source emas) — qiymatlar env_get bilan oʻqiladi.

DEPLOY_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
REPO_DIR=$(dirname -- "$DEPLOY_DIR")
ENV_FILE=${NAFIS_ENV_FILE:-$DEPLOY_DIR/.env}
COMPOSE_MAIN=$DEPLOY_DIR/docker-compose.prod.yml

if [[ -t 2 ]]; then
  C_BLUE=$'\e[1;34m' C_GREEN=$'\e[1;32m' C_YELLOW=$'\e[1;33m' C_RED=$'\e[1;31m' C_OFF=$'\e[0m'
else
  C_BLUE='' C_GREEN='' C_YELLOW='' C_RED='' C_OFF=''
fi

log() { printf '%s %s==>%s %s\n' "$(date '+%H:%M:%S')" "$C_BLUE" "$C_OFF" "$*" >&2; }
ok() { printf '%s %s ✓ %s %s\n' "$(date '+%H:%M:%S')" "$C_GREEN" "$C_OFF" "$*" >&2; }
warn() { printf '%s %sDIQQAT:%s %s\n' "$(date '+%H:%M:%S')" "$C_YELLOW" "$C_OFF" "$*" >&2; }
die() {
  printf '%s %sXATO:%s %s\n' "$(date '+%H:%M:%S')" "$C_RED" "$C_OFF" "$*" >&2
  exit 1
}

# --- .env -------------------------------------------------------------------------------------------------

# Bitta qiymat: oxirgi `KEY=…` qatori, tirnoqlarsiz; boʻsh yoki yoʻq boʻlsa — ikkinchi argument (standart)
env_get() {
  local key=$1 default=${2-} line value
  line=$(grep -E "^[[:space:]]*(export[[:space:]]+)?${key}=" "$ENV_FILE" 2>/dev/null | tail -n 1) || true
  value=${line#*=}
  value=${value%$'\r'}
  if [[ $value =~ ^\"(.*)\"[[:space:]]*$ || $value =~ ^\'(.*)\'[[:space:]]*$ ]]; then
    value=${BASH_REMATCH[1]}
  else
    # Tirnoqsiz qiymatdagi « # izoh» (docker compose ham shunday oʻqiydi)
    value=$(sed -E 's/[[:space:]]+#.*$//; s/[[:space:]]+$//' <<<"$value")
  fi
  printf '%s' "${value:-$default}"
}

# .env bor va faqat egasi oʻqiy oladi (600) — boshqacha boʻlsa tuzatiladi (OPS-01 C4)
check_env_file() {
  [[ -f $ENV_FILE ]] || die ".env topilmadi: $ENV_FILE. Namunadan nusxa oling: cp deploy/.env.production.example deploy/.env && chmod 600 deploy/.env (docs/deploy.md)"
  local mode
  mode=$(stat -c '%a' "$ENV_FILE")
  if [[ $mode != 600 ]]; then
    chmod 600 "$ENV_FILE" || die "$ENV_FILE huquqini 600 qilib boʻlmadi"
    warn ".env huquqi $mode edi — 600 ga oʻzgartirildi (faqat egasi oʻqiydi)"
  fi
  [[ -O $ENV_FILE ]] || warn ".env egasi boshqa foydalanuvchi: $(stat -c '%U' "$ENV_FILE")"
}

# Skriptlarga kerakli qiymatlar (maxfiylari bu yerda oʻqilmaydi). Ayrimlari faqat lib.sh ni source qiladigan
# skriptlarda ishlatiladi (backup.sh, restore.sh, update.sh) — shellcheck ularni bu yerda koʻrmaydi.
# shellcheck disable=SC2034
load_env() {
  DEPLOY_ENV=$(env_get DEPLOY_ENV)
  PROJECT=$(env_get COMPOSE_PROJECT_NAME nafis)
  SITE_HOST=$(env_get SITE_HOST)
  WWW_HOST=$(env_get WWW_HOST)
  ADMIN_HOST=$(env_get ADMIN_HOST)
  API_HOST=$(env_get API_HOST)
  IMAGE_PREFIX=$(env_get IMAGE_PREFIX nafis)
  STATE_DIR=$(env_get STATE_DIR "$DEPLOY_DIR/.state")
  BACKUP_DIR=$(env_get BACKUP_DIR /var/backups/nafis)
  PROXY_BIND_ADDR=$(env_get PROXY_BIND_ADDR 0.0.0.0)
  PROXY_HTTP_PORT=$(env_get PROXY_HTTP_PORT 80)
  PROXY_HTTPS_PORT=$(env_get PROXY_HTTPS_PORT 443)
  POSTGRES_USER=$(env_get POSTGRES_USER nafis)
  POSTGRES_APP_USER=$(env_get POSTGRES_APP_USER nafis_app)
  POSTGRES_DB=$(env_get POSTGRES_DB nafis)
  S3_BUCKET=$(env_get S3_BUCKET nafis-media)
  KEEP_RELEASES=$(env_get KEEP_RELEASES 3)
}

HOST_RE='^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$'

# Toʻliq tekshiruv (deploy va dc.sh dan oldin): xato boʻlsa hammasi bir martada aytiladi
validate_env() {
  local problems=() key value
  case $DEPLOY_ENV in
    production | staging) ;;
    *) problems+=("DEPLOY_ENV: production yoki staging boʻlishi kerak (hozir: «$DEPLOY_ENV»)") ;;
  esac
  for key in SITE_HOST ADMIN_HOST API_HOST; do
    value=${!key}
    [[ $value =~ $HOST_RE ]] || problems+=("$key: domen nomi kerak, masalan tarvuzmarket.uz (hozir: «$value»)")
  done
  [[ -z $WWW_HOST || $WWW_HOST =~ $HOST_RE ]] || problems+=("WWW_HOST: domen nomi yoki boʻsh boʻlishi kerak")
  [[ $PROJECT =~ ^[a-z0-9][a-z0-9_-]*$ ]] || problems+=("COMPOSE_PROJECT_NAME: kichik harf, raqam, - va _")
  [[ $POSTGRES_APP_USER =~ ^[a-z_][a-z0-9_]{0,62}$ && $POSTGRES_APP_USER != "$POSTGRES_USER" ]] ||
    problems+=("POSTGRES_APP_USER: kichik harf, raqam va _ (masalan nafis_app), POSTGRES_USER dan boshqa")

  # Parollar URL ichiga yoziladi (DATABASE_URL, REDIS_URL) — faqat xavfsiz belgilar
  for key in POSTGRES_PASSWORD POSTGRES_APP_PASSWORD REDIS_PASSWORD S3_SECRET_KEY; do
    value=$(env_get "$key")
    if ((${#value} < 24)); then
      problems+=("$key: kamida 24 belgili tasodifiy qiymat kerak (openssl rand -hex 32)")
    elif [[ ! $value =~ ^[A-Za-z0-9._~-]+$ ]]; then
      problems+=("$key: faqat harf, raqam va . _ ~ - (URL ichida ishlatiladi; openssl rand -hex 32)")
    fi
  done
  value=$(env_get AUTH_SECRET)
  if ((${#value} < 32)) || [[ $value == dev-only* ]]; then
    problems+=("AUTH_SECRET: kamida 32 belgili yangi tasodifiy qiymat kerak (openssl rand -base64 48)")
  fi
  value=$(env_get BACKUP_AGE_RECIPIENT)
  [[ $value =~ ^age1[a-z0-9]{50,}$ ]] ||
    problems+=("BACKUP_AGE_RECIPIENT: zaxira shifrlash ochiq kaliti (age1…) kerak. Kalitni egasi oʻz kompyuterida yaratadi (age-keygen) — docs/deploy.md «Zaxira kaliti»")
  if [[ $DEPLOY_ENV == staging ]]; then
    [[ $(env_get BASIC_AUTH_USER) =~ ^[A-Za-z0-9._-]+$ ]] ||
      problems+=("BASIC_AUTH_USER: staging login (harf, raqam, . _ -) kerak — staging parol bilan yopiq boʻladi")
    value=$(env_get BASIC_AUTH_PASSWORD)
    if ((${#value} < 16)) || [[ $value =~ [[:space:]:] ]]; then
      problems+=("BASIC_AUTH_PASSWORD: kamida 16 belgi, boʻshliq va «:» siz (openssl rand -hex 16)")
    fi
  fi
  if [[ $DEPLOY_ENV == production && ($SITE_HOST == staging.* || $SITE_HOST == *.staging.*) ]]; then
    problems+=("DEPLOY_ENV=production, lekin SITE_HOST staging domeniga oʻxshaydi — tekshiring")
  fi
  if ((${#problems[@]})); then
    printf '%sXATO:%s %s dagi sozlamalar notoʻgʻri:\n' "$C_RED" "$C_OFF" "$ENV_FILE" >&2
    printf '  - %s\n' "${problems[@]}" >&2
    exit 1
  fi
}

# Ilovaning baza roli (superuser emas, bazaning egasi): yoʻq boʻlsa yaratiladi, paroli .env dagidek qilinadi, public
# sxemadagi jadval, ketma-ketlik, enum va funksiyalar unga oʻtkaziladi (migratsiyalar shu rol bilan ishlaydi). Har
# deploy va tiklashda chaqiriladi — qayta ishga tushirsa ham xavfsiz. Parol buyruq qatorida emas — psql stdin orqali.
ensure_app_db_role() {
  local password
  password=$(env_get POSTGRES_APP_PASSWORD)
  [[ -n $password ]] || die "POSTGRES_APP_PASSWORD .env da yoʻq"
  dc exec -T postgres psql -X -q -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 \
    -v app_user="$POSTGRES_APP_USER" -v db="$POSTGRES_DB" >/dev/null <<SQL
\\set app_password '$password'
SELECT format('CREATE ROLE %I LOGIN', :'app_user') WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'app_user') \\gexec
ALTER ROLE :"app_user" WITH LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'app_password';
ALTER DATABASE :"db" OWNER TO :"app_user";
-- Kengaytma (pg_trgm) obyektlari tegilmaydi; ustunga bogʻliq ketma-ketlik jadvali bilan birga oʻtadi
SELECT format('ALTER TABLE %s OWNER TO %I', c.oid::regclass, :'app_user')
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p', 'v', 'm', 'f') AND pg_get_userbyid(c.relowner) <> :'app_user'
    AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype = 'e') \\gexec
SELECT format('ALTER SEQUENCE %s OWNER TO %I', c.oid::regclass, :'app_user')
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind = 'S' AND pg_get_userbyid(c.relowner) <> :'app_user'
    AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid = 'pg_class'::regclass AND d.objid = c.oid AND d.deptype IN ('a', 'i', 'e')) \\gexec
SELECT format('ALTER TYPE %s OWNER TO %I', t.oid::regtype, :'app_user')
  FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
  WHERE n.nspname = 'public' AND t.typtype = 'e' AND pg_get_userbyid(t.typowner) <> :'app_user'
    AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid = 'pg_type'::regclass AND d.objid = t.oid AND d.deptype = 'e') \\gexec
SELECT format('ALTER ROUTINE %s OWNER TO %I', p.oid::regprocedure, :'app_user')
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind IN ('f', 'p') AND pg_get_userbyid(p.proowner) <> :'app_user'
    AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e') \\gexec
SQL
}

# Zaxira vositalari konteynerida rclone (boshqa joy). Boshqa joy javob bermay «osilib» qolsa (ulanish ochiladi,
# javob yoʻq) rclone ning oʻz urinishlari 10+ daqiqa davom etadi (lokal sinovda — 10 daqiqadan koʻp), shuning uchun
# har chaqiruvga umumiy vaqt chegarasi: RCLONE_MAX_TIME (sukut 2 soat — katta rasm/video arxivi uchun; deploydan
# oldingi zaxira — 2 daqiqa, backup.sh). Chegaradan oshsa — xato (124), chaqiruvchi xabar beradi.
rclone_run() {
  local conf=$1
  shift
  dc run --rm --no-deps -T --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$conf:/config/rclone.conf:ro" \
    -e RCLONE_CONTIMEOUT=10s -e RCLONE_TIMEOUT=60s -e RCLONE_RETRIES=2 -e RCLONE_LOW_LEVEL_RETRIES=3 \
    backup timeout -k 15s "${RCLONE_MAX_TIME:-2h}" "$@"
}

# --- versiyalar va docker compose -------------------------------------------------------------------------

state_get() { cat "$STATE_DIR/$1" 2>/dev/null || true; }
state_set() {
  mkdir -p "$STATE_DIR"
  printf '%s\n' "$2" >"$STATE_DIR/$1.tmp" && mv -f "$STATE_DIR/$1.tmp" "$STATE_DIR/$1"
}
history_add() {
  mkdir -p "$STATE_DIR"
  printf '%s %s\n' "$(date -Iseconds)" "$*" >>"$STATE_DIR/history.log"
}

short_sha() { printf '%s' "${1:0:12}"; }

# Papka tarkibining tegi: git'dagi daraxt hashʼi (oʻzgarmasa teg ham oʻzgarmaydi). Git yoʻq yoki papkada
# commit qilinmagan oʻzgarish boʻlsa — fayllar hashʼi.
tree_tag() {
  local dir=$1
  if git -C "$REPO_DIR" rev-parse --git-dir >/dev/null 2>&1 &&
    [[ -z $(git -C "$REPO_DIR" status --porcelain -- "deploy/$dir") ]]; then
    git -C "$REPO_DIR" rev-parse --short=12 "HEAD:deploy/$dir"
  else
    (cd "$DEPLOY_DIR/$dir" && find . -type f -print0 | sort -z | xargs -0 sha256sum | sha256sum | cut -c1-12)
  fi
}

# docker compose uchun hisoblanadigan qiymatlar. APP_VERSION: berilgan boʻlsa oʻsha, aks holda ishlab turgan
# versiya (STATE_DIR/current), u ham boʻlmasa — joriy commit.
export_compose_vars() {
  if [[ -z ${APP_VERSION:-} ]]; then
    APP_VERSION=$(short_sha "$(state_get current)")
    [[ -n $APP_VERSION ]] || APP_VERSION=$(git -C "$REPO_DIR" rev-parse --short=12 HEAD 2>/dev/null || true)
  fi
  [[ -n $APP_VERSION ]] || die "Versiya aniqlanmadi (git yoʻq va hali deploy qilinmagan)"
  PROXY_TAG=$(tree_tag nginx)
  TOOLS_TAG=$(tree_tag backup)
  # Qidiruv tizimlariga faqat production ochiq (FE-14)
  if [[ $DEPLOY_ENV == production ]]; then SITE_INDEXING=true; else SITE_INDEXING=false; fi
  export APP_VERSION PROXY_TAG TOOLS_TAG SITE_INDEXING BACKUP_DIR
}

dc() {
  local files=(-f "$COMPOSE_MAIN") extra=() file
  if [[ -n ${NAFIS_COMPOSE_EXTRA:-} ]]; then
    IFS=: read -r -a extra <<<"$NAFIS_COMPOSE_EXTRA"
    for file in "${extra[@]}"; do files+=(-f "$file"); done
  fi
  docker compose -p "$PROJECT" --project-directory "$DEPLOY_DIR" "${files[@]}" --env-file "$ENV_FILE" "$@"
}

# Zaxira vositalari konteyneri: tarmoqsiz, faqat stdin → stdout (masalan, age bilan shifrlash)
tools_pipe() {
  docker run --rm -i --network none "$IMAGE_PREFIX/backup:$TOOLS_TAG" "$@"
}

service_containers() { # xizmat konteynerlari (ishlayotganlari; --all bilan hammasi)
  local svc=$1 all=${2:-}
  docker ps ${all:+-a} -q \
    --filter "label=com.docker.compose.project=$PROJECT" \
    --filter "label=com.docker.compose.service=$svc"
}

# Konteyner sogʻlom boʻlguncha kutadi (healthcheck boʻlmasa — ishlayotgan boʻlsa yetarli)
wait_healthy() {
  local id=$1 timeout=${2:-180} waited=0 status
  while :; do
    status=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id" 2>/dev/null || echo gone)
    case $status in
      healthy | running) return 0 ;;
      unhealthy | exited | dead | gone)
        warn "Konteyner ${id:0:12}: $status. Oxirgi log:"
        docker logs --tail 30 "$id" 2>&1 | sed 's/^/    /' >&2 || true
        return 1
        ;;
    esac
    if ((waited >= timeout)); then
      warn "Konteyner ${id:0:12} ${timeout} soniyada sogʻlom boʻlmadi (holat: $status). Oxirgi log:"
      docker logs --tail 30 "$id" 2>&1 | sed 's/^/    /' >&2 || true
      return 1
    fi
    sleep 2
    waited=$((waited + 2))
  done
}

wait_service_healthy() {
  local svc=$1 timeout=${2:-180} id ids
  ids=$(service_containers "$svc")
  [[ -n $ids ]] || {
    warn "$svc ishlamayapti"
    return 1
  }
  for id in $ids; do wait_healthy "$id" "$timeout" || return 1; done
}

# Xizmatni toʻxtovsiz almashtirish (OPS-01 TC8): yangi konteyner eskisi yonida ishga tushadi, sogʻlom boʻlgach
# nginx unga ham yubora boshlaydi (DNS 2 s), keyin eskisi muloyim toʻxtatiladi (joriy soʻrovlar tugaydi).
# Yangisi sogʻlom boʻlmasa — oʻchiriladi, eskisi tegilmay ishlab turadi.
rollout() {
  local svc=$1 old=() all=() new=() id grace
  mapfile -t old < <(service_containers "$svc")
  # Avvalgi urinishdan qolgan toʻxtagan konteynerlar
  for id in $(service_containers "$svc" all); do
    [[ " ${old[*]} " == *" $id "* ]] || docker rm -f "$id" >/dev/null
  done

  if ((${#old[@]} == 0)); then
    log "$svc: ishga tushirilmoqda"
    dc up -d --no-deps "$svc" >/dev/null
    wait_service_healthy "$svc" 240 || return 1
    ok "$svc ishlayapti"
    return 0
  fi

  log "$svc: yangi konteyner eskisi yonida ishga tushirilmoqda"
  dc up -d --no-deps --no-recreate --scale "$svc=$((${#old[@]} * 2))" "$svc" >/dev/null
  mapfile -t all < <(service_containers "$svc")
  for id in "${all[@]}"; do
    [[ " ${old[*]} " == *" $id "* ]] || new+=("$id")
  done
  ((${#new[@]})) || {
    warn "$svc: yangi konteyner yaratilmadi"
    return 1
  }
  for id in "${new[@]}"; do
    if ! wait_healthy "$id" 240; then
      warn "$svc: yangi versiya sogʻlom emas — oʻchirildi, eskisi ishlab turibdi"
      docker rm -f "${new[@]}" >/dev/null 2>&1 || true
      return 1
    fi
  done
  # nginx yangi soʻrovlarni faqat yangi konteynerga yuborsin (reload: eskisidagi joriy soʻrovlar tugaydi), keyin
  # eskisi muloyim toʻxtatiladi. DNS ga tayanilmaydi: oʻchgan konteyner manzili nginx da bir-ikki soniya qolib,
  # soʻrov 504 olardi (lokal sinovda oʻlchangan).
  proxy_pin "$svc" "${new[@]}" || warn "$svc: proksi sozlamasini yangilab boʻlmadi — DNS orqali davom etiladi"
  sleep 1
  grace=$(docker inspect -f '{{.Config.StopTimeout}}' "${old[0]}" 2>/dev/null || true)
  [[ $grace =~ ^[0-9]+$ ]] || grace=30
  docker stop --time "$grace" "${old[@]}" >/dev/null
  docker rm "${old[@]}" >/dev/null
  proxy_pin "$svc" || warn "$svc: proksi asl sozlamasi tiklanmadi — deploy/dc.sh restart proxy"
  ok "$svc almashtirildi"
}

# Ishlab turgan proksida xizmat upstreamʼini berilgan konteynerlarga (IP:port) bogʻlab nginx reload qiladi.
# Konteyner berilmasa — asl (DNS, resolve) sozlama tiklanadi. Proksi ishlamayotgan boʻlsa — hech narsa.
proxy_pin() {
  local svc=$1 proxy port id ip servers=""
  shift
  proxy=$(service_containers proxy | head -n 1)
  [[ -n $proxy ]] || return 0
  case $svc in
    web) port=3000 ;;
    api) port=4000 ;;
    admin) port=80 ;;
    *) return 0 ;;
  esac
  for id in "$@"; do
    ip=$(docker inspect -f "{{(index .NetworkSettings.Networks \"${PROJECT}_default\").IPAddress}}" "$id" 2>/dev/null) || return 1
    [[ -n $ip ]] || return 1
    servers+="${servers:+,}$ip:$port"
  done
  docker exec -i -e UPSTREAM="${svc}_backend" -e SERVERS="$servers" "$proxy" sh -s <<'SH'
set -e
f=/etc/nginx/conf.d/05-upstreams.conf
orig=/tmp/05-upstreams.conf.orig
[ -f "$orig" ] || cp "$f" "$orig"
if [ -z "$SERVERS" ]; then
  cp "$orig" "$f"
else
  awk -v name="$UPSTREAM" -v servers="$SERVERS" '
    $1 == "upstream" && $2 == name { print; inside = 1; next }
    inside && $1 == "server" { if (!done) { n = split(servers, s, ","); for (i = 1; i <= n; i++) printf "  server %s;\n", s[i]; done = 1 } next }
    inside && $1 == "}" { inside = 0 }
    { print }' "$orig" >"$f.new"
  mv "$f.new" "$f"
fi
if ! nginx -t -q 2>/dev/null; then
  cp "$orig" "$f"
  exit 1
fi
nginx -s reload
[ -n "$SERVERS" ] || rm -f "$orig"
SH
}

# --- proksi orqali tekshiruv ------------------------------------------------------------------------------

proxy_addr() {
  if [[ $PROXY_BIND_ADDR == 0.0.0.0 || -z $PROXY_BIND_ADDR ]]; then echo 127.0.0.1; else echo "$PROXY_BIND_ADDR"; fi
}

# https://<host><path> ni shu serverdagi proksi orqali soʻraydi (DNS ga bogʻliq emas). Chiqish: HTTP kodi
proxy_status() {
  local host=$1 path=$2 netrc=${3:-}
  curl -sk -o /dev/null -w '%{http_code}' -m 20 \
    --resolve "$host:$PROXY_HTTPS_PORT:$(proxy_addr)" \
    ${netrc:+--netrc-file "$netrc"} \
    "https://$host:$PROXY_HTTPS_PORT$path" || true
}

# API ning toʻliq tekshiruvi (baza, Redis, fayl xotirasi) — konteyner ichidan (proksida /health faqat ichki tarmoqqa)
api_deep_health() {
  local id
  id=$(service_containers api | head -n 1)
  [[ -n $id ]] || return 1
  docker exec "$id" node -e "fetch('http://127.0.0.1:4000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
}

# Sayt, admin va API proksi orqali javob beradimi (deploydan keyin). 90 soniya ichida hammasi 200 boʻlishi kerak
check_through_proxy() {
  local deadline=$((SECONDS + ${1:-90})) netrc="" failed code item host path
  local checks=("$SITE_HOST /healthz" "$SITE_HOST /uz" "$API_HOST /health/live" "$ADMIN_HOST /healthz" "$ADMIN_HOST /")
  if [[ $DEPLOY_ENV == staging ]]; then
    mkdir -p "$STATE_DIR"
    netrc=$(mktemp "$STATE_DIR/netrc.XXXXXX")
    chmod 600 "$netrc"
    printf 'machine %s login %s password %s\n' "$SITE_HOST" "$(env_get BASIC_AUTH_USER)" "$(env_get BASIC_AUTH_PASSWORD)" >"$netrc"
    printf 'machine %s login %s password %s\n' "$ADMIN_HOST" "$(env_get BASIC_AUTH_USER)" "$(env_get BASIC_AUTH_PASSWORD)" >>"$netrc"
  fi
  while :; do
    failed=()
    for item in "${checks[@]}"; do
      host=${item%% *} path=${item#* }
      code=$(proxy_status "$host" "$path" "$netrc")
      [[ $code == 200 ]] || failed+=("https://$host$path → $code")
    done
    api_deep_health || failed+=("API /health (baza, Redis, fayl xotirasi) — sogʻlom emas")
    ((${#failed[@]})) || break
    if ((SECONDS >= deadline)); then
      [[ -z $netrc ]] || rm -f "$netrc"
      warn "Tekshiruvdan oʻtmadi:"
      printf '    %s\n' "${failed[@]}" >&2
      return 1
    fi
    sleep 3
  done
  [[ -z $netrc ]] || rm -f "$netrc"
  ok "Sayt, admin va API proksi orqali javob beryapti"
}

# --- navbat (lock) va xabarlar ----------------------------------------------------------------------------

# Bir vaqtda bitta deploy/rollback/restore (OPS-02 C2). Ikkinchisi navbatda kutadi.
acquire_lock() {
  local name=$1 fd=$2 wait=${3:-3600}
  mkdir -p "$STATE_DIR"
  eval "exec $fd>>\"\$STATE_DIR/\$name.lock\""
  if ! flock -n "$fd"; then
    log "Boshqa jarayon ($name) ishlayapti — navbatda kutilmoqda (koʻpi bilan $((wait / 60)) daqiqa)…"
    flock -w "$wait" "$fd" || die "Navbat kutish vaqti tugadi: $STATE_DIR/$name.lock"
  fi
}

# Telegram xabari (ALERT_TELEGRAM_BOT_TOKEN va ALERT_TELEGRAM_CHAT_ID). Token buyruq qatorida koʻrinmaydi.
notify() {
  local token chat api text
  token=$(env_get ALERT_TELEGRAM_BOT_TOKEN)
  chat=$(env_get ALERT_TELEGRAM_CHAT_ID)
  api=$(env_get ALERT_TELEGRAM_API_URL https://api.telegram.org)
  text="[$(env_get DEPLOY_ENV server) · $(hostname)] $*"
  if [[ -z $token || -z $chat ]]; then
    warn "Telegram sozlanmagan (ALERT_TELEGRAM_*) — xabar yuborilmadi: $*"
    return 0
  fi
  if ! curl -fsS -m 20 -o /dev/null -K - --data-urlencode "chat_id=$chat" --data-urlencode "text=$text" \
    <<<"url = \"$api/bot$token/sendMessage\""; then
    warn "Telegram xabarini yuborib boʻlmadi"
  fi
}

require_docker() {
  command -v docker >/dev/null || die "docker topilmadi (deploy/server-setup.sh)"
  command -v jq >/dev/null || die "jq topilmadi: sudo apt-get install -y jq (deploy/server-setup.sh oʻrnatadi)"
  docker compose version >/dev/null 2>&1 || die "docker compose plagini topilmadi (deploy/server-setup.sh)"
  docker info >/dev/null 2>&1 || die "Docker ga ulanib boʻlmadi — foydalanuvchi docker guruhida emasmi? (id: $(id -un))"
}
