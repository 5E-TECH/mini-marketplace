#!/usr/bin/env bash
# Server holati bir qarashda: versiya, konteynerlar, sertifikat, zaxira, disk.
#
#   deploy/status.sh
set -euo pipefail

# shellcheck source=deploy/lib.sh
source "$(dirname -- "${BASH_SOURCE[0]}")/lib.sh"

main() {
  check_env_file
  load_env
  require_docker
  export_compose_vars

  printf '\n%sMuhit:%s %s — https://%s, https://%s, https://%s\n' "$C_BLUE" "$C_OFF" "$DEPLOY_ENV" "$SITE_HOST" "$ADMIN_HOST" "$API_HOST"
  printf '%sVersiya:%s %s (oldingi: %s)\n' "$C_BLUE" "$C_OFF" "$(short_sha "$(state_get current)")" "$(short_sha "$(state_get previous)")"
  if [[ -f $STATE_DIR/history.log ]]; then
    printf '%sOxirgi amallar:%s\n' "$C_BLUE" "$C_OFF"
    tail -n 5 "$STATE_DIR/history.log" | sed 's/^/  /'
  fi

  printf '\n%sKonteynerlar:%s\n' "$C_BLUE" "$C_OFF"
  dc ps --format 'table {{.Service}}\t{{.Status}}\t{{.Image}}'

  printf '\n%sSertifikat:%s\n' "$C_BLUE" "$C_OFF"
  dc exec -T proxy sh -c 'echo "  $(readlink /etc/nginx/tls)"; openssl x509 -noout -enddate -in /etc/nginx/tls/fullchain.pem | sed "s/^/  /"' 2>/dev/null ||
    echo "  proksi ishlamayapti"

  printf '\n%sZaxira:%s oxirgi muvaffaqiyatli — %s\n' "$C_BLUE" "$C_OFF" "$(state_get backup-last-ok || true)"
  find "$BACKUP_DIR" -mindepth 2 -maxdepth 2 -type d -newermt '-3 days' -printf '  %P\n' 2>/dev/null | sort | tail -n 5

  printf '\n%sDisk:%s\n' "$C_BLUE" "$C_OFF"
  df -h / "$BACKUP_DIR" 2>/dev/null | awk 'NR == 1 || !seen[$0]++' | sed 's/^/  /'
  echo
}

main "$@"; exit $?
