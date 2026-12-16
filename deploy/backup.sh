#!/usr/bin/env bash
# Zaxira nusxa (OPS-03): baza (pg_dump), rasmlar (MinIO hajmi) va .env — age bilan shifrlanadi, boshqa joyga
# (BACKUP_REMOTE, rclone) nusxalanadi va tekshiriladi, eskilari oʻchiriladi. Yiqilsa — Telegram'ga xabar.
#
#   deploy/backup.sh                      kunlik (systemd taymer, har kuni 03:15 — deploy/install-timers.sh)
#   deploy/backup.sh manual               qoʻlda
#   deploy/backup.sh predeploy --db-only  faqat baza (deploy/update.sh migratsiyadan oldin chaqiradi)
#
# Natija: $BACKUP_DIR/<tur>/<YYYY-MM-DD_HHMMSS>/{db.dump.age, media.tar.age, env.age, manifest.txt, SHA256SUMS}
# Saqlanadi: boshqa joyda BACKUP_KEEP (14) ta kunlik, serverda BACKUP_KEEP_LOCAL (3) ta (boshqa joy sozlanmagan
# boʻlsa serverda 14 ta). Shifr kaliti: BACKUP_AGE_RECIPIENT (ochiq kalit). Yopiq kalit serverda SAQLANMAYDI.
# Tiklash: deploy/restore.sh. Ish paytida sayt sekinlashmasligi uchun past ustuvorlik (nice/ionice) bilan ishlaydi.
set -Eeuo pipefail

# shellcheck source=deploy/lib.sh
source "$(dirname -- "${BASH_SOURCE[0]}")/lib.sh"

SET_RE='^[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{6}$'

main() {
  KIND=daily
  local db_only=0 arg
  for arg in "$@"; do
    case $arg in
      daily | manual | predeploy) KIND=$arg ;;
      --db-only) db_only=1 ;;
      -h | --help)
        sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
        exit 0
        ;;
      *) die "Nomaʼlum parametr: $arg" ;;
    esac
  done

  STEP="tayyorgarlik"
  SET_DIR=""
  LOCAL_DONE=0
  trap 'on_error $? $LINENO' ERR

  check_env_file
  load_env
  require_docker
  export_compose_vars
  [[ $BACKUP_DIR == /* ]] || fail "BACKUP_DIR toʻliq yoʻl boʻlishi kerak (hozir: $BACKUP_DIR)"

  local recipient remote rclone_conf keep keep_local
  recipient=$(env_get BACKUP_AGE_RECIPIENT)
  [[ $recipient =~ ^age1[a-z0-9]{50,}$ ]] || fail "BACKUP_AGE_RECIPIENT (age1…) .env da yoʻq yoki notoʻgʻri"
  remote=$(env_get BACKUP_REMOTE)
  rclone_conf=$(env_get BACKUP_RCLONE_CONFIG "$HOME/.config/rclone/rclone.conf")
  if [[ $KIND == predeploy ]]; then
    keep=$(env_get BACKUP_KEEP_PREDEPLOY 10)
  else
    keep=$(env_get BACKUP_KEEP 14)
  fi
  if [[ -n $remote ]]; then keep_local=$(env_get BACKUP_KEEP_LOCAL 3); else keep_local=$keep; fi

  acquire_lock backup 8 7200

  if ! docker image inspect "$IMAGE_PREFIX/backup:$TOOLS_TAG" >/dev/null 2>&1; then
    STEP="zaxira vositalari image'i"
    dc build backup >&2
  fi
  [[ -n $(service_containers postgres) ]] || fail "PostgreSQL ishlamayapti"

  local ts
  ts=$(date +%Y-%m-%d_%H%M%S)
  SET_DIR="$BACKUP_DIR/$KIND/$ts"
  (umask 077 && mkdir -p "$SET_DIR")
  chmod 700 "$BACKUP_DIR" "$BACKUP_DIR/$KIND" 2>/dev/null || true
  if ((db_only)); then log "Zaxira ($KIND, faqat baza): $SET_DIR"; else log "Zaxira ($KIND): $SET_DIR"; fi

  STEP="joy tekshiruvi"
  check_space "$db_only"

  # 1) Baza: pg_dump (custom format, siqilgan) → age. pg_dump yiqilsa pipefail tufayli butun qadam yiqiladi
  STEP="baza (pg_dump)"
  dc exec -T postgres nice -n 10 pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc -Z 6 --no-owner --no-privileges |
    tools_pipe age -r "$recipient" >"$SET_DIR/db.dump.age"
  (($(stat -c %s "$SET_DIR/db.dump.age") > 1024)) || fail "baza nusxasi juda kichik — pg_dump ishlamadi"
  local counts
  counts=$(dc exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc \
    "SELECT (SELECT count(*) FROM products) || ' ' || (SELECT count(*) FROM orders) || ' ' || (SELECT count(*) FROM media)" 2>/dev/null || echo "? ? ?")

  # 2) Rasmlar: MinIO hajmi butunlay (bucket siyosati va ichki sozlamasi bilan) — tar → age
  local media_objects="-"
  if ((!db_only)); then
    STEP="rasmlar (MinIO)"
    dc run --rm --no-deps -T backup bash -o pipefail -c '
      cd /volumes/minio
      { nice -n 19 tar --warning=no-file-changed -cf - . ; rc=$?; [ "$rc" -le 1 ] || exit "$rc"; } | nice -n 19 age -r "$1"
    ' _ "$recipient" >"$SET_DIR/media.tar.age"
    (($(stat -c %s "$SET_DIR/media.tar.age") > 1024)) || fail "rasmlar nusxasi juda kichik"
    media_objects=$(dc run --rm --no-deps -T backup sh -c 'find "/volumes/minio/$1" -name xl.meta 2>/dev/null | wc -l' _ "$S3_BUCKET" | tr -d '[:space:]')
  fi

  # 3) .env (AUTH_SECRET siz Telegram token va Meta CAPI token qayta kiritilishi kerak boʻladi) — shifrlangan
  STEP=".env nusxasi"
  tools_pipe age -r "$recipient" <"$ENV_FILE" >"$SET_DIR/env.age"

  STEP="manifest"
  read -r products orders media_rows <<<"$counts"
  {
    echo "created=$(date -Iseconds)"
    echo "kind=$KIND"
    echo "host=$(hostname)"
    echo "deploy_env=$DEPLOY_ENV"
    echo "site=$SITE_HOST"
    echo "app_version=$(short_sha "$(state_get current)")"
    echo "products=${products:-?}"
    echo "orders=${orders:-?}"
    echo "media_rows=${media_rows:-?}"
    echo "media_objects=$media_objects"
    echo "db_only=$db_only"
  } >"$SET_DIR/manifest.txt"
  (cd "$SET_DIR" && sha256sum -- *.age >SHA256SUMS)
  chmod 600 "$SET_DIR"/*
  LOCAL_DONE=1
  ok "Serverda tayyor: $(du -sh "$SET_DIR" | cut -f1) — mahsulot ${products:-?}, buyurtma ${orders:-?}, fayl $media_objects"

  # 4) Boshqa joyga nusxa va tekshiruv
  if [[ -n $remote ]]; then
    [[ -f $rclone_conf ]] || fail "rclone sozlamasi topilmadi: $rclone_conf (BACKUP_RCLONE_CONFIG)"
    STEP="boshqa joyga nusxa ($remote)"
    rclone_run "$rclone_conf" rclone copy --no-traverse "/backups/$KIND/$ts" "$remote/$KIND/$ts"
    STEP="boshqa joydagi nusxani tekshirish"
    rclone_run "$rclone_conf" rclone check --one-way "/backups/$KIND/$ts" "$remote/$KIND/$ts" 2>&1 | tail -n 2 >&2
    ok "Boshqa joyga nusxalandi: $remote/$KIND/$ts"
    STEP="boshqa joydagi eski nusxalarni oʻchirish"
    rclone_run "$rclone_conf" bash -c '
      mapfile -t sets < <(rclone lsf --dirs-only "$1/" | sed "s:/\$::" | grep -E "$3" | sort)
      for ((i = 0; i < ${#sets[@]} - $2; i++)); do rclone purge "$1/${sets[i]}" && echo "  oʻchirildi: ${sets[i]}"; done
    ' _ "$remote/$KIND" "$keep" "$SET_RE" >&2
  else
    warn "BACKUP_REMOTE sozlanmagan — zaxira faqat shu serverda (server yoʻqolsa ham yoʻqoladi)"
    [[ $KIND != daily ]] || notify "⚠️ Zaxira faqat serverda: BACKUP_REMOTE sozlanmagan (docs/deploy.md «Zaxira»)"
  fi

  STEP="serverdagi eski nusxalarni oʻchirish"
  prune_local "$BACKUP_DIR/$KIND" "$keep_local"

  state_set backup-last-ok "$ts $KIND"
  ok "Zaxira tugadi: $KIND/$ts"
}

fail() {
  STEP="$STEP: $*"
  die "$*"
}

on_error() {
  local rc=$1 line=$2
  trap - ERR
  if ((!LOCAL_DONE)) && [[ -n $SET_DIR && -d $SET_DIR ]]; then
    rm -rf -- "$SET_DIR"
  fi
  notify "❌ Zaxira olinmadi ($KIND): $STEP (kod $rc, qator $line). Tekshiring: journalctl -u nafis-backup"
  exit "$rc"
}

# die() ham ERR trap'ni chaqirmaydi — xabar uchun oʻzimiz
die() {
  printf '%s %sXATO:%s %s\n' "$(date '+%H:%M:%S')" "$C_RED" "$C_OFF" "$*" >&2
  on_error 1 "${BASH_LINENO[0]}"
}

rclone_run() {
  local conf=$1
  shift
  dc run --rm --no-deps -T --user "$(id -u):$(id -g)" -e HOME=/tmp -v "$conf:/config/rclone.conf:ro" backup "$@"
}

# Joy yetadimi (baza hajmi + rasmlar hajmi, 20% zaxira bilan). «Zaxira xotirasi toʻlsa → xabar» (OPS-03)
check_space() {
  local db_only=$1 db=0 media=0 avail need
  db=$(dc exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT pg_database_size(current_database())" | tr -d '[:space:]')
  ((db_only)) || media=$(dc run --rm --no-deps -T backup du -sb /volumes/minio | cut -f1)
  avail=$(df -PB1 "$BACKUP_DIR" | awk 'NR == 2 {print $4}')
  need=$(((db + media) * 12 / 10 + 50 * 1024 * 1024))
  if ((avail < need)); then
    fail "zaxira uchun joy yetmaydi: kerak ~$((need / 1048576)) MB, boʻsh $((avail / 1048576)) MB ($BACKUP_DIR)"
  fi
}

prune_local() {
  local dir=$1 keep=$2 sets=() i
  mapfile -t sets < <(find "$dir" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' | grep -E "$SET_RE" | sort)
  for ((i = 0; i < ${#sets[@]} - keep; i++)); do
    rm -rf -- "${dir:?}/${sets[i]}"
    log "Serverda oʻchirildi: $(basename "$dir")/${sets[i]}"
  done
}

main "$@"; exit $?
