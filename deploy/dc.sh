#!/usr/bin/env bash
# docker compose — server sozlamalari bilan (deploy/.env, versiya teglari). Misollar:
#
#   deploy/dc.sh ps                     konteynerlar va holati
#   deploy/dc.sh logs -f --tail 100 api API logi (web, admin, proxy, postgres…)
#   deploy/dc.sh restart web            bitta xizmatni qayta ishga tushirish (bir necha soniya uzilish)
#   deploy/dc.sh exec postgres psql -U nafis nafis
#
# Ilova xizmatlarini (api, web, admin) yangilash uchun `up` emas — deploy/update.sh (toʻxtovsiz almashtiradi).
set -euo pipefail

# shellcheck source=deploy/lib.sh
source "$(dirname -- "${BASH_SOURCE[0]}")/lib.sh"
case ${1:-} in
  "" | -h | --help)
    sed -n '2,9p' "$0" | sed 's/^# \{0,1\}//'
    exit 0
    ;;
esac
check_env_file
load_env
validate_env
export_compose_vars
dc "$@"
