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
  [Migratsiya yiqilsa](#migratsiya-yiqilsa) · [SSL](#ssl) · [Zaxira](#zaxira) · [Tiklash](#tiklash) · [Staging](#staging) ·
  [Xavfsizlik yangilanishlari](#xavfsizlik-yangilanishlari-har-oy) · [Kundalik buyruqlar](#kundalik-buyruqlar) ·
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
- **Migratsiya faqat deployda**: `deploy/update.sh` uni baza zaxirasidan keyin bir marta oʻtkazadi. Konteyner ishga
  tushganda (server qayta yoqilsa, yiqilsa) migratsiya qilinmaydi — yiqilgan migratsiya eski versiyani toʻxtatib qoʻymaydi.
- **Eng kam huquq**: API bazaga superuser bilan emas, faqat oʻz bazasining egasi boʻlgan rol (`POSTGRES_APP_USER`) bilan
  ulanadi; superuser — faqat zaxira, tiklash va konsol uchun. Docker manzilsiz yozilgan portni faqat `127.0.0.1` da ochadi.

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
imkoniyati, provayder panelida firewall boʻlsa — 22, 80, 443 ochiq. AWS EC2/Lightsail'da root bilan kirilmaydi —
`ubuntu` foydalanuvchisi va `sudo` ([Birinchi oʻrnatish](#birinchi-oʻrnatish), AWS varianti). **Zaxira uchun boshqa joy**: boshqa provayder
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

Kompyuterda kalit koʻp boʻlsa (ssh-agent da 6 tadan ortiq), server «Too many authentication failures» deydi va bir
necha urinishdan keyin fail2ban IP ni vaqtincha bloklaydi. Oldini olish — `~/.ssh/config` da:

```
Host tarvuz
  HostName SERVER_IP
  User deploy
  IdentityFile ~/.ssh/id_ed25519
  IdentitiesOnly yes
```

Ofis yoki uy IPʼsi doimiy boʻlsa — `server-setup.sh --trusted-ip IP` (fail2ban uni hech qachon bloklamaydi).

## Zaxira kaliti

Zaxiralar [age](https://age-encryption.org) bilan shifrlanadi. Serverda faqat **ochiq kalit** (`age1…`) turadi —
server buzilsa ham zaxirani ochib boʻlmaydi. **Yopiq kalit** (`AGE-SECRET-KEY-1…`) serverda saqlanmaydi: u
egasining parol menejerida (1Password, Bitwarden…) va qogʻozda yoki seyfda — ikki joyda (OPS-03 «kalit serverdan
tashqarida ham saqlangan»). Kalit yoʻqolsa — zaxiralarni ochib boʻlmaydi.

Kalitni **egasi oʻz kompyuterida** yaratadi — bir marta, **birinchi deploydan oldin** (deploy usiz boshlanmaydi):

| Kompyuter | age ni oʻrnatish |
| --- | --- |
| macOS | `brew install age` |
| Windows | `winget install --id FiloSottile.age` |
| Ubuntu/Debian | `sudo apt install age` |
| Docker bor boʻlsa (istalgan tizim) | `docker run --rm -it alpine:3.22 sh -c 'apk add -q age && age-keygen'` |

```bash
age-keygen -o tarvuz-zaxira-kaliti.txt     # yopiq va ochiq kalit shu faylda
age-keygen -y tarvuz-zaxira-kaliti.txt     # ochiq kalit: age1… — shu bitta qator dasturchiga beriladi
```

`tarvuz-zaxira-kaliti.txt` ni parol menejeriga (fayl yoki matn sifatida) saqlang va qogʻozga chop etib seyfga qoʻying,
keyin kompyuterdan oʻchiring. Ochiq kalit (`age1…`) maxfiy emas — u `.env` dagi `BACKUP_AGE_RECIPIENT`. Yopiq kalit
serverga faqat [tiklash](#tiklash) paytida vaqtincha olib kelinadi.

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

Taxminan 40–60 daqiqa (image'larni birinchi yigʻish ~15 daqiqa). Kerak: server IP, root (yoki AWS da `ubuntu`) kirishi,
egasi va dasturchining ochiq SSH kalitlari, DNS A yozuvlari ([DNS](#dns)), Telegram bot
([yuqorida](#telegram-ogohlantirishlari)) va egasidan **zaxira ochiq kaliti** `age1…` ([Zaxira kaliti](#zaxira-kaliti)).

**1. Serverni tayyorlash** (root bilan, bir marta; qayta ishga tushirsa ham xavfsiz):

```bash
scp deploy/server-setup.sh owner.pub dev.pub root@SERVER_IP:
ssh root@SERVER_IP bash server-setup.sh --ssh-key-file owner.pub --ssh-key-file dev.pub --repo git@github.com:ORG/REPO.git
```

AWS EC2/Lightsail (root bilan kirib boʻlmaydi — `ubuntu` va `sudo`; `ubuntu` dagi kalit ham deploy ga oʻtadi):

```bash
scp deploy/server-setup.sh owner.pub dev.pub ubuntu@SERVER_IP:
ssh ubuntu@SERVER_IP sudo bash server-setup.sh --copy-keys-from ubuntu --ssh-key-file owner.pub --ssh-key-file dev.pub \
  --repo git@github.com:ORG/REPO.git
```

Skript: paketlar, Toshkent vaqti, Docker (rasmiy repo, log hajmi cheklangan, manzilsiz port faqat `127.0.0.1` da),
`deploy` foydalanuvchisi (docker guruhida, **sudo emas**), SSH faqat kalit bilan (parol bilan kirish oʻchadi — `deploy`
da kamida bitta yaroqli kalit va root ga kirish yoʻli boʻlsa), firewall (faqat SSH, 80, 443; SSH urinishlari cheklangan;
SSH boshqa portda boʻlsa — oʻsha port), fail2ban (`--trusted-ip` — bloklanmaydigan IP), avtomatik xavfsizlik
yangilanishlari (Ubuntu paketlari), swap (RAM < 4 GB boʻlsa), disk 90% toʻlsa Telegram ogohlantirishi, `/opt/tarvuz` va
`/var/backups/nafis` papkalari, repo clone qilingan boʻlsa — kunlik zaxira va SSL taymerlari.

`--repo` berilsa server uchun **deploy kaliti** yaratiladi va ekranga chiqadi: GitHub › repo › Settings › Deploy keys ›
Add deploy key (faqat oʻqish, «Allow write access» belgilanmaydi) ga qoʻshib, skriptni qayta ishga tushiring — repo
`/opt/tarvuz` ga clone qilinadi va taymerlar oʻrnatiladi. `ssh root@…` oynasini yopmasdan **yangi oynada**
`ssh deploy@SERVER_IP` ishlashini tekshiring.

`deploy` — sudo emas (u docker guruhida, bu yetarli). Root kerak boʻlgan kamdan-kam ishlar (taymerlar, `reboot`,
`apt upgrade`) — root bilan: `ssh root@SERVER_IP …` (AWS: `ssh ubuntu@SERVER_IP sudo …`), toʻliq yoʻl bilan.

**2. Sozlamalar** (`deploy` foydalanuvchisi bilan):

```bash
cd /opt/tarvuz
cp deploy/.env.production.example deploy/.env && chmod 600 deploy/.env
for k in POSTGRES_PASSWORD POSTGRES_APP_PASSWORD REDIS_PASSWORD S3_SECRET_KEY; do echo "$k=$(openssl rand -hex 32)"; done >> deploy/.env
echo "AUTH_SECRET=$(openssl rand -base64 48)" >> deploy/.env
echo "BACKUP_AGE_RECIPIENT=age1…" >> deploy/.env     # egasi bergan ochiq kalit (Zaxira kaliti)
nano deploy/.env     # domenlar, ALERT_TELEGRAM_*, BACKUP_*; yuqoridagi boʻsh qatorlarni oʻchiring
deploy/dc.sh config --quiet && echo "sozlamalar toʻgʻri"
```

`.env` da bir kalit ikki marta boʻlsa oxirgisi olinadi. Har bir oʻzgaruvchi namunada izohlangan. Notoʻgʻri yoki
yetishmayotgan qiymat boʻlsa skriptlar hammasini bir martada aytadi.

**3. Birinchi deploy**:

```bash
deploy/update.sh
```

Image'lar yigʻiladi, baza yaratiladi (ilova roli bilan) va migratsiyalar oʻtadi. Sertifikat hali yoʻq — proksi
vaqtinchalik self-signed bilan ishlaydi (brauzer ogohlantiradi).

**4. SSL** (DNS serverga qaragach — `dig +short tarvuzmarket.uz`):

```bash
deploy/certs.sh issue --staging   # avval sinov CA si bilan: DNS, 80-port, webroot toʻgʻriligini tekshiradi
deploy/certs.sh issue             # haqiqiy sertifikat; nginx avtomatik qayta yuklanadi
```

**5. Birinchi Administrator** (productionda seed ishlamaydi):

```bash
deploy/create-admin.sh admin --name "Ism Familiya"       # parol ikki marta soʻraladi (kamida 10 belgi)
```

**6. Kunlik vazifalar** (zaxira 03:15, SSL yangilash kuniga 2 marta) — 1-qadamda repo clone qilingan boʻlsa
`server-setup.sh` ularni oʻrnatgan. Tekshirish (`deploy` bilan): `systemctl list-timers 'nafis-*'`. Roʻyxat boʻsh
boʻlsa — root bilan:

```bash
ssh root@SERVER_IP /opt/tarvuz/deploy/install-timers.sh            # AWS: ssh ubuntu@SERVER_IP sudo /opt/tarvuz/deploy/install-timers.sh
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
4. **Baza zaxirasi** (`backup.sh predeploy --db-only`), keyin **migratsiya** (faqat shu yerda — konteynerlar ishga
   tushganda migratsiya qilmaydi). Zaxira (serverdagi nusxa) yoki migratsiya yiqilsa — hech narsa almashmaydi, kod eski
   commitga qaytadi, Telegram'ga xabar keladi (OPS-02 C1). Migratsiya yiqilganda: [Migratsiya yiqilsa](#migratsiya-yiqilsa).
   Zaxirani **boshqa joyga** nusxalash ishlamasa (provayder uzilgan) — deploy toʻxtamaydi: nusxa serverda qoladi,
   Telegram'ga ogohlantirish keladi (boshqa joy javob bermasa koʻpi bilan ~2 daqiqa kutiladi).
5. api, web, admin almashtiriladi: yangi konteyner eskisi yonida, sogʻlom boʻlgach nginx unga yuboradi va eskisi
   muloyim toʻxtatiladi. Proksi faqat sozlamasi oʻzgarganda qayta yaratiladi (avval `nginx -t`).
6. Proksi orqali tekshiruv (sayt, admin, API — 90 soniya ichida 200). Yiqilsa — **avtomatik orqaga** (oldingi
   versiyaning image'lari bilan) va Telegram xabari.

Sayt toʻxtamaydi: lokal sinovda yangilash paytida sayt, admin va API ga har ~0,2 soniyada soʻrov yuborilib, xato
javob olinmadi ([Lokal sinov](#lokal-sinov)). Faqat proksi sozlamasi yoki image'i (`deploy/nginx`, `.env` dagi domen,
`DEPLOY_ENV` yoki staging paroli, `--refresh-images`) oʻzgargan yangilashda proksi qayta yaratiladi — bir necha
soniya uzilish (lokal sinovda ~4 soniya; TC8 chegarasi — 10 soniya). Eski nginx sekin mijozni (masalan, katta video yuklash) koʻpi bilan 3 soniya kutadi —
bunday yuklash uzilsa, admin uni qayta yuklaydi.

Migratsiyalar **orqaga mos** yoziladi (ustun avval qoʻshiladi, eski kod ishlatmay qolgach keyingi relizda
oʻchiriladi) — yangilash paytida eski API yangi baza bilan bir necha soniya ishlaydi.

| Parametr | Qachon |
| --- | --- |
| `--force` | Shu versiyani qayta yigʻib chiqarish — masalan, `.env` da domen yoki `DEPLOY_ENV` oʻzgarganda (sayt va admin build qiymatlari) |
| `--with-infra` | PostgreSQL, Redis yoki MinIO sozlamasi (image, xotira, parol) oʻzgarganda — ular qayta yaratiladi, API bir necha soniya (MinIO paroli almashganda ~15 soniya) 503 qaytaradi. Kerak boʻlsa `update.sh` oʻzi ogohlantiradi |
| `--refresh-images` | Har oy: asos image'lar va PostgreSQL/Redis/MinIO/certbot ning xavfsizlik yangilanishlari ([Xavfsizlik yangilanishlari](#xavfsizlik-yangilanishlari-har-oy)) |
| `--skip-backup` | **Faqat favqulodda**: deploydan oldingi baza zaxirasisiz (masalan, disk toʻlgan va tuzatish shoshilinch). history.log ga yoziladi |
| `--no-fetch REF` | GitHub ishlamasa (pastda) |

**GitHub ishlamasa** (OPS-02 C3). Dasturchi kompyuterida:

```bash
git bundle create tarvuz.bundle origin/main ^$(ssh deploy@SERVER git -C /opt/tarvuz rev-parse HEAD)
scp tarvuz.bundle deploy@SERVER:/tmp/
```

Serverda (bundle ichida ref `refs/remotes/origin/main` nomi bilan saqlanadi):
`git -C /opt/tarvuz fetch /tmp/tarvuz.bundle refs/remotes/origin/main:refs/remotes/origin/main && deploy/update.sh --no-fetch`.

**Staging avtomatik** (OPS-02 TC2). Staging serverida bir marta, root bilan:
`ssh root@STAGING_IP /opt/tarvuz/deploy/install-timers.sh --auto-deploy` — har 5 daqiqada `DEPLOY_BRANCH` (staging'da
`test`) tekshiriladi, yangi commit boʻlsa chiqariladi (xabar Telegram'ga). Yiqilgan commit qayta-qayta urinilmaydi —
keyingi commit kutiladi. Production'da bu taymer oʻrnatilmaydi: production faqat qoʻlda, `deploy/update.sh` bilan
(OPS-02 TC3).

## Orqaga qaytarish

```bash
deploy/rollback.sh             # oxirgi deploydan oldingi versiya (1–2 daqiqa, qayta yigʻishsiz, sayt toʻxtamaydi)
deploy/rollback.sh 1a2b3c4d5e6f  # aniq versiya — roʻyxat: deploy/status.sh yoki deploy/.state/history.log
```

Baza orqaga qaytmaydi (migratsiyalar orqaga mos) — shuning uchun orqaga qaytarishda zaxira ham, migratsiya ham yoʻq:
boshqa joy (zaxira xotirasi) ishlamay qolgan paytda ham bir-ikki daqiqada bajariladi. Eski kod yangi baza bilan
ishlamasa (kamdan-kam): deploydan oldingi baza zaxirasidan tiklash — `deploy/restore.sh --list` va
`deploy/restore.sh predeploy/<sana> -i KALIT --db-only` ([Tiklash](#tiklash)); bu nusxadan keyingi buyurtmalar yoʻqoladi.

## Migratsiya yiqilsa

Prisma migratsiyasi tranzaksiyasiz: yiqilsa, uning bir qismi bazada qoladi va `_prisma_migrations` da «tugallanmagan»
yozuv paydo boʻladi. Natija:

- Sayt **eski versiyada ishlab turadi** (konteynerlar almashtirilmagan; eski API qayta ishga tushsa ham — server qayta
  yoqilsa ham — ishlaydi, chunki konteyner ishga tushganda migratsiya qilmaydi).
- Telegram xabarida sabab va deploydan oldingi zaxira nomi (`predeploy/<sana>`) boʻladi.
- Keyingi har bir `update.sh` (staging'da avtomatik yangilanish ham) shu migratsiyada `P3009` bilan toʻxtaydi — quyidagi
  ikki yoʻldan biri bajarilmaguncha.

Tuzatish (`deploy` bilan, `/opt/tarvuz` da):

1. Xatoni koʻrish: `deploy/update.sh` chiqishi yoki
   `deploy/dc.sh run --rm --no-deps api npx prisma migrate status`.
2. **A yoʻl — bazani deploydan oldingi holatga qaytarish** (eng ishonchli; zaxira bir necha daqiqa oldin olingan, shu
   orada tushgan buyurtmalar yoʻqoladi — ularni Telegram xabarlaridan qayta kiritish mumkin):

   ```bash
   deploy/restore.sh --list                                   # predeploy/<sana> — xabardagi nom
   deploy/restore.sh predeploy/<sana> -i ~/zaxira-kaliti.txt --db-only
   ```

   Tiklash paytida sayt ~1 daqiqa ishlamaydi. Keyin migratsiyani kodda tuzatib, odatdagidek `deploy/update.sh`.
3. **B yoʻl — qoʻlda tozalash** (buyurtmalar yoʻqolmasin desa; dasturchi bajaradi): yiqilgan migratsiya faylidagi
   qaysi buyruqlar bajarilganini koʻrib, ularni bazada qoʻlda bekor qilish (`deploy/dc.sh exec postgres psql -U nafis
   nafis`), keyin migratsiyani «qaytarilgan» deb belgilash:

   ```bash
   deploy/dc.sh run --rm --no-deps api npx prisma migrate resolve --rolled-back <migratsiya_nomi>
   ```

   Keyin migratsiyani kodda tuzatib, `deploy/update.sh`.

## SSL

| Buyruq | |
| --- | --- |
| `deploy/certs.sh issue` | Birinchi marta yoki domen qoʻshilganda (bitta sertifikat — hamma domen) |
| `deploy/certs.sh issue --staging` | Let's Encrypt sinov CA si (cheklovlarga tushmaslik uchun avval shu) |
| `deploy/certs.sh renew --dry-run` | Yangilash sinovi (OPS-01 TC6). certbot uni har doim Let's Encrypt sinov CA siga yuboradi — haqiqiy sertifikat va limitlarga tegmaydi |
| `deploy/certs.sh status` | Qaysi sertifikat, domenlar, tugash sanasi |

`LETSENCRYPT_EMAIL` ixtiyoriy (Let's Encrypt hisobining aloqa manzili). Let's Encrypt 2025-yildan muddat tugashi
haqida xat yubormaydi — ogohlantirishni `certs.sh renew` oʻzi beradi (14 kundan kam qolsa Telegram). certbot ning
batafsil logi alohida hajmda saqlanadi: `deploy/dc.sh run --rm --entrypoint tail certbot -n 100 /var/log/letsencrypt/letsencrypt.log`.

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
| Qancha | Boshqa joyda 14 kunlik (15-kuni eng eskisi oʻchadi — skript yoki provayderning muddat qoidasi), serverda 3 ta; deploydan oldingilar — 10 ta |
| Tekshiruv | Har faylning SHA256 si, boshqa joyga nusxadan keyin `rclone check`, manifestda mahsulot/buyurtma soni |
| Xabar | Yiqilsa yoki joy yetmasa — Telegram (kunlik: `journalctl -u nafis-backup`). Deploydan oldingi nusxa boshqa joyga ketmasa — ogohlantirish, deploy davom etadi |

Kunlik zaxira tunda ishlaydi. Uning systemd xizmati past ustuvorlikda, lekin konteyner ichidagi ogʻir ish (`pg_dump`,
rasmlar arxivi, shifrlash) oddiy ustuvorlikda — katta rasm/video arxivida sayt shu daqiqalarda biroz sekinlashishi
mumkin. Joy oldindan tekshiriladi. Boshqa joy javob bermasa rclone
chaqiruvi umumiy vaqt bilan cheklangan: deploydan oldingi zaxirada 2 daqiqa (deploy kutib turadi), kunlikda 2 soat
(katta rasm/video arxivi uchun) — keyin kunlik zaxira «❌» xabari bilan tugaydi, serverdagi nusxa qoladi.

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
`key_file` ([rclone hujjati](https://rclone.org/docs/)). Tekshirish: `deploy/backup.sh manual` → «Boshqa joyga nusxalandi».

**Kalit huquqlari — server buzilsa ham zaxira qolsin** (tavsiya etiladi): serverga **faqat oʻqish, roʻyxat va yozish**
huquqi bor, oʻchirish huquqi yoʻq, faqat shu bucketga cheklangan kalit bering; provayder panelida bucketga
**versiyalash** (yoki Object Lock) va **muddat qoidasi** (lifecycle: 15 kundan eski obyektlar oʻchirilsin) yoqing;
`.env` da `BACKUP_REMOTE_PRUNE=false`. Shunda serverga kirgan begona ham boshqa joydagi zaxirani oʻchira olmaydi.
Provayderda muddat qoidasi boʻlmasa — `BACKUP_REMOTE_PRUNE=true` (sukut) va kalitga oʻchirish huquqi ham kerak; oʻchirish
yiqilsa zaxira baribir olinadi, Telegram'ga «⚠️» ogohlantirish keladi.

## Tiklash

Yopiq kalit vaqtincha serverga olib kelinadi va ishdan keyin oʻchiriladi:

```bash
nano ~/zaxira-kaliti.txt && chmod 600 ~/zaxira-kaliti.txt     # parol menejeridan AGE-SECRET-KEY-1… qatori
deploy/restore.sh --list
deploy/restore.sh latest -i ~/zaxira-kaliti.txt                # eng yangi kunlik (boshqa joydan)
shred -u ~/zaxira-kaliti.txt
```

Skript: nusxani oladi va SHA256 ni tekshiradi → kalit mosligini tekshiradi → «ha» deb tasdiqlashni soʻraydi → sayt
va API ni toʻxtatadi → bazani qayta yaratib tiklaydi (obyektlar ilova roliga oʻtkaziladi) → MinIO hajmini tozalab
tiklaydi → migratsiya (nusxa eskiroq versiyadan boʻlsa) → API va saytni ishga tushiradi → mahsulot va buyurtma sonini
manifest bilan solishtiradi → boshqa joydan yuklangan nusxani serverdan oʻchiradi. `--db-only`, `--media-only` — faqat
bittasi.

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
4. `deploy/certs.sh issue`, `deploy/create-admin.sh` shart emas (adminlar bazada), taymerlar — 1-qadamda oʻrnatilmagan
   boʻlsa `ssh root@SERVER_IP /opt/tarvuz/deploy/install-timers.sh`, [tekshiruv](#deploydan-keyingi-tekshiruv).

Tiklash sinovi har 3 oyda takrorlanadi (OPS-03 «tiklash sinovdan oʻtgan»): staging serverda (u production'ning
haqiqiy maʼlumotlari bilan ishlaydi — staging paroli kuchli boʻlsin, sinovdan keyin baza va rasmlar
`deploy/restore.sh` bilan sinov maʼlumotlariga qaytariladi yoki staging oʻchiriladi) yoki vaqtinchalik alohida serverda.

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

- Sayt, admin va API **Basic parol** bilan yopiq (parol kamida 16 belgi). Parolsiz qoladi: Let's Encrypt tekshiruvi,
  `/healthz`, `/health/live`, rasmlar (`/media/`, sayt rasm optimizatori uchun).
- Brauzer boshqa domenga (API) Basic parolni oʻzi yubormaydi, shuning uchun API ga:
  - **admin panel** — parol bilan ochilgan admin sahifasi brauzerga «staging kaliti» cookie'sini beradi (`tarvuz_staging`,
    HttpOnly, Secure, `Domain=staging.tarvuzmarket.uz`); admin panel API ga shu cookie bilan murojaat qiladi. Kalit
    login va paroldan hosil qilinadi — parol almashsa eskisi ishlamaydi;
  - **sayt** — brauzerdan faqat ochiq doʻkon manzillari (`/catalog`, `/cart`, `/orders`, `/site`, `/track`) sayt yoki
    admin `Origin` sarlavhasi bilan parolsiz. `Origin` ni istalgan dastur yozishi mumkin — bu himoya emas, lekin bu
    manzillar productionda ham hammaga ochiq;
  - qolgani (`/admin/…`, `/docs`, `/feeds/…`) — faqat parol yoki kalit bilan. Swagger staging'da yoqilsa
    (`SWAGGER_ENABLED=true`) — parol ortida.
- `X-Robots-Tag: noindex` hamma javobda, `robots.txt` — `Disallow: /` (`SITE_INDEXING=false`).
- Meta Pixel faqat `META_PIXEL_ID` (test Pixel) bilan, boʻsh boʻlsa oʻchiq.
- Sinov maʼlumotlari: `deploy/dc.sh exec api node dist/prisma/seed/main.js --force` (parollar ekranga chiqadi).
- Avtomatik yangilanish: `ssh root@STAGING_IP /opt/tarvuz/deploy/install-timers.sh --auto-deploy` ([Yangilash](#yangilash)).
- Yuklama testi (QA-04) — staging'da, Basic parol bilan (k6/locust da `Authorization: Basic …`).

## Xavfsizlik yangilanishlari (har oy)

Ubuntu paketlarining xavfsizlik yangilanishlari avtomatik (unattended-upgrades). Avtomatik **emas** (oyda bir marta,
kechasi, ~10 daqiqa):

1. **Docker va server paketlari** (Docker rasmiy reposi avtomatik yangilanishga kirmaydi):

   ```bash
   ssh root@SERVER_IP 'apt-get update && apt-get -y upgrade && (test -f /var/run/reboot-required && echo "QAYTA YOQISH KERAK" || true)'
   ```

   Docker yangilanganda konteynerlar toʻxtamaydi (`live-restore`). «QAYTA YOQISH KERAK» chiqsa — kechasi
   `ssh root@SERVER_IP reboot` (hammasi oʻzi turadi, ~1–2 daqiqa).
2. **Konteyner image'lari** — asos image'lar (node, nginx/OpenSSL, alpine) va PostgreSQL, Redis, MinIO, certbot:

   ```bash
   deploy/update.sh --refresh-images
   ```

   Hozirgi versiya yangi asoslar bilan qayta yigʻiladi va toʻxtovsiz almashtiriladi; PostgreSQL, Redis, MinIO yangi
   image bilan qayta yaratiladi (API bir necha soniya 503), proksi qayta yaratiladi (bir necha soniya uzilish). Olingan aniq
   versiyalar (digest) `deploy/.state/history.log` dagi `refresh-images` qatorida. Yangi versiya muammo qilsa — `.env`
   da oldingi digest bilan mahkamlash (`MINIO_IMAGE=cgr.dev/chainguard/minio@sha256:…`, `POSTGRES_IMAGE=…`) va
   `deploy/update.sh --force --with-infra`.

## Kundalik buyruqlar

| Buyruq | |
| --- | --- |
| `deploy/status.sh` | Versiya, oxirgi amallar, konteynerlar, sertifikat, zaxira, disk |
| `deploy/dc.sh ps` | Konteynerlar holati |
| `deploy/dc.sh logs -f --tail 100 api` | Log (`web`, `admin`, `proxy`, `postgres`, `redis`, `minio`) |
| `deploy/dc.sh restart web` | Bitta xizmatni qayta ishga tushirish (bir necha soniya uzilish) |
| `deploy/dc.sh exec postgres psql -U nafis nafis` | Baza konsoli (superuser) |
| `deploy/create-admin.sh LOGIN` | Admin yaratish yoki parolini tiklash (seanslari yopiladi; rol va ism oʻzgarmaydi) |
| `deploy/backup.sh manual` | Qoʻlda zaxira |
| `deploy/update.sh --refresh-images` | Har oy: image'lar xavfsizlik yangilanishlari bilan ([yuqorida](#xavfsizlik-yangilanishlari-har-oy)) |
| `deploy/notify.sh "matn"` | Telegram'ni sinash |
| `journalctl -u nafis-backup -n 50` | Kunlik zaxira logi (`nafis-certs` — SSL) |

Konteynerlar `restart: unless-stopped`: jarayon yiqilsa yoki server qayta yoqilsa oʻzi turadi (OPS-01 TC4, C2).
Jarayon ishlab turib osilib qolsa, Docker uni oʻzi qayta ishga tushirmaydi: `deploy/dc.sh ps` da `unhealthy`
koʻrinadi, `deploy/dc.sh restart api` (yoki `web`, `admin`) bilan qayta ishga tushiriladi. Loglar
aylantiriladi (har xizmat 50 MB gacha).

## Parolni almashtirish

| Nima | Qanday |
| --- | --- |
| Admin paroli | Admin panelda yoki `deploy/create-admin.sh LOGIN` |
| `BASIC_AUTH_PASSWORD` (staging) | `.env` da oʻzgartirib `deploy/update.sh --force` (proksi qayta yaratiladi; eski staging kaliti ishlamay qoladi — admin sahifasini parol bilan qayta oching) |
| `POSTGRES_APP_PASSWORD` | `.env` da oʻzgartirib `deploy/update.sh --force` — rol paroli avtomatik almashadi, keyin API yangi parol bilan almashtiriladi (eski API ochiq ulanishlari bilan oxirigacha ishlaydi) |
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
| Migratsiya yiqildi (`P3018`, keyingi deploylarda `P3009`) | [Migratsiya yiqilsa](#migratsiya-yiqilsa) |
| «Zaxira boshqa joyga nusxalanmadi» | Provayder/kalit: `deploy/restore.sh --list` (boshqa joydagi nusxalar roʻyxati; ulanish yoki kalit xatosi shu yerda koʻrinadi). Deploy va orqaga qaytarish bunga bogʻliq emas; serverdagi nusxa bor |
| Deploydan oldingi zaxira **serverda** olinmadi (disk toʻlgan) | Joy boʻshatish (`docker system prune`, eski zaxiralar); shoshilinch tuzatish boʻlsa — `deploy/update.sh --skip-backup` (oxirgi kunlik zaxira bor boʻlsa) |
| `certs.sh issue`/`renew` yiqildi | DNS (`dig +short`), provayder firewall'ida 80-port, `deploy/dc.sh logs proxy`, certbot logi: `deploy/dc.sh run --rm --entrypoint tail certbot -n 100 /var/log/letsencrypt/letsencrypt.log` |
| Disk toʻldi | `docker system df`, `deploy/dc.sh logs` hajmi; eski image'lar har deployda tozalanadi |
| SSH: «Too many authentication failures» yoki ulanmaydi | `~/.ssh/config` da `IdentitiesOnly yes` ([SSH kalit](#ssh-kalit)); fail2ban bloklagan boʻlsa 1 soat kuting yoki provayder konsolidan `fail2ban-client set sshd unbanip IP` |
| Admin parolini unutdi, Telegram ulanmagan | `deploy/create-admin.sh LOGIN` |

## Deploydan keyingi tekshiruv

Har production deploydan keyin (5 daqiqa) va birinchi oʻrnatishda toʻliq (OPS-01):

| TC | Tekshiruv | Kutiladi |
| --- | --- | --- |
| TC1 | `curl -sI http://tarvuzmarket.uz/uz?x=1` | `301`, `location: https://tarvuzmarket.uz/uz?x=1` |
| TC1 | `curl -sI https://www.tarvuzmarket.uz/a` | `301` → `https://tarvuzmarket.uz/a` |
| TC1 | `curl -sI https://tarvuzmarket.uz/uz` | `200`, `strict-transport-security`, sertifikat xatosiz |
| TC2 | `curl -sI https://admin.tarvuzmarket.uz` va `https://api.tarvuzmarket.uz/health/live` | `200` |
| TC2 | `curl -s -o /dev/null -w '%{http_code}' https://api.tarvuzmarket.uz/health` (baza holati) | `403` (faqat serverning oʻzidan) |
| TC2 | `curl -s -o /dev/null -D - -H 'Origin: https://boshqa.uz' https://api.tarvuzmarket.uz/catalog/categories` | `access-control-allow-origin` **yoʻq** |
| TC3 | Boshqa kompyuterdan: `nmap -Pn -p 22,80,443,3000,4000,5432,6379,9000,9001 SERVER_IP` | faqat 22, 80, 443 `open` |
| TC4 | `ssh root@SERVER_IP reboot` (AWS: `ssh ubuntu@… sudo reboot`), 5 daqiqadan keyin `deploy/status.sh` | hammasi `healthy` |
| TC5 | `ssh -o PubkeyAuthentication=no deploy@SERVER_IP` | `Permission denied (publickey)` |
| TC6 | `deploy/certs.sh renew --dry-run` | «muvaffaqiyatli» |
| TC7 | https://www.ssllabs.com/ssltest/ — `tarvuzmarket.uz` | A yoki A+ |
| TC7 | https://securityheaders.com — sayt va admin | HSTS, CSP, X-Frame-Options, nosniff bor |
| TC8 | Yangilash paytida boshqa oynada `while sleep 0.2; do curl -s -o /dev/null -w '%{http_code}\n' https://tarvuzmarket.uz/healthz; done` | 200 dan boshqa javob 10 soniyadan koʻp emas |
| OPS-02 TC6 | GitHub Actions › «Secret scan» (har PR va dev/main) yoki lokal: `docker run --rm -v "$PWD:/repo:ro" ghcr.io/gitleaks/gitleaks:v8.28.0 git --redact --config /repo/.gitleaks.toml /repo` | «no leaks found» |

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
docker build -t tarvuz-smoke/backup:latest deploy/backup   # prepare.sh uchun (age-keygen)
deploy/smoke/prepare.sh /tmp/tarvuz-smoke          # haqiqiy domen nomlari, parollar, sinov CA si, age kaliti, rclone.conf (chmod 600)
export NAFIS_ENV_FILE=/tmp/tarvuz-smoke/env NAFIS_COMPOSE_EXTRA=$PWD/deploy/smoke/compose.smoke.yml
python3 deploy/smoke/mock-telegram.py 18081 /tmp/tarvuz-smoke/telegram.log &   # Telegram oʻrniga
deploy/dc.sh up -d offsite                         # zaxira uchun «boshqa joy» (S3-mos MinIO)
deploy/update.sh                                   # loyiha tarvuz-smoke, faqat 127.0.0.1:18080/18443
(umask 077; deploy/dc.sh exec -T -e SEED_ADMIN_PASSWORD="$(grep ^SEED_ADMIN_PASSWORD= "$NAFIS_ENV_FILE" | cut -d= -f2)" \
  api node dist/prisma/seed/main.js --force > /tmp/tarvuz-smoke/seed.txt)      # chiqishda parollar — faqat faylga
deploy/smoke/checks.sh                             # HTTP, TLS, sarlavhalar, CORS, cookie, rasmlar, IP, portlar…
deploy/dc.sh --profile acme up -d pebble           # SSL sinovi uchun (ixtiyoriy, Let's Encrypt oʻrniga)
deploy/dc.sh --profile tools --profile acme down -v --remove-orphans          # oxirida (loyiha tarvuz-smoke)
docker images 'tarvuz-smoke/*' -q | sort -u | xargs -r docker rmi -f          # sinov image'lari
```

Domenlar haqiqiy (`tarvuzmarket.uz`, `www.`, `admin.`, `api.`) — `checks.sh` ularni `curl --resolve` bilan 127.0.0.1 ga
yoʻnaltiradi, DNS va `/etc/hosts` ga tegilmaydi. `update.sh` eski image'larni faqat commit tegi (12 belgili hex)
boʻyicha tozalaydi — `latest` kabi qoʻlda qoʻyilgan teglar qoladi.

`compose.smoke.yml` serverda tabiiy boʻlgan narsalarni taqlid qiladi: ochiq IP dagi tarmoq (Next.js rasm
optimizatori shaxsiy IP dan rasm olmaydi), sinov CA si (Let's Encrypt oʻrniga), `offsite` MinIO (zaxira uchun
boshqa joy) va Pebble (sinov ACME serveri). Production fayllari oʻzgarmaydi.

Oxirgi lokal sinov natijalari (2026-12-16, dasturchi kompyuterida Docker bilan). Jadval review tuzatishlaridan
**oldingi** versiyada (94e1c37) olingan; tuzatishlardan keyin smoke toʻliq qayta oʻtkazilmagan. Keyin oʻzgarganlar:
staging'da `/health` endi faqat ichki tarmoqdan ochiladi (tashqi tekshiruv — `/health/live`), staging API paroli
faqat sayt sahifalari uchun Origin bilan yoki admin cookie'si bilan oʻtadi, proksi toʻxtash vaqti 3 soniyaga
qisqardi, `checks.sh` ga yangi tekshiruvlar qoʻshildi (shuning uchun OK soni endi boshqacha boʻladi).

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
| SSL (Pebble — sinov ACME serveri) | Sertifikatsiz proksi self-signed bilan turdi; `certs.sh issue` — 4 domen uchun bitta sertifikat; muddati kelmaganda `renew` reload qilmaydi; majburiy yangilashdan keyin `certs.sh renew` nginx ni reload qildi (yangi seriya raqami). `renew --dry-run` lokal sinab boʻlmaydi (u doim Let's Encrypt sinov CA siga boradi) — serverda TC6 |
| `create-admin.sh` | Yangi login (stdin), kirish 200; parol tiklanganda eski seans va eski parol 401, yangisi 200, rol va ism oʻzgarmadi |
| `server-setup.sh`, `install-timers.sh` | `ubuntu:24.04` konteynerida (tizim buyruqlari soxta): kalitsiz parol bilan kirish oʻchmaydi, yaroqsiz kalit rad etiladi, qayta ishga tushirish xavfsiz; `systemd-analyze verify` — xatosiz |
| `S3_SECRET_KEY` almashtirish | `.env` + `update.sh --force --with-infra`: rasm yuklash va zaxira ishladi |

Lokal sinovda tekshirib boʻlmaydiganlar — serverda: SSL Labs bahosi (TC7), haqiqiy Let's Encrypt va `renew --dry-run`
(TC6), tashqi `nmap` (TC3), `reboot` (TC4), SSH parol bilan kirish (TC5).
