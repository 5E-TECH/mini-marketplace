# Meta Conversions API — server hodisalari (META-03, TZ 7.2)

Pixel brauzerda ishlaydi: reklama bloklovchi, iOS va Safari cheklovlari uni to'xtatsa, hodisa Meta'ga yetmaydi. Shuning uchun har bir hodisani server ham Meta'ning **Conversions API** siga yuboradi. Ikkalasida **event_id bir xil** — Meta ularni bitta hodisa deb hisoblaydi (Events Manager'da «Deduplicated»), dublikat bo'lmaydi. Kod: `apps/api/src/meta/`.

## Qanday ishlaydi

```text
Sayt (Pixel) ───────────── eventID ──────────────► Meta
   │                                                  ▲
   ├─ POST /orders ─► buyurtma ─► navbat (Redis) ─► ishchi ─► SDK ─► Graph API /<pixel>/events
   └─ POST /track/meta ───────► navbat ──────────────┘   (Purchase va brauzer hodisalari)
```

- Yuborish Meta'ning rasmiy Node.js SDK'si orqali (`facebook-nodejs-business-sdk`, `EventRequest`). Hodisani va hashni SDK yasaydi, so'rovni esa o'z HTTP xizmatimiz yuboradi (`meta-graph.http.ts`): 10 soniya vaqt chegarasi bor, xato turiga ajratiladi, token xato matniga tushmaydi.
- Hodisa **BullMQ navbatiga** qo'yiladi (`meta-capi`). Navbat Redis'da turadi, shuning uchun server qayta ishga tushsa ham hodisa yo'qolmaydi. Meta ishlamasa ham buyurtma to'xtamaydi: buyurtmaga javob navbatni kutmaydi.
- Ulash: admin › **Sozlamalar › Meta** — Pixel ID va Conversions API tokeni (token bazada shifrlangan). Ikkalasi kiritilmaguncha hech narsa yuborilmaydi.

## Hodisalar

| Hodisa | Kim yuboradi | event_id |
| --- | --- | --- |
| `Purchase` | Server o'zi — buyurtma yaratilganda | Buyurtmaning `metaEventId` si. `POST /orders` javobidagi `tracking.eventId` va rahmat sahifasidagi `purchase.eventId` ham shu — Pixel shu bilan yuboradi |
| `PageView`, `ViewContent`, `AddToCart`, `InitiateCheckout`, `Contact` | Sayt: Pixel'ga yuborgach `POST /track/meta` ga ham | Sayt yaratadi (masalan, `crypto.randomUUID()`) va ikkalasiga bir xil beradi |

`Purchase` ni sayt `/track/meta` ga yubormaydi (400). Uni server buyurtmadan o'zi yasaydi, shuning uchun narxni soxtalashtirib bo'lmaydi.

### Purchase maydonlari

| Maydon | Qiymat |
| --- | --- |
| `event_time` | Buyurtma vaqti (Unix, soniya). Kelajakdagi vaqt bo'lmaydi — Meta rad etadi |
| `event_source_url` | Sayt yuborgan `meta.pageUrl` (faqat sayt domeni): savat va «Bir klikda» — buyurtma berilgan sahifa, buyurtma sahifasi — rahmat sahifasi yo'li `/<til>/order/<slug>/success` (tokensiz; «URL ichida /success» custom conversion, META-06). Bo'lmasa `SITE_URL` + reklama sahifasi yo'li |
| `action_source` | `website` |
| `custom_data` | `value` — buyurtma jami (rahmat sahifasidagi `purchase.value`), `currency: UZS`, `content_type: product`, `content_ids` va `contents` — **mahsulot ID si** (katalog `g:id` bilan bir xil, `metaContentId()`), `num_items`, `order_id` |
| `user_data` | Quyida |

### Mijoz ma'lumoti (`user_data`)

| Maydon | Qanday | Qayerdan |
| --- | --- | --- |
| `ph` — telefon | **SHA-256**. Avval `998XXXXXXXXX` ko'rinishiga keltiriladi: `901234567` → `998901234567` | Buyurtma |
| `fn`, `ln` — ism, familiya | **SHA-256** (kichik harf). Birinchi so'z — ism, qolgani — familiya | Buyurtma |
| `country` | **SHA-256** (`uz`) | — |
| `client_ip_address`, `client_user_agent` | Ochiq (Meta talabi) | So'rov (`X-Forwarded-For`, OPS-01) |
| `fbp` | Ochiq | Body'dagi `meta.fbp`, bo'lmasa `_fbp` cookie |
| `fbc` | Ochiq | Body'dagi `meta.fbc`, bo'lmasa `_fbc` cookie, bo'lmasa `fbclid` dan: `fb.1.<vaqt, ms>.<fbclid>` |

Telefon va ism Meta'ga **ochiq ketmaydi**: hashni SDK qiladi. SDK hash oxiriga o'z belgisini qo'shadi (`<sha256>.AQQCAQMC`). Bu belgi Meta'ga hash SDK'da qilinganini bildiradi, Meta uni o'zi olib tashlaydi. Noto'g'ri `fbp`/`fbc` (cookie formatiga mos kelmasa) yuborilmaydi, lekin buyurtmani to'xtatmaydi.

## Takror yuborilmaydi

- Bir buyurtmaga bitta navbat vazifasi bor (`jobId = purchase-<metaEventId>`).
- Yuborilgach buyurtmada `meta_capi_sent_at` belgilanadi (admin buyurtma kartasida `metaCapiSentAt`). Qayta urinishda ham, «qayta yuborish» bosilganda ham Purchase takror ketmaydi.
- Buyurtma bekor qilinsa yoki holati o'zgarsa yangi hodisa yuborilmaydi.

## Xatolar va qayta urinish

| Meta javobi | Nima bo'ladi |
| --- | --- |
| 5xx, 429, vaqt chegarasi (10 s), tarmoq | Qayta urinish: jami 6 marta (1 + 5), oraliq `META_RETRY_DELAY_MS` dan boshlab ikki barobar (standart 30 s → 1, 2, 4, 8 daqiqa). Hammasi yiqilsa — xato ro'yxatiga tushadi va adminda ogohlantirish chiqadi |
| Token noto'g'ri (kod 190/102, 401) | Adminda **darhol** ogohlantirish chiqadi, navbat esa qayta urinishda davom etadi. Token tuzatilsa, keyingi urinish yetib boradi |
| So'rov xato (400, boshqa kodlar) | Qayta urinilmaydi: xato ro'yxatiga tushadi va adminda ogohlantirish chiqadi |

- Admin ogohlantirishi: `GET /admin/alerts` → `META_CAPI_FAILED` (`section: settings.meta`). Birinchi muvaffaqiyatli yuborishda o'zi yo'qoladi.
- `GET /admin/meta/capi` (faqat Administrator) ko'rsatadi:
  - ulanish;
  - Test Events kodi;
  - holat (`OK` / `FAILING` va turi: `TOKEN`, `TEMPORARY`, `REQUEST`);
  - navbat soni;
  - xato ro'yxati (oxirgi 50 ta; 7 kun saqlanadi).
- `POST /admin/meta/capi/retry` xato ro'yxatidagilarni qayta yuboradi. Meta yana ishlay boshlaganda bu o'zi ham bo'ladi.
- 7 kundan eski hodisa yuborilmaydi, chunki Meta uni qabul qilmaydi.

## Loglar

Loglarga telefon va token yozilmaydi:

- xato matnidan `access_token`, `EAA…` va `+998…` olib tashlanadi (`safeMessage()`);
- Purchase logda faqat buyurtma raqami bilan yoziladi.

SDK'ning `CrashReporter` i o'chirilgan. U `EventRequest` bilan birga yoqilib, butun process'ga `uncaughtException` tinglovchisi qo'yardi va xato stack'ini Meta'ga yuborardi.

## Tekshirish (Test Events)

1. Events Manager › Data sources › Pixel › **Test events**: kodni oling (masalan, `TEST12345`).
2. Admin › Sozlamalar › Meta › **Test Events kodi** (`testEventCode`) maydoniga kiriting. Shundan keyin server hodisalari «Test events» oynasiga tushadi va reklama statistikasiga kirmaydi.
3. Saytda buyurtma bering. Oynada `Purchase` ikki marta ko'rinadi: **Browser** va **Server**, holati «Deduplicated».
4. Bloklovchi bilan buyurtma bering: faqat **Server** keladi.
5. Tekshirib bo'lgach kodni o'chiring (`null`).

Event Match Quality (Events Manager › Overview › Purchase) bir necha soatdan keyin chiqadi. Unga telefon, ism, `fbp`, `fbc`, IP va user agent ta'sir qiladi.

## Sayt uchun (META-02)

```js
const eventID = crypto.randomUUID();
fbq('track', 'AddToCart', { content_ids: ['42'], content_type: 'product', value: 189000, currency: 'UZS' }, { eventID });
fetch(`${API_URL}/track/meta`, {
  method: 'POST',
  keepalive: true,
  credentials: 'include', // _fbp/_fbc cookie'lari (sayt va API bitta domenda bo'lsa)
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ event: 'AddToCart', eventId: eventID, sourceUrl: location.href, contentIds: ['42'], value: 189000, numItems: 1 }),
});
```

- `POST /track/meta` 202 qaytaradi. `accepted: false` sababi bilan keladi: `bot`, `not_configured` yoki `foreign_url` (manzil sayt domenida emas). Bu xato emas.
- Buyurtmada `POST /orders` body'siga `meta: { fbp, fbc, pageUrl }` qo'shing (`_fbp`/`_fbc` cookie qiymatlari va `location.href`). Sayt va API bitta domenda bo'lsa, cookie'lar o'zi ham o'qiladi.
- Purchase'ni Pixel rahmat sahifasida yuboradi: `purchase.alreadySent === false` bo'lsa, `{ eventID: purchase.eventId }` bilan.
- Saytda qilingan (`apps/web/README.md` › «Meta Pixel (META-02)»): Pixel ID — sozlamalardan (`/site/config` → `meta.pixelId`),
  faqat productionda (`SITE_INDEXING=true`). Staging/test serverda saytning `META_PIXEL_ID` env'iga test Pixel ID yoziladi
  (`off` — o'chiq), shunda production Pixel'ga brauzer hodisasi ham, `/track/meta` ham ketmaydi. Staging API sozlamalarida ham
  production Pixel ID va tokeni bo'lmasin: Purchase server nusxasini API buyurtmadan o'zi yuboradi. `META_PIXEL_ID` staging API
  sozlamalaridagi test Pixel ID bilan bir xil bo'lsin — server nusxalari sozlamalardagi Pixel'ga ketadi, ID boshqa bo'lsa
  «Deduplicated» bo'lmaydi.

## Muhit o'zgaruvchilari

| Kalit | Ma'nosi |
| --- | --- |
| `META_RETRY_DELAY_MS` | Birinchi qayta urinish oralig'i, ms (standart 30 000; testlarda 200) |
| `META_GRAPH_URL` | Graph API manzili (bo'sh — `https://graph.facebook.com`). Faqat testlarda soxta server uchun |
