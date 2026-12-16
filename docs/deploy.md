# Serverga chiqarish (OPS-01, OPS-02, OPS-03)

Tarvuz market bitta serverda Docker bilan ishlaydi: sayt, admin panel, API, baza, Redis, fayl xotirasi (MinIO) va
tashqi proksi (nginx). Staging (test server) va production — bir xil fayllar, farqi faqat `deploy/.env` da.

Hujjat ikki qismdan iborat: **egasi uchun** (server, domen, kalitlar — bir marta) va **dasturchi uchun** (deploy,
yangilash, zaxira, tiklash). Hamma buyruq serverda `deploy` foydalanuvchisi bilan, `/opt/tarvuz` papkasida
bajariladi (boshqacha yozilmagan boʻlsa).

- [Qanday ishlaydi](#qanday-ishlaydi)
- Egasi uchun: [Server](#server) · [DNS](#dns) · [SSH kalit](#ssh-kalit) · [Zaxira kaliti](#zaxira-kaliti) ·
  [Telegram ogohlantirishlari](#telegram-ogohlantirishlari) · [Meta](#meta)
- Dasturchi uchun: [Birinchi oʻrnatish](#birinchi-oʻrnatish) · [Yangilash](#yangilash) · [Orqaga qaytarish](#orqaga-qaytarish) ·
  [SSL](#ssl) · [Zaxira](#zaxira) · [Tiklash](#tiklash) · [Staging](#staging) · [Kundalik buyruqlar](#kundalik-buyruqlar) ·
  [Parolni almashtirish](#parolni-almashtirish) · [Muammo boʻlsa](#muammo-boʻlsa) · [Deploydan keyingi tekshiruv](#deploydan-keyingi-tekshiruv) ·
  [Lokal sinov](#lokal-sinov)

## Qanday ishlaydi

```
Internet ──► :80  ─┐                     (faqat 80 va 443 ochiq; 80 → 301 https, Let's Encrypt tekshiruvi)
         ──► :443 ─┴─► proxy (nginx) ──┬─► tarvuzmarket.uz          → web (Next.js)
                                       │     /media/media/…          → MinIO (faqat oʻqish, rasmlar)
                                       │     /feeds/…                → api (Meta katalog feed)
                                       ├─► www.tarvuzmarket.uz      → 301 https://tarvuzmarket.uz (yoʻl va query bilan)
                                       ├─► admin.tarvuzmarket.uz    → admin (statik SPA)
                                       └─► api.tarvuzmarket.uz      → api (NestJS) ──► postgres, redis, minio
```

| Fayl | Nima |
| --- | --- |
| `deploy/docker-compose.prod.yml` | Hamma xizmat. Tashqariga faqat `proxy` port ochadi; baza, Redis, MinIO, API — faqat ichki tarmoqda |
| `deploy/.env` | **Yagona sozlama joyi** (faqat serverda, git'da yoʻq, huquqi 600). Namuna: `deploy/.env.production.example` |
| `deploy/nginx/` | Proksi: HTTPS, domenlar, xavfsizlik sarlavhalari, kesh, staging paroli |
| `deploy/update.sh`, `rollback.sh` | Yangilash va orqaga qaytarish |
| `deploy/certs.sh` | Let's Encrypt sertifikati |
| `deploy/backup.sh`, `restore.sh` | Zaxira va tiklash |
| `deploy/server-setup.sh`, `install-timers.sh` | Serverni tayyorlash, kunlik vazifalar (systemd) |
| `deploy/dc.sh`, `status.sh`, `create-admin.sh`, `notify.sh` | Kundalik yordamchilar |
| `deploy/smoke/` | Lokal sinov (faqat dasturchi kompyuterida) |

Muhim qarorlar:

- **Domenlar faqat `.env` da** (`SITE_HOST`, `WWW_HOST`, `ADMIN_HOST`, `API_HOST`). CORS, cookie, `SITE_URL`, rasmlar
  manzili, sitemap, feed va sayt/admin build qiymatlari shulardan yasaladi — boshqa joyda domen yozilmaydi.
- **Rasmlar** `https://<sayt>/media/…` dan beriladi (`MEDIA_PUBLIC_URL`). nginx MinIO dagi bucketning faqat
  `media/` papkasini, faqat GET bilan, 10 daqiqa keshlab beradi. MinIO va uning paneli tashqariga ochilmaydi.
- **Mijozning haqiqiy IPʼsi**: nginx mijoz yuborgan `X-Forwarded-For` ni tashlab, oʻzi koʻrgan IP ni yozadi. API va
  sayt shu IP bilan cheklov qoʻyadi (buyurtma, kirish) va Meta CAPI ga yuboradi — soxta sarlavha bilan aylanib boʻlmaydi.
  Shuning uchun DNS da **AAAA (IPv6) yozuvi qoʻyilmaydi** (Docker IPv6 ni uzatganda mijoz IPʼsi yoʻqoladi).
- **Versiya = commit**. Image'lar `nafis/api:<commit>` kabi teglanadi, oxirgi 3 tasi serverda qoladi — orqaga
  qaytarish qayta yigʻishsiz, 1–2 daqiqa.
- **Toʻxtovsiz yangilash**: yangi konteyner eskisi yonida ishga tushadi, sogʻlom boʻlgach eskisi muloyim toʻxtatiladi.

---

# Egasi uchun

## Server

**Qonun**: «Shaxsga doir maʼlumotlar toʻgʻrisida»gi qonunga koʻra Oʻzbekiston fuqarolarining shaxsiy maʼlumotlari
(buyurtmadagi ism, telefon, manzil) Oʻzbekiston hududidagi serverlarda saqlanishi kerak. Shuning uchun server ham,
zaxira uchun «boshqa joy» ham Oʻzbekistondagi maʼlumotlar markazida boʻlishi kerak (OPS-01 «Server Oʻzbekistonda»).

| | Production | Staging (test server) |
| --- | --- | --- |
| Tizim | Ubuntu 24.04 LTS (toza) | Ubuntu 24.04 LTS |
| Protsessor | 2 vCPU (4 tavsiya) | 2 vCPU |
| Xotira | 4 GB (8 GB tavsiya: reklama choʻqqisi va yangilash paytida ikki nusxa) | 4 GB |
| Disk | 80 GB SSD/NVMe | 40 GB |
| Tarmoq | Doimiy ochiq IPv4, 80/443 portlar ochiq | xuddi shunday |

Provayderdan soʻraladigan narsalar: root (yoki sudo) kirishi SSH kalit bilan, snapshot (server rasmini olish)
imkoniyati, provayder panelida firewall boʻlsa — 22, 80, 443 ochiq. **Zaxira uchun boshqa joy**: boshqa provayder
yoki boshqa maʼlumotlar markazi — S3-mos xotira (bucket) yoki SFTP serveri, 20–50 GB.

Staging va production — **alohida serverlar** (staging yiqilsa yoki yuklama testi qilinsa, saytga taʼsir qilmaydi).

## DNS

Domen Eskiz'da. Eskiz kabineti › Domenlar › tarvuzmarket.uz › DNS yozuvlari — **A** yozuvlari (TTL 300):

| Nom | Turi | Qiymat |
| --- | --- | --- |
| `@` (tarvuzmarket.uz) | A | production server IP |
| `www` | A | production server IP |
| `admin` | A | production server IP |
| `api` | A | production server IP |
| `staging` | A | staging server IP |
| `admin.staging` | A | staging server IP |
| `api.staging` | A | staging server IP |

AAAA (IPv6) yozuvi **qoʻshilmaydi** (yuqorida — haqiqiy IP). Tekshirish (5–30 daqiqadan keyin):
`dig +short tarvuzmarket.uz www.tarvuzmarket.uz admin.tarvuzmarket.uz api.tarvuzmarket.uz` — hammasi server IPʼsi.
Meta domen tasdigʻi uchun TXT yozuvi ham shu yerga qoʻshiladi ([Meta](#meta)).

## SSH kalit

Serverga faqat kalit bilan kiriladi (parol bilan kirish oʻchiriladi). Har bir odamning oʻz kaliti:

```bash
ssh-keygen -t ed25519 -C "ism@noutbuk"      # noutbukda, bir marta; parol (passphrase) qoʻying
cat ~/.ssh/id_ed25519.pub                   # shu bitta qator — ochiq kalit, dasturchiga beriladi
```

Yopiq kalit (`id_ed25519`, `.pub` siz) hech kimga berilmaydi. Egasining kaliti ham serverga qoʻshiladi — dasturchi
oʻzgarsa ham server egasida qoladi. Kalitni olib tashlash: serverda `~deploy/.ssh/authorized_keys` dan shu qator
oʻchiriladi.

## Zaxira kaliti

Zaxiralar [age](https://age-encryption.org) bilan shifrlanadi. Serverda faqat **ochiq kalit** (`age1…`) turadi —
server buzilsa ham zaxirani ochib boʻlmaydi. **Yopiq kalit** (`AGE-SECRET-KEY-1…`) serverda saqlanmaydi: u
egasining parol menejerida (1Password, Bitwarden…) va qogʻozda yoki seyfda — ikki joyda (OPS-03 «kalit serverdan
tashqarida ham saqlangan»). Kalit yoʻqolsa — zaxiralarni ochib boʻlmaydi.

Kalit yaratish (bir marta; serverda, birinchi deploydan keyin):

```bash
docker run --rm nafis/backup:$(git -C /opt/tarvuz rev-parse --short=12 HEAD:deploy/backup) age-keygen
```

Chiqqan uch qatorni parol menejeriga saqlang. `# public key: age1…` qatoridagi `age1…` — `.env` dagi
`BACKUP_AGE_RECIPIENT`. Ekrandagi yozuvni tozalang (`clear`), kalit faylga yozilmaydi.

## Telegram ogohlantirishlari

Deploy, zaxira, SSL va disk haqidagi xabarlar alohida botdan keladi (doʻkonning buyurtma botidan boshqa):

1. Telegram'da @BotFather › `/newbot` › nom (masalan, «Tarvuz server») → token (`123456:ABC…`).
2. Guruh yarating (egasi va dasturchi), botni qoʻshing, guruhga biror xabar yozing.
3. Brauzerda `https://api.telegram.org/bot<TOKEN>/getUpdates` → `"chat":{"id":-100…}` — bu chat ID.
4. `.env` da: `ALERT_TELEGRAM_BOT_TOKEN=…`, `ALERT_TELEGRAM_CHAT_ID=-100…`. Sinash: `deploy/notify.sh "sinov"`.

## Meta

- **Domen tasdigʻi** (Business Manager › Brand safety › Domains › Add): «DNS TXT record» usulini tanlang va
  berilgan `facebook-domain-verification=…` qatorini Eskiz'da `@` uchun TXT yozuvi sifatida qoʻshing. HTML fayl yoki
  meta-teg usuli kerak emas.
- **Pixel ID** va **Conversions API tokeni** — admin panel › Sozlamalar › Meta (serverda `.env` ga yozilmaydi).
- **Katalog feed** (Commerce Manager › Data sources › Data feed › Scheduled, har soat):
  `https://tarvuzmarket.uz/feeds/meta.xml` (ruscha: `…/feeds/meta.xml?lang=ru`) — [meta-catalog.md](meta-catalog.md).
- Staging'da Pixel oʻchiq (`META_PIXEL_ID` boʻsh) yoki faqat **test** Pixel ID si bilan — haqiqiy reklama
  statistikasiga test buyurtmalari tushmasin (META-02).

---

# Dasturchi uchun

## Birinchi oʻrnatish

Taxminan 40–60 daqiqa (image'larni birinchi yigʻish ~15 daqiqa). Kerak: server IP, root kirishi, egasi va
dasturchining ochiq SSH kalitlari, DNS A yozuvlari ([DNS](#dns)), Telegram bot ([yuqorida](#telegram-ogohlantirishlari)).

**1. Serverni tayyorlash** (root bilan, bir marta; qayta ishga tushirsa ham xavfsiz):

```bash
scp deploy/server-setup.sh owner.pub dev.pub root@SERVER_IP:
ssh root@SERVER_IP
bash server-setup.sh --ssh-key-file owner.pub --ssh-key-file dev.pub --repo git@github.com:ORG/REPO.git
```

Skript: paketlar, Toshkent vaqti, Docker (rasmiy repo, log hajmi cheklangan), `deploy` foydalanuvchisi (docker
guruhida), SSH faqat kalit bilan (parol bilan kirish oʻchadi — `deploy` da kamida bitta yaroqli kalit boʻlsa),
firewall (faqat SSH, 80, 443; SSH urinishlari cheklangan), fail2ban, avtomatik xavfsizlik yangilanishlari, swap
(RAM < 4 GB boʻlsa), disk 90% toʻlsa Telegram ogohlantirishi, `/opt/tarvuz` va `/var/backups/nafis` papkalari.

`--repo` berilsa server uchun **deploy kaliti** yaratiladi va ekranga chiqadi: GitHub › repo › Settings › Deploy keys ›
Add deploy key (faqat oʻqish, «Allow write access» belgilanmaydi) ga qoʻshib, skriptni qayta ishga tushiring — repo
`/opt/tarvuz` ga clone qilinadi. `ssh root@…` oynasini yopmasdan **yangi oynada** `ssh deploy@SERVER_IP` ishlashini
tekshiring.

**2. Sozlamalar** (`deploy` foydalanuvchisi bilan):

```bash
cd /opt/tarvuz
cp deploy/.env.production.example deploy/.env && chmod 600 deploy/.env
for k in POSTGRES_PASSWORD REDIS_PASSWORD S3_SECRET_KEY; do echo "$k=$(openssl rand -hex 32)"; done >> deploy/.env
echo "AUTH_SECRET=$(openssl rand -base64 48)" >> deploy/.env
nano deploy/.env     # domenlar, LETSENCRYPT_EMAIL, ALERT_TELEGRAM_*, BACKUP_*; yuqoridagi boʻsh qatorlarni oʻchiring
```

`.env` da bir kalit ikki marta boʻlsa oxirgisi olinadi. Har bir oʻzgaruvchi namunada izohlangan. Notoʻgʻri qiymat
boʻlsa skriptlar hammasini bir martada aytadi (masalan, `deploy/dc.sh config --quiet`).

**3. Birinchi deploy**:

```bash
deploy/update.sh
```

Image'lar yigʻiladi, baza yaratiladi va migratsiyalar oʻtadi. Sertifikat hali yoʻq — proksi vaqtinchalik
self-signed bilan ishlaydi (brauzer ogohlantiradi). Keyin [zaxira kaliti](#zaxira-kaliti) yaratilib, `.env` ga
`BACKUP_AGE_RECIPIENT` yoziladi.

**4. SSL** (DNS serverga qaragach — `dig +short tarvuzmarket.uz`):

```bash
deploy/certs.sh issue --staging   # avval sinov CA si bilan: DNS, 80-port, webroot toʻgʻriligini tekshiradi
deploy/certs.sh issue             # haqiqiy sertifikat; nginx avtomatik qayta yuklanadi
```

**5. Birinchi Administrator** (productionda seed ishlamaydi):

```bash
deploy/create-admin.sh admin --name "Ism Familiya"       # parol ikki marta soʻraladi (kamida 10 belgi)
```

**6. Kunlik vazifalar** (zaxira 03:15, SSL yangilash kuniga 2 marta):

```bash
sudo deploy/install-timers.sh
systemctl list-timers 'nafis-*'
```

**7. Zaxira uchun boshqa joy** ([Zaxira](#zaxira)), keyin `deploy/backup.sh manual` va
[deploydan keyingi tekshiruv](#deploydan-keyingi-tekshiruv).

## Yangilash

```bash
deploy/update.sh               # .env dagi DEPLOY_BRANCH (production: main) ning oxirgi commiti
deploy/update.sh v1.4.0        # teg, branch yoki commit
```

Tartib (OPS-01 TC8, OPS-02 TC4):

1. **Navbat**: bir vaqtda bitta deploy, orqaga qaytarish yoki tiklash. Ikkinchisi «navbatda kutilmoqda» deb kutadi.
2. `git fetch` va kerakli commitga oʻtish. Serverdagi kodda qoʻlda oʻzgarish boʻlsa — toʻxtaydi.
3. Image'lar commit tegi bilan, bittadan yigʻiladi. Bu paytda eski versiya ishlab turibdi.
4. **Baza zaxirasi** (`backup.sh predeploy --db-only`), keyin **migratsiya**. Ikkalasidan biri yiqilsa — hech
   narsa almashmaydi, kod eski commitga qaytadi, Telegram'ga xabar keladi (OPS-02 C1).
5. api, web, admin almashtiriladi: yangi konteyner eskisi yonida, sogʻlom boʻlgach nginx unga yuboradi va eskisi
   muloyim toʻxtatiladi. Proksi faqat sozlamasi oʻzgarganda qayta yaratiladi (avval `nginx -t`).
6. Proksi orqali tekshiruv (sayt, admin, API — 90 soniya ichida 200). Yiqilsa — **avtomatik orqaga** (oldingi
   versiyaning image'lari bilan) va Telegram xabari.

Sayt toʻxtamaydi: lokal sinovda yangilash paytida sayt, admin va API ga har ~0,2 soniyada soʻrov yuborilib, xato
javob olinmadi ([Lokal sinov](#lokal-sinov)). Faqat proksi sozlamasi (`deploy/nginx`, `.env` dagi domen yoki staging
paroli) oʻzgargan yangilashda proksi qayta yaratiladi — ~4 soniya uzilish (TC8 chegarasi — 10 soniya).

Migratsiyalar **orqaga mos** yoziladi (ustun avval qoʻshiladi, eski kod ishlatmay qolgach keyingi relizda
oʻchiriladi) — yangilash paytida eski API yangi baza bilan bir necha soniya ishlaydi.

| Parametr | Qachon |
| --- | --- |
| `--force` | Shu versiyani qayta yigʻib chiqarish — masalan, `.env` da domen yoki `DEPLOY_ENV` oʻzgarganda (sayt va admin build qiymatlari) |
| `--with-infra` | PostgreSQL, Redis yoki MinIO sozlamasi (image, xotira, parol) oʻzgarganda — ular qayta yaratiladi, API bir necha soniya (MinIO paroli almashganda ~15 soniya) 503 qaytaradi. Kerak boʻlsa `update.sh` oʻzi ogohlantiradi |
| `--no-fetch REF` | GitHub ishlamasa (pastda) |

**GitHub ishlamasa** (OPS-02 C3). Dasturchi kompyuterida:

```bash
git bundle create tarvuz.bundle origin/main ^$(ssh deploy@SERVER git -C /opt/tarvuz rev-parse HEAD)
scp tarvuz.bundle deploy@SERVER:/tmp/
```

Serverda: `git -C /opt/tarvuz fetch /tmp/tarvuz.bundle main:refs/remotes/origin/main && deploy/update.sh --no-fetch`.

**Staging avtomatik** (OPS-02 TC2). Staging serverida bir marta:
`sudo deploy/install-timers.sh --auto-deploy` — har 5 daqiqada `DEPLOY_BRANCH` (staging'da `test`) tekshiriladi,
yangi commit boʻlsa chiqariladi (xabar Telegram'ga). Yiqilgan commit qayta-qayta urinilmaydi — keyingi commit
kutiladi. Production'da bu taymer oʻrnatilmaydi: production faqat qoʻlda, `deploy/update.sh` bilan (OPS-02 TC3).

## Orqaga qaytarish

```bash
deploy/rollback.sh             # oxirgi deploydan oldingi versiya (1–2 daqiqa, qayta yigʻishsiz, sayt toʻxtamaydi)
deploy/rollback.sh 1a2b3c4d5e6f  # aniq versiya — roʻyxat: deploy/status.sh yoki deploy/.state/history.log
```

Baza orqaga qaytmaydi (migratsiyalar orqaga mos). Eski kod yangi baza bilan ishlamasa (kamdan-kam):
deploydan oldingi baza zaxirasidan tiklash — `deploy/restore.sh --list` va
`deploy/restore.sh predeploy/<sana> -i KALIT --db-only` ([Tiklash](#tiklash)); bu nusxadan keyingi buyurtmalar yoʻqoladi.

## SSL

| Buyruq | |
| --- | --- |
| `deploy/certs.sh issue` | Birinchi marta yoki domen qoʻshilganda (bitta sertifikat — hamma domen) |
| `deploy/certs.sh issue --staging` | Let's Encrypt sinov CA si (cheklovlarga tushmaslik uchun avval shu) |
| `deploy/certs.sh renew --dry-run` | Yangilash sinovi (OPS-01 TC6). certbot uni har doim Let's Encrypt sinov CA siga yuboradi — haqiqiy sertifikat va limitlarga tegmaydi |
| `deploy/certs.sh status` | Qaysi sertifikat, domenlar, tugash sanasi |

Yangilash avtomatik: `nafis-certs.timer` kuniga 2 marta `certs.sh renew`; 30 kundan kam qolganda yangilanadi va nginx
qayta yuklanadi. Yiqilsa yoki 14 kundan kam qolsa — Telegram. TLS sozlamasi — Mozilla «intermediate» (TLS 1.2/1.3),
HSTS 2 yil: SSL Labs'da A yoki A+ (OPS-01 TC7, [tekshiruv](#deploydan-keyingi-tekshiruv)).

## Zaxira

| | |
| --- | --- |
| Nima | Baza (`pg_dump`), rasmlar va videolar (MinIO hajmi butunlay), `.env` |
| Qachon | Har kuni 03:15 (Toshkent) — `nafis-backup.timer`; har deploydan oldin — faqat baza |
| Shifr | age, ochiq kalit `BACKUP_AGE_RECIPIENT` ([Zaxira kaliti](#zaxira-kaliti)) |
| Qayerda | Serverda `/var/backups/nafis/<tur>/<sana>/` va **boshqa joyda** (`BACKUP_REMOTE`, rclone) |
| Qancha | Boshqa joyda 14 kunlik (15-kuni eng eskisi oʻchadi), serverda 3 ta; deploydan oldingilar — 10 ta |
| Tekshiruv | Har faylning SHA256 si, boshqa joyga nusxadan keyin `rclone check`, manifestda mahsulot/buyurtma soni |
| Xabar | Yiqilsa yoki joy yetmasa — Telegram (`journalctl -u nafis-backup`) |

Zaxira past ustuvorlik bilan ishlaydi (sayt sekinlashmaydi), joy oldindan tekshiriladi.

**Boshqa joyni ulash** (rclone; S3-mos xotira misolida):

```bash
mkdir -p ~/.config/rclone && cat > ~/.config/rclone/rclone.conf <<'EOF'
[offsite]
type = s3
provider = Other
endpoint = https://S3_MANZILI
region = us-east-1
access_key_id = KALIT
secret_access_key = MAXFIY
EOF
chmod 600 ~/.config/rclone/rclone.conf
```

`.env` da `BACKUP_REMOTE=offsite:tarvuz-backup` (bucket nomi). SFTP serveri boʻlsa — `type = sftp`, `host`, `user`,
`key_file` ([rclone hujjati](https://rclone.org/docs/)). Faqat shu bucketga yozish huquqi boʻlgan alohida kalit
bering. Tekshirish: `deploy/backup.sh manual` → «Boshqa joyga nusxalandi».

## Tiklash

Yopiq kalit vaqtincha serverga olib kelinadi va ishdan keyin oʻchiriladi:

```bash
nano ~/zaxira-kaliti.txt && chmod 600 ~/zaxira-kaliti.txt     # parol menejeridan AGE-SECRET-KEY-1… qatori
deploy/restore.sh --list
deploy/restore.sh latest -i ~/zaxira-kaliti.txt                # eng yangi kunlik (boshqa joydan)
shred -u ~/zaxira-kaliti.txt
```

Skript: nusxani oladi va SHA256 ni tekshiradi → kalit mosligini tekshiradi → «ha» deb tasdiqlashni soʻraydi → sayt
va API ni toʻxtatadi → bazani qayta yaratib tiklaydi → MinIO hajmini tozalab tiklaydi → API (migratsiya bilan) va
saytni ishga tushiradi → mahsulot va buyurtma sonini manifest bilan solishtiradi → boshqa joydan yuklangan nusxani
serverdan oʻchiradi. `--db-only`, `--media-only` — faqat bittasi.

**Oʻlchangan vaqt** (OPS-03 TC3, lokal sinov): seed bazasi (50 mahsulot, 20 buyurtma) va rasmlar bilan tiklash
15 soniya, boshqa joydan yuklab olish va SHA256 tekshiruvi bilan 18 soniya. Haqiqiy serverda asosiy vaqt — rasmlar
hajmi (taxminan 1 GB ≈ 1 daqiqa) va boshqa joydan yuklab olish tezligi. Server yoʻqolganda umumiy vaqt (yangi
server + tiklash): 1–2 soat.

**Server butunlay yoʻqolsa** (OPS-03 TC2):

1. Yangi server, [Birinchi oʻrnatish](#birinchi-oʻrnatish) 1-qadam; DNS A yozuvlarini yangi IP ga oʻzgartirish.
2. `.env` ni zaxiradan olish ([Zaxira](#zaxira) dagidek `~/.config/rclone/rclone.conf` yozilgach, `/opt/tarvuz` da):

   ```bash
   docker build -q -t tarvuz-tools deploy/backup
   T="docker run --rm -i -v $HOME/.config/rclone/rclone.conf:/rc.conf:ro -v $HOME/zaxira-kaliti.txt:/k:ro tarvuz-tools"
   $T rclone --config /rc.conf lsf offsite:tarvuz-backup/daily/          # eng oxirgi sana
   (umask 077 && $T rclone --config /rc.conf cat offsite:tarvuz-backup/daily/SANA/env.age | $T age -d -i /k > deploy/.env)
   ```

   Shu `.env` dagi parollar bilan baza va MinIO yangidan yaratiladi. Domen va IP oʻzgarmasa — boshqa tahrir kerak emas.
3. `deploy/update.sh` (boʻsh baza bilan ishga tushadi), keyin `deploy/restore.sh latest -i ~/zaxira-kaliti.txt`.
4. `deploy/certs.sh issue`, `deploy/create-admin.sh` shart emas (adminlar bazada), `sudo deploy/install-timers.sh`,
   [tekshiruv](#deploydan-keyingi-tekshiruv).

Tiklash sinovi har 3 oyda staging serverda takrorlanadi (OPS-03 «tiklash sinovdan oʻtgan»).

## Staging

Bir xil fayllar, `deploy/.env` da:

```
DEPLOY_ENV=staging
COMPOSE_PROJECT_NAME=nafis-staging
SITE_HOST=staging.tarvuzmarket.uz
WWW_HOST=
ADMIN_HOST=admin.staging.tarvuzmarket.uz
API_HOST=api.staging.tarvuzmarket.uz
DEPLOY_BRANCH=test
BASIC_AUTH_USER=tarvuz
BASIC_AUTH_PASSWORD=<openssl rand -hex 16>
```

Farqlari:

- Sayt, admin va API **Basic parol** bilan yopiq. Parolsiz qoladi: Let's Encrypt tekshiruvi, `/healthz`, `/health`,
  rasmlar (`/media/`, sayt rasm optimizatori uchun) va API ga sayt/admin sahifasidan kelgan soʻrovlar (brauzer
  boshqa domenga Basic parol yubormaydi). API toʻgʻridan-toʻgʻri ochilsa (`/docs`, feed) — parol soʻraydi.
- `X-Robots-Tag: noindex` hamma javobda, `robots.txt` — `Disallow: /` (`SITE_INDEXING=false`).
- Meta Pixel faqat `META_PIXEL_ID` (test Pixel) bilan, boʻsh boʻlsa oʻchiq.
- Sinov maʼlumotlari: `deploy/dc.sh exec api node dist/prisma/seed/main.js --force` (parollar ekranga chiqadi).
- Avtomatik yangilanish: `sudo deploy/install-timers.sh --auto-deploy` ([Yangilash](#yangilash)).

## Kundalik buyruqlar

| Buyruq | |
| --- | --- |
| `deploy/status.sh` | Versiya, oxirgi amallar, konteynerlar, sertifikat, zaxira, disk |
| `deploy/dc.sh ps` | Konteynerlar holati |
| `deploy/dc.sh logs -f --tail 100 api` | Log (`web`, `admin`, `proxy`, `postgres`, `redis`, `minio`) |
| `deploy/dc.sh restart web` | Bitta xizmatni qayta ishga tushirish (bir necha soniya uzilish) |
| `deploy/dc.sh exec postgres psql -U nafis nafis` | Baza konsoli |
| `deploy/create-admin.sh LOGIN` | Admin yaratish yoki parolini tiklash (seanslari yopiladi; rol va ism oʻzgarmaydi) |
| `deploy/backup.sh manual` | Qoʻlda zaxira |
| `deploy/notify.sh "matn"` | Telegram'ni sinash |
| `journalctl -u nafis-backup -n 50` | Kunlik zaxira logi (`nafis-certs` — SSL) |

Konteynerlar `restart: unless-stopped`: yiqilsa yoki server qayta yoqilsa oʻzi turadi (OPS-01 TC4, C2). Loglar
aylantiriladi (har xizmat 50 MB gacha).

## Parolni almashtirish

| Nima | Qanday |
| --- | --- |
| Admin paroli | Admin panelda yoki `deploy/create-admin.sh LOGIN` |
| `BASIC_AUTH_PASSWORD` (staging) | `.env` da oʻzgartirib `deploy/update.sh --force` |
| `REDIS_PASSWORD` | `.env` da oʻzgartirib `deploy/update.sh --force --with-infra` |
| `S3_SECRET_KEY` | `.env` da oʻzgartirib `deploy/update.sh --force --with-infra` (MinIO va API yangi parol bilan; API ~15 soniya 503) |
| `POSTGRES_PASSWORD` | Avval bazada: `deploy/dc.sh exec postgres psql -U nafis -c "ALTER USER nafis PASSWORD 'YANGI'"`, keyin `.env` da va `deploy/update.sh --force --with-infra` |
| `AUTH_SECRET` | `.env` da, `deploy/update.sh --force`. Keyin admin › Sozlamalarda Telegram va Meta tokenlarini qayta kiriting |

## Muammo boʻlsa

| Belgi | Qarash |
| --- | --- |
| Sayt ochilmaydi | `deploy/status.sh`, `deploy/dc.sh logs --tail 100 proxy web` |
| 502/504 | `deploy/dc.sh ps` — qaysi xizmat `unhealthy`; `deploy/dc.sh logs --tail 200 api` |
| Deploy yiqildi | Xabardagi sabab; `deploy/.state/history.log`; sayt eski versiyada ishlab turibdi |
| `certs.sh issue` yiqildi | DNS (`dig +short`), provayder firewall'ida 80-port, `deploy/dc.sh logs proxy` |
| Disk toʻldi | `docker system df`, `deploy/dc.sh logs` hajmi; eski image'lar har deployda tozalanadi |
| Admin parolini unutdi, Telegram ulanmagan | `deploy/create-admin.sh LOGIN` |

## Deploydan keyingi tekshiruv

Har production deploydan keyin (5 daqiqa) va birinchi oʻrnatishda toʻliq (OPS-01):

| TC | Tekshiruv | Kutiladi |
| --- | --- | --- |
| TC1 | `curl -sI http://tarvuzmarket.uz/uz?x=1` | `301`, `location: https://tarvuzmarket.uz/uz?x=1` |
| TC1 | `curl -sI https://www.tarvuzmarket.uz/a` | `301` → `https://tarvuzmarket.uz/a` |
| TC1 | `curl -sI https://tarvuzmarket.uz/uz` | `200`, `strict-transport-security`, sertifikat xatosiz |
| TC2 | `curl -sI https://admin.tarvuzmarket.uz` va `https://api.tarvuzmarket.uz/health` | `200` |
| TC2 | `curl -s -o /dev/null -D - -H 'Origin: https://boshqa.uz' https://api.tarvuzmarket.uz/catalog/categories` | `access-control-allow-origin` **yoʻq** |
| TC3 | Boshqa kompyuterdan: `nmap -Pn -p 22,80,443,3000,4000,5432,6379,9000,9001 SERVER_IP` | faqat 22, 80, 443 `open` |
| TC4 | `sudo reboot`, 5 daqiqadan keyin `deploy/status.sh` | hammasi `healthy` |
| TC5 | `ssh -o PubkeyAuthentication=no deploy@SERVER_IP` | `Permission denied (publickey)` |
| TC6 | `deploy/certs.sh renew --dry-run` | «muvaffaqiyatli» |
| TC7 | https://www.ssllabs.com/ssltest/ — `tarvuzmarket.uz` | A yoki A+ |
| TC7 | https://securityheaders.com — sayt va admin | HSTS, CSP, X-Frame-Options, nosniff bor |
| TC8 | Yangilash paytida boshqa oynada `while sleep 0.2; do curl -s -o /dev/null -w '%{http_code}\n' https://tarvuzmarket.uz/healthz; done` | 200 dan boshqa javob 10 soniyadan koʻp emas |

Zaxira (OPS-03): `ls -la /var/backups/nafis/daily/` — bugungi sana, fayllar 0 emas; `deploy/restore.sh --list` —
boshqa joyda ham bor.

---

## Lokal sinov

Skriptlar va sozlamalar dasturchi kompyuterida serverdagidek sinanadi (`deploy/smoke/`). Server sozlash
skriptlari (`server-setup.sh`, `install-timers.sh`) bu yerda **ishga tushirilmaydi** — faqat `bash -n`, shellcheck
va bir martalik `ubuntu:24.04` konteynerida. Kerak: Docker (compose v2), `jq`, `curl`, `openssl`, `python3`
(serverda `jq` ni `server-setup.sh` oʻrnatadi).

```bash
git clone -b BRANCH <repo> /tmp/tarvuz-smoke-repo && cd /tmp/tarvuz-smoke-repo   # alohida nusxa (update.sh commitga oʻtadi)
docker build -t tarvuz-smoke/backup:latest deploy/backup
deploy/smoke/prepare.sh /tmp/tarvuz-smoke          # parollar, sinov CA si, age kaliti, rclone.conf (hammasi chmod 600)
export NAFIS_ENV_FILE=/tmp/tarvuz-smoke/env NAFIS_COMPOSE_EXTRA=$PWD/deploy/smoke/compose.smoke.yml
python3 deploy/smoke/mock-telegram.py 18081 /tmp/tarvuz-smoke/telegram.log &   # Telegram oʻrniga
deploy/update.sh                                   # loyiha tarvuz-smoke, faqat 127.0.0.1:18080/18443
deploy/dc.sh exec -e SEED_ADMIN_PASSWORD="$(grep ^SEED_ADMIN_PASSWORD= "$NAFIS_ENV_FILE" | cut -d= -f2)" api node dist/prisma/seed/main.js --force
deploy/smoke/checks.sh                             # HTTP, TLS, sarlavhalar, CORS, cookie, rasmlar, IP, portlar…
docker compose -p tarvuz-smoke down -v             # oxirida
```

`compose.smoke.yml` serverda tabiiy boʻlgan narsalarni taqlid qiladi: ochiq IP dagi tarmoq (Next.js rasm
optimizatori shaxsiy IP dan rasm olmaydi), sinov CA si (Let's Encrypt oʻrniga), `offsite` MinIO (zaxira uchun
boshqa joy) va Pebble (sinov ACME serveri). Production fayllari oʻzgarmaydi.

Oxirgi lokal sinov natijalari (2026-12-16, dasturchi kompyuterida Docker bilan):

| Nima | Natija |
| --- | --- |
| `checks.sh`, production | 75 OK, 0 XATO: HTTP → HTTPS va www → asosiy domen (301, yoʻl va query bilan), notanish domen va IP rad, TLS 1.3 va 1.2 (ECDHE) bor, 1.1 va CBC yoʻq; HSTS, CSP va boshqa sarlavhalar, gzip, kesh; CORS (begona Origin — ruxsat yoʻq); cookie `Secure; HttpOnly; SameSite=Strict`; soxta `X-Forwarded-For` eʼtiborsiz (seansda nginx koʻrgan IP); rasm yuklash, `/media/…` va `_next/image`; MinIO tashqariga ochilmagan; port faqat proksida |
| `checks.sh`, staging | 37 OK, 0 XATO: sayt, admin, API — Basic parol; `noindex`, `robots.txt` — `Disallow: /`; Let's Encrypt tekshiruvi, `/healthz`, `/health`, rasmlar parolsiz |
| Yangilashda uzilish (TC8) | Har ~0,2 soniyada sayt, admin va API: oddiy yangilashda 3 marta — 0 ta xato javob; proksi qayta yaratilganda ~4 soniya; `--with-infra` (MinIO paroli almashganda) — API `/health` ~15 soniya 503 |
| Yiqilgan yangilash | Proksi bosqichi yiqilganda — avtomatik orqaga, sayt ishlab turdi; deploydan oldingi zaxira yiqilganda — migratsiya qilinmadi, sayt eski versiyada; ikkalasida Telegram xabari |
| `rollback.sh` | 30 soniya, qayta yigʻishsiz |
| Navbat | Ikki parallel `update.sh` — ikkinchisi kutib, keyin bajarildi; band paytida `--auto` darhol chiqdi |
| Qayta ishga tushish | API jarayoni oʻldirilganda 6 soniyada qayta turdi; `docker restart` (hamma konteyner) — 8 soniyada sayt 200; Redis 20 soniya toʻxtaganda API ishlab turdi |
| Zaxira | Kunlik nusxa (seed bilan ~0,5 MB): age bilan shifrlangan, SHA256 va `rclone check` — 0 farq; saqlash: boshqa joyda 17 nusxadan 14 tasi qoldi, serverda 3 ta; boshqa joy ishlamasa — Telegram xabari, serverdagi nusxa qoladi |
| Tiklash (TC2, TC3) | «Server yoʻqoldi»: konteynerlar, baza va MinIO hajmlari, serverdagi zaxiralar oʻchirildi → `.env` boshqa joydan yuqoridagi buyruqlar bilan olindi (asl bilan bir xil) → `update.sh` boʻsh bazada 33 soniya → `restore.sh latest` 15 soniya (yuklab olish bilan 18): mahsulot 50, buyurtma 20, rasm 2, admin 2 — oldingidek; eski rasm manzili 200, fayl bir xil |
| SSL (Pebble — sinov ACME serveri) | Sertifikatsiz proksi self-signed bilan turdi; `certs.sh issue` — 4 domen uchun bitta sertifikat; muddati kelmaganda `renew` reload qilmaydi; majburiy yangilashdan keyin `certs.sh renew` nginx ni reload qildi (yangi seriya raqami). `renew --dry-run` lokal `.test` domenlar bilan sinab boʻlmaydi (Let's Encrypt sinov CA siga boradi) — serverda TC6 |
| `create-admin.sh` | Yangi login (stdin), kirish 200; parol tiklanganda eski seans va eski parol 401, yangisi 200, rol va ism oʻzgarmadi |
| `server-setup.sh`, `install-timers.sh` | `ubuntu:24.04` konteynerida (tizim buyruqlari soxta): kalitsiz parol bilan kirish oʻchmaydi, yaroqsiz kalit rad etiladi, qayta ishga tushirish xavfsiz; `systemd-analyze verify` — xatosiz |
| `S3_SECRET_KEY` almashtirish | `.env` + `update.sh --force --with-infra`: rasm yuklash va zaxira ishladi |

Lokal sinovda tekshirib boʻlmaydiganlar — serverda: SSL Labs bahosi (TC7), haqiqiy Let's Encrypt va `renew --dry-run`
(TC6), tashqi `nmap` (TC3), `reboot` (TC4), SSH parol bilan kirish (TC5).
