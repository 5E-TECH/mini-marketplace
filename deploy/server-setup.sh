#!/usr/bin/env bash
# Yangi Ubuntu 24.04 serverni tayyorlash — bir marta, root bilan (qayta ishga tushirsa ham xavfsiz):
# Docker (rasmiy repo), deploy foydalanuvchisi (docker guruhida, SSH kalit bilan), SSH faqat kalit bilan,
# ufw (faqat SSH/80/443, SSH urinishlari cheklangan), fail2ban, avtomatik xavfsizlik yangilanishlari,
# swap (RAM < 4 GB boʻlsa), Toshkent vaqti, disk 90% toʻlsa Telegram ogohlantirishi.
#
#   sudo bash server-setup.sh --ssh-key "ssh-ed25519 AAAA… egasi@noutbuk"
#   sudo bash server-setup.sh --ssh-key-file owner.pub --ssh-key-file dev.pub --repo git@github.com:ORG/REPO.git
#   sudo bash server-setup.sh --copy-keys-from ubuntu        (AWS/Lightsail: ubuntu foydalanuvchisidagi kalitlar)
#
# Parametrlar:
#   --ssh-key "KALIT"       ochiq SSH kalit (bir necha marta berish mumkin)
#   --ssh-key-file FAYL     ochiq kalit fayli (.pub)
#   --copy-keys-from USER   shu foydalanuvchining authorized_keys dagi kalitlari (root, ubuntu…)
#   --user NOM              deploy foydalanuvchisi (standart: deploy)
#   --app-dir YOʻL          loyiha papkasi (standart: /opt/tarvuz)
#   --backup-dir YOʻL       zaxira papkasi (standart: /var/backups/nafis)
#   --repo URL              git repo — server uchun deploy kaliti yaratiladi va repo clone qilinadi
#   --swap-size HAJM        swap hajmi, faqat RAM < 4 GB boʻlsa (standart: 2G)
#   --auto-reboot           yadro yangilangach soat 04:30 da avtomatik qayta yoqish (standart: yoʻq)
#   --no-root-keys          kalitlarni root ga qoʻshmaslik (standart: qoʻshiladi — root faqat kalit bilan kiradi)
#   --trusted-ip IP         fail2ban bu IP (yoki tarmoq, 1.2.3.0/24) ni hech qachon bloklamaydi — ofis/uy IPʼsi
#   --keep-password-login   SSH parol bilan kirishni oʻchirmaslik (tavsiya etilmaydi)
#
# Qulflanib qolmaslik: deploy foydalanuvchisida yaroqli kalit boʻlmasa, parol bilan kirish OʻCHIRILMAYDI; SSH qaysi
# portda tinglayotgan boʻlsa (sshd, ssh.socket, hozirgi ulanish) — hammasi ufw da ochiladi; root ga kirish yoʻli
# qolmasa (--no-root-keys, root da kalit yoʻq, sudo foydalanuvchi yoʻq) — skript toʻxtaydi.
# Diqqat: Docker ochgan portlar ufw dan oʻtib ketadi — shuning uchun compose da faqat proxy (80/443) port ochadi,
# Docker esa port manzili yozilmagan boʻlsa uni faqat 127.0.0.1 da ochadi (daemon.json "ip").
set -euo pipefail

DEPLOY_USER=deploy
APP_DIR=/opt/tarvuz
BACKUP_DIR=/var/backups/nafis
REPO=""
SWAP_SIZE=2G
AUTO_REBOOT=false
ROOT_KEYS=1
KEEP_PASSWORD=0
KEYS=()
COPY_FROM=()
TRUSTED_IPS=()

if [[ -t 1 ]]; then B=$'\e[1;34m' G=$'\e[1;32m' Y=$'\e[1;33m' R=$'\e[1;31m' O=$'\e[0m'; else B='' G='' Y='' R='' O=''; fi
step() { printf '\n%s==> %s%s\n' "$B" "$*" "$O"; }
ok() { printf '%s ✓ %s%s\n' "$G" "$*" "$O"; }
warn() { printf '%sDIQQAT:%s %s\n' "$Y" "$O" "$*" >&2; }
die() {
  printf '%sXATO:%s %s\n' "$R" "$O" "$*" >&2
  exit 1
}

usage() {
  sed -n '2,29p' "$0" | sed 's/^# \{0,1\}//'
  exit "${1:-0}"
}

parse_args() {
  while (($#)); do
    case $1 in
      --ssh-key) KEYS+=("${2:?}"); shift ;;
      --ssh-key-file)
        [[ -f ${2:?} ]] || die "Fayl yoʻq: $2"
        while IFS= read -r line; do [[ -z $line || $line == \#* ]] || KEYS+=("$line"); done <"$2"
        shift
        ;;
      --copy-keys-from) COPY_FROM+=("${2:?}"); shift ;;
      --user) DEPLOY_USER=${2:?}; shift ;;
      --app-dir) APP_DIR=${2:?}; shift ;;
      --backup-dir) BACKUP_DIR=${2:?}; shift ;;
      --repo) REPO=${2:?}; shift ;;
      --swap-size) SWAP_SIZE=${2:?}; shift ;;
      --auto-reboot) AUTO_REBOOT=true ;;
      --no-root-keys) ROOT_KEYS=0 ;;
      --trusted-ip)
        [[ ${2:?} =~ ^[0-9a-fA-F:.]+(/[0-9]{1,3})?$ ]] || die "IP notoʻgʻri: $2"
        TRUSTED_IPS+=("$2")
        shift
        ;;
      --keep-password-login) KEEP_PASSWORD=1 ;;
      -h | --help) usage ;;
      *) die "Nomaʼlum parametr: $1 (--help)" ;;
    esac
    shift
  done
  [[ $DEPLOY_USER =~ ^[a-z_][a-z0-9_-]{0,31}$ ]] || die "Foydalanuvchi nomi notoʻgʻri: $DEPLOY_USER"
  [[ $APP_DIR == /* && $BACKUP_DIR == /* ]] || die "--app-dir va --backup-dir toʻliq yoʻl boʻlishi kerak"
}

# authorized_keys qatoridan faqat kalitning oʻzi (command=, from= kabi cheklovlarsiz)
extract_key() {
  grep -oE '(sk-)?(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521))(@openssh\.com)? AAAA[0-9A-Za-z+/]+=*( [^ ].*)?$' <<<"$1" || true
}

valid_key() {
  local tmp rc
  tmp=$(mktemp)
  printf '%s\n' "$1" >"$tmp"
  ssh-keygen -l -f "$tmp" >/dev/null 2>&1 && rc=0 || rc=1
  rm -f "$tmp"
  return "$rc"
}

# Faylga kalit qoʻshadi (takrorlanmaydi). Kalit turi va asosiy qismi bir xil boʻlsa — bor deb hisoblanadi
add_key() {
  local file=$1 key=$2 body
  body=$(awk '{print $1" "$2}' <<<"$key")
  if ! grep -qF -- "$body" "$file" 2>/dev/null; then
    printf '%s\n' "$key" >>"$file"
    return 0
  fi
  return 1
}

key_count() {
  local file=$1 n=0 line key
  [[ -f $file ]] || {
    echo 0
    return
  }
  while IFS= read -r line; do
    key=$(extract_key "$line")
    [[ -n $key ]] && valid_key "$key" && n=$((n + 1))
  done <"$file"
  echo "$n"
}

# SSH tinglayotgan hamma portlar (har biri alohida qatorda): sshd sozlamasi, ssh.socket (Ubuntu 24.04 da port
# provayder tomonidan faqat socket'da oʻzgartirilgan boʻlishi mumkin — sshd -T unda 22 deydi), ishlab turgan sshd
# va hozirgi SSH ulanishining server porti. Hech biri topilmasa — 22.
ssh_ports() {
  {
    sshd -T 2>/dev/null | awk '$1 == "port" {print $2}'
    systemctl show -p Listen ssh.socket 2>/dev/null | grep -oE ':[0-9]+ ' | tr -d ': '
    ss -Htlnp 2>/dev/null | awk '/"sshd"/ {n = split($4, a, ":"); print a[n]}'
    [[ -z ${SSH_CONNECTION:-} ]] || awk '{print $4}' <<<"$SSH_CONNECTION"
  } | grep -E '^[0-9]+$' | sort -un | grep . || echo 22
}

write_if_changed() { # fayl, tarkib stdin dan. Oʻzgargan boʻlsa 0 qaytaradi
  local file=$1 tmp
  tmp=$(mktemp)
  cat >"$tmp"
  if [[ -f $file ]] && cmp -s "$tmp" "$file"; then
    rm -f "$tmp"
    return 1
  fi
  install -m "${2:-0644}" "$tmp" "$file"
  rm -f "$tmp"
  return 0
}

setup_packages() {
  step "Paketlar yangilanmoqda"
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -q
  apt-get -y -q -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold upgrade
  apt-get install -y -q --no-install-recommends ca-certificates curl gnupg git ufw fail2ban python3-systemd \
    unattended-upgrades openssh-server jq tzdata
  ok "Asosiy paketlar"
}

setup_timezone() {
  step "Vaqt mintaqasi: Asia/Tashkent"
  if command -v timedatectl >/dev/null && timedatectl set-timezone Asia/Tashkent 2>/dev/null; then
    :
  else
    ln -sfn /usr/share/zoneinfo/Asia/Tashkent /etc/localtime
    echo Asia/Tashkent >/etc/timezone
  fi
  ok "$(date)"
}

setup_docker() {
  step "Docker Engine va compose plagini (rasmiy Docker repo)"
  if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
    # shellcheck source=/dev/null
    . /etc/os-release
    install -m 0755 -d /etc/apt/keyrings
    curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
    chmod a+r /etc/apt/keyrings/docker.asc
    cat >/etc/apt/sources.list.d/docker.sources <<EOF
Types: deb
URIs: https://download.docker.com/linux/ubuntu
Suites: ${UBUNTU_CODENAME:-$VERSION_CODENAME}
Components: stable
Signed-By: /etc/apt/keyrings/docker.asc
EOF
    apt-get update -q
    apt-get install -y -q docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  fi
  # Hamma konteyner logi aylanadi (disk toʻlmasin); live-restore — Docker yangilanganda konteynerlar toʻxtamaydi;
  # ip — manzilsiz yozilgan port (masalan, sinash uchun qoʻshilgan "5432:5432") faqat 127.0.0.1 da ochiladi, ufw dan
  # oʻtib internetga chiqmaydi. Proksi 0.0.0.0 ni oʻzi aniq yozadi.
  install -d -m 0755 /etc/docker
  if write_if_changed /etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "10m", "max-file": "5" },
  "live-restore": true,
  "ip": "127.0.0.1"
}
EOF
  then
    systemctl restart docker || warn "docker qayta ishga tushmadi"
  fi
  systemctl enable --now docker containerd >/dev/null 2>&1 || warn "docker xizmatini yoqib boʻlmadi"
  ok "$(docker --version 2>/dev/null || echo docker), $(docker compose version 2>/dev/null || echo 'compose ?')"
}

setup_user() {
  step "Foydalanuvchi: $DEPLOY_USER"
  if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
    useradd --create-home --shell /bin/bash "$DEPLOY_USER"
    ok "Yaratildi (parolsiz — faqat SSH kalit bilan kiradi)"
  fi
  getent group docker >/dev/null || groupadd docker
  usermod -aG docker "$DEPLOY_USER"

  local home ssh_dir file key added=0 src line
  home=$(getent passwd "$DEPLOY_USER" | cut -d: -f6)
  ssh_dir=$home/.ssh
  file=$ssh_dir/authorized_keys
  install -d -m 0700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$ssh_dir"
  touch "$file"

  for src in "${COPY_FROM[@]}"; do
    local src_home
    src_home=$(getent passwd "$src" | cut -d: -f6) || die "Foydalanuvchi yoʻq: $src"
    [[ -f $src_home/.ssh/authorized_keys ]] || {
      warn "$src_home/.ssh/authorized_keys yoʻq"
      continue
    }
    while IFS= read -r line; do
      key=$(extract_key "$line")
      [[ -n $key ]] && KEYS+=("$key")
    done <"$src_home/.ssh/authorized_keys"
  done

  for key in "${KEYS[@]}"; do
    key=$(extract_key "$key")
    if [[ -z $key ]] || ! valid_key "$key"; then
      warn "Yaroqsiz SSH kalit oʻtkazib yuborildi: ${key:0:40}…"
      continue
    fi
    if add_key "$file" "$key"; then added=$((added + 1)); fi
    if ((ROOT_KEYS)); then
      install -d -m 0700 /root/.ssh
      touch /root/.ssh/authorized_keys
      chmod 0600 /root/.ssh/authorized_keys
      add_key /root/.ssh/authorized_keys "$key" || true
    fi
  done
  chown "$DEPLOY_USER:$DEPLOY_USER" "$file"
  chmod 0600 "$file"
  DEPLOY_KEYS=$(key_count "$file")
  ok "$file: $DEPLOY_KEYS ta kalit (yangi: $added)"
}

setup_sshd() {
  step "SSH: faqat kalit bilan"
  local conf=/etc/ssh/sshd_config.d/00-tarvuz.conf
  if ((KEEP_PASSWORD)); then
    warn "--keep-password-login: parol bilan kirish oʻchirilmadi"
    return
  fi
  if ((DEPLOY_KEYS == 0)); then
    warn "$DEPLOY_USER da birorta SSH kalit yoʻq — parol bilan kirish OʻCHIRILMADI (qulflanib qolmaslik uchun)."
    warn "Kalit qoʻshib qayta ishga tushiring: sudo bash $0 --ssh-key \"ssh-ed25519 AAAA…\""
    SSH_HARDENED=0
    return
  fi
  # deploy sudo emas: root ga kirish yoʻli qolishi kerak (root kaliti yoki sudo foydalanuvchi, masalan AWS da ubuntu)
  if (($(key_count /root/.ssh/authorized_keys) == 0)); then
    if [[ -n ${SUDO_USER:-} && $SUDO_USER != root && $SUDO_USER != "$DEPLOY_USER" ]]; then
      warn "root da SSH kalit yoʻq — root ishlari faqat $SUDO_USER orqali (ssh $SUDO_USER@… sudo …)"
    else
      die "root da yaroqli SSH kalit yoʻq (--no-root-keys?) — parol oʻchgach root ga SSH orqali kirib boʻlmaydi ($DEPLOY_USER sudo emas). --no-root-keys siz yoki --ssh-key bilan qayta ishga tushiring"
    fi
  fi
  # 00- — Ubuntu sshd_config.d dagi birinchi qiymatni oladi (50-cloud-init.conf dagi «PasswordAuthentication yes» dan ustun)
  write_if_changed "$conf" <<'EOF' || true
# deploy/server-setup.sh — SSH faqat kalit bilan (OPS-01 TC5)
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
PubkeyAuthentication yes
PermitEmptyPasswords no
LoginGraceTime 30
X11Forwarding no
ClientAliveInterval 300
ClientAliveCountMax 2
EOF
  if ! sshd -t; then
    rm -f "$conf"
    die "sshd sozlamasida xato — oʻzgarish qaytarildi"
  fi
  grep -qi '^passwordauthentication no' <<<"$(sshd -T -C "user=$DEPLOY_USER,host=localhost,addr=127.0.0.1" 2>/dev/null)" ||
    warn "sshd -T: PasswordAuthentication hali «no» emas — /etc/ssh/sshd_config ni tekshiring"
  systemctl reload ssh 2>/dev/null || systemctl restart ssh 2>/dev/null || warn "ssh xizmatini qayta yuklab boʻlmadi"
  SSH_HARDENED=1
  ok "Parol bilan kirish oʻchirildi. YANGI terminalda tekshiring: ssh $DEPLOY_USER@<server-IP> (bu oynani yopmang)"
}

setup_firewall() {
  step "Firewall (ufw): faqat SSH, 80, 443"
  local ports=() port
  mapfile -t ports < <(ssh_ports)
  ufw default deny incoming >/dev/null
  ufw default allow outgoing >/dev/null
  for port in "${ports[@]}"; do
    ufw limit "$port/tcp" comment 'SSH (rate limited)' >/dev/null
  done
  ufw allow 80/tcp comment 'HTTP (ACME, redirect to HTTPS)' >/dev/null
  ufw allow 443/tcp comment 'HTTPS' >/dev/null
  ufw --force enable >/dev/null
  ok "ufw yoqildi (SSH porti: ${ports[*]})"
  ufw status verbose | sed 's/^/    /' || true
}

setup_fail2ban() {
  step "fail2ban (SSH)"
  local ports changed=0
  ports=$(ssh_ports | paste -sd, -)
  write_if_changed /etc/fail2ban/jail.d/tarvuz.local <<EOF && changed=1
# deploy/server-setup.sh. ignoreip — --trusted-ip (egasi yoki dasturchi IPʼsi hech qachon bloklanmaydi)
[DEFAULT]
backend = systemd
bantime = 1h
bantime.increment = true
findtime = 10m
maxretry = 5
ignoreip = 127.0.0.1/8 ::1${TRUSTED_IPS[*]:+ ${TRUSTED_IPS[*]}}

[sshd]
enabled = true
port = $ports
EOF
  fail2ban-client -t >/dev/null || die "fail2ban sozlamasida xato: /etc/fail2ban/jail.d/tarvuz.local"
  systemctl enable fail2ban >/dev/null 2>&1 || true
  if ((changed)); then systemctl restart fail2ban || warn "fail2ban qayta ishga tushmadi"; else systemctl start fail2ban || true; fi
  ok "fail2ban: 10 daqiqada 5 ta xato urinish → 1 soat blok (takrorlansa uzayadi)"
}

setup_upgrades() {
  step "Avtomatik xavfsizlik yangilanishlari"
  write_if_changed /etc/apt/apt.conf.d/20auto-upgrades <<'EOF' || true
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF
  write_if_changed /etc/apt/apt.conf.d/52tarvuz-unattended-upgrades <<EOF || true
// deploy/server-setup.sh
Unattended-Upgrade::Remove-Unused-Kernel-Packages "true";
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "$AUTO_REBOOT";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
EOF
  systemctl enable --now unattended-upgrades >/dev/null 2>&1 || true
  ok "unattended-upgrades yoqildi (avtomatik qayta yoqish: $AUTO_REBOOT)"

  install -d -m 0755 /etc/systemd/journald.conf.d
  if write_if_changed /etc/systemd/journald.conf.d/50-tarvuz.conf <<'EOF'; then
[Journal]
SystemMaxUse=500M
EOF
    systemctl restart systemd-journald || true
  fi
}

setup_swap() {
  step "Swap"
  local mem_kb
  mem_kb=$(awk '/^MemTotal:/ {print $2}' /proc/meminfo)
  if ((mem_kb >= 4 * 1024 * 1024)); then
    ok "RAM $((mem_kb / 1024)) MB — swap shart emas"
  elif [[ -n $(swapon --show --noheadings 2>/dev/null) ]]; then
    ok "Swap bor: $(swapon --show --noheadings | awk '{print $1" "$3}' | tr '\n' ' ')"
  else
    if [[ ! -f /swapfile ]]; then
      fallocate -l "$SWAP_SIZE" /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count="$(numfmt --from=iec "$SWAP_SIZE" | awk '{print int($1 / 1048576)}')"
      chmod 0600 /swapfile
      mkswap /swapfile >/dev/null
    fi
    swapon /swapfile
    grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
    ok "Swap yaratildi: $SWAP_SIZE (RAM $((mem_kb / 1024)) MB)"
  fi
  write_if_changed /etc/sysctl.d/99-tarvuz.conf <<'EOF' || true
# deploy/server-setup.sh — swap faqat zarur boʻlganda
vm.swappiness = 10
EOF
  sysctl -q -p /etc/sysctl.d/99-tarvuz.conf 2>/dev/null || true
}

setup_disk_alert() {
  step "Disk ≥ 90% ogohlantirishi (Telegram, har 30 daqiqada tekshiradi)"
  install -d -m 0755 /etc/default /var/lib/nafis
  write_if_changed /etc/default/nafis-disk-alert <<EOF || true
# deploy/server-setup.sh. Telegram: $APP_DIR/deploy/.env dagi ALERT_TELEGRAM_BOT_TOKEN va ALERT_TELEGRAM_CHAT_ID
APP_ENV_FILE=$APP_DIR/deploy/.env
THRESHOLD=90
PATHS="/ /var/lib/docker $BACKUP_DIR"
EOF
  write_if_changed /usr/local/sbin/nafis-disk-alert 0755 <<'EOF' || true
#!/usr/bin/env bash
# Disk toʻlishi haqida Telegram ogohlantirishi (deploy/server-setup.sh oʻrnatgan). Chegaradan oshsa — xabar
# (6 soatda koʻpi bilan bir marta), tushsa — «joy yetarli» xabari.
set -euo pipefail
APP_ENV_FILE=/opt/tarvuz/deploy/.env THRESHOLD=90 PATHS="/"
# shellcheck source=/dev/null
[[ -f /etc/default/nafis-disk-alert ]] && . /etc/default/nafis-disk-alert
# Sinash uchun: NAFIS_DISK_THRESHOLD=1
THRESHOLD=${NAFIS_DISK_THRESHOLD:-$THRESHOLD}
STATE=/var/lib/nafis/disk-alert.state

env_get() { # .env bajarilmaydi — faqat oʻqiladi
  local line
  line=$(grep -E "^[[:space:]]*$1=" "$APP_ENV_FILE" 2>/dev/null | tail -n 1) || true
  line=${line#*=}
  line=${line%$'\r'}
  line=${line#[\"\']}
  line=${line%[\"\']}
  printf '%s' "${line:-${2-}}"
}

send() {
  local token chat api
  token=$(env_get ALERT_TELEGRAM_BOT_TOKEN)
  chat=$(env_get ALERT_TELEGRAM_CHAT_ID)
  api=$(env_get ALERT_TELEGRAM_API_URL https://api.telegram.org)
  echo "$1"
  [[ -n $token && -n $chat ]] || return 0
  curl -fsS -m 20 -o /dev/null -K - --data-urlencode "chat_id=$chat" --data-urlencode "text=[$(hostname)] $1" \
    <<<"url = \"$api/bot$token/sendMessage\"" || echo "Telegram'ga yuborib boʻlmadi" >&2
}

declare -A seen=()
over=()
for path in $PATHS; do
  [[ -e $path ]] || continue
  read -r use mount < <(df -P "$path" | awk 'NR == 2 {gsub("%", "", $5); print $5, $6}')
  [[ -n ${seen[$mount]:-} ]] && continue
  seen[$mount]=1
  ((use >= THRESHOLD)) && over+=("$mount — $use%")
done

if ((${#over[@]})); then
  if [[ ! -f $STATE ]] || [[ -n $(find "$STATE" -mmin +360 2>/dev/null) ]]; then
    send "⚠️ Disk toʻlmoqda (≥ $THRESHOLD%): ${over[*]}. Tozalash: docker image prune -a (eski versiyalar), eski zaxiralar ($PATHS)"
    touch "$STATE"
  fi
elif [[ -f $STATE ]]; then
  send "✅ Disk joyi yana yetarli (< $THRESHOLD%)"
  rm -f "$STATE"
fi
EOF
  write_if_changed /etc/systemd/system/nafis-disk-alert.service <<'EOF' || true
[Unit]
Description=Tarvuz market: disk toʻlishini tekshirish

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/nafis-disk-alert
EOF
  write_if_changed /etc/systemd/system/nafis-disk-alert.timer <<'EOF' || true
[Unit]
Description=Tarvuz market: disk toʻlishini tekshirish (har 30 daqiqada)

[Timer]
OnBootSec=5min
OnUnitActiveSec=30min

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable --now nafis-disk-alert.timer >/dev/null 2>&1 || warn "nafis-disk-alert.timer yoqilmadi"
  ok "/usr/local/sbin/nafis-disk-alert (sinash: sudo NAFIS_DISK_THRESHOLD=1 /usr/local/sbin/nafis-disk-alert)"
}

setup_dirs_and_repo() {
  step "Papkalar: $APP_DIR, $BACKUP_DIR"
  install -d -m 0755 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$APP_DIR"
  install -d -m 0700 -o "$DEPLOY_USER" -g "$DEPLOY_USER" "$BACKUP_DIR"
  ok "Tayyor"
  [[ -n $REPO ]] || return 0

  step "Repo: $REPO"
  local home key
  home=$(getent passwd "$DEPLOY_USER" | cut -d: -f6)
  key=$home/.ssh/id_ed25519
  if [[ ! -f $key ]]; then
    sudo -u "$DEPLOY_USER" ssh-keygen -q -t ed25519 -N "" -C "$DEPLOY_USER@$(hostname)-deploy" -f "$key"
  fi
  # GitHub kalitlari (rasmiy roʻyxat: api.github.com/meta) — birinchi ulanishda soʻramasin
  if ! sudo -u "$DEPLOY_USER" ssh-keygen -F github.com >/dev/null 2>&1; then
    curl -fsS -m 20 https://api.github.com/meta | jq -r '.ssh_keys[] | "github.com " + .' |
      sudo -u "$DEPLOY_USER" tee -a "$home/.ssh/known_hosts" >/dev/null || warn "GitHub kalitlarini olib boʻlmadi"
  fi
  if [[ -d $APP_DIR/.git ]]; then
    ok "Repo allaqachon bor: $APP_DIR"
  elif sudo -u "$DEPLOY_USER" GIT_SSH_COMMAND='ssh -o BatchMode=yes' git clone -q "$REPO" "$APP_DIR" 2>/dev/null; then
    ok "Clone qilindi: $APP_DIR"
  else
    warn "Repo clone boʻlmadi. GitHub → repo → Settings → Deploy keys → Add deploy key (faqat oʻqish) ga quyidagini qoʻshing:"
    cat "$key.pub"
    warn "Keyin shu skriptni qayta ishga tushiring (yoki: sudo -u $DEPLOY_USER git clone $REPO $APP_DIR)"
  fi
}

summary() {
  step "Tayyor"
  cat <<EOF
  Foydalanuvchi:  $DEPLOY_USER (docker guruhida), kalitlar: $DEPLOY_KEYS
  SSH:            $( ((SSH_HARDENED)) && echo "faqat kalit bilan" || echo "PAROL HALI YOQIQ — kalit qoʻshing")
  Firewall:       SSH (cheklangan), 80, 443
  Loyiha:         $APP_DIR      Zaxira: $BACKUP_DIR

Keyingi qadamlar (docs/deploy.md «Birinchi oʻrnatish»):
  1. Yangi terminalda: ssh $DEPLOY_USER@<server-IP>   (bu oynani yopmang)
  2. cd $APP_DIR && cp deploy/.env.production.example deploy/.env && chmod 600 deploy/.env && nano deploy/.env
     (BACKUP_AGE_RECIPIENT — egasi oʻz kompyuterida yaratgan age1… kalit; docs/deploy.md «Zaxira kaliti»)
  3. deploy/update.sh            (birinchi deploy)
  4. deploy/certs.sh issue       (DNS serverga qaragach)
  5. Kunlik zaxira va SSL taymerlari: $( [[ -x $APP_DIR/deploy/install-timers.sh ]] && echo "oʻrnatildi (systemctl list-timers 'nafis-*')" ||
    echo "repo clone qilingach shu skriptni qayta ishga tushiring (root bilan)")
     $DEPLOY_USER sudo emas: root ishlari (taymerlar, reboot) — root yoki ${SUDO_USER:-root} bilan, masalan:
     ssh root@<server-IP> $APP_DIR/deploy/install-timers.sh
EOF
}

main() {
  parse_args "$@"
  [[ $EUID -eq 0 ]] || die "root bilan ishga tushiring: sudo bash $0 …"
  # shellcheck source=/dev/null
  . /etc/os-release
  [[ ${ID:-} == ubuntu && ${VERSION_ID:-} == 24.04 ]] || warn "Ubuntu 24.04 uchun yozilgan (bu: ${PRETTY_NAME:-nomaʼlum})"
  DEPLOY_KEYS=0
  SSH_HARDENED=0

  setup_packages
  setup_timezone
  setup_docker
  setup_user
  setup_sshd
  setup_firewall
  setup_fail2ban
  setup_upgrades
  setup_swap
  setup_disk_alert
  setup_dirs_and_repo
  if [[ -x $APP_DIR/deploy/install-timers.sh ]]; then
    step "Zaxira va SSL taymerlari"
    "$APP_DIR/deploy/install-timers.sh" --user "$DEPLOY_USER" || warn "install-timers.sh yiqildi"
  fi
  summary
}

main "$@"; exit $?
