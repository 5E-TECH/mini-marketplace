# Nafis — foydalanuvchi sayti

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
    [locale]/         har bir sahifa til ichida; layout <html lang> va hreflang qo'yadi
      (site)/         sayt sahifalari: layout — e'lon qatori, sarlavha, menyu, footer, suzuvchi aloqa tugmasi
        ui-kit/       komponentlar sahifasi (noindex) — maket bilan solishtirish uchun
      error.tsx       sahifa xatosi (API o'chgan va h.k.)
      not-found.tsx   404 (til ichida notFound() chaqirilganda)
    global-not-found.tsx  hech bir yo'lga mos kelmagan manzil (/uz/yoq, /foo.png) — SSR 404, to'g'ri til bilan
    healthz/          Docker healthcheck
  components/ui/      UI-kit: Button, Badge, Price, ProductCard, TextField, PhoneField, Notice, Skeleton, …
  components/layout/  SiteHeader, MobileMenu, SiteFooter, CartLink, FloatingContact, ContactLink, …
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
- **Gorizontal suriladigan konteyner** (`overflow-x-auto`) doim `relative` bilan: aks holda ichidagi `sr-only`
  (absolute) matnlar undan «qochib» sahifani kengaytiradi — telefonda sahifa 1024 px bo'lib kichrayib ko'rinadi.
  `layout-rules.spec.ts` tekshiradi.
- **Brauzerlar** (`package.json` → `browserslist`): TZ bo'yicha iOS 15+ va so'nggi Chrome/Firefox/Edge. JS shu
  ro'yxatga moslab yig'iladi (Next'ning standarti Safari 16.4+ edi — iOS 15 da gidratsiya buzilardi). Cheklov:
  iOS 15.0–15.3 Safari CSS `@layer` ni bilmaydi (15.4 da qo'shilgan), Tailwind 4 stillari esa qatlamlarda —
  u yerda sahifa stilsiz ochiladi. iOS 15.4+ da ishlaydi.

## Bosh sahifa (FE-03)

`app/[locale]/(site)/page.tsx` → `components/home/`. Bloklar `/site/home` dagi `blocks` tartibida chiziladi (admin
tartibni o'zgartirsa yoki blokni yashirsa — saytda ham shunday), oxirida doim afzalliklar qatori (matni lug'atda).
`/site/home` ishlamasa — standart tartib (`BANNERS, PROMOTIONS, CATEGORIES, NEW_PRODUCTS, HIT_PRODUCTS`), bannerlarsiz.
Blok sarlavhasi admin bergan nom, bo'sh bo'lsa — lug'atdagi nom.

| Blok           | Ma'lumot                                                                                           | «Barchasi»              |
| -------------- | -------------------------------------------------------------------------------------------------- | ----------------------- |
| `BANNERS`      | `/site/home` → `banners` (muddati o'tganini API chiqarmaydi); bo'sh bo'lsa blok va joyi yo'q       | —                       |
| `PROMOTIONS`   | `/catalog/promotions` (`showOnHome`, `endsAt > hozir`), eng tez tugaydigan 3 tasining mahsulotlari | `/promotions`           |
| `CATEGORIES`   | `/catalog/categories` → yuqori daraja, `showOnHome`                                                | `/catalog`              |
| `NEW_PRODUCTS` | `/catalog/products?isNew=true&sort=new&pageSize=8`                                                 | `/catalog?sort=new`     |
| `HIT_PRODUCTS` | `/catalog/products?isHit=true&sort=popular&pageSize=8`                                             | `/catalog?sort=popular` |

- **Katalog bilan kelishuv (FE-04):** `/catalog?sort=` qiymatlari API dagi bilan bir xil (`popular | cheap | expensive |
new | discount`) — katalog sahifasi ularni API ga o'zgartirmasdan uzatadi. API sxemasi qat'iy: sahifa
  `searchParams` (utm va h.k.) API ga to'g'ridan-to'g'ri yuborilmaydi, faqat `CatalogQuery` kalitlari (`getProducts`).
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
- **Rasmlar (LCP):** birinchi banner rasmi va admin tartibidagi birinchi mahsulotlar blokining birinchi 2 kartochkasi
  darhol, `fetchpriority="high"` bilan yuklanadi (mobilda kartochka rasmi banner rasmidan katta — LCP o'sha), qolganlari
  lazy. Banner `sizes` — `object-cover` bilan chiziladigan en (1440×560 rasm mobil kartochkada ~474 px, desktopda
  ~1080 px), kartochka eni emas.

## Mahsulot sahifasi (FE-07)

`app/[locale]/(site)/product/[slug]/page.tsx`, komponentlar — `components/product/`, sof funksiyalar — `lib/product.ts`.

- **Ma'lumot:** `GET /catalog/products/:slug` (`lib/api/product.ts`, `no-store`, bitta so'rov — sahifa va metadata
  `cache()` orqali bo'lishadi) va `GET /catalog/products/:slug/similar?limit=8`. Asosiy qism `Suspense`siz serverda
  to'liq chiziladi: manbada nom, narx, tavsif, telefon va Telegram havolasi bor, JS yuklanmasa ham ishlaydi. Faqat
  «Sizga yoqishi mumkin» oqimda keladi (skeleti JS siz yashiriladi).
- **Eski slug:** API 301 beradi, `fetch` yangisiga o'tadi; sahifa slug farqini ko'rib 308 qiladi va so'rov parametrlarini
  (utm, fbclid) saqlaydi. Yashirilgan, qoralama yoki o'chirilgan mahsulot — `notFound()`. Next 16 da ildiz layout
  `[locale]` ichida bo'lgani uchun sahifadan chaqirilgan `notFound()` ning HTML'i xato qobig'i (`__next_error__`) bo'ladi:
  status 404 va `noindex` to'g'ri, 404 sahifasi brauzerda chiziladi (FE-11 ga eslatma).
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
- **Tavsif va to'lov matni:** `components/product/RichText.tsx` muharrir hujjatini (docs/editor.md) o'z komponentlari bilan
  chizadi — xom HTML yo'q. Jadval o'z ichida gorizontal suriladi, sarlavhalar bir daraja pastga (H2 → `h3`), havolalar
  qayta tekshiriladi (`safeHref`), noma'lum tugun ichidagi matn yo'qolmaydi. **FE-12:** yangi blok `BLOCKS` ga qo'shiladi
  (`instagram` hozircha chizilmaydi). Muharrir rasmlari asl fayl bilan (API ularga variant bermaydi).
- **Kengaytirish (FE-09):** `ProductActions` ning `quickOrder` va `share` slotlari — «Tez buyurtma» va «Ulashish» shu yerga
  qo'yiladi; hozir chizilmaydi.
