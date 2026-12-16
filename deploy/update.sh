#!/usr/bin/env bash
# Bir buyruq bilan yangilash (OPS-01, OPS-02). Serverda, deploy foydalanuvchisi bilan, repo papkasida:
#
#   deploy/update.sh                 origin/main (DEPLOY_BRANCH) ning oxirgi versiyasi
#   deploy/update.sh v1.4.0          teg, branch yoki commit
#   deploy/update.sh --no-fetch REF  GitHub ishlamasa: commit serverga qoʻlda olib kelingan (docs/deploy.md)
#   deploy/update.sh --force         shu versiyani qayta yigʻib chiqarish (masalan, .env da domen oʻzgarsa)
#   deploy/update.sh --with-infra    PostgreSQL/Redis/MinIO sozlamasi oʻzgargan boʻlsa ularni ham qayta yaratish
#                                    (sayt bir necha soniya toʻxtaydi)
#   deploy/update.sh --refresh-images  har oy: asos image'lar (node, nginx, alpine) va PostgreSQL/Redis/MinIO/certbot
#                                    xavfsizlik yangilanishlari bilan qayta olinadi (--force --with-infra bilan birga)
#   deploy/update.sh --skip-backup   FAQAT favqulodda: deploydan oldingi baza zaxirasisiz (masalan, disk toʻlgan)
#   deploy/update.sh --auto          staging taymeri uchun (install-timers.sh --auto-deploy): oʻzgarish yoʻq yoki
#                                    shu commit avval yiqilgan boʻlsa — jim chiqadi
#
# Tartib: navbat → kod (git) → image'lar (commit tegi bilan) → BAZA ZAXIRASI → migratsiya → yangi konteyner eskisi
# yonida sogʻlom boʻlgach almashadi (sayt toʻxtamaydi) → proksi orqali tekshiruv → yiqilsa avtomatik orqaga.
# Migratsiya yoki build yiqilsa eski versiya tegilmay ishlab turadi va Telegram'ga xabar ketadi.
# Orqaga qaytarish: deploy/rollback.sh (zaxirasiz va migratsiyasiz — boshqa joy ishlamasa ham ishlaydi)
set -euo pipefail

usage() {
  sed -n '2,19p' "$0" | sed 's/^# \{0,1\}//'
  exit "${1:-0}"
}

main() {
  # shellcheck source=deploy/lib.sh
  source "$(dirname -- "${BASH_SOURCE[0]}")/lib.sh"

  local ref="" fetch=1 force=0 with_infra=0 rollback=0 auto=0 arg
  REFRESH=0 SKIP_BACKUP=0
  for arg in "$@"; do
    case $arg in
      -h | --help) usage ;;
      --no-fetch) fetch=0 ;;
      --force) force=1 ;;
      --with-infra) with_infra=1 ;;
      --refresh-images) REFRESH=1 force=1 with_infra=1 ;;
      --skip-backup) SKIP_BACKUP=1 ;;
      --rollback) rollback=1 ;;
      --auto) auto=1 ;;
      -*) die "Nomaʼlum parametr: $arg (deploy/update.sh --help)" ;;
      *) [[ -z $ref ]] || die "Faqat bitta versiya beriladi"; ref=$arg ;;
    esac
  done

  require_docker
  check_env_file
  load_env
  validate_env

  if [[ ${NAFIS_UPDATE_STAGE:-} != apply ]]; then
    stage_checkout "$ref" "$fetch" "$force" "$rollback" "$auto" "$@"
  fi
  stage_apply "$with_infra" "$rollback"
}

# 1-bosqich: navbat, kodni olish va kerakli commitga oʻtish. Keyin skriptning YANGI nusxasi davom ettiradi
# (exec) — shunda yangi versiyadagi oʻzgargan deploy skriptlari ham ishlaydi.
stage_checkout() {
  local ref=$1 fetch=$2 force=$3 rollback=$4 auto=$5
  shift 5
  if ((auto)); then
    # Taymer: boshqa deploy ketayotgan boʻlsa — keyingi safar
    mkdir -p "$STATE_DIR"
    exec 9>>"$STATE_DIR/deploy.lock"
    flock -n 9 || exit 0
  else
    acquire_lock deploy 9 3600
  fi

  git -C "$REPO_DIR" rev-parse --git-dir >/dev/null 2>&1 || die "$REPO_DIR git repo emas"
  if [[ -n $(git -C "$REPO_DIR" status --porcelain --untracked-files=no) ]]; then
    git -C "$REPO_DIR" status --short --untracked-files=no >&2
    die "Serverdagi kodda qoʻlda qilingan oʻzgarish bor — avval uni commit qiling yoki bekor qiling (git -C $REPO_DIR checkout -- .)"
  fi

  if ((fetch)); then
    log "Kod olinmoqda (git fetch)…"
    git -C "$REPO_DIR" fetch --prune --tags --force origin >&2 || die "git fetch yiqildi (GitHub ishlamasa: --no-fetch, docs/deploy.md)"
  fi

  [[ -n $ref ]] || ref=$(env_get DEPLOY_BRANCH main)
  local sha=""
  if git -C "$REPO_DIR" rev-parse --verify --quiet "refs/remotes/origin/$ref" >/dev/null; then
    sha=$(git -C "$REPO_DIR" rev-parse "refs/remotes/origin/$ref^{commit}")
  else
    sha=$(git -C "$REPO_DIR" rev-parse --verify --quiet "$ref^{commit}") || die "Versiya topilmadi: $ref"
  fi

  local prev
  prev=$(state_get current)
  if [[ $sha == "$prev" ]] && ((!force)); then
    ((auto)) || ok "$(short_sha "$sha") allaqachon ishlayapti — oʻzgarish yoʻq (qayta chiqarish: --force)"
    exit 0
  fi
  if ((auto)) && [[ $sha == "$(state_get failed)" ]]; then
    exit 0 # bu commit avval yiqilgan (xabar ketgan) — keyingisini kutamiz
  fi

  git -C "$REPO_DIR" -c advice.detachedHead=false checkout --quiet --detach "$sha"
  NAFIS_UPDATE_STAGE=apply NAFIS_UPDATE_SHA=$sha NAFIS_UPDATE_PREV=$prev NAFIS_UPDATE_REF=$ref \
    NAFIS_UPDATE_ROLLBACK=$rollback exec "$DEPLOY_DIR/update.sh" "$@"
}

# 2-bosqich (yangi kod bilan). Navbat (fd 9) 1-bosqichdan meros.
stage_apply() {
  local with_infra=$1
  SHA=${NAFIS_UPDATE_SHA:?} PREV=${NAFIS_UPDATE_PREV:-} REF=${NAFIS_UPDATE_REF:-}
  ROLLBACK=${NAFIS_UPDATE_ROLLBACK:-0}
  local word=Yangilash
  ACTION=deploy
  if ((ROLLBACK)); then
    word="Orqaga qaytarish"
    ACTION=rollback
  fi

  APP_VERSION=$(short_sha "$SHA")
  export_compose_vars
  log "$word: ${PREV:+$(short_sha "$PREV") → }$APP_VERSION ($REF, $DEPLOY_ENV, $SITE_HOST)"
  STARTED=$SECONDS

  # 1) Image'lar — eski versiya bu paytda ishlab turibdi. Bittadan yigʻiladi (server xotirasi).
  # --refresh-images: asos image'lar (node, nginx, alpine) registry dan qayta olinadi (--pull) — xavfsizlik yangilanishlari
  local svc pull=()
  ((REFRESH)) && pull=(--pull)
  for svc in api web admin proxy backup; do
    if ((ROLLBACK)) && image_exists "$svc"; then
      continue
    fi
    if ((REFRESH)); then log "Image yigʻilmoqda: $svc (asos image yangilanadi)"; else log "Image yigʻilmoqda: $svc"; fi
    dc build "${pull[@]}" "$svc" || abort "image yigʻilmadi ($svc)"
  done
  if ((REFRESH)); then
    log "PostgreSQL, Redis, MinIO va certbot image'larining yangi versiyasi olinmoqda…"
    dc pull postgres redis minio certbot || abort "image'larni olib boʻlmadi (docker pull)"
    history_add "refresh-images $(infra_digests)"
  fi

  # 2) Baza, Redis va MinIO ishlayotganiga ishonch hosil qilish (sozlamasi oʻzgargan boʻlsa — faqat --with-infra
  # yoki birinchi deploy, sayt hali ishlamayotganda)
  if ((with_infra)) || [[ -z $PREV ]]; then
    dc up -d postgres redis minio || abort "baza/Redis/MinIO ishga tushmadi"
  else
    dc up -d --no-recreate postgres redis minio || abort "baza/Redis/MinIO ishga tushmadi"
    infra_drift_warning
  fi
  for svc in postgres redis minio; do
    wait_service_healthy "$svc" 180 || abort "$svc sogʻlom emas"
  done

  # Ilovaning baza roli (superuser emas) va uning paroli .env dagidek
  ensure_app_db_role || abort "ilovaning baza rolini sozlab boʻlmadi (POSTGRES_APP_USER)"

  # 3) Migratsiyadan oldin baza zaxirasi (OPS-02 TC4). Birinchi deployda baza boʻsh — zaxira kerak emas. Orqaga
  # qaytarishda migratsiya yoʻq — zaxira ham yoʻq (boshqa joy ishlamay qolsa ham orqaga qaytish tez boʻlsin)
  local has_schema
  has_schema=$(dc exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc \
    "SELECT to_regclass('public._prisma_migrations') IS NOT NULL" 2>/dev/null) || has_schema=""
  PREDEPLOY_SET=""
  case $has_schema in
    t)
      if ((ROLLBACK)); then
        log "Orqaga qaytarish: baza oʻzgarmaydi — zaxira va migratsiya yoʻq"
      elif ((SKIP_BACKUP)); then
        warn "--skip-backup: deploydan oldingi baza zaxirasi OLINMADI (oxirgi kunlik zaxira: $(state_get backup-last-ok))"
        history_add "deploy $APP_VERSION ref=$REF --skip-backup user=$(id -un)"
      else
        log "Baza zaxirasi (migratsiyadan oldin)…"
        "$DEPLOY_DIR/backup.sh" predeploy --db-only ||
          abort "baza zaxirasi olinmadi — migratsiya qilinmadi (favqulodda holatda: deploy/update.sh --skip-backup)"
        PREDEPLOY_SET=$(state_get backup-last-predeploy)
      fi
      ;;
    f) log "Baza hali boʻsh (birinchi deploy) — zaxira kerak emas" ;;
    *) abort "bazaga ulanib boʻlmadi — migratsiya qilinmadi" ;;
  esac

  # 4) Migratsiya — yangi image bilan, eski API ishlab turgan paytda (migratsiyalar orqaga mos boʻlishi kerak).
  # Konteynerlar ishga tushganda migratsiya qilmaydi (compose: command) — faqat shu yerda, zaxiradan keyin.
  if ((!ROLLBACK)); then
    log "Migratsiya (prisma migrate deploy)…"
    if ! dc run --rm --no-deps -T api npx prisma migrate deploy; then
      abort "migratsiya yiqildi — eski versiya ishlab turibdi, lekin baza qisman oʻzgargan boʻlishi mumkin. Keyingi deploylar ham shu migratsiyada toʻxtaydi: docs/deploy.md «Migratsiya yiqilsa»${PREDEPLOY_SET:+ (deploydan oldingi zaxira: $PREDEPLOY_SET)}"
    fi
  fi

  # 5) Konteynerlarni almashtirish
  for svc in api web admin; do
    rollout "$svc" || rollback_now "$svc yangi versiyada ishga tushmadi"
  done
  update_proxy || rollback_now "proksi yangi sozlama bilan ishga tushmadi"

  # 6) Tashqaridan koʻrinadigan tekshiruv
  check_through_proxy 90 || rollback_now "proksi orqali tekshiruv yiqildi"

  # --force bilan shu versiyani qayta chiqarganda «oldingi» oʻzgarmaydi (rollback.sh haqiqiy oldingisiga qaytsin)
  [[ $PREV == "$SHA" ]] || state_set previous "$PREV"
  state_set current "$SHA"
  history_add "$ACTION $APP_VERSION ref=$REF prev=$(short_sha "$PREV") user=$(id -un) ok"
  prune_images
  ok "$word tugadi: $APP_VERSION ($((SECONDS - STARTED)) s)"
  notify "✅ $word tugadi: ${PREV:+$(short_sha "$PREV") → }$APP_VERSION ($REF)"
}

# PostgreSQL, Redis, MinIO va certbot image'larining aniq versiyasi (digest) — history.log ga (qaysi versiya qachon olingan)
infra_digests() {
  local svc image digest out=()
  for svc in postgres redis minio certbot; do
    # certbot «tools» profilida — profilsiz config uni koʻrsatmaydi
    image=$(dc --profile tools config --format json | jq -r --arg s "$svc" '.services[$s].image')
    digest=$(docker image inspect -f '{{if .RepoDigests}}{{index .RepoDigests 0}}{{end}}' "$image" 2>/dev/null) || digest=""
    out+=("$svc=${digest#*@}")
  done
  printf '%s ' "${out[@]}"
}

image_exists() {
  local svc=$1 tag=$APP_VERSION
  [[ $svc == proxy ]] && tag=$PROXY_TAG
  [[ $svc == backup ]] && tag=$TOOLS_TAG
  docker image inspect "$IMAGE_PREFIX/$svc:$tag" >/dev/null 2>&1
}

# Konteynerlar hali almashtirilmagan: kodni eski commitga qaytarib, toʻxtash
abort() {
  local reason=$1
  # Orqaga qaytarish yiqilsa — eski versiya «yiqilgan» deb belgilanmaydi (staging avtomatik yangilanishi uchun)
  ((ROLLBACK)) || state_set failed "$SHA"
  history_add "$ACTION $APP_VERSION ref=$REF FAILED: $reason"
  if [[ -n $PREV ]]; then
    git -C "$REPO_DIR" -c advice.detachedHead=false checkout --quiet --detach "$PREV" || true
  fi
  if ((ROLLBACK)); then
    notify "❌ Orqaga qaytarish ($(short_sha "$PREV") → $APP_VERSION) yiqildi: $reason. Sayt hozirgi versiyada ($(short_sha "$PREV")) ishlab turibdi. Log: deploy/rollback.sh chiqishi, deploy/.state/history.log"
  elif [[ -n $PREV ]]; then
    notify "❌ Deploy $APP_VERSION yiqildi: $reason. Sayt eski versiyada ($(short_sha "$PREV")) ishlab turibdi."
  else
    notify "❌ Birinchi deploy ($APP_VERSION) yiqildi: $reason."
  fi
  die "$reason"
}

# Konteynerlarning bir qismi almashgan: oldingi versiyani qaytarish (image'lari serverda bor)
rollback_now() {
  local reason=$1
  ((ROLLBACK)) || state_set failed "$SHA"
  history_add "$ACTION $APP_VERSION ref=$REF FAILED: $reason → rollback"
  if [[ -z $PREV ]]; then
    notify "❌ Birinchi deploy ($APP_VERSION) yiqildi: $reason. Qaytariladigan versiya yoʻq."
    die "$reason (birinchi deploy — qaytariladigan versiya yoʻq)"
  fi
  warn "$reason — oldingi versiyaga ($(short_sha "$PREV")) avtomatik qaytarilmoqda"
  git -C "$REPO_DIR" -c advice.detachedHead=false checkout --quiet --detach "$PREV"
  APP_VERSION=$(short_sha "$PREV")
  export_compose_vars
  local svc result="qaytarildi"
  for svc in api web admin proxy; do
    image_exists "$svc" || dc build "$svc" || result="QAYTARISH HAM YIQILDI ($svc build)"
  done
  for svc in api web admin; do
    rollout "$svc" || result="QAYTARISH HAM YIQILDI ($svc)"
  done
  update_proxy || result="QAYTARISH HAM YIQILDI (proxy)"
  check_through_proxy 90 || result="qaytarildi, lekin tekshiruvdan oʻtmadi — darhol qarang"
  if ((ROLLBACK)); then
    notify "❌ Orqaga qaytarish ($(short_sha "$SHA") ga) yiqildi: $reason. Avvalgi versiya ($APP_VERSION) $result."
  else
    notify "❌ Deploy $(short_sha "$SHA") yiqildi: $reason. Oldingi versiya ($APP_VERSION) $result."
  fi
  die "$reason. Oldingi versiya ($APP_VERSION) $result."
}

# Proksi: sozlamasi (deploy/nginx va .env dagi domenlar, DEPLOY_ENV, staging paroli) va image'i (asos nginx
# yangilangan boʻlsa, --refresh-images) oʻzgarmagan boʻlsa — tegilmaydi. Oʻzgargan boʻlsa avval yangi sozlama
# tekshiriladi (nginx -t), keyin konteyner qayta yaratiladi (bir necha soniya uzilish, koʻpi bilan ~5 s).
update_proxy() {
  local id want have image_want image_have
  id=$(service_containers proxy | head -n1)
  want=$(dc config --hash proxy 2>/dev/null | awk '{print $2}')
  have=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.config-hash"}}' "$id" 2>/dev/null || true)
  # Teg bir xil, lekin image qayta yigʻilgan (yangi asos) — config-hash buni koʻrmaydi
  image_want=$(docker image inspect -f '{{.Id}}' "$IMAGE_PREFIX/proxy:$PROXY_TAG" 2>/dev/null || true)
  image_have=$(docker inspect -f '{{.Image}}' "$id" 2>/dev/null || true)
  if [[ -n $id && -n $want && $want == "$have" && $image_want == "$image_have" ]]; then
    return 0
  fi
  log "Proksi sozlamasi tekshirilmoqda (nginx -t)…"
  proxy_config_test || return 1
  dc up -d --no-deps proxy >/dev/null || return 1
  wait_service_healthy proxy 60
}

# Yangi proksi image'i .env qiymatlari bilan, tarmoqsiz alohida konteynerda: sozlama yasaladi va nginx -t
# (ishlab turgan proksiga tegilmaydi). Qiymatlar (staging paroli ham) buyruq qatorida emas — 600 faylda.
proxy_config_test() {
  local envfile rc=0
  envfile=$(mktemp "$STATE_DIR/proxy-env.XXXXXX")
  chmod 600 "$envfile"
  dc config --format json proxy | jq -r '.services.proxy.environment | to_entries[] | "\(.key)=\(.value)"' >"$envfile" || rc=1
  if ((rc == 0)); then
    docker run --rm --network none --env-file "$envfile" "$IMAGE_PREFIX/proxy:$PROXY_TAG" nginx -t -q || rc=1
  fi
  rm -f "$envfile"
  return "$rc"
}

# PostgreSQL/Redis/MinIO ning compose sozlamasi yoki image'i ishlab turganidan farq qilsa — ogohlantirish
infra_drift_warning() {
  local svc id want have image image_want image_have
  for svc in postgres redis minio; do
    id=$(service_containers "$svc" | head -n1)
    want=$(dc config --hash "$svc" 2>/dev/null | awk '{print $2}')
    have=$(docker inspect -f '{{index .Config.Labels "com.docker.compose.config-hash"}}' "$id" 2>/dev/null || true)
    image=$(docker inspect -f '{{.Config.Image}}' "$id" 2>/dev/null || true)
    image_want=$(docker image inspect -f '{{.Id}}' "$image" 2>/dev/null || true)
    image_have=$(docker inspect -f '{{.Image}}' "$id" 2>/dev/null || true)
    if [[ -n $want && -n $have && $want != "$have" ]] || [[ -n $image_want && $image_want != "$image_have" ]]; then
      warn "$svc sozlamasi yoki image'i oʻzgargan, lekin qayta yaratilmadi (sayt toʻxtamasin). Qoʻllash: deploy/update.sh --force --with-infra"
    fi
  done
}

# Eski image'larni tozalash: oxirgi KEEP_RELEASES ta muvaffaqiyatli versiya (va hozirgi/oldingi) qoladi — orqaga
# qaytarish uchun. Faqat deploy yaratgan teglar (12 belgili hash) oʻchiriladi: qoʻlda qoʻyilgan teg (latest…) tegilmaydi.
prune_images() {
  local keep=() svc tag n
  mapfile -t keep < <(awk '($2 == "deploy" || $2 == "rollback") && $NF == "ok" {print $3}' "$STATE_DIR/history.log" 2>/dev/null |
    tail -n "$KEEP_RELEASES")
  keep+=("$APP_VERSION" "$(short_sha "$PREV")")
  for svc in api web admin; do
    while read -r tag; do
      [[ $tag =~ ^[0-9a-f]{12}$ ]] || continue
      [[ " ${keep[*]} " == *" $tag "* ]] && continue
      docker image rm "$IMAGE_PREFIX/$svc:$tag" >/dev/null 2>&1 || true
    done < <(docker image ls "$IMAGE_PREFIX/$svc" --format '{{.Tag}}')
  done
  # Proksi va zaxira vositalari: eng yangi KEEP_RELEASES tasi va hozirgisi (ishlatilayotgani oʻchmaydi)
  for svc in proxy backup; do
    n=0
    while read -r tag; do
      [[ $tag =~ ^[0-9a-f]{12}$ ]] || continue
      [[ $tag == "$PROXY_TAG" || $tag == "$TOOLS_TAG" ]] && continue
      n=$((n + 1))
      ((n >= KEEP_RELEASES)) || continue
      docker image rm "$IMAGE_PREFIX/$svc:$tag" >/dev/null 2>&1 || true
    done < <(docker image ls "$IMAGE_PREFIX/$svc" --format '{{.Tag}}')
  done
  docker image prune -f >/dev/null 2>&1 || true
  docker builder prune -f --filter until=168h >/dev/null 2>&1 || true
}

main "$@"; exit $?
