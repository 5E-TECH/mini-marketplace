# Tarvuz market — foydalanuvchi sayti

Next.js 16 (App Router, SSR) + Tailwind CSS 4. Mobil birinchi navbatda, ikki til: `/uz` va `/ru`.

## Ishga tushirish

```bash
cp .env.example .env.local   # API manzili va sayt manzili
npm install
npm run dev                  # http://localhost:3000 → /uz
```

API kerak bo'ladi: repo ildizida `docker compose up -d postgres redis minio api`. API o'chiq bo'lsa sahifalar
oq ekran emas, «Sahifani ochib bo'lmadi» xato sahifasini ko'rsatadi.

Hammasini Docker'da (sayt bilan): repo ildizida `docker compose up -d --build`.

| Buyruq                            | Nima qiladi                                                  |
| --------------------------------- | ------------------------------------------------------------ |
| `npm run dev`                     | Ishlab chiqish serveri                                       |
| `npm run build`                   | Production build (`output: standalone`, API ga bog'liq emas) |
| `npm run lint`                    | oxlint                                                       |
| `npm run format` / `format:check` | Prettier                                                     |
| `npm run typecheck`               | `next typegen` + `tsc`                                       |
| `npm test`                        | Vitest (komponentlar, i18n, API klienti, proxy, tokenlar)    |

## Tuzilma

```
src/
  proxy.ts            tilsiz manzil → /uz (yoki cookie'dagi til), /en → /uz/en (404)
  app/
    globals.css       dizayn tokenlari: ranglar, shriftlar, radiuslar — faqat shu yerda
    fonts.ts          Manrope (sarlavha, narx) va Inter (matn), lotin + kirill
    [locale]/         har bir sahifa til ichida; layout <html lang> qo'yadi (kanonik/hreflang — sahifalarda)
      (site)/         sayt sahifalari: layout — e'lon qatori, sarlavha, menyu, footer, suzuvchi aloqa tugmasi
        ui-kit/       komponentlar sahifasi (noindex) — maket bilan solishtirish uchun
      error.tsx       sahifa xatosi (API o'chgan va h.k.)
      not-found.tsx   404 (til ichida notFound() chaqirilganda)
    global-not-found.tsx  hech bir yo'lga mos kelmagan manzil (/uz/yoq, /foo.png) — SSR 404, to'g'ri til bilan
    healthz/          Docker healthcheck
  components/ui/      UI-kit: Button, Badge, Price, ProductCard, TextField, PhoneField, Notice, Skeleton, …
  components/layout/  SiteHeader, MobileMenu, SiteFooter, CartLink, FloatingContact, ContactLink, AttributionCapture, …
  components/meta/    MetaPixel (yuklovchi + PageView), PurchaseTracker — Pixel Purchase (rahmat sahifalari)
  i18n/               lug'atlar (uz — asosiy), tarjima funksiyasi, provider
  lib/api/            API klienti (ApiError, API_UNAVAILABLE), javob tiplari, sozlama/katalog so'rovlari
  lib/cart/           savat: localStorage (`nafis:cart:v1`), tablar orasida sinxron, useCart/useCartCount
  lib/meta/           Meta Pixel + Conversions API: bitta eventId bilan (dublikat sanalmaydi)
  lib/contacts.ts     telefon (tel:), Telegram, Instagram va boshqa ijtimoiy tarmoq havolalari
```

## Qoidalar

- **Ranglar** faqat `globals.css` dagi tokenlar orqali (`bg-brand`, `text-muted`, …). Tailwind'ning standart
  palitrasi o'chirilgan, `design-tokens.spec.ts` kodda hex/rgb rang qolmaganini tekshiradi.
- **Matnlar** faqat lug'atdan: `getT(locale)` (server) yoki `useT()` (mijoz). Kalit avval `messages/uz.ts` ga
  qo'shiladi; ruschada yetishmasa o'zbekchasi chiqadi, kalit nomi hech qachon ko'rinmaydi.
- **Havolalar** til bilan: `localePath(locale, '/catalog')`. Sayt yo'llari API bilan bir xil:
  `/product/<slug>`, `/order/<slug>`, `/catalog/<slug>`, `/promotions`.
- **Narx** `formatPrice()` yoki `<Price>`: «1 250 000 soʻm» / «1 250 000 сум».
- **Aloqa tugmalari** (telefon, Telegram) faqat `<ContactLink>` orqali — bosilganda Meta `Contact` hodisasi ketadi.
- Statik sahifalar (`footerPages`) manzili: `/{til}/page/<slug>`.
- Bosiladigan elementlar ≥ 44 px. `hit-area` har tomonga atigi 4 px qo'shadi (36 px tugma → 44 px); undan kichik
  element (masalan, banner nuqtalari, matnli havola) o'z bosish maydonini oladi (padding/manfiy chet yoki `::after`).
  Chegarali tugmada chegara qalinligi `[--hit-border:1px]` bilan beriladi: `::after` padding qutisidan hisoblanadi,
  usiz 36 px chip 42 px bo'lib qoladi.
- **Gorizontal suriladigan konteyner** (`overflow-x-auto`) doim `relative` bilan: aks holda ichidagi `sr-only`
  (absolute) matnlar undan «qochib» sahifani kengaytiradi — telefonda sahifa 1024 px bo'lib kichrayib ko'rinadi.
  `layout-rules.spec.ts` tekshiradi.
- **Brauzerlar** (`package.json` → `browserslist`): TZ bo'yicha iOS 15+ va so'nggi Chrome/Firefox/Edge. JS shu
  ro'yxatga moslab yig'iladi (Next'ning standarti Safari 16.4+ edi — iOS 15 da gidratsiya buzilardi). Cheklov:
  iOS 15.0–15.3 Safari CSS `@layer` ni bilmaydi (15.4 da qo'shilgan), Tailwind 4 stillari esa qatlamlarda —
  u yerda sahifa stilsiz ochiladi. iOS 15.4+ da ishlaydi.
- **Bildirishnoma** faqat `showToast()` orqali (`components/feedback/toast.ts`) — o'z `fixed` toast'ingizni yozmang.
  Pastda qotib turadigan tugma yoki panelga `data-toast-avoid` qo'ying — bildirishnoma uni yopmaydi (modal `<dialog>`
  ichida — oyna pastidagi tugmalarga: oyna ochiq paytda faqat uning ichidagilari hisobga olinadi). Xato holatidagi
  so'rov `useRetryOnReconnect(isError, retry)` bilan ro'yxatga yoziladi — internet qaytganda o'zi qayta yuboriladi.

## Bosh sahifa (FE-03)

`app/[locale]/(site)/page.tsx` → `components/home/`. Bloklar `/site/home` dagi `blocks` tartibida chiziladi (admin
tartibni o'zgartirsa yoki blokni yashirsa — saytda ham shunday), keyin doim «Barcha mahsulotlar», oxirida afzalliklar
qatori (matni lug'atda).
`/site/home` ishlamasa — standart tartib (`BANNERS, PROMOTIONS, CATEGORIES, NEW_PRODUCTS, HIT_PRODUCTS`), bannerlarsiz.
Blok sarlavhasi admin bergan nom, bo'sh bo'lsa — lug'atdagi nom.

| Blok           | Ma'lumot                                                                                           | «Barchasi»                  |
| -------------- | -------------------------------------------------------------------------------------------------- | --------------------------- |
| `BANNERS`      | `/site/home` → `banners` (muddati o'tganini API chiqarmaydi); bo'sh bo'lsa blok va joyi yo'q       | —                           |
| `PROMOTIONS`   | `/catalog/promotions` (`showOnHome`, `endsAt > hozir`), eng tez tugaydigan 3 tasining mahsulotlari | `/promotions`               |
| `CATEGORIES`   | `/catalog/categories` → yuqori daraja, `showOnHome`                                                | `/catalog`                  |
| `NEW_PRODUCTS` | `/catalog/products?isNew=true&sort=new&inStock=true&pageSize=8` (tugaganlar — faqat joy qolsa)     | `/catalog?isNew=1&sort=new` |
| `HIT_PRODUCTS` | `/catalog/products?isHit=true&sort=popular&inStock=true&pageSize=8` (tugaganlar — faqat joy qolsa) | `/catalog?isHit=1`          |

- **«Barcha mahsulotlar»** (`AllProductsBlock`, admin ro'yxatida yo'q — doim bloklardan keyin): butun katalog
  standart tartibda (`popular`, tugaganlar oxirida), katalogdagi `ProductGrid` bilan — birinchi 12 tasi serverda,
  davomi pastga surilganda o'zi keladi, URL `/uz?page=2` («Orqaga» qaytganda o'sha joy). Server ham `page` × 12 ni
  chizadi: sahifa yangilansa, havola ulashilsa yoki aksiya tugab `router.refresh()` bo'lsa — ro'yxat qisqarmaydi.
  «Hammasini koʻrish» — `/catalog`. Katalog bo'sh yoki olinmasa — blok chiqmaydi.

- **Katalog bilan kelishuv (FE-04):** `/catalog?sort=` qiymatlari API dagi bilan bir xil (`popular | cheap | expensive |
new | discount`) — katalog sahifasi ularni API ga o'zgartirmasdan uzatadi. API sxemasi qat'iy: sahifa
  `searchParams` (utm va h.k.) API ga to'g'ridan-to'g'ri yuborilmaydi, faqat `CatalogQuery` kalitlari (`getProducts`).
- **Yangi va xit bloklari = «Barchasi» boshi:** katalogdagidek tugaganlar oxirida (`loadShowcase`): avval mavjudlar
  (`inStock=true`); ular 8 tadan kam bo'lsagina qolgan joyga tugaganlar, o'sha tartibda.
- **Taymer:** blokda bitta — eng tez tugaydigan, taymeri yoqilgan aksiyaniki. «Tugashiga 2 kun 14:32 qoldi», soniyasiz,
  daqiqa yuqoriga yaxlitlanadi. Hisob `Date.parse(endsAt) - Date.now()` (UTC) — telefonning vaqt mintaqasiga bog'liq emas;
  gidratsiyada server vaqti ishlatiladi (matn farqi yo'q).
- **Muddat tugaganda:** API tugagan aksiyani ~30 soniya «faol» deb qaytaradi (aksiyalar har 30 s da tekshiriladi). Shuning
  uchun server muddati o'tgan aksiyani ko'rsatmaydi, kartochka muddati o'tgan chegirmani oddiy narx deb chizadi
  (`isSaleActive`), blok esa muddatdan +1 s va +35 s keyin `router.refresh()` qiladi (`RefreshOnExpiry`) — aksiya
  bloki yo'qoladi, narxlar yangilanadi. Sahifa chizilgandan keyin o'tib ketgan qadam (Orqaga qaytish, telefon uxlashi)
  darhol yangilanadi: o'rnatilganda, `visibilitychange` va `pageshow` da. Bir xil muddatni kutayotgan bloklar sahifani
  bir marta yangilaydi.
- **Yuklanish:** qidiruv qatoridan pastki qism `Suspense` bilan oqimda keladi, har bir ma'lumot oladigan blok — o'z
  `Suspense`ida o'z skeleti bilan (sekin blok boshqalarini kutdirmaydi). Blok xato bersa yoki bo'sh bo'lsa — o'zi
  chiqmaydi, sahifa ochiladi. `loading.tsx` ataylab yo'q (u (site) guruhining boshqa sahifalariga ham tushardi);
  layout'ning o'z so'rovlari (sozlamalar, menyu) qobiqni baribir kutdiradi.
- **Rasmlar (LCP):** birinchi banner rasmi va kartochkasi chiqqan birinchi mahsulotlar blokining (admin tartibida,
  oxirida «Barcha mahsulotlar») birinchi 2 kartochkasi darhol, `fetchpriority="high"` bilan yuklanadi (mobilda kartochka
  rasmi banner rasmidan katta — LCP o'sha), qolganlari lazy. Yuqoridagi blok bo'sh chiqsa (aksiya bosh sahifada emas,
  yangi/xit belgilanmagan) — keyingisi (`home/eager.ts`); blok yuqoridagilarni ko'pi bilan 150 ms kutadi (sekin blok
  boshqalarini kutdirmaydi — FE-03 C). Banner `sizes` — `object-cover` bilan chiziladigan en (1440×560 rasm mobil kartochkada ~474 px, desktopda
  ~1080 px), kartochka eni emas.

## Katalog (FE-04)

`app/[locale]/(site)/catalog/page.tsx` (butun katalog) va `catalog/[slug]/page.tsx` (kategoriya) →
`components/catalog/CatalogView.tsx`. Filtrlar URL'da (`lib/catalog/params.ts`): havolani ochgan odam xuddi shu
natijani ko'radi, «Orqaga» oldingi filtrlarga qaytaradi.

| URL kaliti                    | API (`/catalog/products`)    | Izoh                                                       |
| ----------------------------- | ---------------------------- | ---------------------------------------------------------- |
| yo'l: `/catalog/<slug>`       | `category`                   | eski slug — 308 yangisiga (so'rov satri bilan), yo'q — 404 |
| `priceFrom`, `priceTo`        | o'sha nomlar                 | «dan» > «gacha» — joyi almashtiriladi (API 400 bermaydi)   |
| `inStock`, `onSale`           | `true`                       | URL'da `1` yoziladi                                        |
| `isNew`, `isHit`, `promotion` | o'sha nomlar                 | panelda yo'q, chip bilan olib tashlanadi                   |
| `sort`                        | `popular` (standart) … `new` | `discount` — aksiyalar havolasi uchun ro'yxatga qo'shiladi |
| `page`                        | — (`page`/`pageSize` o'zi)   | yuklangan sahifalar soni (≤ 20), 12 tadan                  |

- **API ga faqat sxema kalitlari** (`pickCatalogQuery`): utm va boshqa parametrlar tashlanadi, qiymatlar tekshiriladi.
- **Tugaganlar oxirida:** API saralashi mavjudlikni hisobga olmaydi, shuning uchun ro'yxat ikki qismdan yig'iladi
  (`lib/catalog/load.ts`): avval `inStock=true` (o'sha saralashda), mavjudlar tugagan joydan — tugaganlar (umumiy
  ro'yxatdan, o'sha tartibda). Sahifalar orasida takror va bo'shliq yo'q; «Faqat mavjudlar» tanlansa — bitta so'rov.
- **Cheksiz ro'yxat (tugmasiz):** ro'yxat oxiri ekranga ~800 px qolganda (IntersectionObserver) hali ko'rsatilmagan
  keyingi 12 tasi o'zi olinadi; oxiri hali ham ko'rinib tursa — keyingisi ham. Yuklanayotganda — «Yuklanmoqda…», xatodan
  keyin o'zi qayta-qayta so'ramaydi («Qayta urinish» yoki internet qaytganda). IntersectionObserver yo'q juda eski
  brauzerda — «Yana yuklash» tugmasi. Sahifadan ketish boshlansa (ilova ichidagi havola, qidiruv — `announceLeaving`
  (`lib/navigation/leaving.ts`), filtr yoki saralash — Next server javobini kutyapti) yuklanayotgan javob tashlanadi,
  avtomatik yuklash to'xtaydi va o'rnida «Yana yuklash» chiqadi: kech kelgan javobning `history.replaceState` i
  boshlangan o'tishni bekor qilib yuborardi (sekin internetda bosilgan mahsulot ochilmasdi). Telefon, `#` va boshqa
  sayt havolalari to'xtatmaydi. Filtr yoki saralash javobi kutilayotganda tugma ham ko'rinmaydi. Tugma bosilsa —
  avtomatik yuklash qaytadi. Keyingi sahifa brauzerdan olinadi (API CORS: dev'da faqat `localhost:3000` va
  `:5173`), son «28 tadan 24 tasi», URL `?page=2` (`history.replaceState`). Ko'rsatilganlar API ga `exclude=12,5,7` bilan
  boradi (`loadCatalogMore`): «Ommabop» tartibi har buyurtmada o'zgaradi, oddiy sahifalashda yuqoriga chiqqan mahsulot
  tushib qolardi. Davomi bormi — ko'rsatilmaganlar soni bo'yicha (`exclude` bilan `pageSize=1`): ko'rsatilgan mahsulot
  filtrdan chiqsa (oxirgisi sotildi) ham qolganlari yuklanadi, son «25 tadan 25 tasi» gacha yetadi. 500 tadan ko'p
  ko'rsatilgan bo'lsa — oddiy sahifalash (yuklangan sahifalar × 12 dan, tugma oxirida yo'qoladi; bu yerda tartib
  o'zgarsa yuqoriga chiqqani ko'rinmay qolishi mumkin). Xato bo'lsa — xabar va «Qayta urinish», yuklanganlar qoladi.
- **«Orqaga» (mahsulotdan):** bosish paytidagi scroll `history.state` ga yoziladi; server `page` × 12 ni chizadi, keshdagi
  ro'yxat qisqa bo'lsa — yetishmagan sahifalar olinadi, keyin scroll tiklanadi.
- **Mobil filtr oynasi** (`FilterSheet`, `<dialog>`): tanlov darhol qo'llanmaydi — tugmada son yangilanadi
  (`pageSize=1`), «Koʻrsatish» URL'ni almashtiradi. Ochilganda tarixga yozuv qo'shiladi: telefonning «Orqaga» tugmasi
  oynani yopadi, sahifadan chiqmaydi. Desktop paneli (`FilterAside`) har o'zgarishni darhol qo'llaydi.
- **Narx maydonlari** (`PriceRange`): yozilgan maydondan chiqqanda yoki Enter — qo'llanadi; yozilmagan maydondan chiqish
  hech narsa qilmaydi. «Dan» > «gacha» — joyi almashtiriladi, lekin faqat oraliq yozib bo'lingach: oraliqni surish
  (100–200 → 300–400) yarim yo'lda buzilmaydi. Desktopda — Enter yoki narx maydonlaridan chiqqanda (xabar bilan;
  «dan»dan «gacha»ga o'tilganda emas). Filtr oynasida maydonlarda hech qachon (telefonda ✓/«Tayyor» klaviaturani
  yopadi, keyin «gacha» ham yoziladi): teskari bo'lsa xabar chiqadi, joyini «Koʻrsatish» almashtiradi. URL'dagi narx
  o'zgarsa («Orqaga», chip ×) — maydonlar va slayder URL'ga tenglashadi (fokus maydonda bo'lsa ham), faqat mijoz yozib
  turgan qo'llanmagan raqam saqlanadi.
- **«Turi»:** butun katalogda — asosiy kategoriyalar, ota kategoriyada — bolalari (son joriy filtrlar bo'yicha, API
  `facets`), bola kategoriyada — qardoshlari. API bitta `category` oladi — tanlov bitta (har tur o'z sahifasi).
  Nashr etilgan mahsuloti yo'q bola kategoriya menyudagidek chiqmaydi (bo'sh sahifaga olib bormaydi); to'g'ridan-to'g'ri
  ochilgani — tanlangan holda ko'rinadi.
- `loading.tsx` yo'q: kategoriya `Suspense` dan oldin tekshiriladi, aks holda oqim boshlanib 404/308 o'rniga 200 ketardi.

## Statik sahifalar va 404 (FE-11)

`app/[locale]/(site)/page/[slug]/page.tsx` → `components/static-page/`. Biz haqimizda, Yetkazib berish va to'lov, Aloqa,
oferta, maxfiylik va admin qo'shgan boshqa sahifalar — bitta shablon: non ushoqlari, sarlavha, «Oxirgi yangilanish»,
admin matni (`components/rich-text/RichText`), desktopda yon menyu (footer sahifalari, joriy — `aria-current`) va
«Savolingiz qoldimi?» kartasi.

- **Ma'lumot:** `/site/pages/:slug?lang=` (`getSitePage`). Qoralama yoki yo'q sahifa — API 404 → `notFound()`;
  noto'g'ri slug (katta harf, belgi) API ga bormaydi. Boshqa xato (API ishlamaydi) — `error.tsx`, 404 emas.
- **Ruscha matn yo'q:** API o'zbekchasini `fallback: true` bilan beradi — sahifada eslatma, matn `lang="uz"` bilan.
- **Yetkazib berish narxlari:** jadval matnga yozilmaydi — `delivery` (sozlamalar) dan: 3 hudud, olib ketish manzili
  bo'lsa «Do'kondan olib ketish — bepul», `freeFrom` bo'lsa ostida eslatma. `null` — «Menejer bilan kelishiladi».
  `freeFrom: 0` — buyurtmadagidek (API `deliveryFeeFor`) hamma hudud «Bepul», eslatmasiz.
  Tor ekranda jadval o'z ichida suriladi (klaviatura bilan ham — `tabIndex=0`, `role="region"`).
- **Aloqa:** kontakt kartalari (`lib/contacts.ts`; telefon va Telegram — `ContactLink`, Meta `Contact`) va xarita.
  Sozlamalarda koordinata yo'q — Yandex vidjeti manzil matnini o'zi topadi (`ol=geo`). Vidjet ~450×400 dan kichik
  oynada natijani tanlamaydi (nuqta chiqmaydi), shuning uchun iframe kamida 480×420 da chiziladi va `scale` bilan
  joyiga sig'diriladi. Xarita bosilmaguncha sahifa surilishini ushlamaydi (ustida shaffof tugma; «×» yoki sichqoncha
  chiqsa — qaytadi). Manzil, «Xaritada ochish» (Yandex) va «Google xaritada» — xarita ostida, iframe yuklanmasa ham
  ko'rinadi.
- **Admin matni:** `RichText` — server komponent, JavaScript'siz (`details` — brauzerniki). Faqat docs/editor.md
  dagi tugunlar; havolalar yana tekshiriladi (`safeHref`), sayt ichidagi `/yo'l` ga til qo'shiladi. Jadval — o'z
  ichida suriladi, YouTube — `youtube-nocookie`, rasm va video — lazy. 20 betlik oferta ~25 KB gzip, TTFB ~0,1 s.
  Ikkala sahifada: sarlavha qatori — `<thead>`, sayt ichidagi havola — `next/link`, YouTube — `watch`, `youtu.be`,
  `shorts`, `embed` (`lib/product` `parseVideo`), alt bo'lmasa — izoh, WhatsApp tugmasida ikonka. Mahsulot sahifasi
  `components/product/ProductRichText` orqali ishlatadi (`variant="product"`, FE-07 bo'limi).
- **404:** uch joy, bitta mazmun (`components/pages/NotFoundView`): sabab, qidiruv (`/search?q=`), «Katalogni ko'rish»,
  «Bosh sahifaga» va «Hozir aksiyada» (4 ta, chegirmasi amaldagi va sotuvdagi; API ishlamasa — blok yo'q).
  - noma'lum manzil — `global-not-found.tsx` (oddiy sarlavha bilan, serverda to'liq chiziladi);
  - `(site)` ichida `notFound()` (yashirilgan mahsulot, qoralama sahifa) — `(site)/not-found.tsx`, sayt sarlavhasi
    va footeri bilan. Status 404, lekin Next 16 bunday sahifani `__next_error__` qobig'i bilan beradi va mazmunni
    brauzer chizadi (React SSR xato chegarasini bilmaydi);
  - til `x-nafis-locale` sarlavhasidan, bo'lmasa cookie'dan (`lib/request-locale.ts`).

## Mahsulot sahifasi (FE-07)

`app/[locale]/(site)/product/[slug]/page.tsx`, komponentlar — `components/product/`, sof funksiyalar — `lib/product.ts`.

- **Ma'lumot:** `GET /catalog/products/:slug` (`lib/api/product.ts`, `no-store`, bitta so'rov — sahifa va metadata
  `cache()` orqali bo'lishadi) va `GET /catalog/products/:slug/similar?limit=8`. Asosiy qism `Suspense`siz serverda
  to'liq chiziladi: manbada nom, narx, tavsif, telefon va Telegram havolasi bor, JS yuklanmasa ham ishlaydi. Faqat
  «Sizga yoqishi mumkin» oqimda keladi (skeleti JS siz yashiriladi).
- **Eski slug:** API 301 beradi, `fetch` yangisiga o'tadi; sahifa slug farqini ko'rib 308 qiladi va so'rov parametrlarini
  (utm, fbclid) saqlaydi. Yashirilgan, qoralama yoki o'chirilgan mahsulot — `notFound()`. Next 16 da ildiz layout
  `[locale]` ichida bo'lgani uchun sahifadan chaqirilgan `notFound()` ning HTML'i xato qobig'i (`__next_error__`) bo'ladi:
  status 404 va `noindex` to'g'ri, 404 sahifasi brauzerda chiziladi (FE-11 dagi «404» bandi).
- **Galereya:** CSS scroll-snap (JS siz ham suriladi), `overscroll-x-contain` — sahifa yon tomonga siljimaydi. Hisoblagich va
  kichik rasmlar faqat 2+ slaydda. Video (`videoUrl`: YouTube yoki mp4/webm) — oxirgi slayd; YouTube avval muqova, bosilganda
  `youtube-nocookie` pleyeri. Rasm bosilsa — `<dialog>` da ×2.5 kattalashtirish (bosilgan joyga); ochilganda tarixga yozuv
  qo'shiladi (`LIGHTBOX_HISTORY_KEY`) — telefonning «Orqaga» tugmasi (ichki brauzerda ham) oynani yopadi, sahifadan chiqmaydi.
  Slaydlarda fokus chizig'i ichkarida (`focus.ts`) — scroll-konteyner uni kesmaydi. Desktopda chapdagi kichik rasmlar ustuni
  joyi faqat 2+ slaydda. Birinchi rasm `<picture>` (API `sources`: AVIF/WebP 400–1600w) bilan darhol, `fetchpriority="high"`;
  rasm bo'lmasa — video muqovasi.
- **Tezlik (LCP):** birinchi rasm `<head>` da `preload` (`fetchpriority="high"`, AVIF `imagesrcset`, `imagesizes` =
  `GALLERY_MAIN_SIZES` — galereya bilan bitta qiymat, aks holda brauzer ikki xil variantni yuklaydi) va media domeniga
  `preconnect`. Keyingi slaydlar va kichik rasmlar asosiy rasm yuklangandan keyin, tavsif rasmlari gidratsiyadan keyin
  (`DeferredMedia`) so'raladi: `loading="lazy"` ekrandan 1250–2500 px oraliqdagi rasmlarni ham darhol yuklab, asosiy rasm
  bilan tarmoqni bo'lishardi. JS siz — o'sha rasmlar `<noscript>` ichida (brauzer o'zi chizadi).
- **Savat:** miqdor 1 dan «qoldiq − savatdagi» gacha (`addableQuantity`); bosilganda `addToCart` (narx — hozirgi, chegirmali),
  pastda 4 soniyalik bildirishnoma va Meta `AddToCart`. Savatga tushmasa — xato bildirishnomasi («Yopish» bosilguncha turadi),
  hodisa yuborilmaydi: 50 xil mahsulot bo'lsa «Savat to'la» + savatga havola, `localStorage` yozilmasa — Telegram yoki
  telefon orqali buyurtma berish taklifi. Xarid tugmalari ekranda turganda FE-02 suzuvchi tugmasi yashiriladi
  (`FloatingContactGuard`, `--floating-offset` bilan pastga): 390×844 da u «+» ni yopardi. Ochilganda Meta `ViewContent` va `POST /track/product-view`
  (`lib/analytics/track.ts`, sessiya ID `sessionStorage` da) — bir marta.
- **Aksiya:** narx, chizilgan eski narx, galereyada foiz va taymer `ProductTimer` (maket: «Kuzgi aksiya tugashiga [2 kun]
  [14:32:08]», har soniyada; ekran o'quvchi nomi — daqiqagacha, bosh sahifa `PromoTimer` bilan bir xil tugash vaqti);
  muddat tugaganda `RefreshOnExpiry` (+1 s va +35 s) — sahifa qayta yuklanmasdan yangilanadi.
- **Tavsif va to'lov matni:** `ProductRichText` — umumiy `components/rich-text/RichText` (FE-11) `variant="product"`
  va `fallbackAlt` (mahsulot nomi) bilan, xom HTML yo'q. Client komponentlar (`VideoEmbed`, `DeferredMedia`) prop bilan
  beriladi: umumiy renderer ularni import qilsa, chizilmasa ham statik sahifalar JS'iga tushardi. Mahsulotda: sarlavhalar bir daraja pastga (H2 → `h3`; `h1` — mahsulot nomi,
  `h2` — bo'limlar), YouTube — muqova, bosilganda pleyer (`VideoEmbed`), rasmlar `DeferredMedia` ichida, jadval kengligi
  mazmunga qarab (katak ≤ 288 px, o'z ichida suriladi), 4 rasmli galereya desktopda 4 ustun, tugmalar telefonda to'liq
  kenglikda. Muharrir rasmlari asl fayl bilan (API ularga variant bermaydi).
- **Kengaytirish (FE-09):** `ProductActions` ning `quickOrder` va `share` slotlari — «Tez buyurtma» va «Ulashish» shu yerga
  qo'yiladi; hozir chizilmaydi.

## Aksiyalar (FE-06)

`app/[locale]/(site)/promotions/page.tsx` → `components/promotions/PromotionsView.tsx`. Bosh sahifa, footer, banner va
404 havolalari: `/uz/promotions`, `/uz/promotions?promotion=<id>`. Ma'lumot — `/catalog/promotions` (`no-store`):
admin aksiyani o'chirsa yoki to'xtatsa, keyingi ochilishda yo'q (TC3).

- **Aksiya kartalari** (`PromotionCards`): «Faol · 1–30-noyabr», nomi, chegirma, tavsif, mahsulotlar soni, taymer
  (`PromotionTimer`: mobilda «Tugashiga [2 kun] [14:32:08]», desktopda kun/soat/daqiqa/soniya qutilari) yoki taymer
  o'chirilgan bo'lsa «30-noyabr, 23:59 gacha». Taymer hisobi mahsulot sahifasidagi `ProductTimer` bilan umumiy
  (`components/ui/countdown.ts`) — bir paytda ikkalasida bir xil raqamlar (TC6); bosh sahifa `PromoTimer` — daqiqa
  aniqligida (maketida soniya yo'q). Sanalar Toshkent vaqtida (`lib/promotions/format.ts`, UTC+5). Birinchisi (API
  tartibi — eng tez tugaydigani) to'q. Mobilda bir nechta karta — suriladigan qator, desktopda — ikki ustun.
- **Mahsulotlar:** katalog komponentlari (`ProductGrid`, «Yana yuklash», `SortSelect`) — so'rov `onSale=true` (chegirma
  narxini faqat aksiya qo'yadi), chip tanlansa `promotion=<id>`. API har mahsulotni bitta — eng katta chegirmali —
  aksiyaga yozadi: ikki aksiyadagi mahsulot bir marta, katta chegirma bilan. Son (sarlavha, «Hammasi», ro'yxat) —
  faol aksiyalar yig'indisi (TC1).
- **Saralash:** `discount` (standart, URL'ga yozilmaydi — `promotionsHref`), `cheap`, `expensive`, `new`. «Ommabop» va
  katalogning boshqa filtrlari (narx, mavjudlik) bu sahifada yo'q — URL'da bo'lsa tashlanadi.
- **Muddat:** API tugagan aksiyani ~30 soniya «faol» qaytaradi — muddati o'tgani ko'rsatilmaydi. Sahifa ochiq turganda
  aksiya tugasa yoki rejalashtirilgani boshlansa — `RefreshOnExpiry` (+1 s, +35 s) sahifani serverdan yangilaydi:
  tugagani yo'qoladi, narxlar oddiyga qaytadi. Vaqt API ro'yxatidan olinadi (filtrlangan emas): +35 s dagi yangilanish
  birinchisidan keyin ham qoladi. Havoladagi aksiya tugagan yoki hali boshlanmagan bo'lsa — xabar va hamma aksiyalar.
- **«Tez orada»** (`UpcomingPromotions`): rejalashtirilganlar boshlanish sanasi bilan («10-dekabrdan boshlanadi»),
  pastida do'kon Telegram kanali (sozlamalarda bo'lsa). Faol aksiya yo'q — bo'sh holat va katalogga havola.

## Qidiruv (FE-05)

`app/[locale]/(site)/search/page.tsx` → `components/search/`, yordamchilar `lib/search/`. Qidiruv maydoni bitta
(`SearchBox`): sarlavhada (`layout/SearchForm`), qidiruv sahifasining mobil qatorida (`SearchPageBar`, «Orqaga» bilan)
va 404 da.

| URL kaliti | API (`/catalog/search`)                             | Izoh                                                        |
| ---------- | --------------------------------------------------- | ----------------------------------------------------------- |
| `q`        | `q`                                                 | bo'sh joylar qisqaradi, 200 belgigacha; bo'sh — so'rov yo'q |
| `category` | `category`                                          | tab; yo'q/yashirilgan kategoriya (API 404) — kategoriyasiz  |
| `onSale`   | `true`                                              | «Aksiyadagilar» tabi, URL'da `1`                            |
| `sort`     | `relevance` (standart), `cheap`, `expensive`, `new` | standart qiymat URL'ga yozilmaydi                           |
| `page`     | — (`page`/`pageSize` o'zi)                          | «Yana yuklash» (katalogdagi `ProductGrid`, `source` prop)   |

- **Takliflar** (`/catalog/search/suggest`): yozish to'xtagach 150 ms da bitta so'rov, oldingisi bekor qilinadi.
  Javobdagi `query` joriy matnga teng bo'lmasa tashlanadi — eski takliflar miltillamaydi; yangisi kelguncha eski ro'yxat
  xira holda turadi (davomi, Backspace, xato tuzatish) — oyna va xira fon o'chib-yonmaydi, eski «Barcha natijalar»
  soni ko'rsatilmaydi; matn tozalansa yoki oyna boshqa matn bilan yopilsa — eski javob unutiladi. 1 harfda API mahsulot
  qidirmaydi: mos so'rov/kategoriya bo'lmasa oyna ochilmaydi («topilmadi» deyilmaydi). Mos qism qalin
  (`lib/search/key.ts` — API `searchKey` qoidasi: kirill/lotin, apostrof, tire farq qilmaydi). ARIA combobox: ↑ ↓ variantlar, Enter — tanlangani yoki qidiruv, Esc — yopadi (ikkinchi
  Esc — tozalaydi), × — tozalaydi.
- **Telefonda** takliflar oynasi ekran enida (chetlarida 16 px), balandligi `visualViewport` bo'yicha — klaviatura
  ochiq bo'lsa ham oxirigacha suriladi. Ochiq oyna suzuvchi aloqa tugmasidan yuqorida, sarlavhadan pastda. Xira fon
  `body` da (z-21) — sarlavha xiralashmaydi, undagi havolalar birinchi bosishda ishlaydi.
- **So'rov uzunligi:** maydon ham, URL'dagi `q` ham 200 belgigacha (`SUGGEST_QUERY_MAX`), emoji o'rtasidan kesilmaydi.
- **Natijalar:** birinchi `page` × 12 serverda, yangi so'rovda skeleton (`Suspense key={q}`), tab va saralash
  almashganda eski ro'yxat xiralashadi. Hech narsa topilmasa — maslahatlar, ommabop kategoriyalar, mashhur so'rovlar va
  Telegram kartasi. `/search` (`q` siz) — «Nima qidiryapsiz?». Qidiruv sahifasi `noindex, follow`.
- **Statistika:** natijalar sahifasi brauzerda ochilganda `POST /track/search` (har so'rov uchun bir marta, SSR'da
  emas); `sessionId` — umumiy `analyticsSessionId()` (`lib/analytics/track.ts`), mahsulot ko'rishlari bilan bitta.

## Muharrir bloklari (FE-12)

`components/rich-text/` — admin muharriri (TZ 6.1, docs/editor.md) ning har bir bloki saytda: `RichText` (server
komponent, statik sahifalar) va mahsulotda `ProductRichText` (`variant="product"`). Sof yordamchilar — `media.ts`.
Mahsulotdagi client qismlar (`VideoEmbed`, `DeferredMedia`, `EditorZoom`) `ProductMedia` prop orqali beriladi:
`RichText` ularni import qilmaydi, shuning uchun statik sahifalarning HTML'i va JS'i FE-11 dagidek (tekshirildi:
5 sahifa × 2 til `<main>` bayt-bayt bir xil, JS bo'laklari ham).

| Blok                                              | Statik sahifa                                  | Mahsulot                                                        |
| ------------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------- |
| Sarlavha H2–H4, matn belgilari, rang, tekislash   | `h2`–`h4`                                      | bir daraja pastga (`h3`–`h5`), maket o'lchamlari                |
| Ro'yxat, iqtibos, chiziq                          | ✓                                              | ✓                                                               |
| Callout (info/success/warning/danger)             | rang + ikonka, `role="note"`                   | ✓                                                               |
| Jadval (birlashgan kataklar)                      | `w-full`, o'z ichida suriladi                  | kenglik mazmunga qarab, suriladi                                |
| Rasm                                              | lazy, `alt` → izoh                             | `DeferredMedia`, joyi oldindan ajratiladi, bosilsa kattalashadi |
| Galereya 2/3/4                                    | 2/3/2 ustun, bosilsa asl fayl yangi oynada     | 2/3/2 (desktopda 4), bosilsa `GalleryLightbox`                  |
| YouTube                                           | lazy `youtube-nocookie` iframe                 | muqova → pleyer                                                 |
| Instagram Reels / post                            | lazy Instagram embed iframe                    | muqova → Instagram pleyeri                                      |
| Video fayl                                        | `preload="metadata"`                           | `preload="none"`, muqova                                        |
| Savol-javob                                       | `details`/`summary` (klaviatura — brauzerniki) | ✓                                                               |
| Tugmalar (Telegram, qo'ng'iroq, WhatsApp, havola) | brend tugma                                    | oq, chegarali (maket), telefonda to'liq kenglik                 |

- **Xavfsizlik:** faqat docs/editor.md dagi tugunlar chiziladi; `script`, `iframe`, `svg`, `form` va shu kabilar matni
  bilan birga tashlanadi. Havola va media manzillari yana tekshiriladi (`safeHref`: http(s), `/yo'l`, `tel:`, `mailto:`),
  YouTube/Instagram manzili faqat videoning ID sidan yasaladi. Muharrir qo'ygan `nofollow`/`ugc`/`sponsored` saqlanadi.
- **Bo'sh tavsif:** `hasRichContent` faqat ko'rinadigan narsa bo'lsa `true` (bo'sh paragraf, sarlavha, ro'yxat, noto'g'ri
  manzilli rasm yoki video hisobga olinmaydi) — bo'lim chizilmaydi. Boshidagi va oxiridagi bo'sh qatorlar olib tashlanadi.
- **Jadval:** tashqi chiziqni ramka chizadi, ichida faqat qatorlar orasida chiziq (maketlarda tik chiziq yo'q). Chiziq
  `<tr>` da emas, har katakda (`border-t`, jadvalda `border-hidden`) — pastga birlashgan katak ustidan chiziq o'tmaydi.
  Birinchi qatorda `rowspan` bo'lsa, `<thead>` qilinmaydi (aks holda katak `tbody` ga o'tolmaydi). Mahsulot desktopda —
  maket DesktopProduct: matn 15/22, katak 12×16 px, radius 14.
- **Savol-javob:** ketma-ket savollar bitta o'ramda — oralig'i yo'q, faqat pastki chiziq (maket Product, MobileInfo).
- **Tugma:** matn kesilmaydi (API 80 belgigacha) — telefonda qatorga o'tadi, balandligi kamida 44 px.
- **Eslatma:** mahsulot desktopda — 16×18 px, radius 14, matn 16/24, ikonka 22 (DesktopProduct); statik sahifada FE-11 o'lchami.
- **Rasm:** alt → izoh → mahsulot nomi. O'lcham — API qabul qiladigan shakllar: son yoki «300px» (px), «50%» (ustun
  enining yarmi). Mahsulotda eni va bo'yi ma'lum rasmga joy oldindan ajratiladi (CLS yo'q), keng rasm ustundan chiqmaydi
  (`max-w-full`). Tekislangan rasm va tugma ro'yxat bandi va jadval katagida ham tekislanadi (`w-fit` + `auto` margin).
  Kattalashtirish — galereyadagi `GalleryLightbox` (muharrir o'lchami oynaga faqat ikkalasi bo'lsa beriladi — bittasi
  bo'lsa ×2.5 da rasm cho'zilardi); Ctrl/⌘-bosish — asl fayl.
- **Rasm joylashuvi:** figure ichi ham `align` bo'yicha tekislanadi (`items-start|center|end`, tekislanmagan — chapda):
  flex ustunning `stretch` i o'lchamsiz rasmni ustun eniga kattalashtirmaydi (statik sahifada xira bo'lardi) va
  mahsulotda kattalashtirish havolasi rasm eniga teng (yonidagi bo'sh joy oynani ochmaydi). Tekislangan rasmda izoh
  figure'ni faqat eng uzun so'zigacha kengaytiradi (`w-min min-w-full max-w-full` — rasm eniga o'raladi, kamida
  240 px), aks holda uzun izoh markaz/o'ngdagi rasmni chap chetga surardi; `w-0` emas — jadval katagida ustunni rasm
  eniga siqib, so'zlarni bo'lardi. Tekislanmagan, foizli va galereyadagi rasm izohi — oddiy blok. Foizli rasm figure
  enini to'ldiradi.
- **Marklar tartibi** natijaga ta'sir qilmaydi (API HTML importi `[bold, textStyle]`, `[underline, textStyle]` beradi,
  TipTap — `[textStyle, bold]`). Ichkaridan tashqariga: kursiv/tagi/ustidan chiziq → rang/fon → qalin → havola. Shuning
  uchun tagi/ustidan chiziq matn rangida, rangli qalin matn rangini yo'qotmaydi. Qalin matn `text-ink` (asosiy matn
  `text-ink-2`), havola ichida — havola rangida.
- **Video fayl muqovasi (mahsulot tavsifi):** serverda yozilmaydi — gidratsiyadan keyin, video ekranga ~800 px
  yaqinlashganda (`lazyPoster`): asosiy rasm (LCP) bilan tarmoqni bo'lishmaydi. Galereyadagi video — FE-07 dagidek.
- **Jadval sarlavhasi:** `scope` qatorga qarab — faqat sarlavha kataklaridan iborat qator `col` (ikki qavatli
  sarlavhaning ikkinchi qatori ham), ma'lumot bilan aralash qator — `row`.
- **Ro'yxat:** raqamli ro'yxatda bo'sh band qoladi (raqamlar muharrirdagidek), belgili ro'yxatda — tashlanadi.
- **Ro'yxat qiymatlari** (`textAlign`, `variant`, `kind`, `align`, `type`) faqat o'z kaliti bilan olinadi
  (`Object.hasOwn`) — `constructor` kabi qiymat sahifani yiqitmaydi.
- **Instagram:** embed balandligi ≈ en × 1.25 + 208 px (`INSTAGRAM_FRAME`). Padding foizi ota-element eniga nisbatan,
  shuning uchun en cheklovi (400 px) tashqi qutida, foiz ichkisida. Mahsulotda pleyer ochilgach Instagram `MEASURE`
  xabaridagi aniq balandlik olinadi (faqat `https://www.instagram.com` va o'sha iframe'dan).
- **O'chirilgan video:** YouTube muqovasi o'rniga 120×90 rasm kelsa yoki fayl topilmasa/o'qilmasa
  (`MEDIA_ERR_SRC_NOT_SUPPORTED`, `MEDIA_ERR_DECODE`) — «Video mavjud emas» xabari, sahifa buzilmaydi (faqat mahsulotda —
  statik sahifada JS yo'q). Fokus pleyerda bo'lsa — xabarga o'tadi. Muqova umuman yuklanmasa yoki tarmoq uzilsa
  (`MEDIA_ERR_NETWORK`) — bu o'chirilgani emas: muqova/pleyer qoladi. O'chirilgan Reels — Instagram'ning o'z xabari.

## Buyurtma sahifasi (FE-08)

`app/[locale]/order/[slug]/page.tsx` (reklama havolasi) va `…/success/page.tsx` (rahmat sahifasi) — `(site)` guruhidan
tashqarida: do'kon sarlavhasi, menyu, qidiruv va savat yo'q, o'z sarlavhasi (logo, telefon, Telegram) va footeri (aloqa,
oferta, maxfiylik, yetkazish, til). Komponentlar — `components/order-page/`, sof funksiyalar — `lib/order-page/`, buyurtma
mijozi — `lib/api/orders.ts` (FE-10 bilan umumiy: savat va «Bir klikda» ham shundan foydalanadi), Pixel Purchase —
`lib/meta/checkout.ts` (`trackPurchase`).

- **Ma'lumot:** `GET /catalog/order-page/:slug` — mahsulot (`ProductDetail`), holat (`AVAILABLE` / `SOLD_OUT` /
  `UNAVAILABLE`), afzalliklar, savol-javob, aloqa, huquqiy sahifalar, boshqa mahsulotlar; `no-store`, metadata va sahifa
  `cache()` orqali bitta so'rov. Galereya, taymer, tavsif — FE-07 komponentlari. Serverdagi so'rovlarga mijoz IP'si
  `X-Forwarded-For` bilan uzatiladi (`lib/api/client-ip.ts`, savatning rahmat sahifasi ham shundan): API buyurtma sahifasini daqiqasiga 120, rahmat sahifasini 60 ta
  bilan IP bo'yicha cheklaydi — IP uzatilmasa reklama tushganda hamma mijoz bitta IP bo'lib 429 oladi. Sayt oldidagi
  proksi `X-Forwarded-For` ni qo'yishi kerak (oxirgi qiymat olinadi).
- **Manzil:** eski slug → 308 yangisiga, utm va fbclid saqlanadi. Hech qachon bo'lmagan slug — 404 («Bu sahifa
  topilmadi — Tarvuz market», `noindex`, kanoniksiz; `generateMetadata` ham `notFound()` — gidratsiyadan keyin ham); tugagan yoki sotuvdan olingan mahsulot 404 emas: «Tugagan», «Telegramda so'rash»,
  qo'ng'iroq va boshqa mahsulotlar (`OrderSoldOut`).
  Kanonik — mahsulot sahifasi, `og:url` — buyurtma sahifasi; og:title — «nom — narx», og:description boshida narx
  (chegirmada — eski narx bilan). Sotuvdan olingani va rahmat sahifasi — `noindex`, kanoniksiz (bosh sahifaniki meros
  qolmaydi).
- **Forma (`OrderForm`):** miqdor, ism, telefon (majburiy), manzil (ixtiyoriy), jami. Bo'sh yoki chala yuborish — har
  maydon ostida xato, fokus birinchi xatoga, so'rov ketmaydi. `POST /orders`: `source: ORDER_PAGE`, `lang`, utm, fbclid,
  `landingPath`, `referrer`, Meta `fbp`/`fbc`/`pageUrl` (`pageUrl` — rahmat sahifasi yo'li, tokensiz: server Purchase ham
  «URL ichida /success» custom conversion'ga tushadi, META-06), narx bilan `onPriceChange: 'ask'`. `Idempotency-Key` ma'lumot
  (ism, telefon, manzil, mahsulot, miqdor) o'zgarmaguncha bir xil — tez bosish, internet uzilib qayta yuborish va
  javob yo'qolib sahifa qayta yuklangach yuborish ham bitta buyurtma. Narx kalitga kirmaydi: javob yo'qolgach aksiya
  tugab, yangi narxga rozi bo'lib qayta yuborilsa ham API kalit bo'yicha o'sha buyurtmani qaytaradi. Gidratsiyagacha
  tugma yubormaydi (brauzerning GET yuborishi utm/fbclid ni o'chirardi), lekin shu paytda yozilgan yoki avtomatik
  to'ldirilgan ism, telefon va manzil gidratsiya commit'ida DOM dan olinadi (React 19 ularni qayta o'ynatmaydi —
  aks holda bo'sh holat ustidan yozilardi). Ism maydonida «Keyingi» — telefonga o'tadi. Javoblar: 400 — maydon ostida; 409 `DUPLICATE_ORDER` — «Yana bitta buyurtma berasizmi?» → `confirmDuplicate`;
  409 `PRICE_CHANGED` — yangi narx va jami, tasdiqlansa yangi narx bilan; 409 `CART_PROBLEMS` — miqdor qoldiqqa
  tushiriladi yoki «tugadi»; 429 — necha soniyadan keyin; tarmoq — «Qayta urinish», ma'lumot qoladi. Aksiya sahifa
  ochiqligida tugasa (`RefreshOnExpiry`) narx yangilanadi va yuborishda tasdiq so'raladi. Formadagi narx (jami va
  yuboriladigani) — API oladigani (`salePrice ?? price`): muddat o'tgach aksiya tekshiruvi chegirmani o'chirguncha
  (≤30 s) ko'rsatilgan narx bilan server narxi farq qiladi, forma server narxida qoladi — qarama-qarshi ikki savol yo'q. Matnlar lug'atdan (API matni
  faqat o'zbekcha).
- **Qoralama va manba:** kiritilgan ma'lumot `sessionStorage` da (`nafis:order-draft:v1:<id>`) — sahifa qayta yuklansa
  ham qoladi, buyurtmadan keyin o'chadi; server HTML va gidratsiya — bo'sh forma, qoralama keyin `useSyncExternalStore`
  orqali o'sha maydonlarga qo'yiladi (forma qayta mount qilinmaydi — yangi DOM tugunlari LCP ni surardi). Urinish
  (`nafis:order-attempt:v1:<id>`): `Idempotency-Key` va `InitiateCheckout` belgisi — qayta yuklash, oferta sahifasidan
  qaytish yoki til almashtirishda ham hodisa bir marta. utm/fbclid — savat va «Bir klikda» bilan bitta qoida
  (`lib/analytics/attribution.ts`, «Reklama manbasi (META-05)» bo'limi): til almashtirilsa, oferta ochib qaytilsa yoki ertasi
  kuni UTMsiz qaytilsa ham (7 kun) yo'qolmaydi, yangi reklama havolasi eskisining ustidan yoziladi.
- **Telefonda:** pastda doimiy «Buyurtma berish» (`OrderStickyBar`) — forma ekranda bo'lsa yashirin (`inert`; JS
  yuklanmaguncha faqat CSS bilan, JS o'chiq bo'lsa oddiy `#buyurtma` havolasi), bosilsa
  formaga va ism maydoniga fokus; safe area hisobga olinadi; `scroll-padding-bottom` panel balandligicha — klaviatura
  bilan fokuslangan element panel ostida qolmaydi (WCAG 2.4.11). Klaviatura ochilganda faol maydon ham, yuborish
  tugmasi ham ko'rinsin (`useKeepSubmitVisible`, `visualViewport`): sig'sa sahifa suriladi, sig'masa (iPhone SE da
  ~340 px) ko'rinadigan qism pastida ixcham «Buyurtma berish» chiqadi — asl tugmani bosadi, fokus maydonda qoladi,
  maydon va xato matni undan yuqorida. Faqat klaviatura ochiq paytda (har kenglik uchun to'liq balandlik eslab
  qolinadi — klaviatura ochiq holda burilsa ham); u ko'ringanda pastki panel yashirinadi.
  Xato yoki savol kelganda fokus faqat yuborilgan joy hali fokusda va qiymati o'zgarmagan bo'lsa ko'chiriladi — so'rov
  ketayotganda yozilayotgan maydondan fokus tortib olinmaydi (belgilar tugmaga ketib, yarim ma'lumot bilan qayta
  yuborilmasin). Istisno — 400 maydon xatosi: fokus birinchi xato maydonga o'tadi (xato o'sha yerda ko'rsatiladi):
  - yuborish xatosi — fokus xabardagi «Qayta urinish» ga (klaviatura yopiladi, xabar ko'rinadi); asl tugma bosilgan
    bo'lsa fokus tugmada qoladi;
  - savol: takroriy buyurtma («Ha, yana buyurtma berish» / «Yoʻq») yoki yangi narx («Yangi narx bilan…» /
    «Bekor qilish») — fokus savolning o'ziga (`alertdialog`). APG/ARIA fokusni dialog ichidagi elementga berishni
    tavsiya qiladi; konteynerga ataylab beriladi — tasdiqlash tugmasidagi fokusni tasodifiy Enter yoki bo'shliq
    tasdiqlab yuborardi. Ekran o'quvchi nom va tavsifni (sarlavha va matn) o'qiydi;
  - «Qayta urinish», «Ha, yana buyurtma berish» yoki «Yangi narx bilan…» bosilsa fokus asosiy tugmaga
    («Yuborilmoqda…»), yana xato bo'lsa — yangi «Qayta urinish» ga; «Yoʻq» / «Bekor qilish» dan keyin — asosiy tugmaga
    («Buyurtma berish»). `<body>` ga tushmaydi.

  Cheklovlar:
  - split-screen/ko'p oynada (oyna avval ko'rilgan kenglikda pasaytirilsa) ixcham tugma klaviaturasiz ham chiqishi mumkin;
  - klaviatura `innerHeight` ni ham qisqartiradigan brauzerlarda (resizes-content WebView) kenglik birinchi marta
    klaviatura ochiq holda ko'rilsa (masalan, klaviatura bilan burilganda) — o'sha kenglikda klaviatura bir marta
    yopilguncha ixcham tugma chiqmaydi;
  - xato yoki savol kelganda fokus yuborilgan maydonda bo'lmasa yoki qiymati o'zgargan bo'lsa (Enter yoki ixcham tugma
    bilan yuborilgan, boshqa maydonga o'tilgan yoki o'sha maydonda yozish davom etgan), kichik telefonda xabar yoki
    savol klaviatura va ixcham panel ostida qoladi. Buni ixcham tugma ko'rsatadi: xatodan keyin «Qayta urinish»,
    savol ochiq bo'lsa «Savolni koʻrish» (qayta yubormaydi, fokus savolga — klaviatura yopiladi). Klaviatura yopilgach
    xabar ko'rinadi.

  Desktopda forma o'ng ustunda yopishib turadi (`StickyAside`): ustun
  ekrandan baland bo'lsa `top` manfiy — tugma doim ko'rinadi.

- **Rahmat sahifasi:** `/uz/order/<slug>/success?t=<publicToken>` — `GET /orders/thank-you/:token` so'rovda bir marta
  (API birinchi ochilishni belgilaydi). Pixel `Purchase` faqat `purchase.alreadySent === false` bo'lsa, server Conversions
  API bilan bir xil `eventID` da; `trackPurchase` belgisi Orqaga/Oldinga takrorini to'xtatadi; Pixel kech yuklansa
  `PurchaseTracker` 5 soniyagacha kutadi, bloklangan bo'lsa jim o'tadi. Yangilash yangi buyurtma yaratmaydi. `noindex`.
  Muvaffaqiyatdan keyin `router.replace` — «Orqaga» to'ldirilgan formaga qaytarmaydi.

## Savat va buyurtma (FE-10)

`/uz/cart` (`app/[locale]/(site)/cart/page.tsx`, mijoz qismi `components/cart/CartView.tsx`) va
`/uz/cart/thank-you/<token>` (rahmat sahifasi). Ro'yxatdan o'tish yo'q, saytda to'lov olinmaydi.

- **Savat brauzerda:** `lib/cart/store.ts` (`localStorage`, `nafis:cart:v1`). Qo'shilganda (`AddToCart`) nom, slug, kichik
  rasm (`cartThumbnail` — WebP 400w) va chegirmasiz narx ham yoziladi: sahifa server javobini kutmasdan chiziladi. Server
  savatni ko'rmaydi — gidratsiyagacha skelet, keyin mahsulotlar yoki bo'sh holat (aksiyalar va katalogga havola).
- **Narx serverdan:** `POST /cart/quote` (`components/cart/useCartQuote.ts`) — ochilganda darhol, miqdor/usul/hudud
  o'zgarsa 300 ms kutib, sahifaga qaytilganda (60 s dan eski bo'lsa, bfcache). Summa javobni kutmaydi (`lib/cart/pricing.ts`
  API `order-pricing` bilan bir xil hisoblaydi), javob kelgach serverniki ko'rsatiladi. Narx o'zgargan bo'lsa — xabar va
  savatdagi narx yangilanadi; qoldiq yetmasa miqdor tushiriladi; sotuvda yo'q yoki tugagani belgilanib, buyurtmaga kirmaydi
  (savatda qoladi).
- **Yetkazish:** kuryer — hudud (Toshkent shahri / viloyati / boshqa) va manzil majburiy; narx sozlamalardan
  (`delivery`), `freeFrom` dan yuqori — bepul, narxi kiritilmagan hudud — «Menejer bilan kelishiladi» (jamiga qo'shilmaydi).
  Olib ketish — manzil o'rniga do'kon manzili (`delivery.pickupAddress`, bo'lmasa `shop.address`) va ish vaqti. Maketda hudud
  yo'q edi: API kuryerga hudud narxini qo'shadi, sayt ham shuni ko'rsatadi (viloyatdagi mijozga Toshkent narxi chiqmasin).
- **Forma:** ism, telefon (`PhoneField`, +998 qotgan, raqam klaviaturasi), usul, manzil, izoh (≤ 1000, chegaraga yaqin
  hisoblagich). Xato — har maydon ostida va tepada umumiy xabar («3 ta maydonni toʻldiring: …»), fokus birinchi xatoga.
  Forma va urinish kaliti `sessionStorage` da (`lib/cart/checkout.ts`): internet uzilsa yoki sahifa yangilansa yo'qolmaydi.
  Izohdagi qator ko'chishi bo'shliqqa almashadi (API uni o'chiradi — so'zlar yopishib qolmasin).
- **Buyurtma:** `POST /orders` (`lib/api/orders.ts`, FE-08 bilan umumiy klient) — `Idempotency-Key` buyurtma mazmuniga
  bog'liq (`orderFingerprint`: mijoz, yetkazish, izoh, mahsulot va miqdor; narxsiz): 3 marta tez bosish yoki internet
  uzilib qayta yuborish bitta buyurtma, savat yoki forma o'zgarsa — yangi kalit (API ma'lum kalitga eski buyurtmani
  qaytaradi va tanani solishtirmaydi). Kalit har yangi mazmunga yangidan yaratiladi (InitiateCheckout kalitidan emas):
  nusxalangan tab boshqa buyurtmani birinchi tabning kaliti bilan yubormaydi. `onPriceChange: 'ask'` — narx o'zgargan bo'lsa 409, yangi narx
  ko'rsatilib, qayta yuboriladi. 409 `CART_PROBLEMS` — mahsulot belgilanadi; `DUPLICATE_ORDER` — «Yana buyurtma berasizmi?»
  (`confirmDuplicate`); 429 — necha soniyadan keyin. UTM, `fbclid`, kirish sahifasi va tashqi referrer —
  `lib/analytics/attribution.ts` («Reklama manbasi (META-05)» bo'limi). Muvaffaqiyatda buyurtmaga kirganlari savatdan
  olinadi va rahmat sahifasiga `router.replace`.
- **Rahmat sahifasi:** `GET /orders/thank-you/:token` (UUID, raqam bilan begona buyurtma ochilmaydi) — raqam, soni · jami ·
  usul (`?delivery=`), keyingi 3 qadam, «Xaridni davom ettirish» va Telegram. `noindex`. Buyurtma metadata va sahifa
  uchun bir marta so'raladi (`cache`, birinchi ochilish `alreadySent` ni o'zgartiradi); token topilmasa sarlavha ham 404.
- **Meta (`lib/meta/checkout.ts`):** `InitiateCheckout` — forma ekranga chiqqanda yoki birinchi fokusda, urinishga bir marta
  (Pixel + `/track/meta`). Qabul qilingan urinish `localStorage` da yakunlangan deb belgilanadi — tab nusxasi keyingi
  buyurtmasi uchun yangi urinish (va yangi `InitiateCheckout`) oladi. `Purchase` — rahmat sahifasi birinchi ochilganda (API `alreadySent: false`), faqat Pixel,
  buyurtmaning `eventId` si bilan (server nusxasini API yuboradi); qayta ochilsa yuborilmaydi (`localStorage` belgisi ham).

## Bir klikda buyurtma va ulashish (FE-09)

Saytdagi tugma nomlari (2026-12-21, egasining so'rovi bilan): savat tugmasi har doim «Savatga qoʻshish» (buyurtma
asosidagi mahsulotda ham), tez buyurtma tugmasi va oynasi — «Buyurtma berish» («Bir klikda buyurtma» emas).

Mahsulot sahifasida (`ProductActions` ning `quickOrder` va `share` joylari) — savatga o'tmasdan buyurtma va mahsulotni
ulashish. Ikkala oyna bitta asosda: `components/quick-order/SheetDialog.tsx` (brauzerning `<dialog>` + `showModal()`).

- **Oyna:** telefonda pastdan chiqadi, ≥ 900 px da markazdagi modal (520 px buyurtma, 760 px ulashish). Orqadagi sahifa
  `inert` va qotirilgan (iOS'da ham), yopilganda o'sha joyga qaytadi. Yopish — ×, Esc, qoraytirilgan fon; fokus oynani
  ochgan tugmaga qaytadi. Ochilganda tarixga shu sahifaning o'zi qo'shiladi (`historyKey` belgisi bilan) — telefonning
  «Orqaga» tugmasi oynani yopadi, sahifani emas (katalog filtri bilan bir xil usul). Oyna ochiq turganda sahifa qayta
  yuklansa (tab tashlab yuborilsa) — ortiqcha yozuvdan bir qadam orqaga qaytiladi, keyingi «Orqaga» sahifadan chiqaradi.
  Ochuvchi tugmani ikki marta bosish oynani ochib-yopib yubormaydi (ikkinchi bosish — `detail > 1` yoki ochilganiga
  350 ms bo'lmagan — fonga tushsa ham e'tiborsiz). Oddiy skrollbarli desktopda skrollbar o'rniga sahifaga shu kenglikdagi
  chekinish beriladi (fon to'liq qoraytiriladi, sahifa surilmaydi). Klaviatura ochilganda oyna
  `visualViewport` ning ko'rinadigan qismiga sig'adi, faol maydon (va ostidagi xato) ko'rinadigan joyga suriladi
  (`lib/quick-order/viewport.ts`). Telefonda maydon shrifti 16 px — iOS kattalashtirmaydi.
- **Bir klikda buyurtma** (`QuickOrder`, `QuickOrderForm`): ism, telefon (`PhoneField`) va miqdor (qoldiqqacha), tugmada
  jami. Forma birinchi bosilganda chiziladi (server HTML ida yashirin forma yo'q), yopilsa ham holati saqlanadi —
  yuborilayotgan buyurtma oyna yopilsa ham tugaydi. `POST /orders` (`source: 'ONE_CLICK'`, umumiy klient
  `lib/api/orders.ts`), tekshiruv va xatolar FE-08 formasinikidek (`lib/order-page/form.ts`). `Idempotency-Key` mazmunga
  bog'liq (`lib/quick-order/form.ts`, `sessionStorage`): ikki marta tez bosish, internet uzilib qayta yuborish — bitta
  buyurtma; ism, telefon yoki miqdor o'zgarsa — yangi kalit. Narx — API buyurtmada oladigani (`salePrice ?? price`),
  `onPriceChange: 'ask'`. 409: sotuvdan olingan — «Hozircha sotuvda yoʻq» va Telegram, qoldiq kam — miqdor tushiriladi,
  takroriy — «Yana buyurtma berasizmi?», narx o'zgargan — yangi narx so'raladi; 429 — necha soniyadan keyin. Savol ochiq
  turganda Enter va asosiy tugma qayta yubormaydi — fokus savolga qaytadi. «Ha, yana buyurtma» tasdig'i keyingi
  so'rovlarda ham (yangi narx, «Qayta urinish») `confirmDuplicate` bilan ketadi — ism yoki raqam o'zgarguncha. Oyna ochiq
  paytda mahsulot holati o'zgarsa sahifa oyna yopilgach yangilanadi (`router.refresh`). Tasdiq oynaning o'zida: raqam,
  mahsulot × miqdor — jami, «Xaridni davom ettirish», Telegram (buyurtma raqami bilan xabar). Meta: `InitiateCheckout` —
  oyna ochilganda, urinishga bir marta; `Purchase` — tasdiqda bir marta (`PurchaseTracker`, buyurtmaning `eventId` si).
- **Ulashish** (`components/share/*`, `lib/share/*`): telefonda «Ulashish» tugmasi va oyna (havola ko'rinishi, havola va
  «Havolani nusxalash», Telegram, WhatsApp, brauzer bilsa — «Boshqa ilovalar» `navigator.share`). Desktopda maketdagi
  qator («Ulashish» yozuvi ustida): «Havolani nusxalash» shu yerning o'zida («Nusxalandi» 3 s), Telegram, WhatsApp va QR
  ikonkasi — oyna (Facebook va QR). 523 px ustunga (≥ 1280 px) ruschada ham bitta qator bo'lib sig'adi. Havola, QR va
  nusxa — sahifaning kanonik manzili (FE-14 `canonicalLocale` + `productPageLanguages`, utm'siz): ruscha matni
  kiritilmagan mahsulot `/ru/…` da ochilsa ham `/uz/…` — sahifadagi `canonical` va `og:url` bilan bir xil
  (`shareProduct`). Nusxalash: `navigator.clipboard`, ruxsat bo'lmasa
  `execCommand('copy')`, u ham ishlamasa havola maydonda belgilanadi va izoh chiqadi (`lib/share/clipboard.ts`).
- **QR-kod** (faqat desktop, `QrPanel` dinamik yuklanadi — kodlovchi mahsulot sahifasining JS'iga qo'shilmaydi):
  `qr` paketi (bog'liqliksiz), xatoni tuzatish `medium`, 4 katak oq hoshiya. Ekranda SVG, yuklab olinadigani PNG
  (≥ 1024 px, `tarvuz-market-<slug>-qr.png`), canvas bo'lmasa SVG. QR qismi ishlamay qolsa (`QrBoundary`) faqat shu bo'lim
  yo'qoladi.
- **Bildirishnomalar oyna ichida** (FE-13): oyna ochiq bo'lsa bildirishnomalar uning ichiga ko'chadi va faqat oynadagi
  `data-toast-avoid` to'siqlar ustiga ko'tariladi. Belgilanganlar: «Buyurtma berish» va oferta qatori, savol
  («Yana buyurtma berasizmi?») va xato bloklari matni bilan — tugmalar qatori ham alohida (blok ekranning yuqori yarmiga
  chiqib, to'siq hisoblanmay qolsa ham tugmalar ochiq), tasdiq ekranidagi tugmalar; ulashishda —
  havola va «Havolani nusxalash» qatori, Telegram/WhatsApp tugmalari va QR yuklab olish. Bildirishnoma ekranda turgan
  paytda savol, xato yoki tasdiq bloki chizilsa ham u qayta ko'tariladi (Toaster yangi tugunlarni ham kuzatadi —
  `childList`). Esc fokusdagi bildirishnomani
  yopadi, oyna ochiq qoladi (tarix yozuvi ham); oflayn xabarida («Yopish» yo'q) Esc odatdagidek oynani yopadi.

## Holatlar va bildirishnomalar (FE-13)

Maket: `docs/design/SiteStates.dc.html`. Hamma sahifa uchun bitta tizim — `components/feedback/`, `lib/network/`.

- **Bildirishnomalar** (`toast.ts`, `Toaster.tsx`): modul ichidagi navbat (kontekstsiz, istalgan joydan
  `showToast({ title, description?, kind?, action?, id? })`). Muvaffaqiyat/info — 4 s da o'zi yopiladi, xato — yo'q
  («Yopish» bor). Bir xil `id` o'sha joyida yangilanadi (5 marta «Savatga qo'shish» = bitta). Ekranda ≤ 3 ta, 12 px
  oraliq bilan qator — ustma-ust tushmaydi; ortig'ida eng eski o'zi yopiladigani chiqadi. Mobil — pastda, ekran enida,
  desktop — o'ng pastda, 400 px. `FeedbackLayer` `[locale]` layoutida bir marta.
- **Ekran o'quvchi:** ikki doimiy live region — `status` (muvaffaqiyat) va `alert` (xato), `aria-atomic="false"`, har e'lon
  yangi tugun: «Savatga qoʻshildi. <nom>». Aynan oldingi e'lon bilan bir xil matn 1 s ichida qayta kelsa — bir marta
  (oraliqda boshqa e'lon bo'lsa — yana o'qiladi; `repeat: true` — mijoz o'zi qayta urindi, har doim). Kartochkalarning
  o'zida rol yo'q (ikki marta o'qilmasin); `announce(text, { assertive })` — bildirishnomasiz e'lon (sahifa xatosi).
- **Vaqt (WCAG 2.2.1):** sichqoncha ustida, fokus ichida va sahifa yashirin turganda (fon tabda ochilganda ham)
  to'xtaydi; Esc fokusdagini yopadi (ochiq modal oynani emas), fokus u kelgan joyga qaytadi. Klaviaturadan chaqirilgan
  harakatli bildirishnoma («Savatga oʻtish») o'zi yopilmaydi va «Yopish» oladi — u sahifa oxirida, Tab bilan yetib
  borguncha yo'qolmasin. Havola tugmasi bosilsa yoki boshqa sahifaga (yoki tilga) o'tilsa — bildirishnoma yopiladi
  (oflayn xabaridan tashqari; `enterPage`).
- **Modal oyna** (mobil menyu, filtr, rasm oynasi, buyurtma/ulashish oynalari) ochiq bo'lsa qator va e'lon hududlarining
  nusxasi oyna ichiga ko'chadi (`createPortal`): aks holda ular oyna ostida `inert` bo'lib, oflayn xabari ko'rinmas va
  o'qilmas edi. Ko'tarilish faqat oyna ichidagi `data-toast-avoid` lardan — oyna pastidagi tugmalarga qo'ying
  (filtr oynasining pastki tugmalari — shunday). E'lon nusxalari faqat o'z joyi «jonli» bo'lgandan keyingi e'lonlarni
  chizadi: oyna ochilganda yangi `alert` eski xato bilan yaratilmaydi (qayta o'qilmaydi), yopilganda sahifadagisi ham.
- **Pastki tugmalar:** `data-toast-avoid` elementlar (suzuvchi Telegram, «Savatga qo'shish», savat va buyurtma
  sahifasidagi «Buyurtma berish», buyurtma sahifasining pastki paneli) bildirishnoma joyiga tushsa, u ularning ustiga
  ko'tariladi (`--toast-lift`, zanjir bilan; ekranning yuqori 45 % idagilar hisobga olinmaydi). Asl joy animatsiyasiz
  yashirin elementdan o'lchanadi (qator `bottom` animatsiyasi paytida sakramaydi); to'siq o'zi chiqib qolsa ham
  (IntersectionObserver, CSS animatsiya) yoki keyin chizilsa ham (yangi tugun) qayta hisoblanadi (`MutationObserver`
  atributlar va `childList` bilan, `transitionend`; kadrga bir marta). Klaviatura ochiq
  bo'lsa — uning ustiga (`visualViewport`); buyurtma formasidagi klaviatura ustidagi ixcham tugma ham to'siq.
- **Internet uzilsa** (`FeedbackLayer`, `lib/network/online.ts`): «Internet aloqasi yoʻq» (o'zi yopilmaydi) va
  «Qayta urinish» — har doim `/healthz` so'rovi («Tekshirilmoqda…», kamida 600 ms; natija har bosishda o'qiladi).
  Brauzer «oflayn» desa-yu `/healthz` javob bersa (ba'zi Linux/VPN tarmoqlari) — sayt keyingi `offline` hodisasigacha
  onlayn hisoblanadi (havola va qidiruv bloklanmaydi). `online` hodisasida ham avval `/healthz`: o'tsa — «Internet
  aloqasi tiklandi» va xato bergan so'rovlar qayta yuboriladi (`lib/network/retry.ts`: «Yana yuklash», savat narxi,
  sahifa xatosi); o'tmasa — xabar qoladi, har 5 s da (≤ 6 marta) jimgina qayta tekshiriladi.
  Sahifa qayta yuklanmaydi, forma va savat joyida. Oflayn paytda sayt ichidagi havola va qidiruv formasi sahifadan
  chiqarmaydi (brauzerning «Internet yo'q» sahifasi o'rniga xabar qayta chiqadi); tashqi havolalar (`tel:`, Telegram),
  yangi tab va `#` havolalar tegilmaydi.
- **Sahifa xatosi** (`ErrorState`): `(site)/error.tsx` — sayt sarlavhasi va futeri joyida, `[locale]/error.tsx` — layout
  xatosi (sozlamalar kelmadi), oddiy sarlavha bilan. «Qayta urinish» — avval `/healthz`, o'tsa Next 16 `retry()`
  (segment serverdan qayta), javob kelguncha «Yuklanmoqda…» (15 s dan keyin yana faol); o'tmasa — `retry()` yo'q
  (aks holda Next brauzerning oflayn sahifasiga o'tib ketardi), oflayn xabari qayta o'qiladi (`showOfflineNotice`);
  brauzer «onlayn» desa (server qayta ishga tushyapti, 502) — qatlam o'zi qayta tekshiradi va tiklansa xabarni yopib,
  sahifani qayta so'raydi. Tekshiruv o'tsa — ko'rsatilgan oflayn xabari ham «tiklandi» ga almashadi (`confirmOnline`).
  Qatlam aloqani tasdiqlasa, sahifaning javobsiz tekshiruvi kutilmaydi (kech kelgan xato hisobga olinmaydi).
  Oflayn bo'lsa — «Internet aloqasi yoʻq» va qaytganda (tekshiruvdan keyin) o'zi qayta urinadi. Xato kodi (`digest`).
- **Buyurtma formasi (`OrderForm`):** javob (xato yoki savol) chizilguncha yangi yuborish bloklanadi va fokus
  `useLayoutEffect` da ko'chadi — 409 kelgan payt Enter bosib turilsa ikkinchi POST ketmaydi, fokus `<body>` ga
  tushmaydi. Savol ochiq turganda maydonda Enter yoki asosiy tugma qayta yubormaydi — fokus savolga qaytadi. Bosib
  turilgan Enter (klaviatura avtotakrori, `event.repeat`) formani ham, «Qayta urinish» ni ham bosmaydi — 400/503/429
  dan keyin fokus maydonga yoki «Qayta urinish» ga o'tganda POST qayta-qayta ketmaydi; qo'yib yuborib bosilsa — ketadi.
- **Skeletonlar:** sahifalardagi `Suspense` fallback'lari kartochka o'lchamida (390 px da piksel-piksel, Slow 4G da CLS 0), `animate-shimmer` — harakatni
  kamaytirish yoqilgan bo'lsa to'xtaydi (`globals.css`: `animation-iteration-count: 1`), toast animatsiyasi `motion-safe`.
  Tor kartochkada (< 162 px: mobil qatorlar 156 px, 360 px dagi to'r) narx joyi doim 2 qator (40 px) — chegirmali
  narx (bir qatorga 147–162 px kerak) u yerda 2 qatorga o'tadi; kartochka balandligi narxga bog'liq emas va skeleton
  bilan bir xil (`ProductCard` va `ProductCardSkeleton` — `@container`, `NARROW_CARD_PRICE`). 375 px dan kengida
  (kartochka ≥ 166 px) — 1 qator.
- **Bo'sh savat:** «Siz koʻrgan mahsulotlar» (`lib/viewed/store.ts`) — mahsulot sahifasi ochilganda `localStorage` ga
  (`nafis:viewed:v1`, ≤ 8 ta, 30 kun) nom, slug, kichik rasm, narx va aksiya muddati yoziladi; API so'rovisiz chiziladi,
  aksiya muddati o'tgan bo'lsa oddiy narx. Nom har til uchun (`names`): joriy tildagisi, bu tilda hali ochilmagan
  bo'lsa — oxirgi ko'rilgani. Mobil — 2 ta, kengroq — 4 ta.
- **Holatlar jadvali** (sahifa × holat): bosh sahifa — blok skeletonlari, xato bo'lgan blok yashiriladi; katalog —
  `CatalogSkeleton`, `CatalogEmpty`, xato, «Yana yuklash» xatosi; aksiyalar — skeleton, bo'sh; mahsulot — o'xshashlar
  skeletoni, «Tugagan» + «Telegramda soʻrash»; qidiruv — skeleton, «Hech narsa topilmadi»; savat — skeleton, bo'sh savat,
  narx xatosi; buyurtma sahifasi — tugagan, forma xatolari; hammasi — xato sahifasi, oflayn xabari, bildirishnomalar.

## SEO va tezlik (FE-14)

- **Bitta yordamchi — `lib/seo/`:** har sahifaning `generateMetadata` i `pageMetadata({ locale, path, title, description,
languages, robots, canonicalPath, og })` orqali: sarlavha, tavsif, kanonik, hreflang (`uz`, `ru`, `x-default`), `og:*` (url —
  kanonik yoki `og.url`). Ildiz layout'da kanonik/hreflang yo'q — aks holda sozlamagan sahifa (qidiruv, 404, rahmat) bosh
  sahifaning kanonikini meros olardi. 404 (`notFoundMetadata`, `(site)/not-found.tsx`) — faqat «Bu sahifa topilmadi»
  sarlavhasi; shaxsiy sahifalar (`privateMetadata`) — `noindex`, kanoniksiz.
- **Tillar:** ruscha tarjimasi yo'q sahifa faqat `uz` da — `/ru/…` kanonik bilan `/uz/…` ga, hreflang `ru` berilmaydi.
  Mahsulot (`productLanguages`): API tarjima yo'q maydonni o'zbekchadan oladi, shuning uchun nom, qisqa tavsif va tavsif —
  uchalasi ham o'zbekchasi bilan bir xil bo'lsagina tarjimasiz. Brend/model nomi ikki tilda bir xil, tavsifi ruscha — ikkala
  tilda. Statik sahifa: API `fallback: true`. Admin rus tilini o'chirsa (`site/config` → `languages.available`) — hamma
  joyda faqat `uz`. Til tekshiruvi faqat slug'ga bog'liq — sahifaning asosiy so'rovi bilan bir vaqtda boshlanadi
  (topilgan matn Next keshida 5 daqiqa). Yo'q manzil (404/400: yo'q mahsulot yoki sahifa, sotuvdan olingan mahsulotning
  buyurtma sahifasi) 1 daqiqa eslab qolinadi (`lib/seo/probe-misses.ts`) — Next keshi 404 ni saqlamaydi, busiz bunday
  manzilga har bot tashrifi API ga 1 o'rniga 3 so'rov bo'lardi. Bazadagi slug formatiga mos kelmaydigan slug (katta
  harf, kirill, 200 belgidan uzun) uchun til tekshiruvi umuman yuborilmaydi — bunday mahsulot bo'lmaydi: katta harfli
  manzil sahifada kichik harfliga 308 bilan yo'naltiriladi, qolgani 404. Ruscha statik sahifa tillarni o'z javobidan oladi (eslab qolinmaydi).
- **Kanonik qoidalari:** filtr/saralash/sahifa raqamli katalog → asosiy kategoriya; qidiruv → `noindex, follow`;
  buyurtma sahifasi (`/order/<slug>`) → kanonik mahsulot sahifasiga, `og:url` — buyurtma sahifasining o'zi.
- **schema.org Product (`productJsonLd`, `components/seo/JsonLd.tsx`):** mahsulot va buyurtma sahifasida — nom, rasm, sku,
  brend, kategoriya, `Offer` (UZS, joriy narx, mavjudlik, `NewCondition`). Mavjudlik — faqat Google qo'llaydigan qiymatlar:
  buyurtma asosida → `InStock` (`MadeToOrder` ni Google tanimaydi). Aksiya paytida eski narx
  `priceSpecification: StrikethroughPrice` va `priceValidUntil`; aksiya tugagach sahifa yangilanadi — narx ham.
- **sitemap:** `/sitemap.xml` — indeks, `/sitemap/pages.xml` (bosh sahifa, katalog, aksiyalar, kategoriyalar, footer
  sahifalari) va `/sitemap/products-N.xml` (1 000 tadan mahsulot × 2 til). Faqat API ochiq ro'yxatidagilar (nashr qilingan);
  faqat ro'yxat so'rovlari (fayl uchun tilga ~20 ta), mahsulot boshiga so'rov yo'q. Ro'yxatda faqat nom bor, shuning
  uchun sitemap'da nomi ikki tilda bir xil mahsulot faqat `/uz/…` bilan. Sahifaning o'zi nom, qisqa tavsif va tavsifni
  solishtiradi: brend/model nomli, tavsifi ruscha mahsulotning `/ru/…` sahifasi sitemap'da yo'q, lekin o'z kanonigi va
  `/uz/…` dagi hreflang orqali topiladi. Javob 15 daqiqa keshlanadi, API xatosida 503 (`Retry-After`).
- **Havola ko'rinishi (Open Graph, META-01, TZ 7.1):** hamma sahifada `og:title`, `og:description`, `og:url`, `og:image`
  (1200×630; rasm yo'q bo'lsa — logotipli `public/og-tarvuz-market.png`). Mahsulot va buyurtma sahifasida qo'shimcha
  `og:type=product`, `product:price:amount` (mijoz hozir to'laydigan narx — chegirmali), `product:price:currency=UZS`,
  `product:availability` (`in stock` / `out of stock` / `available for order` — feed bilan bir xil),
  `product:retailer_item_id` (mahsulot ID si = feed `g:id` = Pixel `content_ids`), `product:condition`, `product:brand`.
  Next `openGraph` `product` turini bilmaydi, `metadata.other` esa `name=` beradi — shuning uchun bu teglar
  `components/seo/ProductOgMeta.tsx` bilan `property=` atributida chiziladi (React ularni `<head>` ga ko'taradi), sahifa
  metadata'sida `og: { type: 'product' }`. Mahsulot so'rovi keshlanmaydi — chegirma va qoldiq o'zgarishi keyingi
  ko'rishdayoq teglarda. `META_APP_ID` (runtime env, ixtiyoriy) — `fb:app_id`.
- **Indekslash — `SITE_INDEXING=true` (runtime env, faqat productionda):** bo'lmasa (staging, lokal) `robots.txt` —
  `Disallow: /`, har sahifada `noindex, nofollow`. Productionda `robots.txt` savat, qidiruv, ui-kit va rahmat sahifalarini
  yopadi va sitemap manzilini beradi.
- **Rasmlar:** kartochka (`ProductImage`) API siqqan AVIF/WebP (`sources`) bo'lsa `<picture>`, bo'lmasa next/image; birinchi
  ekrandagisi `priority` (lazy emas, `fetchpriority=high`), qolganlari lazy, `sizes` va `width/height` bilan.

## Meta Pixel (META-02)

- **Yuklovchi — `components/meta/MetaPixel.tsx`** (`[locale]` layout: do'kon ham, `/order/<slug>` ham). Pixel ID — admin
  › Sozlamalar › Meta (`/site/config` → `meta.pixelId`). Meta'ning rasmiy snippeti HTML da, gidratsiyadan oldin: `fbq`
  navbati darhol bor, `fbevents.js` asinxron. `fbq.disablePushState` (SPA da Pixel o'zi PageView yubormaydi) va
  `autoConfig: false` (avtomatik `SubscribedButtonClick`/`Microdata` yo'q) — faqat TZ dagi 6 hodisa.
- **Qaysi muhitda (`lib/meta/pixel.ts`):** `META_PIXEL_ID` (runtime env) berilsa — shu ID (staging/test serverda test
  Pixel; `off` — o'chiq). U o'sha muhit API sozlamalaridagi Pixel ID bilan bir xil bo'lsin: `/track/meta` va Purchase
  server nusxasi sozlamalardagi Pixel'ga ketadi, ID boshqa bo'lsa Meta ularni birlashtirmaydi. Bo'lmasa faqat
  productionda (`SITE_INDEXING=true`) sozlamalardagi ID. Staging va lokal muhitda Pixel yuklanmaydi va `/track/meta` ham
  yuborilmaydi — production Pixel'ga hodisa ketmaydi. Admin panel Pixel'siz.
- **Hodisalar** (`lib/meta/track.ts`, `checkout.ts`): Pixel + `POST /track/meta` bitta `eventId` bilan; `metaEnabled()`
  (yuklovchi qo'ygan `window.nafisMeta`) bo'lmasa — hech narsa. Bloklovchi `fbevents.js` yoki `fbq` ni to'xtatsa — xato
  yo'q, server nusxasi baribir ketadi.

| Hodisa           | Qayerda                                                                                                                                                 | Parametrlar                                                                         |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| PageView         | `MetaPageView` — birinchi ochilish va har SPA o'tishi (yo'l o'zgarganda; `?…` va `router.refresh()` — yo'q)                                             | —                                                                                   |
| ViewContent      | `ProductViewTracker` — mahsulot va buyurtma sahifasi (tugagan mahsulotda ham; buyurtma sahifasida — `page.tsx` da, «Tugadi» ga o'tganda qayta ketmaydi) | `content_ids` (mahsulot ID = katalog `g:id`), `value` (joriy, chegirmali narx)      |
| AddToCart        | `AddToCart` — savatga haqiqatan qo'shilganda                                                                                                            | `content_ids`, `value` = narx × qo'shilgan miqdor, `num_items`                      |
| InitiateCheckout | savat formasi ko'ringanda/fokusda, bir klik oynasi ochilganda, buyurtma sahifasida forma to'ldirila boshlaganda — urinishga 1 marta                     | `content_ids`, `value`, `num_items`                                                 |
| Purchase         | `PurchaseTracker` — rahmat sahifasi / bir klik tasdig'i, faqat `alreadySent: false` va brauzer belgisi yo'q                                             | API dagi `eventId`, `value` (buyurtma jami), `order_id`, `content_ids`, `num_items` |
| Contact          | `ContactLink` — telefon va Telegram havolalari                                                                                                          | —                                                                                   |

Hamma qiymat so'mda, `currency: UZS`. Purchase server nusxasini API buyurtma yaratilganda o'zi yuboradi (docs/meta-capi.md).
Buyurtma sahifasi bilan reklamani test serverda tekshirish (Test events, Ads Manager, Instagram) — docs/meta-ads-qa.md (META-06).

## Reklama manbasi (META-05)

Har buyurtmaning qaysi reklamadan kelgani — savat (`source: CART`), «Bir klikda» (`ONE_CLICK`) va buyurtma sahifasi
(`ORDER_PAGE`) uchun bitta qoida va bitta xotira: `lib/analytics/attribution.ts`. API: `POST /orders` ning `utm`, `fbclid`,
`landingPath`, `referrer` maydonlari (BE-09) va `POST /track/visit` (BE-14, docs/analytics.md).

- **Yozish:** `AttributionCapture` (`[locale]` layoutida — do'kon sahifalari ham, sarlavhasiz `/order/<slug>` ham)
  `captureOnLoad()` ni chaqiradi — hujjat (to'liq sahifa yuklanishi) uchun bir marta. URL da utm yoki `fbclid` bo'lsa —
  manba `localStorage` ga (`nafis:attribution:v1`, vaqti bilan); sessiyaning birinchi sahifasi — `sessionStorage` ga
  (`nafis:landing:v1`). Rahmat sahifalari kirish sahifasi bo'lib yozilmaydi.
  - Til almashtirishda `[locale]` layout qayta o'rnatiladi, `document.referrer` esa hujjatni ochgan tashqi sahifa bo'lib
    qoladi — manzildagi UTM qayta olinmaydi (ichki banner UTM'i manbaga aylanmaydi, bosish qayta yuborilmaydi).
  - Sahifa yangilansa yoki «Orqaga» bilan qayta ochilsa (`performance` navigation turi `reload`/`back_forward`) — amaldagi
    manba ustidan yozilmaydi (boshqa tabdagi yangiroq reklama yutqazmaydi, 7 kun qayta boshlanmaydi).
  - Reklama sahifasida JS yuklanmasdan (hydration'gacha) havola yoki til almashtirgich bosilsa — keyingi sahifa manbani
    referrer'dan oladi (o'z domenimizga to'liq manzil keladi), faqat tabda hali hech narsa yozilmagan bo'lsa. Yangi tab
    (ctrl+bosish, `target=_blank rel=noopener`) ham sessiyasiz ochiladi, shuning uchun:
    - avval olingan reklama qayta olinmaydi — imzosi (tozalangan utm va `fbclid`) `localStorage` dagi
      `nafis:attribution-seen:v1` ro'yxatida (30 kun, 20 ta): eski reklama tabidan ochilgan yangi tab boshqa tabdagi
      yangiroq reklamani bosmaydi, 7 kun qayta boshlanmaydi, bosish qayta sanalmaydi;
    - faol manbani faqat `fbclid` li reklama (Meta bosishi) almashtiradi: UTM li ichki sahifa (banner) uni bosmaydi.
  - Qolgan cheklov: faol manba bor paytda `fbclid`siz yangi reklama (masalan, faqat UTM li Telegram reklamasi)
    hydration'gacha bosilsa — yo'qoladi; faol manba yo'q bo'lsa, yangi tabda UTM li ichki sahifadan ochilgan sahifa uni
    manba deb yozadi. To'liq yechim — manbani hydration'dan oldin (inline skript) yozish.
- **O'qish:** formalar yuborish paytida `readAttribution()` — amaldagi reklama manbasi (`localStorage` va sahifa xotirasidan
  eng yangisi: boshqa tabdagi yangi reklama ham yutadi), bo'lmasa sessiyaning kirish sahifasi (admin panelda
  «To'g'ridan-to'g'ri»).
- **Kelishilgan qoida:** oxirgi manba; muddat — 7 kun (`ATTRIBUTION_TTL_MS`, Meta reklamasining standart bosish oynasi).
  UTMsiz kirish va sayt ichidagi o'tishlar manbani o'chirmaydi; o'z saytimizdagi UTM li havola (`document.referrer` — o'z
  domenimiz) reklama kirishi emas — manba almashmaydi va bosish sanalmaydi. Faqat `fbclid` bilan kirish — yangi Meta
  bosishi (UTMsiz reklama, masalan boosted post): oxirgi manba, buyurtmada `utm` yo'q («To'g'ridan-to'g'ri»), `fbclid` bor.
- **Tozalash:** boshqaruv va ko'rinmas (bidi, nol kenglikdagi; ZWJ qoladi — qo'shma emoji) belgilar, `<`, `>`, `` ` ``
  olib tashlanadi; utm 255, `fbclid`/sahifa/referrer 500 belgigacha (API chegaralari), emoji yarmidan bo'linmaydi.
  `utm_source/medium/campaign` — kichik harf, qo'shtirnoqsiz (`/track/visit` bilan bir xil — dashboard va havolalar
  jadvalida «Instagram» va «instagram» bitta).
  `utm_content` — Meta qo'ygan e'lon nomi yozilganidek (registr, apostrof, kirill, emoji); o'rniga qo'yilmagan makros
  (`{{ad.name}}`) — qiymat emas.
- **Bosish (`POST /track/visit`):** utm_source bilan reklama kirishida, faqat brauzerdan (`fetch` `keepalive`, javob
  kutilmaydi), sessiya — `analyticsSessionId()` (mahsulot ko'rishlari bilan bir xil). `path` — tushgan sahifa utm'siz
  (`?promotion=3` qoladi). Hujjat uchun bir marta (StrictMode va til almashtirishda qayta yuborilmaydi); API bir kunda bir
  sessiya va sahifa uchun bir marta sanaydi.
- **Manzil o'zgarganda:** tilsiz manzil (proxy), eski slug (308) va til almashtirish (`LanguageSwitcher`) so'rov satrini
  (utm, fbclid) saqlaydi.
- **Cookie/xotira o'chirilgan:** `localStorage`/`sessionStorage` xato tashlasa — sahifa xotirasida; sayt ichidagi o'tishlar
  (Next `Link`, til almashtirish) davomida ishlaydi, xato chiqmaydi. Sahifa to'liq qayta yuklansa (xotira yo'q) — manba
  yo'qoladi: saqlash joyi yo'q (`window.name` maxfiylik uchun ishlatilmaydi).
