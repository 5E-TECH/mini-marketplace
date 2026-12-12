# Meta katalog feed (META-04, TZ 7.3)

Sayt `/feeds/meta.xml` manzilida barcha faol mahsulotlarni Meta Commerce Manager uchun beradi — katalog asosidagi dinamik reklamalar (Advantage+ catalog ads) shundan ishlaydi. Kod: `apps/api/src/feeds/`.

## Manzil

| Til | Manzil |
| --- | --- |
| O'zbekcha (asosiy) | `https://<sayt>/feeds/meta.xml` |
| Ruscha | `https://<sayt>/feeds/meta.xml?lang=ru` |

Feedni API beradi; sayt domenida nginx `/feeds/` ni API'ga yo'naltiradi (OPS-01). Admin panel uchun holat: `GET /admin/feeds/meta` (Administrator va Menejer) — manzil, feeddagi va nashr etilgan mahsulotlar soni, feedga tushmaganlari sababi bilan, oxirgi xato.

## Qaysi mahsulotlar

Feedda: **nashr etilgan**, kategoriyasi (otasi ham) **ko'rinadigan** va **mos rasmi bor** mahsulotlar. Qoralama va yashirilgan — yo'q.

Feedga tushmaganlar admin holatida sababi bilan ko'rinadi (admin panel › Sozlamalar › Meta, «N tasi tushmadi»):

| Kod | Sabab |
| --- | --- |
| `NO_IMAGE` | Rasm yo'q — Meta rasmsiz mahsulotni qabul qilmaydi |
| `IMAGE_NOT_READY` | Rasm hali siqilmoqda yoki formati mos emas |
| `CATEGORY_HIDDEN` | Kategoriya yashirilgan |

## Maydonlar (RSS 2.0 + `g:`)

| Maydon | Qiymat |
| --- | --- |
| `g:id` | **Mahsulot ID si** (o'zgarmaydi). Pixel va Conversions API `content_ids` da ham aynan shu (`metaContentId()`, META-02/03) — aks holda hodisa mahsulotga bog'lanmaydi |
| `g:title` | Nom (ruscha feedda — ruscha, bo'lmasa o'zbekcha), 200 belgigacha |
| `g:description` | To'liq tavsifning matni (HTML teglarisiz), bo'lmasa qisqa tavsif, bo'lmasa nom; 5000 belgigacha |
| `g:availability` | `in stock` (qoldiq bor), `out of stock` (qoldiq 0), `available for order` («Buyurtma asosida») — saytdagi bilan bir xil |
| `g:condition` | `new` |
| `g:price` | Asl narx: `239000 UZS` |
| `g:sale_price` | Chegirmali narx (faol aksiya bo'lsa) — saytdagi bilan bir xil |
| `g:sale_price_effective_date` | Aksiya muddati Toshkent vaqtida: `2026-12-01T00:00+05:00/2026-12-31T23:59+05:00` |
| `g:link` | `<sayt>/uz/product/<slug>` (`SITE_URL`) |
| `g:image_link`, `g:additional_image_link` | Asl rasm (JPEG/PNG, kamida 500×500) yoki OG nusxasi (JPEG 1200×630); 10 tagacha |
| `g:brand` | Brend, bo'lmasa do'kon nomi |
| `g:product_type` | `Kiyim > Futbolkalar` |

Matn XML uchun tozalanadi: `&`, `<`, `>`, qo'shtirnoqlar va XML'da taqiqlangan belgilar — feed buzilmaydi.

## Kesh va tezlik

- Feed keshda turadi: `FEED_CACHE_SECONDS` (standart 600 — 10 daqiqa). Commerce Manager soatda bir oladi.
- `ETag` / `If-None-Match` → 304.
- 5 000 mahsulot (4,8 MB): yangidan yasash ~0,3 s, keshdan ~20 ms (lokal o'lchov). Talab — 30 soniyadan kam.

## Xato bo'lsa (monitoring)

- Yangisini yasab bo'lmasa (masalan, baza ishlamayapti) — oxirgi tayyor nusxa beriladi (`X-Feed-Stale: 1`), Meta eski, lekin yaroqli katalogni oladi. Hech qachon yasalmagan bo'lsa — 503 (Meta keyinroq qayta oladi).
- Admin panel tepasida ogohlantirish: `META_FEED_FAILED` (`GET /admin/alerts`). Matni nusxa haqiqatan berilganini («Meta'ga oxirgi tayyor nusxa berilmoqda») yoki nusxa yo'qligini («Meta katalogni ololmayapti», 503 — masalan, API qayta ishga tushgandan keyin) aytadi; Telegram xabari ham shunday.
- Telegram guruhiga xabar — soatiga ko'pi bilan bir marta.
- Logda `MetaFeed` xatosi. Uptime Kuma (OPS-04) `/feeds/meta.xml` ni ham kuzatadi.
- Feed tuzalgach ogohlantirish o'zi o'chadi.

## Commerce Manager'ga ulash (staging/productionda, egasi bilan)

1. Commerce Manager → Katalog → Ma'lumot manbalari → **Ma'lumotlar tasmasi** (Data feed) → **Rejalashtirilgan** (Scheduled feed).
2. Manzil: `https://<sayt>/feeds/meta.xml`, takrorlash — **har soatda**, valyuta — UZS.
3. Ruscha: shu katalogga **til bo'yicha qo'shimcha tasma** (language override feed) — `https://<sayt>/feeds/meta.xml?lang=ru`.
4. Katalogni Pixel bilan bog'lash (Events Manager → katalog). Tekshiruv: Events Manager'da ViewContent hodisasi mahsulotga bog'lanadi (`content_ids` = `g:id`).
5. Yuklash xatolari — Commerce Manager → Muammolar; feedga tushmagan mahsulotlar — admin panel › Sozlamalar › Meta, «N tasi tushmadi» (API: `/admin/feeds/meta`).

Instagram Shopping (postda mahsulot belgilash) mamlakat bo'yicha cheklangan bo'lishi mumkin — kafolatlanmaydi.
