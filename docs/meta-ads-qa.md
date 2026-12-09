# Buyurtma sahifasi bilan reklama — test serverda tekshirish (META-06)

Targetolog buyurtma sahifasi havolasi (`/uz/order/<slug>?utm_…`) bilan reklama yoqadi, Meta esa buyurtmani ko'radi. Kodda
nima qilingani va qaysi test bilan tekshirilgani — pastdagi jadvalda. Meta tomonini (Events Manager, Ads Manager,
Instagram ilovasi) lokal muhitda tekshirib bo'lmaydi: Pixel ID yo'q, Meta'ga hodisa ketmaydi. Ular faqat test serverda,
shu ro'yxat bo'yicha tekshiriladi.

## Kodda qayerda

| Punkt | Qayerda | Test |
| --- | --- | --- |
| TC1 ViewContent — sahifa ochilganda 1 marta, Pixel + server bitta `eventID` | `app/[locale]/order/[slug]/page.tsx` → `ProductViewTracker` → `trackMetaEvent` | web `order-page.spec.tsx` › META-06 TC1 |
| TC2 InitiateCheckout — birinchi harfda 1 marta | `OrderForm` (`update` → `begin` → `trackInitiateCheckout`, urinishga bitta belgi) | META-06 TC2 |
| TC3 Purchase — 1 marta, `value` = narx × miqdor, UZS, `order_id` | Server: API buyurtma yaratilganda (META-03). Pixel: rahmat sahifasi, `PurchaseTracker`, `alreadySent === false` | META-06 TC3 + TC7, Rahmat sahifasi › TC6 |
| TC6 Adminda kampaniya va e'lon nomi | admin `OrderPanel` › «Reklama»: `manba / medium / kampaniya`, `eʼlon: <utm_content>` | admin `OrdersPage.spec.tsx` › META-06 TC6 |
| TC7 Purchase manzilida `/success` | Pixel: rahmat sahifasi `/uz/order/<slug>/success?t=<token>` (`orderSuccessPath`). Server: `event_source_url` = `meta.pageUrl` = `/uz/order/<slug>/success` (tokensiz, `orderSuccessBasePath`) | META-06 TC3 + TC7, «reklama bloklovchi» |
| C: bloklovchi → server Purchase | API buyurtmadan o'zi yuboradi; sayt buyurtmaga `fbclid`, utm va `meta.pageUrl` (rahmat sahifasi yo'li) qo'shadi | META-06 «reklama bloklovchi» |
| C: rahmat sahifasiga to'g'ridan-to'g'ri → Purchase yo'q | Tokensiz yoki begona token — buyurtma sahifasiga 307; qayta ochilganda API `alreadySent: true` | META-06 «to'g'ridan-to'g'ri kirish» |
| C: mahsulot tugagan → ViewContent bor, Purchase imkonsiz | `SOLD_OUT` da ham `ProductViewTracker` (sahifada birinchi bola — forma ochiqligida tugab `router.refresh()` bo'lsa, qayta ketmaydi); forma yo'q, API `CART_PROBLEMS` | META-06 «mahsulot tugagan», «router.refresh» |
| ADM-12 havolasi buyurtma sahifasiga tushadi, UTM saqlanadi | admin `ad-link.ts` (`/uz/order/<slug>?utm_…&utm_content={{ad.name}}`), sayt META-05 | admin `AdLinksPage.spec.tsx` TC1, web META-06 TC1/TC3 |

Sotuvdan olingan mahsulot (`UNAVAILABLE`) sahifasida ViewContent yo'q: API mahsulot ID sini bermaydi, katalogda ham yo'q.

## Tayyorgarlik (test server)

1. Saytning `META_PIXEL_ID` env'i va admin › Sozlamalar › Meta › **Pixel ID** — bitta **test** Pixel (production emas).
   ID lar har xil bo'lsa Browser va Server hodisalari birlashmaydi (docs/meta-capi.md).
2. Admin › Sozlamalar › Meta: **Conversions API tokeni** (o'sha test Pixel uchun) va **Test Events kodi** — Events Manager ›
   test Pixel › **Test events** oynasidagi kod (`TEST…`). Saqlang, keyin «Test hodisa yuborish» → «Meta hodisani qabul
   qildi», Test events'da `PageView` (Server) chiqadi. Bu sinov hodisasi — TC1 da hisoblanmaydi.
3. Mahsulot: «META06 Test futbolka», narx 189 000, qoldiq 10, rasm bilan. Ikkinchisi: «META06 Test tugagan», qoldiq 0.
4. Admin › **Reklama havolalari** › «Yangi havola»: sahifa turi «Mahsulot» → «META06 Test futbolka», «Mijoz qayerga tushadi» —
   «Buyurtma sahifasi», manba Instagram, kampaniya nomi `meta06_test`, «Eʼlon nomini avtomatik qoʻshish» belgilangan
   (odatda belgilangan bo'ladi) → «Nusxalash va saqlash». Havola:
   `https://<test-domen>/uz/order/<slug>?utm_source=instagram&utm_medium=paid_social&utm_campaign=meta06_test&utm_content={{ad.name}}`.
5. Qo'lda tekshirish uchun havolada `{{ad.name}}` o'rniga e'lon nomini yozing: `utm_content=META06%20Test%20eʼlon`
   (Meta reklamada buni o'zi qiladi; o'rniga qo'yilmagan `{{ad.name}}` sayt tomonda tashlanadi).
6. Events Manager › Test events › «Test browser events»: 5-banddagi havolani kiriting → **Open website**. Brauzer hodisalari
   shu oynada ko'rinadi, server hodisalari — Test Events kodi orqali.
7. Test server parolsiz ochiq bo'lsin (Meta havola ko'rinishini o'qishi uchun). Sharing Debugger
   (`developers.facebook.com/tools/debug/`) — havola → **Scrape Again**: rasm, «nom — narx», narx.

## Tekshirish

**TC1 — ViewContent.** 6-bandda ochilgan sahifa: Test events'da `PageView` va `ViewContent` — har biri bitta, **Browser**
va **Server** belgisi bilan, «Deduplicated». ViewContent parametrlari: `content_ids` = mahsulot ID si, `value` = sahifadagi
narx, `currency` = UZS.

**TC2 — InitiateCheckout.** Ism maydoniga bitta harf → `InitiateCheckout` bitta (Browser + Server, deduplicated), `value` =
narx × miqdor, `num_items`. Keyin telefon, manzil, miqdorni o'zgartiring → yangi InitiateCheckout **yo'q**.

**TC3 — Purchase.** Ism «META06 Test», telefon `90 000 06 06`, miqdor 2 → «Buyurtma berish». Rahmat sahifasidagi buyurtma
raqamini yozib oling. Test events: `Purchase` bitta (Browser + Server, deduplicated), `value` = 378 000 (189 000 × 2),
`currency` = UZS, `order_id` = buyurtma raqami. Rahmat sahifasini 3 marta yangilang → yangi Purchase **yo'q**.
Har bir sinov buyurtmasida ism «META06 Test» bo'lsin (tozalashda topish uchun). `POST /orders` bitta IP dan daqiqasiga
5 tagacha — ketma-ket buyurtmalar orasida biroz kuting.

**TC4 — Ads Manager (qoralama).** Create → maqsad **Sales** → Conversion location **Website** → test Pixel (dataset) →
conversion event **Purchase**. E'lon: rasm yoki video, **Website URL** — 4-banddagi havola (`{{ad.name}}` bilan; yoki
URL'ni utm'siz qo'yib, `utm_…` qismini **URL parameters** maydoniga). Kutiladi: havola maydonida xato yo'q, ko'rinishda
(preview) mahsulot rasmi, nomi va narxi. **Publish bosilmaydi** — qoralama.

**TC5 — Instagram ichki brauzeri.** Preview → «Share a link» (yoki telefonga bildirishnoma) → telefonda Instagram'da
oching → e'lonni bosing. Kutiladi: buyurtma sahifasi Instagram ichki brauzerida ochiladi (haqiqiy reklamada Meta
manzilga `fbclid` qo'shadi, ko'rinishdan bosilganda bo'lmasligi mumkin), forma ishlaydi, «META06 Test» buyurtmasi o'tadi, rahmat sahifasi chiqadi. Test events'da Purchase **Server** albatta bor
(iOS da Browser bo'lmasligi mumkin — bu xato emas). Ko'rinishdan bosilganda Meta `{{ad.name}}` ni to'ldirmasligi mumkin —
unda adminda «eʼlon» qatori bo'lmaydi.

**TC6 — admin.** Admin › Buyurtmalar: TC3 buyurtmasi — «Buyurtma sahifasi» belgisi, ro'yxatda `instagram / meta06_test`.
Tafsilot › «Reklama»: `instagram / paid_social / meta06_test`, `eʼlon: META06 Test eʼlon`, `sahifa: /uz/order/<slug>`.

**TC7 — custom conversion.** Events Manager › Custom conversions › Create: data source — test Pixel, event — **Purchase**,
qoida — URL contains `/success`, nomi «META06 Test — buyurtma sahifasi». Yangi «META06 Test» buyurtma → custom conversion'da
hodisa paydo bo'ladi (biroz kechikishi mumkin). Purchase'ning ikkala nusxasi ham qoidaga mos: Browser —
`/uz/order/<slug>/success?t=…`, Server (`event_source_url`) — `/uz/order/<slug>/success`. «All URL traffic» tanlanmasin:
u PageView'ni sanaydi va rahmat sahifasi har yangilanganda qayta sanaladi; Purchase bilan — buyurtmaga bitta. Savat
buyurtmalari (`/cart/thank-you/<token>`) va «Bir klikda» (mahsulot sahifasining o'zida, `/uz/product/<slug>`, oyna ichida)
bu konversiyaga kirmaydi — ular standart Purchase'da sanaladi.

## Chekka holatlar

- **Bloklovchi.** Kompyuterda uBlock Origin (yoki Brave Shields) yoqilgan brauzerda 5-banddagi havola → buyurtma
  «META06 Test». Test events: `Purchase` — **Server** bor (Browser yo'q). TC7 custom conversion bu buyurtmani ham sanaydi
  (server nusxasining manzili `/success`). ViewContent/InitiateCheckout server nusxasi ham kelmasa, bloklovchi
  `/track/meta` so'rovini ham to'xtatgan — PR izohida yozing (BE: yo'l nomini o'zgartirish); Purchase baribir kelishi shart.
- **Rahmat sahifasiga to'g'ridan-to'g'ri.**
  - Test events sessiyasidagi brauzerda `https://<test-domen>/uz/order/<slug>/success` (tokensiz) → buyurtma sahifasi
    ochiladi; Test events'da yangi Purchase yo'q (faqat PageView va ViewContent).
  - TC3 dagi rahmat sahifasi havolasini boshqa brauzerda (inkognito) oching → sahifa ochiladi. Bu brauzerning hodisalari
    Test events'da ko'rinmaydi, shuning uchun DevTools › Network'da `facebook.com/tr` so'rovlarini qarang (yoki Meta Pixel
    Helper): `ev=PageView` bor, `ev=Purchase` **yo'q**. Server Purchase qayta ketmaydi (u faqat buyurtma yaratilganda).
- **Mahsulot tugagan.**
  - «META06 Test tugagan» buyurtma sahifasi → «… hozircha tugadi», forma yo'q. Test events: `ViewContent` bor
    (Browser + Server), InitiateCheckout va Purchase yo'q.
  - Forma ochiq turganda tugadi: «META06 Test futbolka» sahifasida formani to'ldiring, adminda shu mahsulot qoldig'ini 0
    qiling, keyin «Buyurtma berish». «Afsuski, mahsulot hozirgina tugadi» bir lahza ko'rinadi va sahifa «… hozircha
    tugadi» ga o'tadi (forma yo'q). Test events'da yangi ViewContent ham, Purchase ham yo'q; buyurtma yaratilmaydi.
    Keyin qoldiqni 10 ga qaytaring.

## Tozalash

- Admin › Buyurtmalar: qidiruvda «META06 Test» — hammasini **Bekor qilish** (sabab «META06 Test»). «Yangi» holatdagi
  buyurtmada qoldiq hali ayrilmagan, u o'zgarmaydi; tasdiqlangan bo'lsa — qaytadi.
- «META06 Test …» mahsulotlarini o'chiring (yoki yashiring), «meta06_test» reklama havolasini o'chiring.
- Sinov qurilmalarida (kompyuter brauzeri, telefondagi Instagram ichki brauzeri) test domeni uchun sayt ma'lumotlarini
  tozalang: reklama manbasi 7 kun saqlanadi (`nafis:attribution:v1`), aks holda keyingi sinov buyurtmalari ham
  `meta06_test` ga yoziladi.
- Admin › Sozlamalar › Meta › **Test Events kodi** — bo'shating va saqlang.
- Ads Manager: qoralama kampaniyani o'chiring. Events Manager: «META06 Test» custom conversion'ni o'chiring,
  Test events oynasida **Clear activity**.
