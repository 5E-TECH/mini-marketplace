#!/usr/bin/env bash
# Oldingi versiyaga bir buyruq bilan qaytish (OPS-01 C3, OPS-02 TC5):
#
#   deploy/rollback.sh            oxirgi deploydan oldingi versiya
#   deploy/rollback.sh <commit>   aniq versiya (roʻyxat: deploy/status.sh)
#
# Oxirgi KEEP_RELEASES ta versiyaning image'lari serverda saqlanadi — qayta yigʻilmaydi, 1–2 daqiqa, sayt
# toʻxtamaydi. Baza oʻzgarmaydi: yangi versiyaning migratsiyalari qoladi (ular orqaga mos yoziladi). Eski kod
# yangi baza bilan ishlamasa — bazani deploydan oldingi zaxiradan tiklash: deploy/restore.sh (docs/deploy.md).
# Ikkinchi marta ishga tushirilsa — yana yangi versiyaga qaytadi.
set -euo pipefail

main() {
  # shellcheck source=deploy/lib.sh
  source "$(dirname -- "${BASH_SOURCE[0]}")/lib.sh"
  case ${1:-} in
    -h | --help)
      sed -n '2,11p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
  esac
  check_env_file
  load_env
  local target=${1:-}
  if [[ -z $target ]]; then
    target=$(state_get previous)
    [[ -n $target ]] || die "Oldingi versiya yozilmagan ($STATE_DIR/previous) — versiyani aniq bering: deploy/rollback.sh <commit>"
  fi
  log "Orqaga qaytarish: $(short_sha "$(state_get current)") → $(short_sha "$target")"
  exec "$DEPLOY_DIR/update.sh" --no-fetch --rollback "$target"
}

main "$@"; exit $?
