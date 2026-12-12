# Statistika: dashboard, ko'rishlar va reklama havolalari (BE-14)

Admin dashboarddagi raqamlarga ishonishi kerak: ular buyurtmalar ro'yxati bilan bir xil qoidalardan hisoblanadi. Bu fayl — qanday sanalishi (kelishilgan qoidalar) va sayt (FE, META-05) yuborishi kerak bo'lgan hodisalar.

Kod: `apps/api/src/analytics/`.

## Hisoblash qoidalari

| Raqam | Qoida |
| --- | --- |
| Davr | `today`, `7d`, `30d` — Toshkent kunlari, bugun ham ichida. 23:59 va 00:01 (Toshkent) turli kunlarga tushadi |
| Buyurtmalar soni | Davrda yaratilgan **hamma** buyurtmalar, bekor qilinganlar ham — ro'yxatning `from/to` filtri bilan bir xil. `orders.cancelled` — ulardan nechtasi bekor qilingan |
| Tushum | Bekor qilinmagan buyurtmalar `total` yig'indisi (yetkazish narxi bilan). Ro'yxatdagi `revenue` bilan bir xil. Buyurtma bekor qilinsa — tushum kamayadi |
| Javob kutayotgan | «Yangi» holatdagi hamma buyurtmalar (davrdan qat'i nazar) — `GET /admin/orders?status=NEW` |
| Mahsulot ko'rishlari | Bitta **sessiyada** bir mahsulot bir kunda **bir marta**. Botlar sanalmaydi |
| Konversiya (dashboard) | Buyurtmalar / mahsulot ko'rishlari × 100, bir xona. Ko'rish yo'q — `null` («—») |
| Reklama manbalari | `utm_source` + `utm_campaign` bo'yicha; UTM'siz — «To'g'ridan-to'g'ri» (`utmSourceFilter: "direct"`). Yig'indisi = davr jami (son va tushum) |
| Bosishlar (havolalar jadvali) | Saytga UTM bilan kirish: bitta sessiyada bir kunda bir xil manba va sahifa uchun bir marta. Botlar sanalmaydi |
| Havola buyurtmalari | UTM (`source`, `medium`, `campaign`) **va** mijoz tushgan sahifa havola bilan mos buyurtmalar. `utm_content` (e'lon nomi) hisobga olinmaydi |
| Konversiya (havola) | Buyurtmalar / bosishlar × 100. Bosish 0 — `null` |
| Eng ko'p ko'rilganlar | Davrdagi ko'rishlar bo'yicha 5 ta mahsulot; yonida shu davrdagi buyurtmalar soni |

Botlar: qidiruv tizimlari (Google, Yandex, Bing…), havola ko'rinishi (Meta `facebookexternalhit`, `meta-externalagent`, Telegram, WhatsApp), Lighthouse va monitoring, skriptlar (`curl`, `python-requests`…), User-Agent'siz so'rov. Instagram, Facebook va Telegram **ichki brauzerlari** — oddiy foydalanuvchi.

## Sayt yuboradigan hodisalar

Ikkalasi ham ochiq (sessiyasiz), brauzerdan yuboriladi — SSR'da emas (aks holda botlar va keshlar ham sanaladi). `navigator.sendBeacon` yoki `fetch(..., { keepalive: true })`, javob kutilmaydi. IP bo'yicha cheklov: daqiqasiga 300.

**`sessionId`** — sayt yaratadi va `sessionStorage` da saqlaydi (8–64 belgi: lotin harfi, raqam, `-`, `_`; masalan `crypto.randomUUID()`). Cookie o'chirilgan bo'lsa ham sessiya ichida ishlaydi.

### `POST /track/product-view`

Mahsulot sahifasi ochilganda:

```json
{ "sessionId": "5b0d6f0e-6c1a-4c55-9f3b-0f6a0f4a2b11", "productId": 12 }
```

### `POST /track/visit`

Sayt UTM bilan ochilganda (sessiyadagi birinchi sahifa):

```json
{
  "sessionId": "5b0d6f0e-6c1a-4c55-9f3b-0f6a0f4a2b11",
  "path": "/uz/order/paxta-futbolka-oversize",
  "utm": { "source": "instagram", "medium": "paid_social", "campaign": "kuzgi_aksiya", "content": "Reels 3" }
}
```

`path` — `location.pathname` (+ `search`, masalan aksiya sahifasi uchun `?promotion=3`). Tanilgan sahifalar: `/uz|ru/order/<slug>`, `/product/<slug>`, `/catalog/<slug>`, `/promotions?promotion=<id>`, bosh sahifa. Eski slug (301) ham tanib olinadi.

Buyurtmada (`POST /orders`) shu sessiyaning `utm` va `landingPath` (birinchi sahifa) yuboriladi — META-05. Havola buyurtmalari shu ikkisidan hisoblanadi.

**Sayt qoidasi (META-05, `apps/web/src/lib/analytics/attribution.ts`):** reklama manbasi (utm, `fbclid` va u tushgan sahifa)
7 kun saqlanadi, oxirgi reklama yutadi; UTMsiz kirish va ichki havolalar uni o'chirmaydi. Til almashtirish va sahifani
yangilash yangi reklama kirishi (va `/track/visit` bosishi) emas. Shu muddat ichidagi buyurtmada — reklama manbasi va
reklama tushgan sahifasi, aks holda sessiyaning birinchi sahifasi (UTMsiz — «To'g'ridan-to'g'ri»).
`utm_source`, `utm_medium`, `utm_campaign` sayt tomonda kichik harfga o'giriladi (`/track/visit` bilan bir xil guruhlanadi),
`utm_content` (e'lon nomi) — yozilganidek.

Ikkala endpoint ham 202 qaytaradi: `{ "counted": true }` yoki `{ "counted": false, "reason": "bot" | "duplicate" | "no_utm" | "unknown_product" }`. UTM qiymatlari tozalanadi (boshqaruv belgilari, `<>"'`), kichik harfga o'giriladi va 255 belgigacha kesiladi.

## Admin API

- `GET /admin/dashboard?period=today|7d|30d` — Administrator va Menejer. Kartalar, grafik (bugun — soatlar, 7/30 kun — kunlar), manbalar, eng ko'p ko'rilganlar, so'nggi 5 buyurtma (telefon va manzilsiz).
- `/admin/ad-links` — faqat Administrator:
  - `POST /preview` — saqlamasdan tayyor havola va reklamaga tayyorlik;
  - `POST /` — saqlash (bir xil havola qayta yaratilmaydi, `created: false`);
  - `GET /?period=` — havolalar va natijalar;
  - `DELETE /:id` — o'chirish (buyurtmalar va dashboard o'zgarmaydi).

Havola: `SITE_URL/<til>/<sahifa>?utm_source=…&utm_medium=…&utm_campaign=…[&utm_content={{ad.name}}]`. Instagram/Facebook → `paid_social`, Telegram → `social` va `utm_content` yo'q. Kampaniya nomi: kichik lotin, raqam, `_` («Kuzgi aksiya & Чегирма» → `kuzgi_aksiya_chegirma`). `{{ad.name}}` kodlanmaydi — Meta e'lon nomini o'zi qo'yadi.

Reklamaga tayyorlik (`readiness.checks`):

| Kod | Nima tekshiriladi |
| --- | --- |
| `TARGET` | Mahsulot nashr etilgan va sotuvda (yoki buyurtma asosida); kategoriya ko'rinadi; aksiya faol |
| `OPEN_GRAPH` | Mahsulotning asosiy rasmidan 1200×630 tayyor (faqat mahsulot sahifalari uchun) |
| `PIXEL` | Meta Pixel ID va Conversions API tokeni kiritilgan, token o'qiladi va Conversions API ishlayapti (holati `FAILING` bo'lsa — token rad etilgan, Meta javob bermaydi — sababi bilan xato) |
| `DOMAIN` | Domen tasdiqlash kodi kiritilgan |
| `LEGAL` | Oferta va maxfiylik siyosati nashr etilgan, do'kon telefoni bor |

## Tezlik

Hodisalar alohida qator bo'lib saqlanmaydi — kun bo'yicha yig'indi (`product_view_stats`, `visit_stats`), buyurtmalar indekslar bilan yig'iladi. 10 000 buyurtmada (lokal o'lchov): dashboard 30 kun — ~25 ms, havolalar jadvali — ~25 ms. Talab — 1 soniyadan kam.
