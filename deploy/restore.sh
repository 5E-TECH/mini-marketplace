#!/usr/bin/env bash
# Zaxiradan tiklash (OPS-03 TC2). Bazadagi va fayl xotirasidagi HOZIRGI maʼlumot oʻchadi!
#
#   deploy/restore.sh latest -i ~/zaxira-kaliti.txt                 eng yangi kunlik nusxa (boshqa joydan)
#   deploy/restore.sh daily/2026-12-16_031500 -i KALIT              aniq nusxa (boshqa joydan yoki serverdan)
#   deploy/restore.sh /var/backups/nafis/predeploy/… -i KALIT --db-only   deploydan oldingi baza
#   deploy/restore.sh latest --list                                 nusxalar roʻyxati
#
# Parametrlar: -i/--identity FAYL — age yopiq kaliti (AGE-SECRET-KEY-…; ishdan keyin serverdan oʻchiring),
#   --db-only / --media-only, --env-out FAYL — nusxadagi .env ni shu faylga yozish (yangi server uchun),
#   --yes — tasdiq soʻramaslik.
# Tartib: nusxa olinadi va SHA256 tekshiriladi → sayt va API toʻxtatiladi → baza qayta yaratiladi va tiklanadi
# (obyektlar ilova roliga — POSTGRES_APP_USER — oʻtkaziladi) → MinIO hajmi tozalanib tiklanadi → migratsiya (joriy
# versiya kodi bilan) → API va sayt ishga tushadi → mahsulot/buyurtma soni manifest bilan solishtiriladi.
set -Eeuo pipefail

# shellcheck source=deploy/lib.sh
source "$(dirname -- "${BASH_SOURCE[0]}")/lib.sh"

SET_RE='[0-9]{4}-[0-9]{2}-[0-9]{2}_[0-9]{6}'

main() {
  local source="" identity="" db=1 media=1 yes=0 list=0 env_out=""
  while (($#)); do
    case $1 in
      -i | --identity) identity=${2:?}; shift ;;
      --db-only) media=0 ;;
      --media-only) db=0 ;;
      --env-out) env_out=${2:?}; shift ;;
      --yes) yes=1 ;;
      --list) list=1 ;;
      -h | --help)
        sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'
        exit 0
        ;;
      -*) die "Nomaʼlum parametr: $1" ;;
      *) source=$1 ;;
    esac
    shift
  done
  # --list nusxa nomisiz ham ishlaydi (deploy/restore.sh --list)
  [[ -n $source ]] || ((list)) || die "Qaysi nusxa? Masalan: deploy/restore.sh latest -i ~/zaxira-kaliti.txt"

  check_env_file
  load_env
  require_docker
  export_compose_vars
  REMOTE=$(env_get BACKUP_REMOTE)
  RCLONE_CONF=$(env_get BACKUP_RCLONE_CONFIG "$HOME/.config/rclone/rclone.conf")

  if ((list)); then
    list_sets
    exit 0
  fi
  [[ -n $identity && -f $identity ]] || die "Yopiq kalit fayli kerak: -i ~/zaxira-kaliti.txt (AGE-SECRET-KEY-…)"
  identity=$(realpath "$identity")

  acquire_lock deploy 9 600
  acquire_lock backup 8 3600
  docker image inspect "$IMAGE_PREFIX/backup:$TOOLS_TAG" >/dev/null 2>&1 || dc build backup >&2

  local dir
  dir=$(fetch_set "$source")
  log "Nusxa: $dir"
  sed 's/^/    /' "$dir/manifest.txt" >&2
  (cd "$dir" && sha256sum --quiet -c SHA256SUMS) || die "SHA256 mos emas — nusxa buzilgan"
  ((!db)) || [[ -f $dir/db.dump.age ]] || die "Nusxada baza yoʻq"
  if ((media)) && [[ ! -f $dir/media.tar.age ]]; then
    ((db)) || die "Nusxada rasmlar yoʻq"
    warn "Nusxada rasmlar yoʻq (faqat baza) — rasmlar tiklanmaydi"
    media=0
  fi

  # Kalit toʻgʻrimi — hech narsa oʻchirilishidan oldin
  tools_age_decrypt "$identity" <"$dir/env.age" >/dev/null || die "Kalit bu nusxaga mos emas (age -d yiqildi)"
  if [[ -n $env_out ]]; then
    (umask 077 && tools_age_decrypt "$identity" <"$dir/env.age" >"$env_out")
    ok ".env nusxasi yozildi: $env_out (chmod 600)"
  fi

  if ((!yes)); then
    printf '\n%s%s%s: %s%s maʼlumotlari OʻCHIRILIB, nusxadagisi yoziladi. Davom etish uchun «ha» deb yozing: ' \
      "$C_RED" "DIQQAT" "$C_OFF" "$( ((db)) && echo 'baza ')" "$( ((media)) && echo 'rasmlar ')" >&2
    local answer
    read -r answer
    [[ $answer == ha ]] || die "Bekor qilindi"
  fi
  local started=$SECONDS

  log "Sayt va API toʻxtatilmoqda…"
  dc stop api web >/dev/null 2>&1 || true
  dc up -d --no-recreate postgres redis minio >/dev/null
  wait_service_healthy postgres 120 || die "PostgreSQL ishlamayapti"

  if ((db)); then
    log "Baza tiklanmoqda…"
    dc exec -T postgres psql -U "$POSTGRES_USER" -d postgres -v ON_ERROR_STOP=1 -q \
      -c "DROP DATABASE IF EXISTS \"$POSTGRES_DB\" WITH (FORCE)" \
      -c "CREATE DATABASE \"$POSTGRES_DB\" OWNER \"$POSTGRES_USER\""
    tools_age_decrypt "$identity" <"$dir/db.dump.age" |
      dc exec -T postgres pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges --exit-on-error
    ensure_app_db_role || die "Ilovaning baza rolini sozlab boʻlmadi"
    ok "Baza tiklandi"
  fi

  if ((media)); then
    log "Rasmlar (MinIO) tiklanmoqda…"
    dc stop minio >/dev/null
    dc run --rm --no-deps -T -v "$identity:/run/age-key:ro" -v "$dir:/restore:ro" backup bash -o pipefail -c '
      find /volumes/minio -mindepth 1 -delete
      age -d -i /run/age-key /restore/media.tar.age | tar -C /volumes/minio --same-owner -xf -
    '
    dc up -d --no-deps minio >/dev/null
    wait_service_healthy minio 120 || die "MinIO ishga tushmadi"
    ok "Rasmlar tiklandi"
  fi

  if ((db)); then
    # Konteyner ishga tushganda migratsiya qilmaydi (compose: command) — nusxa eskiroq versiyadan boʻlsa, shu yerda
    log "Migratsiya (prisma migrate deploy, joriy versiya)…"
    dc run --rm --no-deps -T api npx prisma migrate deploy >&2 ||
      die "Migratsiya yiqildi — docs/deploy.md «Migratsiya yiqilsa». API va sayt toʻxtatilgan: deploy/dc.sh up -d api web"
  fi
  log "API va sayt ishga tushirilmoqda…"
  dc up -d --no-deps api >/dev/null
  wait_service_healthy api 300 || die "API ishga tushmadi: deploy/dc.sh logs api"
  dc up -d --no-deps web admin >/dev/null
  wait_service_healthy web 180 || die "Sayt ishga tushmadi: deploy/dc.sh logs web"

  compare_counts "$dir/manifest.txt"
  ok "Tiklash tugadi: $((SECONDS - started)) soniya (nusxani olish va tekshirishsiz)"
  history_add "restore $(basename "$dir") db=$db media=$media user=$(id -un)"
  # Boshqa joydan yuklangan nusxa diskda qolib ketmasin (rasmlar bilan GB lab boʻlishi mumkin)
  if [[ $dir == "$BACKUP_DIR/.restore/"* ]]; then
    rm -rf -- "$dir"
    ok "Yuklab olingan nusxa serverdan oʻchirildi (boshqa joyda turibdi)"
  fi
  warn "Yopiq kalitni serverdan oʻchiring: shred -u $identity"
}

tools_age_decrypt() {
  local key=$1
  docker run --rm -i --network none -v "$key:/run/age-key:ro" "$IMAGE_PREFIX/backup:$TOOLS_TAG" age -d -i /run/age-key
}

list_sets() {
  if [[ -n $REMOTE ]]; then
    log "Boshqa joyda ($REMOTE):"
    rclone_run "$RCLONE_CONF" bash -c 'for k in daily manual predeploy; do rclone lsf --dirs-only "$1/$k/" 2>/dev/null | sed "s:^:  $k/:; s:/\$::"; done' _ "$REMOTE"
  fi
  log "Serverda ($BACKUP_DIR):"
  find "$BACKUP_DIR" -mindepth 2 -maxdepth 2 -type d -regextype posix-extended -regex ".*/$SET_RE" -printf '  %P\n' 2>/dev/null | sort
}

# Nusxa papkasi (serverda). Boshqa joydagisi avval yuklab olinadi. Chiqish: papka yoʻli
fetch_set() {
  local src=$1 name
  if [[ -d $src ]]; then
    realpath "$src"
    return
  fi
  if [[ $src == latest ]]; then
    if [[ -n $REMOTE ]]; then
      name=$(rclone_run "$RCLONE_CONF" rclone lsf --dirs-only "$REMOTE/daily/" | sed 's:/$::' | grep -E "^$SET_RE$" | sort | tail -n 1)
      [[ -n $name ]] || die "Boshqa joyda kunlik nusxa topilmadi ($REMOTE/daily)"
      src=daily/$name
    else
      name=$(find "$BACKUP_DIR/daily" -mindepth 1 -maxdepth 1 -type d -printf '%f\n' 2>/dev/null | grep -E "^$SET_RE$" | sort | tail -n 1)
      [[ -n $name ]] || die "Serverda kunlik nusxa topilmadi ($BACKUP_DIR/daily)"
      src=daily/$name
    fi
  fi
  [[ $src =~ ^(daily|manual|predeploy)/$SET_RE$ ]] || die "Nusxa nomi notoʻgʻri: $src (masalan daily/2026-12-16_031500 yoki papka yoʻli)"
  if [[ -d $BACKUP_DIR/$src ]]; then
    printf '%s\n' "$BACKUP_DIR/$src"
    return
  fi
  [[ -n $REMOTE ]] || die "Serverda yoʻq va BACKUP_REMOTE sozlanmagan: $src"
  local target="$BACKUP_DIR/.restore/$src"
  mkdir -p "$target"
  chmod 700 "$BACKUP_DIR/.restore"
  log "Boshqa joydan yuklanmoqda: $REMOTE/$src"
  rclone_run "$RCLONE_CONF" rclone copy "$REMOTE/$src" "/backups/.restore/$src" >&2
  printf '%s\n' "$target"
}

compare_counts() {
  local manifest=$1 now expected_products expected_orders products orders
  expected_products=$(sed -n 's/^products=//p' "$manifest")
  expected_orders=$(sed -n 's/^orders=//p' "$manifest")
  now=$(dc exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc \
    "SELECT (SELECT count(*) FROM products) || ' ' || (SELECT count(*) FROM orders)")
  read -r products orders <<<"$now"
  if [[ $products == "$expected_products" && $orders == "$expected_orders" ]]; then
    ok "Soni nusxa bilan bir xil: mahsulot $products, buyurtma $orders"
  else
    warn "Soni farq qiladi: mahsulot $products (nusxada $expected_products), buyurtma $orders (nusxada $expected_orders)"
  fi
}

main "$@"; exit $?
