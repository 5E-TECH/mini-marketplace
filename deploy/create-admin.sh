#!/usr/bin/env bash
# Admin panelga kirish yaratish yoki parolini tiklash. Productionda seed ishlamaydi — birinchi Administrator
# shu skript bilan yaratiladi (parolni unutgan va Telegram ulanmagan admin uchun ham):
#
#   deploy/create-admin.sh <login> [--name "Toʻliq ism"] [--role admin|manager]
#
# Parol ikki marta soʻraladi (ekranda koʻrinmaydi, buyruqlar tarixiga va logga yozilmaydi); terminal boʻlmasa —
# stdin dan bitta qator. Login bor boʻlsa: paroli almashtiriladi, hisob faollashtiriladi va uning hamma seanslari
# yopiladi; ism va rol faqat --name/--role berilsa oʻzgaradi. Yangi login: rol sukut boʻyicha admin. Parol: kamida
# 10 belgi.
set -euo pipefail

# shellcheck source=deploy/lib.sh
source "$(dirname -- "${BASH_SOURCE[0]}")/lib.sh"

# API konteyneri ichida: parol hashʼi ilovaning oʻz funksiyasi bilan (Argon2id), yozuv — bitta tranzaksiyada
read -r -d '' JS <<'EOF' || true
import { readFileSync } from 'node:fs';
const { default: pg } = await import('pg');
const { hashPassword } = await import('/app/dist/common/password.js');
const password = readFileSync(0, 'utf8');
const { ADMIN_LOGIN: login, ADMIN_NAME: name, ADMIN_ROLE: role } = process.env;
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
try {
  const hash = await hashPassword(password);
  await client.query('BEGIN');
  const { rows } = await client.query(
    // Bor loginda ism va rol faqat --name/--role berilganda oʻzgaradi (parol tiklash menejerni Administrator qilmasin)
    `INSERT INTO admin_users (login, password_hash, full_name, role, updated_at)
     VALUES ($1, $2, COALESCE($3::text, 'Administrator'), COALESCE($4::text, 'ADMIN')::admin_role, now())
     ON CONFLICT (login) DO UPDATE SET password_hash = EXCLUDED.password_hash,
       full_name = COALESCE($3::text, admin_users.full_name), role = COALESCE($4::text::admin_role, admin_users.role),
       is_active = true, deleted_at = NULL, password_changed_at = now(), updated_at = now()
     RETURNING id, (xmax = 0) AS created, role`,
    [login, hash, name || null, role || null],
  );
  const { id, created, role: savedRole } = rows[0];
  let closed = 0;
  if (!created) closed = (await client.query('DELETE FROM admin_sessions WHERE admin_id = $1', [id])).rowCount;
  await client.query('COMMIT');
  console.log(created ? `Yaratildi: ${login} (${savedRole}), id ${id}` : `Yangilandi: ${login} (${savedRole}), id ${id}, yopilgan seanslar: ${closed}`);
} catch (error) {
  await client.query('ROLLBACK').catch(() => {});
  console.error(`Xato: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end();
}
EOF

main() {
  local login="" name="" role=""
  while (($#)); do
    case $1 in
      --name) name=${2:?}; shift ;;
      --role)
        case ${2:-} in
          admin) role=ADMIN ;;
          manager) role=MANAGER ;;
          *) die "--role admin yoki manager" ;;
        esac
        shift
        ;;
      -h | --help)
        sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'
        exit 0
        ;;
      -*) die "Nomaʼlum parametr: $1" ;;
      *) login=$1 ;;
    esac
    shift
  done
  login=${login,,}
  [[ $login =~ ^[a-z0-9][a-z0-9._-]{2,49}$ ]] || die "Login: 3–50 belgi, kichik lotin harflari, raqam, . _ - (masalan: admin)"

  check_env_file
  load_env
  require_docker
  local api
  api=$(service_containers api | head -n 1)
  [[ -n $api ]] || die "API ishlamayapti — avval deploy/update.sh"

  local password again
  if [[ -t 0 ]]; then
    read -r -s -p "Yangi parol ($login): " password
    echo >&2
    read -r -s -p "Parol (yana bir marta): " again
    echo >&2
    [[ $password == "$again" ]] || die "Parollar bir xil emas"
  else
    IFS= read -r password || true
  fi
  ((${#password} >= 10)) || die "Parol kamida 10 belgi boʻlishi kerak"

  printf '%s' "$password" |
    docker exec -i -e ADMIN_LOGIN="$login" -e ADMIN_NAME="$name" -e ADMIN_ROLE="$role" -w /app "$api" \
      node --input-type=module -e "$JS"
  log "Kirish: https://$ADMIN_HOST (login: $login)"
}

main "$@"; exit $?
