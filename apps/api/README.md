# Tarvuz market API

Do'kon sayti va admin panel uchun backend: NestJS 12, Prisma 7 (PostgreSQL), Redis + BullMQ, S3 (MinIO).

## Tez ishga tushirish (~10 daqiqa)

Kerak: Node.js 24 (`.nvmrc`), Docker + Docker Compose. Mac'da Docker Desktop o'rniga Colima ham bo'ladi:

```bash
brew install colima docker docker-compose && colima start --cpu 2 --memory 2
```

### 1-usul: hammasi Docker'da

Repo ildizida:

```bash
docker compose up -d --build
curl localhost:4000/health
```

Javob `{"status":"ok","checks":{"database":"ok","redis":"ok","storage":"ok"},...}` bo'lsa, hammasi ishlayapti. Swagger: <http://localhost:4000/docs>.

### 2-usul: API kompyuterda, xizmatlar Docker'da (kundalik ish uchun)

```bash
# repo ildizida
docker compose up -d postgres redis minio

# apps/api ichida
cp .env.example .env
npm install
npm run db:migrate
npm run db:seed      # sinov ma'lumotlari: kategoriyalar, 50 mahsulot, aksiyalar, buyurtmalar, 2 admin
npm run start:dev
```

API: <http://localhost:4000>, Swagger: <http://localhost:4000/docs>.

Portlar boshqa dastur bilan to'qnashsa, repo ildizidagi `.env` da o'zgartiring (`.env.example` ga qarang) va `apps/api/.env` dagi URL'larni moslang.

## Buyruqlar

| Buyruq | Nima qiladi |
| --- | --- |
| `npm run start:dev` | API'ni o'zgarishlarni kuzatib ishga tushiradi |
| `npm run build` | Prisma klientini yaratadi va `dist/` ga yig'adi |
| `npm run lint` | Kod tekshiruvi (oxlint, ogohlantirish ham xato hisoblanadi) |
| `npm run typecheck` | TypeScript tekshiruvi |
| `npm test` | Unit testlar (tashqi xizmatlarsiz) |
| `npm run test:e2e` | Haqiqiy baza, Redis va MinIO bilan testlar (avval `docker compose up -d postgres redis minio`). Alohida `nafis_test` bazasida — ish bazasiga tegmaydi |
| `npm run db:migrate` | Migratsiyalarni qo'llaydi (qayta ishga tushirilsa ham xavfsiz) |
| `npm run db:migrate:dev -- --name <nom>` | Sxema o'zgargach yangi migratsiya yaratadi |
| `npm run db:seed` | Sinov ma'lumotlari (baza bo'sh bo'lsa). `-- --reset` — tozalab qayta to'ldiradi |
| `npm run db:studio` | Bazani brauzerda ko'rish |

Ma'lumotlar modeli, qoidalar va indekslar: [docs/database.md](../../docs/database.md).

## Muhit o'zgaruvchilari

To'liq ro'yxat va izohlar — [.env.example](.env.example). Majburiy kalit yetishmasa yoki noto'g'ri bo'lsa, API ishga tushmaydi va qaysi kalit ekanini aytadi:

```text
Muhit o'zgaruvchilari noto'g'ri yoki yetishmaydi (.env.example ga qarang):
  - DATABASE_URL: majburiy, masalan: postgresql://nafis:nafis@localhost:5433/nafis
```

## Admin kirish va rollar (BE-03)

- **Kirish:** `POST /admin/auth/login` → `nafis_admin` cookie (HttpOnly, SameSite=Strict, `Path=/admin`). Bazada token emas, uning SHA-256 hash'i (`admin_sessions`). «Eslab qolish» (`remember: true`) — 30 kunlik doimiy cookie, aks holda brauzer yopilganda chiqadi (12 soat harakatsizlik, ko'pi bilan 24 soat).
- **Blok:** bitta login bo'yicha 5 ta noto'g'ri urinish → 15 daqiqa (429, `Retry-After`). Mavjud bo'lmagan login ham xuddi shunday javob oladi. Bitta IP'dan 15 daqiqada 30 tadan ko'p urinish → 429.
- **Chiqish:** `POST /admin/auth/logout` (shu qurilma), `POST /admin/auth/logout-all` (hamma qurilmalar).
- **Parolni tiklash** (Telegram orqali, 3 qadam): `password-reset/request` → bot adminning shaxsiy chatiga 6 xonali kod yuboradi (10 daqiqa, 5 urinish, qayta so'rash 45 soniyadan keyin) → `password-reset/verify` → `password-reset/confirm`. Telegram ulanmagan adminga Administrator `PUT /admin/admins/:id/password` bilan yangi parol beradi.
- **Rollar:** `admin/...` controllerlari **sukut bo'yicha faqat Administrator** uchun. Menejerga ochiladigan bo'lim buni aniq yozadi:

  ```ts
  @Roles(AdminRole.ADMIN, AdminRole.MANAGER) // mahsulot, aksiya, buyurtma, dashboard
  @Controller('admin/products')
  ```

  Ochiq yo'l (kirish, tiklash) — `@Public()`. Kirgan admin — `@CurrentAdmin()`.
- **CSRF:** `/admin` ga o'zgartiruvchi so'rov faqat `ADMIN_ORIGINS` dagi manzildan (yoki API'ning o'zidan, masalan Swagger) qabul qilinadi; begona `Origin`/`Referer` → 403.
- **Swagger'da sinash:** `/docs` → `POST /admin/auth/login` → cookie brauzerda saqlanadi, qolgan admin endpointlari ishlaydi.
- Seed adminlari: `admin` (Administrator) va `menejer` (Menejer), parollar `.env` dagi `SEED_*_PASSWORD` dan.

## Mahsulotlar (BE-05)

**Admin** (`/admin/products`, Administrator va Menejer):

- Ro'yxat: qidiruv (nom, artikul, brend yoki qidiruv so'zlari, `oʻ`/`o‘` farqsiz), holat, kategoriya (bolalari bilan), qoldiq (`in`/`low`/`out`), aksiyadagilar; saralash; `statusCounts` — tablar uchun. Excel: `/admin/products/export`.
- Yaratish — standart bo'yicha qoralama; artikul bo'sh bo'lsa `NF-1051…`, havola nomdan. Nashr qilish uchun nom, kategoriya va narx > 0 shart.
- Tahrirlash (`PATCH`) — `version` majburiy: boshqa admin orada saqlagan bo'lsa 409 `VERSION_CONFLICT`. Nom o'zgarsa havola ham o'zgaradi, eskisi saytda 301 bilan yangisiga olib boradi (bir sakrashda). Narx o'zgarsa chegirmali narx faol aksiya bo'yicha qayta hisoblanadi.
- Javobda `warnings` — masalan narx yoki chegirmali narx tannarxdan past.
- **Qidiruv so'zlari** (`searchKeywords`, 500 belgigacha, vergul bilan; bo'sh — `null`) — sinonimlar («смазка, lubrikant»): saytda ko'rinmaydi, `search_text` ga qo'shiladi ([docs/search.md](../../docs/search.md)); nusxaga o'tadi, jurnalga yoziladi.
- Nusxa (`POST :id/duplicate`), avtosaqlash (`PUT :id/draft` — saytdagi mahsulotga tegmaydi), ommaviy amal (`POST bulk`: publish, hide, draft, delete, setCategory — xatolar mahsulot bo'yicha qaytadi).
- Har bir o'zgarish jurnalga yoziladi (eski → yangi; katta matnlar o'rniga qisqa belgi).

**Sayt** (`/catalog/products`, ochiq):

- Ro'yxat: `category` (slug, ota — bolalari bilan), `priceFrom`/`priceTo` (chegirmali narx bo'yicha), `inStock`, `onSale`, `promotion`, `isNew`, `isHit`; `sort`: `popular`, `cheap`, `expensive`, `new`; `facets` — filtr oynasi uchun.
- «Yana yuklash»: `exclude=12,5,7` (ko'pi bilan 500 id) — saytda ko'rsatilganlar ro'yxatdan va `total` dan chiqariladi (`facets` o'zgarmaydi). `popular` tartibi har buyurtmada o'zgaradi: `page=2` bilan yuqoriga chiqqan mahsulot tushib qolardi, `exclude` + `page=1` bilan — yo'q.
- Mahsulot: `/catalog/products/:slug?lang=uz|ru`. Eski havola → 301, `Location` da query (utm) o'zgarmaydi. Qoralama va yashirilgan → 404. `/catalog/products/:slug/similar` — shu kategoriyadan.
- Mavjudlik: Bor / Kam qoldi (≤ 5) / Buyurtma asosida / Tugagan; `canOrder`, `maxQuantity`.
- Javoblar ruxsat etilgan maydonlar ro'yxatidan quriladi — tannarx va ichki maydonlar chiqmaydi.
- Rasm manzili: `MEDIA_PUBLIC_URL` (bo'sh bo'lsa `S3_ENDPOINT/S3_BUCKET`).

## Rasm va fayl yuklash (BE-06)

`POST /admin/media` — `multipart/form-data`, maydon `files`, bir martada 1–10 ta (Administrator va Menejer). Mahsulot rasmlari, kategoriya ikonkasi, banner, muharrir ichidagi rasm va video — hammasi shu yerdan.

- **Tur ichidagi baytlar bo'yicha** (nomi va brauzer aytgan turi hisobga olinmaydi):

  | Tur | Hajm | Qanday saqlanadi |
  | --- | --- | --- |
  | JPG, PNG, WebP, AVIF | 15 MB gacha | tozalanadi (pastga qarang) |
  | SVG | 1 MB gacha | skript, hodisa, tashqi havola yoki ENTITY bo'lsa — rad; xavfsizi PNG ga aylantiriladi, asl SVG saqlanmaydi |
  | MP4, WebM | 50 MB gacha | o'zgarishsiz |

  - `.jpg` deb nomlangan `.exe` — 415. HEIC, GIF, MOV — 415, nima qilish kerakligi bilan.
  - Kattasi — 413, buzilgan rasm — 400.
  - Bittasi yaroqsiz bo'lsa, hech biri saqlanmaydi; xatoda qaysi fayl ekani aytiladi. Javob tartibi yuborilgan tartibda.
- **Yuklashda (darhol):**
  - rasm EXIF bo'yicha to'g'ri holatga keltiriladi;
  - **GPS va boshqa metadata olib tashlanadi**;
  - 2560 px dan kattasi kichraytiriladi;
  - `url` darhol ishlaydi.
- **Fon navbatida** (`media`, bir vaqtda bitta):
  - WebP va AVIF 400/800/1200/1600 px (asl rasmdan katta emas);
  - OG-rasm 1200×630 JPEG (mahsulot to'liq va markazda, chetlari oq).
- **Siqish yiqilsa:** 4 marta qayta uriniladi (`MEDIA_RETRY_DELAY_MS`, ikki barobar oshadi). Oxirida `FAILED` va `error`; asl rasm baribir ko'rinadi.
- **Fayllar** `media/YYYY/MM/<uuid>/` papkasida: `original.*`, `w800.webp`, `og.jpg`…
  - `Cache-Control: public, max-age=31536000, immutable` (nom har yuklashda yangi).
  - Bucket o'qish uchun ochiq (faqat GetObject) — API ishga tushganda o'zi sozlaydi.
- **Saytda:** mahsulot rasmida `sources` (`<picture>` uchun AVIF va WebP `srcset`), mahsulot sahifasida `seo.ogImage` (asosiy rasmdan). Admin ro'yxatida `thumbnailUrl` (eng kichik WebP).
- **Tozalash:**
  - mahsulot o'chirilsa, uning rasmlari va tavsifidagi fayllar o'chadi (xotiradan ham), agar boshqa joyda ishlatilmasa. Nusxa olingan mahsulot bir xil rasmni ishlatadi.
  - Har kuni 03:30 (Toshkent) hech qayerga bog'lanmagan 24 soatdan eski yuklamalar o'chadi. «Ishlatilmoqda» degani: mahsulot rasmi, ikonka, banner yoki muharrir matni ichida (tavsif, sahifa, shablon, sozlama, qoralama).
  - `DELETE /admin/media/:id` — ishlatilmayotganini qo'lda o'chirish (aks holda 409).
- **Productionda (OPS-01):**
  - nginx'da `client_max_body_size` yuklash uchun yetarli bo'lsin (10 ta katta fayl);
  - video metadata'si (GPS) tozalanmaydi — ffmpeg kerak bo'lsa alohida karta.

## Kategoriyalar (BE-07)

**Admin** (`/admin/categories`): o'qish — Administrator va Menejer (mahsulot formasi uchun), o'zgartirish — faqat Administrator.

- Daraxt mahsulotlar soni bilan: `productCount` (hamma holat) va `publishedCount`; ota — bolalari bilan birga.
- Qo'shish (havola nomdan, tartibda oxiriga), tahrirlash (boshqa otaga ko'chirish — oxiriga), `PUT /admin/categories/order` — sudrab tartiblash.
- Faqat 2 daraja: ichki kategoriyaga bola qo'shib bo'lmaydi, bolasi bor kategoriyani bola qilib bo'lmaydi (bazada trigger ham bor).
- Havola faqat aniq o'zgartirilganda o'zgaradi; eskisi 301 bilan yangisiga olib boradi.
- O'chirish: ichida kategoriya bo'lsa — 409; mahsulotlari bo'lsa — 409 va soni, `?moveProductsTo=<id>` bilan mahsulotlar ko'chiriladi (har biri jurnalga).

**Sayt** (`/catalog/categories`):

- Menyu daraxti: ko'rinadigan kategoriyalar, tartib bo'yicha, nashr etilgan mahsulotlar soni bilan; `showOnHome` — bosh sahifadagi qator.
- **Qoida:** bo'sh kategoriya menyuda ko'rinmaydi (`includeEmpty=true` — hammasi); to'g'ridan-to'g'ri havolada sahifa ochiladi.
- Yashirilgan kategoriya (yoki otasi yashirilgan) — menyuda, sahifada va katalog ro'yxatida yo'q; ichidagi mahsulot o'z havolasida ochiladi.
- `/catalog/categories/:slug` — nom, non ushoqlari, bolalar, `seo` (`title` — admin kiritgan sarlavha yoki kategoriya nomi, `description` — admin kiritgan tavsif yoki `null`; ruschasi bo'sh — o'zbekchasi); eski havola → 301. Katalog filtri (`/catalog/products?category=`) eski havolani ham tushunadi.
- **Qidiruv so'zlari** (`searchKeywords`, admin) — saytda ko'rinmaydi, qidiruvda kategoriya nomidek ishlaydi ([docs/search.md](../../docs/search.md)). SEO maydonlari: `seoTitleUz/Ru` (200), `seoDescriptionUz/Ru` (500); bo'sh satr — `null`. Hammasi jurnalga yoziladi.

## Aksiyalar (BE-08)

- **Yagona hisob** — `PromotionEngine` (`src/promotions`): har bir mahsulotga faol aksiyalardan **eng katta chegirma** qo'yiladi (`products.sale_price`, `active_promotion_id`, `sale_ends_at`; `effective_price` va `discount_percent` — trigger). Chegirmalar qo'shilmaydi. Katalog, mahsulot sahifasi, savat, buyurtma, OG va feed shu ustunlarni o'qiydi.
- Turlar: foiz (1–99), qat'iy summa, yangi narx; yaxlitlash 1 / 1 000 / 10 000 so'mgacha (eng yaqin). Qamrov: mahsulotlar, kategoriyalar (ota — bolalari bilan), butun do'kon.
- **Vaqt:** admin Toshkent vaqtida kiritadi (`2026-12-31T23:59`). Har `PROMOTION_TICK_SECONDS` (30) soniyada va server ishga tushganda tekshiriladi: vaqti kelgani «Faol», tugagani «Tugagan» — «Tizim» nomidan jurnalga. Ikki server bo'lsa ham qayta hisob bitta-bitta (advisory lock).
- Mahsulot yaratilsa, narxi yoki kategoriyasi o'zgarsa, kategoriya ko'chirilsa — narx darhol qayta hisoblanadi.
- **Admin** (`/admin/promotions`, Administrator va Menejer): ro'yxat (holat tablari, tannarx ogohlantirishi), `POST preview` (nechta mahsulotga, saytdagi narx, tannarxdan past, to'qnashuv — saqlamasdan), yaratish, tahrirlash, `disable`/`enable` («Saytda»), o'chirish. Javobda `warnings`.
- **Sayt:** `/catalog/promotions` — faol (mahsulotlari bilan) va «Tez orada»; `/catalog/products?promotion=<id>`, `sort=discount`.

## Buyurtmalar (BE-09)

**Sayt:**

- `POST /cart/quote` — savat: joriy narxlar, chegirma, yetkazish, mavjudlik muammolari (`problems`), «narx o'zgardi» (`priceChanges`) — buyurtma bermasdan.
- `POST /orders` — savat (`CART`), «Bir klikda» (`ONE_CLICK`) va reklama buyurtma sahifasi (`ORDER_PAGE`) uchun bitta endpoint.
  - Narx faqat serverda hisoblanadi; yuborilgan `price` faqat «narx o'zgardi» xabari uchun.
  - Telefon `+998XXXXXXXXX` ko'rinishiga keltiriladi; kuryer tanlansa manzil majburiy.
  - `Idempotency-Key` sarlavhasi — takroriy bosishda o'sha buyurtma qaytadi (200).
  - Bitta IP'dan daqiqada 5 tadan ko'p — 429. Sotuvdan olingan yoki qoldiq yetmagan mahsulot — 409 va `problems` (savat tozalanmaydi).
  - UTM va `fbclid` saqlanadi (uzun qiymat kesiladi). Javobdagi `tracking` — Meta Purchase uchun (`eventId`).
  - Ixtiyoriy `meta: { fbp, fbc, pageUrl }` — Conversions API uchun (META-03); noto'g'ri bo'lsa e'tiborga olinmaydi.
- Yetkazish narxi sozlamalardan (`delivery`): olib ketish bepul, kuryer — Toshkent narxi, `freeFrom` dan yuqori bepul; usul tanlanmasa — menejer bilan kelishiladi.

**Admin** (`/admin/orders`, Administrator va Menejer):

- Ro'yxat: holat, sana (Toshkent kuni), manba, `utmSource` (`direct` — UTMsiz), qidiruv (ism, telefon yoki uning oxirgi raqamlari, raqam); `total` va `totalSum` — filtrga mos son va summa; Excel — `/admin/orders/export`.
- `PATCH /admin/orders/:id` (`version` bilan): holat faqat Yangi → Tasdiqlandi → Yuborildi → Yetkazildi, tugamaganini sabab bilan bekor qilish; **qoldiq tasdiqlanganda ayriladi** («Buyurtma asosida»da — bor qismi), bekor qilinsa aynan o'sha qaytadi. Ichki izoh, yetkazish narxi va manzil.
- Yangi buyurtma do'kon Telegram guruhiga navbat orqali (BE-11 ga qarang); Telegram ishlamasa qayta uriniladi, buyurtma baribir saqlangan.

## Reklama buyurtma sahifasi (BE-10)

- `GET /catalog/order-page/:slug?lang=` — `/uz/order/<slug>` uchun hamma narsa bitta so'rovda: mahsulot (narx, chegirma, taymer, mavjudlik, tavsif, to'lov shartlari), afzalliklar va savol-javob (`orderPage` sozlamasi), aloqa (`shop`), huquqiy sahifalar, SEO (`path` — o'zi, `canonicalPath` — mahsulot sahifasi).
- Holat: `AVAILABLE`; `SOLD_OUT` — tugagan («Tugadi», takliflar bilan); `UNAVAILABLE` — sotuvdan olingan (faqat nomi va takliflar). **404 emas**; 404 faqat bunday slug hech qachon bo'lmagan bo'lsa. Eski slug → 301, query (utm, `{{ad.name}}`) o'zgarmaydi.
- Buyurtma — `POST /orders` (`source: ORDER_PAGE`). Qo'shimcha: `onPriceChange: "ask"` — sahifa ochiq turganda narx o'zgargan bo'lsa avval 409 `PRICE_CHANGED`; bir telefondan 1 daqiqada ikkinchi buyurtma → 409 `DUPLICATE_ORDER`, mijoz tasdiqlasa `confirmDuplicate: true` bilan (adminda `samePhoneOrders`).
- `GET /orders/thank-you/:publicToken` — rahmat sahifasi: birinchi ochilishda `purchase.alreadySent = false` (Meta Purchase shunda), keyin `true`. Raqam bilan begona buyurtmani ochib bo'lmaydi; ism, telefon va manzil qaytmaydi.
- `@RateLimit(...)` — ochiq yo'llarda IP bo'yicha cheklov (buyurtma sahifasi 120/daqiqa, rahmat sahifasi 60/daqiqa). **Muhim (OPS-01):** sayt SSR qilganda so'rov Next.js serveridan keladi — mijoz IP'si `X-Forwarded-For` da uzatilishi va API `trust proxy` shunga mos sozlanishi kerak.

## Telegram bot va bildirishnomalar (BE-11)

**Ulash** (Sozlamalar › Telegram, faqat Administrator):

1. @BotFather'da bot yarating va tokenini oling. Botni do'kon guruhiga qo'shing.
2. Guruh chat ID'si: botni guruhga qo'shgach `https://api.telegram.org/bot<TOKEN>/getUpdates` dagi `chat.id` (supergroup uchun `-100…`).
3. `PATCH /admin/settings/telegram` — `botToken`, `chatId`, `notifyNewOrder`, `notifyLowStock` (faqat yuborilgan maydonlar o'zgaradi; `botToken: null` — o'chirish).
   - Token bazada **shifrlangan** (AES-256-GCM, kalit `AUTH_SECRET` dan). Javobda va jurnalda faqat oxirgi 4 belgi.
   - `AUTH_SECRET` almashtirilsa, tokenni qayta kiritish kerak.
   - Sozlamalarda token bo'lmasa `TELEGRAM_BOT_TOKEN` (zaxira) ishlatiladi.
4. `POST /admin/settings/telegram/test` — «Test xabar yuborish». `botToken`/`chatId` berilsa, saqlamasdan sinaydi. Xato bo'lsa, admin tilida va qaysi maydon ekani bilan qaytadi:
   - token noto'g'ri;
   - guruh topilmadi;
   - bot guruhdan chiqarilgan;
   - Telegram javob bermayapti (502).

**Xabarlar:**

- **Yangi buyurtma** — darhol guruhga: raqam, manba (UTM bilan), mijoz, telefon, yetkazish, mahsulotlar, summa, izoh.
  - Oddiy matn — ismdagi `<b>`, `_` xabarni buzmaydi.
  - Telefon `+998…` ko'rinishida, Telegram'da bosiladi.
- **«Qoldiq kam»** — mahsulot chegaradan (`inventory.lowStockThreshold`, standart 3) pastga tushganda bir marta (`products.low_stock_notified_at`).
  - Qachon tekshiriladi: buyurtma tasdiqlanganda yoki qoldiq qo'lda kamaytirilganda.
  - Keyingi buyurtmalarda takrorlanmaydi. Qoldiq to'ldirilgach (bekor qilish, qo'lda ko'paytirish) yana keladi.
  - «Buyurtma asosida» va saytda yo'q mahsulotlar hisobga olinmaydi.
- **Parol tiklash kodi** — faqat o'sha adminning shaxsiy chatiga (`telegramChatId`).
- Bildirishnoma o'chirilgan bo'lsa — xabar ketmaydi.

**Telegram ishlamasa xabar yo'qolmaydi:**

- **Vaqtinchalik xato (tarmoq, 5xx, 429):** qayta uriniladi — oraliq 5 soniyadan oshib boradi, 10 daqiqadan oshmaydi, ~4 soat davomida (`src/telegram/telegram.backoff.ts`). 429 da Telegram aytgan vaqtdan oldin urinilmaydi.
- **Guruh supergroup'ga aylansa:** yangi chat ID o'zi saqlanadi.
- **Doimiy xato (token bekor qilingan, bot guruhdan chiqarilgan):** qayta urinilmaydi.
- **Telegram aynan shu xabarni rad etsa** (juda uzun, bo'sh): qayta yuborilmaydi va umumiy holatni o'zgartirmaydi — guruh ishlayapti. 4096 belgidan uzun matn esa oldindan kesiladi (`fitTelegramText`), shuning uchun 50 qatorli buyurtma ham yetib boradi.
- Natija `settings.telegramStatus` ga yoziladi. `GET /admin/alerts` (Administrator va Menejer) admin panel tepasida ogohlantirish beradi: doimiy xatoda darhol, vaqtinchalikda 5 daqiqadan keyin. Matn guruhga yetmagan xabarlar sonini, ular qachon yuborilishini va 24 soatdan eskilari yuborilmasligini aytadi; Sozlamalar › Telegram kartasi ham shu matnni ko'rsatadi (`status.error.message` + `status.error.note`). `selfHealing` — tuzatadigan narsa yo'q (429; tarmoq va 5xx — 1 soatgacha). `GET /admin/alerts/telegram` — Buyurtmalar sahifasi sarlavhasi uchun (`ON`, `OFF`, `NOT_CONFIGURED`, `FAILING`).
- **Tiklanish o'zi tekshiriladi** (`src/notifications/undelivered.service.ts`): har `TELEGRAM_RECOVERY_SECONDS` (30) soniyada, guruhga yuborish ishlamay turganda (yoki token/guruh almashtirilgach) guruhga yetmagan xabarlardan eng uzoq urinilmagani bitta urinish bilan yuboriladi (biri qayta-qayta yiqilsa ham orqasidagilar to'xtab qolmaydi).
  - Telegram'ga so'rov siyrak: oxirgi xatodan beri uzilish davomiyligining choragi (1–10 daqiqa, 429 da Telegram aytgan vaqtdan kam emas) o'tmaguncha va boshqa xabar yuborilayotgan paytda tekshirilmaydi.
  - Yetmagan xabar qolmagan bo'lsa (masalan, hammasi 24 soatdan eski) — xabarsiz tekshiruv (`getMe` + `getChatMember`): bot qaytarilgan yoki token tuzatilgan bo'lsa holat OK bo'ladi va ogohlantirish yo'qoladi; guruhga hech narsa ketmaydi.
  - Guruhga yuborish yana ishlay boshlaganda (shu tekshiruv, test xabar yoki navbatdagi xabar) oxirgi 24 soatda yaratilgan, yuborilmay qolgan buyurtma va «qoldiq kam» xabarlari qayta yuboriladi va ogohlantirish yo'qoladi — «Test xabar» bosish shart emas. Telegram cheklovi (bitta guruhga daqiqada ~20 ta) hisobga olinadi: eng eskisidan 5 tadan, to'plamlar orasida kamida 30 soniya; 429 dan keyin navbatdagi urinishni kutayotganlar oldinga surilmaydi. Xabar ikki marta ketmaydi. Yangi buyurtma bildirishnomasi o'chirilgan bo'lsa buyurtma xabarlari qayta yuborilmaydi (qayta yoqilganda — 24 soat ichidagilari).

`TELEGRAM_API_URL` — Bot API manzili (odatda o'zgartirilmaydi; testlarda soxta server). `TELEGRAM_RECOVERY_SECONDS` — tiklanishni tekshirish oralig'i (0 — o'chiq; e2e testlar uni o'zi chaqiradi).

## Bannerlar, sahifalar va sozlamalar (BE-12)

Hammasi faqat Administrator uchun (Menejerga 403).

**Bannerlar** — `/admin/banners`:
- uz/ru sarlavha va tugma matni; desktop (1440×560) va mobil (750×560) rasm — avval `POST /admin/media`.
- Qayerga olib boradi: aksiya, kategoriya, mahsulot yoki havola. Havola faqat `https://` yoki `/…` — `javascript:`, `data:`, `http:`, `//…` rad.
- Fon rangi, yoqilgan/o'chirilgan, muddat (Toshkent vaqti).
- **Holat muddat bo'yicha o'zi:** rejalashtirilgan → faol → tugagan. Alohida vazifa kerak emas — so'rov paytida hisoblanadi.
- `PUT /admin/banners/order` — slayder tartibi.
- O'chirilgan yoki almashtirilgan rasm boshqa joyda ishlatilmasa — xotiradan ham o'chadi.
- Yuqori e'lon satri — `PATCH /admin/settings/announcement`.

**Bosh sahifa bloklari** — `/admin/home-blocks`: 5 blok (slayder, aksiyalar, kategoriyalar, yangi, xit), tartib va ko'rinish.

**Statik sahifalar** — `/admin/pages`:
- uz/ru, qoralama/nashr (qoralama — saytda 404), «Footerda ko'rsatish», SEO.
- `version` bilan saqlanadi; avtosaqlash — `PUT /admin/pages/:id/draft`.
- Ruscha matn bo'lmasa — adminda `RU_MISSING` ogohlantirishi, saytda o'zbekcha (`fallback: true`).
- **Doimiy sahifalar:** biz-haqimizda, yetkazib-berish-va-tolov, aloqa, ommaviy-oferta, maxfiylik-siyosati. Manzili o'zgarmaydi va o'chirilmaydi (qoralama qilish mumkin). Band manzil — 409.

**Sozlamalar** — `GET /admin/settings`, `PATCH /admin/settings/:section` (faqat yuborilgan maydonlar):

| Bo'lim | Nima saqlanadi |
| --- | --- |
| `shop` | do'kon nomi, telefon, Telegram, Instagram, Facebook/YouTube/TikTok, manzil va ish vaqti (uz/ru) |
| `delivery` | Toshkent shahri / viloyati / boshqa viloyatlar narxi, bepul yetkazish chegarasi, olib ketish manzili |
| `deliveryTerms` | «To'lov va yetkazish» umumiy matni (`uz`, `ru`; muharrir hujjati yoki HTML — tozalanadi; `null` — o'chirish) |
| `announcement` | e'lon satri |
| `meta` | Pixel ID, CAPI tokeni (bazada shifrlangan, javobda faqat oxirgi 4 belgi), domen tasdiqlash kodi |
| `languages` | rus tili yoqilganmi |
| `inventory` | «qoldiq kam» chegarasi |
| `orderPage` | buyurtma sahifasidagi afzalliklar va savol-javob |
| `seo` | bosh sahifaning Google sarlavhasi va tavsifi (`seoTitleUz/Ru` — 200, `seoDescriptionUz/Ru` — 500; bo'sh — saytdagi standart matn) |

Telegram — `/admin/settings/telegram` (BE-11).

**Sayt** (ochiq, `Cache-Control: public, max-age=60` — admin o'zgarishi 1 daqiqa ichida ko'rinadi):
- `GET /site/config?lang=` — kontaktlar, e'lon satri, footer sahifalari, tillar, yetkazish narxlari, Meta Pixel, bosh sahifa SEO (`seo.title`, `seo.description`; ruschasi bo'sh — o'zbekchasi, kiritilmagan — `null`).
- `GET /site/home?lang=` — ko'rinadigan bloklar tartibi va hozir faol bannerlar (yo'q bo'lsa — bo'sh ro'yxat). `path` — til prefiksisiz yo'l yoki https:// havola.
- `GET /site/pages/:slug?lang=` — «yetkazib-berish-va-tolov» narxlar jadvali (`delivery`), «aloqa» kontaktlar (`contacts`) bilan.

## Muharrir: tozalash va shablonlar (BE-13)

To'liq sxema va qoidalar — [docs/editor.md](../../docs/editor.md).

- **XSS himoyasi:** muharrir maydonlari (mahsulot tavsifi va to'lov matni, sahifa, umumiy to'lov matni, shablon, avtosaqlangan forma) saqlashdan oldin tozalanadi — faqat ruxsat etilgan tugunlar, atributlar, havolalar (`https`, `/`, `tel:`, `mailto:`) va video manbalari (YouTube, Instagram Reels, o'z faylimiz). Saytga berishda yana bir marta tozalanadi.
- Maydonga TipTap hujjati yoki **HTML** yuboriladi — HTML (Word, Google Docs, Telegram nusxasi) brauzer kabi tuzatib o'qiladi, ortiqcha uslublar olib tashlanadi.
- `POST /admin/editor/clean` — saqlamasdan tozalash: toza hujjat va `removed` (nima olib tashlangani — admin ogohlantirishi uchun).
- **Shablonlar** — `/admin/editor/templates` (Administrator va Menejer). Umumiy blok (`isShared: true`) o'zgarsa, u turgan hamma mahsulot shu so'rovda yangilanadi (`updatedProducts`). Ishlatilgan umumiy blokni o'chirish — 409 `TEMPLATE_IN_USE` (`usageCount`), keyin `?confirm=true` (`content=keep|remove`).
- **To'lov va yetkazish:** mahsulotda alohida matn bo'lsa — o'sha (`source: "product"`), bo'sh yoki `null` bo'lsa — sozlamalardagi umumiy matn (`source: "default"`).
- Chegaralar: 40 qavat ichma-ich, 50 000 element, HTML 1 000 000 belgi — oshsa 400 (maydon nomi bilan).

## Meta katalog feed (META-04)

Batafsil va Commerce Manager'ga ulash — [docs/meta-catalog.md](../../docs/meta-catalog.md).

- `GET /feeds/meta.xml` (ochiq; `?lang=ru` — ruscha): nashr etilgan, ko'rinadigan va rasmli mahsulotlar — `g:id` (= mahsulot ID, Pixel `content_ids` bilan bir xil), nom, tavsif (oddiy matn), mavjudlik, narx, chegirmali narx va muddati (+05:00), havola, rasmlar, brend, kategoriya. Saytdagi narx va mavjudlik bilan bir xil.
- Keshlanadi (`FEED_CACHE_SECONDS`, standart 10 daqiqa), `ETag` → 304. 5 000 mahsulot ~0,3 s.
- `GET /admin/feeds/meta` (Administrator va Menejer): feeddagi va tushmagan mahsulotlar (rasmsiz, rasmi tayyor emas, yashirin kategoriya), oxirgi xato.
- Yasab bo'lmasa — oxirgi tayyor nusxa (`X-Feed-Stale: 1`), admin panelda `META_FEED_FAILED` ogohlantirishi va Telegram guruhiga xabar.

## Meta Conversions API (META-03)

Batafsil, Test Events bilan tekshirish va sayt uchun misol — [docs/meta-capi.md](../../docs/meta-capi.md).

- Yangi buyurtma → `Purchase` serverdan, rasmiy SDK (`facebook-nodejs-business-sdk`) orqali, BullMQ navbatida (`meta-capi`). `event_id` — Pixel bilan bir xil (`tracking.eventId`), Meta dublikatni o'zi birlashtiradi.
- Telefon (`998XXXXXXXXX`), ism, familiya — SHA-256; `fbp`, `fbc` (yoki `fbclid` dan), IP, user agent; `content_ids` — katalog `g:id` bilan bir xil.
- `POST /track/meta` (ochiq) — brauzer hodisalarining server nusxasi (PageView, ViewContent, AddToCart, InitiateCheckout, Contact).
- Meta ishlamasa buyurtma to'xtamaydi: 5 marta qayta urinish, keyin xato ro'yxati va `META_CAPI_FAILED` ogohlantirishi; token noto'g'ri bo'lsa — darhol. `GET /admin/meta/capi`, `POST /admin/meta/capi/retry` (Administrator).
- Purchase bir buyurtmaga bir marta (`metaCapiSentAt`); loglarda telefon va token yo'q.

## Qidiruv va takliflar (BE-15)

Qoidalar — [docs/search.md](../../docs/search.md).

- `GET /catalog/search` — natijalar: nom (uz/ru), artikul, brend, qidiruv so'zlari (mahsulot va kategoriya — saytda ko'rinmaydi) va kategoriya nomi; lotin/kirill («футболка» = «futbolka»), oʻ/o‘/o', chala so'z, so'zlar tartibi farq qilmaydi; artikul aynan mos — birinchi; topilmasa — xato yozilganga yaqinlari (`fuzzy`) va mashhur so'rovlar. Saralash (mosligi, arzon, qimmat, yangi), kategoriya va aksiya tablari.
- `GET /catalog/search/suggest` — yozish paytida: so'rovlar, kategoriyalar, mahsulotlar (rasm, narx, artikul); javobda `query` — eski javobni ajratish uchun. 5 000 mahsulotda ~80 ms dan kam.
- `GET /catalog/search/popular`, `POST /track/search` — mashhur so'rovlar (til bo'yicha, natija bergan so'rovlar, botsiz).
- Qidiruv kaliti bazada (`search_key()`, trigger) va TypeScript'da (`searchKey()`) bir xil; admin mahsulotlar qidiruvi ham shu kalit bilan.

## Dashboard va reklama havolalari (BE-14)

Qoidalar va saytning hodisalari — [docs/analytics.md](../../docs/analytics.md).

- `GET /admin/dashboard?period=today|7d|30d` (Administrator va Menejer): bugun/kecha, davrdagi buyurtmalar va tushum (oldingi davr bilan), javob kutayotganlar, ko'rishlar va konversiya, grafik, UTM manbalari, eng ko'p ko'rilgan mahsulotlar, so'nggi buyurtmalar.
- **Buyurtmalar ro'yxati bilan bir xil:** son — davrdagi hamma buyurtmalar (`from/to` filtri), tushum — bekor qilinganlarsiz (ro'yxatda ham `revenue`), manbalar yig'indisi = jami.
- **Sayt hodisalari** (ochiq): `POST /track/product-view`, `POST /track/visit` — bitta sessiyada kuniga bir marta, botlar sanalmaydi.
- **Reklama havolalari** — `/admin/ad-links` (faqat Administrator): tayyor UTM havola (`SITE_URL` bilan), reklamaga tayyorlik, saqlash (takror yozuv yo'q), natijalar (bosish, buyurtma, tushum, konversiya).
- 10 000 buyurtmada ham javob ~25 ms (talab — 1 soniyadan kam).

## Harakatlar jurnali (BE-04)

Mahsulot, aksiya, buyurtma, banner, sahifa, sozlama va adminlardagi har bir o'zgarish `audit_logs` ga yoziladi. Jurnalni faqat Administrator ko'radi: `GET /admin/audit-logs` (filtr: kim, bo'lim, harakat, sana — Toshkent kuni, qidiruv; sahifalash), `GET /admin/audit-logs/:id`, `GET /admin/audit-logs/meta` (filtr ro'yxatlari), `GET /admin/audit-logs/export` (Excel). Yozuvni o'zgartirish yoki o'chirish endpointi yo'q, bazada trigger ham taqiqlaydi.

Yangi bo'lim o'z o'zgarishlarini shunday yozadi — iloji bo'lsa o'sha tranzaksiya ichida:

```ts
await this.prisma.$transaction(async (tx) => {
  const before = await tx.product.findUniqueOrThrow({ where: { id } });
  const after = await tx.product.update({ where: { id }, data });
  // O'zgarish bo'lmasa yozilmaydi; parol/token qiymatlari «[yashirilgan]»
  await this.audit.recordChange({ action: 'product.update', section: 'product', entityId: id, entityLabel: after.nameUz, before, after }, tx);
});
```

- **Kim:** so'rovdagi admin o'zi aniqlanadi (IP va brauzer bilan); kirmagan foydalanuvchi — «Mehmon»; fon vazifalari (aksiyaning o'zi yoqilishi va h.k.) — «Tizim».
- **Ommaviy amal** — har bir obyekt uchun alohida yozuv.
- Yangi harakat yoki maydon nomlari: [src/audit/audit.labels.ts](src/audit/audit.labels.ts).

## Xato javoblari

Hamma xatolar bitta formatda qaytadi:

```json
{
  "statusCode": 400,
  "code": "VALIDATION_ERROR",
  "message": "Ma'lumotlar noto'g'ri to'ldirilgan",
  "fields": [{ "field": "phone", "message": "Juda kichik: ..." }],
  "path": "/orders",
  "requestId": "b7331800-...",
  "timestamp": "2026-11-28T10:00:00.000Z"
}
```

- `code` — frontend shu bo'yicha o'z tilida xabar chiqaradi (`NOT_FOUND`, `VALIDATION_ERROR`, `UNAUTHORIZED`, ...).
- `fields` — faqat ma'lumot tekshiruvi xatolarida.
- `details` — qo'shimcha ma'lumot: `retryAfterSeconds` (blok, kutish; `Retry-After` sarlavhasi ham), `remainingAttempts`.
- `requestId` — javob sarlavhasida ham (`x-request-id`); logdan xatoni shu bo'yicha topasiz.
- Kutilmagan xatoda mijozga faqat umumiy xabar boradi, tafsilot va stack trace logga yoziladi.

O'z kodingiz bilan xato qaytarish: `throw new AppException(HttpStatus.CONFLICT, 'SLUG_TAKEN', 'Bu havola band')`.

## Tuzilma

```text
src/
  main.ts            ishga tushirish (avval muhit o'zgaruvchilari tekshiriladi)
  app.setup.ts       xavfsizlik sarlavhalari, CORS, validatsiya, xato filtri, Swagger
  config/env.ts      muhit o'zgaruvchilari sxemasi
  common/            xato formati, request ID, validatsiya, Toshkent vaqti, uz/ru, slug, parol hash
  auth/              admin kirish, sessiya, blok, parol tiklash, rollar guard'i, CSRF
  admins/            Sozlamalar › Adminlar (faqat Administrator)
  audit/             harakatlar jurnali: yozish (AuditService), ko'rish, filtr, Excel
  categories/        2 darajali kategoriyalar: admin daraxti va sayt menyusi
  products/          mahsulotlar: admin (CRUD, nusxa, ommaviy, Excel) va sayt katalogi
  feeds/             Meta katalog feed /feeds/meta.xml (docs/meta-catalog.md)
  meta/              Meta Conversions API: server hodisalari, navbat va qayta urinish (docs/meta-capi.md)
  search/            sayt qidiruvi: natijalar, takliflar, mashhur so'rovlar (docs/search.md)
  analytics/         dashboard, sayt statistikasi (ko'rish, reklama bilan kirish), reklama havolalari (docs/analytics.md)
  editor/            muharrir matni: XSS tozalash, HTML import, shablonlar va umumiy bloklar (docs/editor.md)
  promotions/        aksiyalar: dvigatel (eng katta chegirma, vaqtida yoqish), admin va sayt API
  orders/            buyurtmalar: savat narxi, buyurtma berish, holatlar va qoldiq, Telegram, Excel
  telegram/          Telegram Bot API va xabarlar navbati
  prisma/            PrismaService (bitta ulanishlar havzasi); seed/ — sinov ma'lumotlari
  redis/             Redis klienti (kesh)
  storage/           S3/MinIO (bucket yo'q bo'lsa yaratiladi)
  queue/             BullMQ: umumiy sozlama va «system» navbati
  health/            GET /health, GET /health/live
  system/            sinov vazifasi (faqat development/staging; productionda 404)
prisma/
  schema.prisma      ma'lumotlar modeli (docs/database.md)
  migrations/        migratsiyalar
test/
  database/          ma'lumotlar modeli testlari (cheklovlar, 5,000 mahsulotda tezlik, seed)
```

## Holat tekshiruvi

- `GET /health` — baza, Redis va fayl xotirasi. Hammasi ishlasa 200, bittasi ishlamasa 503 va qaysi biri ekani.
- `GET /health/live` — faqat jarayon tirikligi (Docker healthcheck uchun; tashqi xizmatlarga tegmaydi).

Baza yoki Redis vaqtincha o'chsa API yiqilmaydi: `/health` xatoni ko'rsatadi, xizmat qaytgach o'zi tiklanadi.
