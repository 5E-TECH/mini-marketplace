#!/usr/bin/env bash
# deploy/server-setup.sh ni bir martalik ubuntu:24.04 konteynerida sinash (dasturchi kompyuteri buzilmaydi):
#
#   deploy/smoke/server-setup-test.sh
#
# Tizimga taʼsir qiladigan buyruqlar (apt-get, systemctl, ufw, sshd, fail2ban-client, sysctl, swapon, docker…)
# soxta: chaqiruvi logga yoziladi. Haqiqatda ishlaydi: foydalanuvchi, SSH kalitlari, fayllar (sshd, fail2ban,
# unattended-upgrades, journald, disk ogohlantirishi). Tekshiriladi: kalitlar, qulflanib qolmaslik (kalitsiz parol
# oʻchmaydi; SSH boshqa portda — ufw da ochiladi; root ga yoʻl qolmasa — toʻxtaydi), qayta ishga tushirish xavfsizligi
# (ikkinchi marta hech narsa qayta yuklanmaydi), fail2ban ishonchli IP, Docker port manzili, disk ogohlantirishi.
# Repo konteynerga faqat oʻqish uchun ulanadi.
set -euo pipefail

REPO=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd -P)
KEYS=$(mktemp -d)
trap 'rm -rf "$KEYS"' EXIT
ssh-keygen -q -t ed25519 -N '' -C 'egasi@sinov' -f "$KEYS/owner" >/dev/null
ssh-keygen -q -t ed25519 -N '' -C 'dasturchi@sinov' -f "$KEYS/dev" >/dev/null
chmod 644 "$KEYS"/*.pub

docker run --rm --network none -v "$REPO:/repo:ro" -v "$KEYS:/keys:ro" ubuntu:24.04 bash -euo pipefail -c '
mkdir -p /stubs /etc/ssh/sshd_config.d /etc/fail2ban/jail.d
LOG=/tmp/calls.log
for cmd in apt-get ufw fail2ban-client timedatectl swapon fallocate mkswap sysctl curl; do
  printf "#!/bin/sh\necho \"%s \$*\" >>%s\n" "$cmd" "$LOG" >"/stubs/$cmd"
done
# systemctl: ssh.socket porti /tmp/socket-port faylidan (Ubuntu 24.04: port faqat socket da oʻzgartirilgan holat)
cat >/stubs/systemctl <<EOF
#!/bin/sh
echo "systemctl \$*" >>$LOG
if [ "\$*" = "show -p Listen ssh.socket" ] && [ -f /tmp/socket-port ]; then echo "Listen=[::]:\$(cat /tmp/socket-port) (Stream)"; fi
exit 0
EOF
# docker: allaqachon oʻrnatilgan deb hisoblanadi
printf "#!/bin/sh\necho \"docker \$*\" >>%s\necho \"Docker version 29 (soxta)\"\n" "$LOG" >/stubs/docker
# sshd: -t — sozlama toʻgʻri; -T — yakuniy qiymatlar (00-tarvuz.conf boʻlsa parol oʻchiq)
cat >/stubs/sshd <<EOF
#!/bin/sh
echo "sshd \$*" >>$LOG
case "\$1" in
  -t) exit 0 ;;
  -T) echo "port 22"; if [ -f /etc/ssh/sshd_config.d/00-tarvuz.conf ]; then echo "passwordauthentication no"; else echo "passwordauthentication yes"; fi ;;
esac
EOF
# ssh-keygen -l: kalit turi va base64 ichidagi tur nomi mosligini tekshiradi (openssh-client yoʻq)
cat >/stubs/ssh-keygen <<"EOF"
#!/bin/bash
if [[ $1 == -l ]]; then
  read -r type body _ <"$3"
  inner=$(base64 -d <<<"$body" 2>/dev/null | head -c 40 | tr -dc "a-z0-9-") || exit 1
  [[ $inner == *"$type"* ]] && exit 0 || exit 1
fi
# -t … -f FAYL: kalit yaratish (soxta)
args=("$@")
for ((i = 0; i < ${#args[@]}; i++)); do
  if [[ ${args[i]} == -f ]]; then
    echo "SOXTA-YOPIQ-KALIT" >"${args[i + 1]}"
    echo "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAISOXTA deploy-kalit" >"${args[i + 1]}.pub"
    exit 0
  fi
done
exit 1
EOF
# sudo -u USER [VAR=…] buyruq → root sifatida (sinov)
cat >/stubs/sudo <<"EOF"
#!/bin/bash
[[ $1 == -u ]] && shift 2
exec env "$@"
EOF
chmod +x /stubs/*
export PATH=/stubs:$PATH

echo "=== 1) kalitsiz: parol bilan kirish oʻchmasligi kerak"
bash /repo/deploy/server-setup.sh >/tmp/run0.log 2>&1
grep -q "parol bilan kirish OʻCHIRILMADI" /tmp/run0.log && echo "OK: kalitsiz — sshd tegilmadi"
test ! -f /etc/ssh/sshd_config.d/00-tarvuz.conf && echo "OK: 00-tarvuz.conf yozilmadi"

echo "=== 2) yaroqsiz kalit oʻtkazib yuboriladi, ikki yaroqli kalit qoʻshiladi"
: >$LOG
bash /repo/deploy/server-setup.sh --ssh-key "ssh-ed25519 AAAAbuzuq notogri" \
  --ssh-key-file /keys/owner.pub --ssh-key-file /keys/dev.pub --repo git@github.com:org/repo.git >/tmp/run1.log 2>&1 || { tail -n 25 /tmp/run1.log; exit 1; }
grep -q "Yaroqsiz SSH kalit" /tmp/run1.log && echo "OK: yaroqsiz kalit rad etildi"
echo "deploy kalitlari: $(wc -l </home/deploy/.ssh/authorized_keys), root kalitlari: $(wc -l </root/.ssh/authorized_keys)"
stat -c "%a %U %n" /home/deploy/.ssh /home/deploy/.ssh/authorized_keys /root/.ssh/authorized_keys
id deploy
grep -q "^PasswordAuthentication no" /etc/ssh/sshd_config.d/00-tarvuz.conf && echo "OK: SSH faqat kalit bilan"
grep -E "^(ufw|systemctl (reload|restart))" $LOG | sort | uniq -c
grep -q "SSH: *faqat kalit bilan" /tmp/run1.log && echo "OK: xulosa — SSH faqat kalit bilan"
ls /etc/docker/daemon.json /etc/fail2ban/jail.d/tarvuz.local /etc/apt/apt.conf.d/52tarvuz-unattended-upgrades \
  /etc/systemd/journald.conf.d/50-tarvuz.conf /etc/sysctl.d/99-tarvuz.conf /usr/local/sbin/nafis-disk-alert \
  /etc/systemd/system/nafis-disk-alert.timer /etc/default/nafis-disk-alert
stat -c "%a %U %n" /opt/tarvuz /var/backups/nafis
grep -q "Deploy keys" /tmp/run1.log && echo "OK: repo clone boʻlmadi — deploy kaliti va yoʻriqnoma chiqdi"

echo "=== 3) qayta ishga tushirish: hech narsa qayta yuklanmaydi, kalitlar takrorlanmaydi"
: >$LOG
bash /repo/deploy/server-setup.sh --ssh-key-file /keys/owner.pub --ssh-key-file /keys/dev.pub >/tmp/run2.log 2>&1
echo "deploy kalitlari: $(wc -l </home/deploy/.ssh/authorized_keys) (2 boʻlishi kerak)"
if grep -E "^systemctl restart (docker|fail2ban|systemd-journald)" $LOG; then echo "XATO: qayta ishga tushirildi"; else echo "OK: docker/fail2ban/journald qayta ishga tushirilmadi"; fi

echo "=== 4) SSH boshqa portda (ssh.socket 2222, hozirgi ulanish 2200) — hammasi ufw va fail2ban da; ishonchli IP"
: >$LOG
echo 2222 >/tmp/socket-port
SSH_CONNECTION="203.0.113.7 50000 198.51.100.2 2200" bash /repo/deploy/server-setup.sh --ssh-key-file /keys/owner.pub \
  --trusted-ip 203.0.113.7 --trusted-ip 192.0.2.0/24 >/tmp/run3.log 2>&1 || { tail -n 25 /tmp/run3.log; exit 1; }
grep -E "^ufw limit" $LOG | sort
for p in 22 2200 2222; do grep -q "^ufw limit $p/tcp" $LOG || echo "XATO: $p ochilmadi"; done
grep -E "^(port|ignoreip)" /etc/fail2ban/jail.d/tarvuz.local
grep -q "^ignoreip = 127.0.0.1/8 ::1 203.0.113.7 192.0.2.0/24\$" /etc/fail2ban/jail.d/tarvuz.local && echo "OK: ishonchli IP lar"
grep -q "MaxAuthTries" /etc/ssh/sshd_config.d/00-tarvuz.conf && echo "XATO: MaxAuthTries" || echo "OK: MaxAuthTries standart (6)"
grep -q "\"ip\": \"127.0.0.1\"" /etc/docker/daemon.json && echo "OK: daemon.json — manzilsiz port faqat 127.0.0.1"
rm -f /tmp/socket-port

echo "=== 5) --no-root-keys, root da kalit yoʻq, sudo foydalanuvchi yoʻq — toʻxtashi kerak (root ga yoʻl qolmaydi)"
mv /root/.ssh/authorized_keys /root/.ssh/authorized_keys.bak
rm -f /etc/ssh/sshd_config.d/00-tarvuz.conf
if bash /repo/deploy/server-setup.sh --ssh-key-file /keys/owner.pub --no-root-keys >/tmp/run4.log 2>&1; then
  echo "XATO: toʻxtamadi"
else
  grep -q "root da yaroqli SSH kalit yoʻq" /tmp/run4.log && echo "OK: toʻxtadi, sababi aytildi"
fi
test ! -f /etc/ssh/sshd_config.d/00-tarvuz.conf && echo "OK: parol bilan kirish oʻchirilmadi"
SUDO_USER=ubuntu bash /repo/deploy/server-setup.sh --ssh-key-file /keys/owner.pub --no-root-keys >/tmp/run5.log 2>&1 &&
  grep -q "faqat ubuntu orqali" /tmp/run5.log && echo "OK: sudo foydalanuvchi (AWS ubuntu) bor — ogohlantirish bilan davom etdi"
mv /root/.ssh/authorized_keys.bak /root/.ssh/authorized_keys

echo "=== 6) disk ogohlantirishi (Telegram soxta: .env yoʻq — faqat ekranga)"
NAFIS_DISK_THRESHOLD=1 /usr/local/sbin/nafis-disk-alert
test -f /var/lib/nafis/disk-alert.state && echo "OK: holat yozildi (6 soatda bir marta)"
NAFIS_DISK_THRESHOLD=100 /usr/local/sbin/nafis-disk-alert
test ! -f /var/lib/nafis/disk-alert.state && echo "OK: joy yetarli — holat oʻchirildi"
'
