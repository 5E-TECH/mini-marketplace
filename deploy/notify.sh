#!/usr/bin/env bash
# Telegram'ga xabar (.env dagi ALERT_TELEGRAM_BOT_TOKEN va ALERT_TELEGRAM_CHAT_ID). systemd taymerlari yiqilganda
# (nafis-alert@.service) va qoʻlda sinash uchun:
#
#   deploy/notify.sh "Sinov xabari"
set -euo pipefail

# shellcheck source=deploy/lib.sh
source "$(dirname -- "${BASH_SOURCE[0]}")/lib.sh"

[[ $# -gt 0 ]] || die "Xabar matni kerak: deploy/notify.sh \"matn\""
[[ -f $ENV_FILE ]] || die ".env topilmadi: $ENV_FILE"
notify "$*"
