# Ma'lumotlar bazasi (BE-02)

PostgreSQL 17, Prisma 7. Sxema: [apps/api/prisma/schema.prisma](../apps/api/prisma/schema.prisma), migratsiyalar: [apps/api/prisma/migrations](../apps/api/prisma/migrations).

## Umumiy qoidalar

| Qoida | Qanday ta'minlangan |
| --- | --- |
| Narx butun son, so'mda | Hamma pul ustunlari `integer` (tiyin yo'q). Manfiy narx, qoldiq, summa — `CHECK` bilan rad |
| Vaqt UTC da | Hamma vaqt ustunlari `timestamptz(3)`. Admin Toshkent vaqtida kiritadi va ko'radi: `fromTashkentTime()`, `formatTashkent()` ([src/common/time.ts](../apps/api/src/common/time.ts)). Toshkentda yozgi vaqt yo'q (UTC+5) |
| uz/ru alohida | Har bir matn ikki ustunda: `name_uz` (majburiy) va `name_ru` (ixtiyoriy). Ruschasi bo'sh bo'lsa o'zbekchasi ko'rsatiladi: `localized()` ([src/common/locale.ts](../apps/api/src/common/locale.ts)) |
| Muharrir matni | TipTap hujjati `jsonb` ustunda (`description_uz`, `content_uz` ...). Saqlashdan oldin va saytga berishda tozalanadi (XSS), HTML ham qabul qilinadi — [editor.md](editor.md) |
| Slug | Kichik lotin harflari, raqam, tire (`CHECK`). Nomdan: `slugify()` ([src/common/slug.ts](../apps/api/src/common/slug.ts)). Eski sluglar alohida jadvalda — 301 yo'naltirish uchun |
| Artikul | Unikal, katta harfda saqlanadi (`CHECK`), API kiritilganini katta harfga o'tkazadi |
| Buyurtma tarixi | Buyurtma qatorida nom, artikul va narx buyurtma paytidagi holatida saqlanadi. Mahsulot o'chirilsa `product_id` → `NULL`, qolgani joyida |
| Jurnal o'zgarmaydi | `audit_logs` ga faqat qo'shiladi: `UPDATE`/`DELETE` trigger bilan taqiqlangan. Adminlar shuning uchun `deleted_at` bilan o'chiriladi |

## Jadvallar

```mermaid
erDiagram
  categories ||--o{ categories : "ota → bola (2 daraja)"
  categories ||--o{ products : ""
  categories ||--o{ category_slug_redirects : "eski sluglar"
  products ||--o{ product_images : "10 tagacha"
  products ||--o{ product_attributes : "xususiyatlar"
  products ||--o{ product_slug_redirects : "eski sluglar"
  media ||--o{ product_images : ""
  media ||--o{ banners : "desktop / mobil"
  media |o--o{ categories : "ikonka"
  promotions ||--o{ promotion_products : ""
  promotions ||--o{ promotion_categories : ""
  products ||--o{ promotion_products : ""
  categories ||--o{ promotion_categories : ""
  promotions |o--o{ products : "faol aksiya"
  orders ||--|{ order_items : ""
  products |o--o{ order_items : "o'chirilsa NULL"
  promotions |o--o{ order_items : ""
  editor_templates ||--o{ product_template_usages : ""
  products ||--o{ product_template_usages : ""
  admin_users |o--o{ audit_logs : ""
  admin_users ||--o{ admin_sessions : ""
  products ||--o{ product_view_stats : "kunlik ko'rishlar"
  products |o--o{ ad_links : "o'chirilsa NULL"
  categories |o--o{ ad_links : ""
  promotions |o--o{ ad_links : ""
```

### Katalog

| Jadval | Nima saqlanadi |
| --- | --- |
| `categories` | 2 darajali daraxt: `parent_id`, uz/ru nom, slug, tartib (`position`), ikonka (`icon_id` → `media`), ko'rinish (`is_visible`), bosh sahifadagi qator (`show_on_home`, BE-07), qidiruv so'zlari (`search_keywords` — saytda ko'rinmaydi, qidiruvda nomdek ishlaydi), SEO sarlavha va tavsif (uz/ru; bo'sh bo'lsa — nomi va umumiy matn) |
| `category_slug_redirects` | Kategoriyaning eski sluglari |
| `products` | uz/ru nom, qisqa va to'liq tavsif (TipTap JSON), alohida to'lov/yetkazish matni (bo'sh bo'lsa — sozlamalardagi umumiy), brend, video havolasi, narx, tannarx, artikul, qoldiq, «Buyurtma asosida», «Yangi»/«Xit», SEO, qidiruv so'zlari (`search_keywords` — saytda ko'rinmaydi), holat (qoralama / nashr / yashirin), avtosaqlangan qoralama (`draft`), `version` (ikki admin bir vaqtda saqlasa), «qoldiq kam» xabari yuborilgan vaqt (`low_stock_notified_at`, BE-11) |
| `product_slug_redirects` | Mahsulotning eski sluglari — ishlayotgan reklama havolalari buzilmaydi |
| `product_images` | Mahsulot rasmlari, `position` 0–9 (0 — asosiy), uz/ru alt-matn |
| `product_attributes` | Xususiyatlar jadvali: «Material — Paxta», uz/ru |
| `media` | Yuklangan fayl: S3 kaliti (`media/YYYY/MM/<uuid>/original.*`), turi, hajmi, o'lchami, holati (siqilmoqda / tayyor / yiqildi), WebP/AVIF va OG variantlari (`variants` JSON), siqish xatosi (`error_message`) — BE-06 |

Mahsulotdagi hisoblangan ustunlar (trigger to'ldiradi, qo'lda yozilmaydi):

- `effective_price` = `COALESCE(sale_price, price)` — saytdagi narx; katalog filtri va saralashi shu ustun bo'yicha.
- `discount_percent` — chegirma foizi (0 — chegirma yo'q); «Eng katta chegirma» saralashi uchun (BE-08).
- `search_text` = `search_key(artikul + uz/ru nom + brend + qidiruv so'zlari)` — kichik lotin (kirill o'giriladi), apostroflarsiz ([search.md](search.md)). Qidiruv shu ustun bo'yicha (`pg_trgm`).

`sale_price`, `active_promotion_id`, `sale_ends_at` — faol aksiya natijasi; ularni faqat aksiyalar dvigateli yozadi (BE-08, `src/promotions/promotion-engine.ts`). Tannarx (`cost_price`) ochiq API javobiga chiqmaydi (BE-05).

### Aksiyalar

| Jadval | Nima saqlanadi |
| --- | --- |
| `promotions` | Nom va qisqa tavsif (uz/ru), tur (foiz / qat'iy summa / yangi narx), qiymat, yaxlitlash (1, 1 000 yoki 10 000 so'm), qamrov (mahsulotlar / kategoriyalar / hammasi), boshlanish va tugash (UTC), holat (rejalashtirilgan / faol / tugagan / o'chirilgan), taymer va bosh sahifada ko'rsatish |
| `promotion_products` | Aksiya — mahsulot |
| `promotion_categories` | Aksiya — kategoriya (bolalari bilan birga qo'llanadi) |

Cheklovlar: qiymat > 0, foiz < 100, tugash > boshlanish.

### Buyurtmalar

| Jadval | Nima saqlanadi |
| --- | --- |
| `orders` | Raqam (`id`, 1001 dan), holat (Yangi → Tasdiqlandi → Yuborildi → Yetkazildi / Bekor), manba (savat / bir klikda / buyurtma sahifasi), til, mijoz ismi va telefoni (`+998XXXXXXXXX`), yetkazish usuli va manzil, izoh, summalar, UTM (5 ta) va `fbclid`, kirish sahifasi, takroriy yuborishdan himoya (`idempotency_key`), rahmat sahifasi tokeni (`public_token`), Meta `event_id`, Telegram'ga yuborilgan vaqt, holat vaqtlari |
| `order_items` | Buyurtma paytidagi artikul, nom, asosiy narx, sotilgan narx, miqdor, qator jami; qaysi aksiya bilan sotilgani; tasdiqlanganda qoldiqdan ayrilgan miqdor (`stock_deducted`, BE-09) |

`orders.version` — ikki menejer bir vaqtda o'zgartirsa ikkinchisiga ogohlantirish; `orders.cancel_reason` — bekor qilish sababi (BE-09).

Cheklovlar: `total = subtotal + delivery_fee`, `line_total = unit_price × quantity`, kuryer tanlansa manzil majburiy, telefon formati.

### Kontent

| Jadval | Nima saqlanadi |
| --- | --- |
| `banners` | Slayder banneri: uz/ru sarlavha va tugma matni, qayerga olib borishi (aksiya / kategoriya / mahsulot / havola), desktop (1440×560) va mobil (750×560) rasm, fon rangi, tartib, muddat. Havola faqat `https://` yoki `/` bilan (`javascript:` rad) |
| `home_blocks` | Bosh sahifa bloklari (bannerlar, aksiyalar, kategoriyalar, yangi, xit) va tartibi |
| `pages` | Statik sahifalar: slug, uz/ru sarlavha va matn (TipTap JSON), qoralama/nashr, footerda ko'rsatish, SEO |
| `editor_templates` | Muharrir shablonlari; `is_shared` — umumiy blok: mahsulot matnida `sharedBlock` tuguni, shablon o'zgarsa qo'yilgan hamma mahsulot bir tranzaksiyada yangilanadi; qaysi mahsulotda turgani — `product_template_usages` (o'chirishdan oldin soni ko'rsatiladi) |
| `product_template_usages` | Umumiy blok qaysi mahsulotlarda ishlatilgani |

### Statistika, reklama havolalari va qidiruv (BE-14, BE-15)

| Jadval | Nima saqlanadi |
| --- | --- |
| `product_view_stats` | Mahsulot ko'rishlari: mahsulot + Toshkent kuni → son. Bitta sessiyada bir mahsulot bir kunda bir marta, botlarsiz. Hodisa jadvali yo'q — yig'indi. Umumiy hisob — `products.view_count` («Ommabop» saralash) |
| `visit_stats` | Reklama bilan kirishlar (UTM'li sessiya): kun + `utm_source/medium/campaign` + tushgan sahifa (`order:12`, `product:12`, `category:5`, `promotion:3`, `home`) → son. Bo'sh qiymat — `''`. Reklama havolalaridagi «bosishlar» |
| `ad_links` | Admin yaratgan reklama havolasi: qayerga (buyurtma/mahsulot sahifasi, kategoriya, aksiya, bosh sahifa), til, UTM. Bir xil havola ikki marta yozilmaydi (unikal kalit). Natijalar `target_key` + UTM bo'yicha — mahsulot o'chsa ham qoladi |
| `search_query_stats` | Saytdagi qidiruvlar: kun + til + qidiruv kaliti → son, ko'rsatish matni, oxirgi natijalar soni. «Mashhur so'rovlar» shundan (BE-15) |

Qoidalar va hisob-kitob — [analytics.md](analytics.md), qidiruv — [search.md](search.md).

### Tizim

| Jadval | Nima saqlanadi |
| --- | --- |
| `settings` | Kalit → JSON: `shop` (kontaktlar), `delivery` (narxlar), `deliveryTerms` (umumiy to'lov/yetkazish matni), `announcement` (yuqori e'lon satri), `seo` (bosh sahifaning Google sarlavhasi va tavsifi, uz/ru), `meta` (Pixel ID, CAPI tokeni — shifrlangan, domen tasdiqlash kodi), `languages` (rus tili yoqilganmi), `telegram` (bot tokeni — shifrlangan, guruh chat ID, qaysi xabarlar yuboriladi), `telegramStatus` (guruhga oxirgi yuborish natijasi — ilova yozadi), `inventory` (kam qoldiq chegarasi), `orderPage` (buyurtma sahifasidagi afzalliklar va savol-javob) |
| `admin_users` | Login (kichik harf), parol hash'i (Argon2id), ism, rol, faol/o'chirilgan, parol tiklash uchun Telegram chat ID |
| `admin_sessions` | Admin sessiyalari (BE-03): cookie tokenining SHA-256 hash'i, «eslab qolish», IP, brauzer, harakatsizlik va mutlaq muddat. Chiqish — qatorni o'chirish |
| `audit_logs` | Kim (admin / tizim / kirmagan), qachon, nima (`action`), bo'lim (`entity_type`) va obyekt, eski va yangi qiymat (`changes`), IP, brauzer. Yozish — `AuditService` (BE-04); maxfiy qiymatlar yozilmaydi |

Rollar qat'iy ikkita (TZ 6-bo'lim), shuning uchun alohida jadval emas — `admin_role` enumi: `ADMIN` (Administrator) va `MANAGER` (Menejer). Har bir endpointdagi ruxsat — BE-03.

Login bloki, parol tiklash kodlari va statistika takror tekshiruvi (sessiya + kun) bazada emas, Redis'da (o'z muddati bilan o'chadi).

## Indekslar

| Indeks | Qaysi so'rov uchun |
| --- | --- |
| `products (status, category_id, effective_price)` | Katalog: kategoriya + narx oralig'i, arzon/qimmat saralash |
| `products (status, published_at DESC)` | «Yangi» saralash, bosh sahifa, Meta feed |
| `products (status, order_count DESC, view_count DESC)` | «Ommabop» saralash |
| `products USING gin (search_text gin_trgm_ops)` | Nom va artikul bo'yicha qisman qidiruv; xato yozilgan so'z (`word_similarity`). `search_text = search_key(artikul, nomlar, brend, qidiruv so'zlari)` — kirill → lotin, apostroflarsiz (BE-15) |
| `products (sku)`, `products (slug)` unikal | Artikul va havola bo'yicha topish |
| `promotions (status, starts_at)`, `(status, ends_at)` | Aksiyalarni vaqtida yoqish va o'chirish |
| `orders (status, created_at DESC)`, `(created_at)`, `(utm_source, created_at)` | Admin ro'yxati, dashboard, eksport |
| `orders (customer_phone, created_at)` | Bir telefondan qisqa vaqtda takroriy buyurtma |
| `product_view_stats (day)`, `visit_stats (day, utm_source, utm_medium, utm_campaign, target)` unikal | Dashboard va havolalar jadvali davr bo'yicha; kirish qo'shilganda `ON CONFLICT … DO UPDATE` |
| `ad_links (target_key, locale, utm_source, utm_medium, utm_campaign, utm_content)` unikal | Bir xil havola ikkinchi marta yaratilmaydi |
| `audit_logs (created_at DESC)`, `(actor_id, created_at)`, `(entity_type, created_at DESC)`, `(entity_type, entity_id)`, `(action, created_at)` | Jurnal filtrlari va obyekt tarixi |

Tashqi kalitlarning hammasida indeks bor.

Tezlik (TC3, 5,000 mahsulot, `test/database/catalog-performance.e2e-spec.ts`): kategoriya + narx + mavjudlik filtri va narx bo'yicha saralash — indeks bilan, ~0.1 ms; Prisma orqali 24 ta mahsulot + jami soni — ~2 ms. Chegara 200 ms.

## Prisma ko'rsatmaydigan qoidalar

Ular migratsiya SQL'ida (`20261128010000_data_model`, oxirgi bo'lim) — Prisma ularni o'chirmaydi va yangi migratsiyada o'zgartirmaydi:

- `CHECK` cheklovlari (nomlari `<jadval>_<qoida>`, masalan `products_price_non_negative`) — xato matnida shu nom chiqadi.
- `products_before_write` trigger — `effective_price`, `discount_percent` va `search_text` (oxirgi ko'rinishi — `20261221090000_search_keywords_seo`; `search_keywords` o'zgarganda ham ishlaydi).
- `categories_check_depth` trigger — 3-daraja va «bolasi bor kategoriyani bola qilish» rad etiladi.
- `audit_logs_append_only` trigger — jurnalni o'zgartirib/o'chirib bo'lmaydi.
- `pg_trgm` kengaytmasi, buyurtma raqami 1001 dan.

## Sinov ma'lumotlari (seed)

```bash
cd apps/api
npm run db:seed            # baza bo'sh bo'lsa to'ldiradi, bo'lmasa hech narsa qilmaydi
npm run db:seed -- --reset # hamma jadvallarni tozalab, qaytadan to'ldiradi
```

Docker ichida: `docker compose exec api node dist/prisma/seed/main.js`.

Nima yoziladi: 18 kategoriya (5 ota + 13 bola), 50 mahsulot (46 nashr, 2 qoralama, 2 yashirin; 2 tasida ruscha nom yo'q), 5 aksiya (faol, 2 rejalashtirilgan, tugagan, o'chirilgan), 20 buyurtma (har xil holat, manba va UTM), 2 admin (`admin` — Administrator, `menejer` — Menejer), 9 sozlama, 5 statik sahifa, bosh sahifa bloklari, 2 muharrir shabloni, 30 kunlik mahsulot ko'rishlari, 3 reklama havolasi (UTM'li buyurtmalardan) va ular bilan 14 kunlik kirishlar, 30 kunlik mashhur qidiruvlar (uz va ru). Ma'lumot har safar bir xil (urug'li tasodif), sanalar bugungi kunga nisbatan.

Admin parollari `SEED_ADMIN_PASSWORD` va `SEED_MANAGER_PASSWORD` dan olinadi; berilmasa tasodifiy parol yaratilib, bir marta ekranga chiqadi. Productionda seed ishlamaydi (staging uchun `--force`).

## Testlar

`npm run test:e2e` alohida `<baza>_test` bazasida ishlaydi (`nafis` → `nafis_test`): har ishga tushishda u noldan yaratiladi va hamma migratsiyalar qo'llanadi, ish bazasiga tegilmaydi. Ma'lumotlar modeli testlari: `test/database/`.
