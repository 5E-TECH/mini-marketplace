#!/usr/bin/env bash
# Kunlik zaxira va SSL yangilash taymerlarini oʻrnatadi (systemd). Bir marta, root bilan (qayta ishga tushirsa
# ham xavfsiz). deploy/server-setup.sh repo clone qilingach buni oʻzi chaqiradi. Qoʻlda (deploy foydalanuvchisi sudo
# emas — root bilan, toʻliq yoʻl bilan):
#
#   ssh root@SERVER /opt/tarvuz/deploy/install-timers.sh                 (foydalanuvchi — repo papkasi egasi, deploy)
#   ssh ubuntu@SERVER sudo /opt/tarvuz/deploy/install-timers.sh          (AWS/Lightsail)
#   ssh root@SERVER /opt/tarvuz/deploy/install-timers.sh --user deploy
#
#   nafis-backup.timer  har kuni 03:15 (Toshkent) — deploy/backup.sh daily
#   nafis-certs.timer   kuniga 2 marta — deploy/certs.sh renew (30 kundan kam qolganda yangilanadi, keyin nginx reload)
#   nafis-alert@        biror vazifa umuman ishga tushmasa — Telegram
#   --auto-deploy       faqat staging: nafis-autodeploy.timer har 5 daqiqada DEPLOY_BRANCH ni tekshirib, yangi commitni
#                       chiqaradi (deploy/update.sh --auto). Productionda oʻrnatilmaydi — u faqat qoʻlda.
# Tekshirish: systemctl list-timers 'nafis-*'; loglar: journalctl -u nafis-backup -n 50
set -euo pipefail

DEPLOY_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
APP_DIR=$(dirname -- "$DEPLOY_DIR")
UNIT_DIR=${NAFIS_UNIT_DIR:-/etc/systemd/system}

die() {
  echo "XATO: $*" >&2
  exit 1
}

main() {
  local user="" auto_deploy=0
  while (($#)); do
    case $1 in
      --user) user=${2:?}; shift ;;
      --auto-deploy) auto_deploy=1 ;;
      -h | --help)
        sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
        exit 0
        ;;
      *) die "Nomaʼlum parametr: $1" ;;
    esac
    shift
  done
  [[ $EUID -eq 0 ]] || die "root bilan ishga tushiring: ssh root@SERVER $DEPLOY_DIR/install-timers.sh (AWS: ssh ubuntu@SERVER sudo …)"
  [[ -n $user ]] || user=$(stat -c '%U' "$APP_DIR")
  [[ $user != root ]] || die "Vazifalar root emas, deploy foydalanuvchisi bilan ishlashi kerak: --user deploy"
  id "$user" >/dev/null 2>&1 || die "Foydalanuvchi yoʻq: $user"
  grep -qw docker <<<"$(id -nG "$user")" || die "$user docker guruhida emas (deploy/server-setup.sh)"
  [[ -f $DEPLOY_DIR/.env ]] || echo "DIQQAT: $DEPLOY_DIR/.env hali yoʻq — vazifalar u yozilgach ishlaydi" >&2
  if ((auto_deploy)); then
    grep -qx 'DEPLOY_ENV=staging' "$DEPLOY_DIR/.env" 2>/dev/null ||
      die "--auto-deploy faqat staging uchun (deploy/.env da DEPLOY_ENV=staging). Production faqat qoʻlda yangilanadi"
  fi

  write_unit nafis-alert@.service <<UNIT
[Unit]
Description=Tarvuz market: %i yiqildi — Telegram xabari

[Service]
Type=oneshot
User=$user
WorkingDirectory=$APP_DIR
ExecStart=$DEPLOY_DIR/notify.sh "❌ systemd: %i yiqildi. Log: journalctl -u %i -n 100"
UNIT

  write_unit nafis-backup.service <<UNIT
[Unit]
Description=Tarvuz market: kunlik zaxira (deploy/backup.sh)
Wants=network-online.target
After=network-online.target docker.service
OnFailure=nafis-alert@%n.service

[Service]
Type=oneshot
User=$user
WorkingDirectory=$APP_DIR
ExecStart=$DEPLOY_DIR/backup.sh daily
Nice=10
IOSchedulingClass=idle
TimeoutStartSec=6h
UNIT

  write_unit nafis-backup.timer <<UNIT
[Unit]
Description=Tarvuz market: kunlik zaxira, 03:15 (Toshkent)

[Timer]
OnCalendar=*-*-* 03:15:00 Asia/Tashkent
RandomizedDelaySec=10m
Persistent=true

[Install]
WantedBy=timers.target
UNIT

  write_unit nafis-certs.service <<UNIT
[Unit]
Description=Tarvuz market: Let's Encrypt yangilash (deploy/certs.sh renew)
Wants=network-online.target
After=network-online.target docker.service
OnFailure=nafis-alert@%n.service

[Service]
Type=oneshot
User=$user
WorkingDirectory=$APP_DIR
ExecStart=$DEPLOY_DIR/certs.sh renew
TimeoutStartSec=30min
UNIT

  write_unit nafis-certs.timer <<UNIT
[Unit]
Description=Tarvuz market: Let's Encrypt yangilash, kuniga 2 marta

[Timer]
OnCalendar=*-*-* 04,16:40:00 Asia/Tashkent
RandomizedDelaySec=30m
Persistent=true

[Install]
WantedBy=timers.target
UNIT

  local timers=(nafis-backup.timer nafis-certs.timer)
  if ((auto_deploy)); then
    write_unit nafis-autodeploy.service <<UNIT
[Unit]
Description=Tarvuz market (staging): yangi commitni chiqarish (deploy/update.sh --auto)
Wants=network-online.target
After=network-online.target docker.service

[Service]
Type=oneshot
User=$user
WorkingDirectory=$APP_DIR
ExecStart=$DEPLOY_DIR/update.sh --auto
TimeoutStartSec=2h
UNIT

    write_unit nafis-autodeploy.timer <<UNIT
[Unit]
Description=Tarvuz market (staging): har 5 daqiqada yangi commit tekshiruvi

[Timer]
OnBootSec=5min
OnUnitInactiveSec=5min

[Install]
WantedBy=timers.target
UNIT
    timers+=(nafis-autodeploy.timer)
  fi

  if [[ $UNIT_DIR == /etc/systemd/system ]]; then
    systemctl daemon-reload
    systemctl enable --now "${timers[@]}"
    systemctl list-timers 'nafis-*' --no-pager
  else
    echo "Fayllar yozildi: $UNIT_DIR (systemctl chaqirilmadi)"
  fi
}

write_unit() {
  local file="$UNIT_DIR/$1"
  cat >"$file.tmp"
  chmod 0644 "$file.tmp"
  mv -f "$file.tmp" "$file"
  echo "  $file"
}

main "$@"; exit $?
