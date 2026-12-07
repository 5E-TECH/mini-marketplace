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
- **404:** uch joy, bitta mazmun (`components/pages/NotFoundView`): sabab, qidiruv (`/search?q=`), «Katalogni ko'rish»,
  «Bosh sahifaga» va «Hozir aksiyada» (4 ta, chegirmasi amaldagi va sotuvdagi; API ishlamasa — blok yo'q).
  - noma'lum manzil — `global-not-found.tsx` (oddiy sarlavha bilan, serverda to'liq chiziladi);
  - `(site)` ichida `notFound()` (yashirilgan mahsulot, qoralama sahifa) — `(site)/not-found.tsx`, sayt sarlavhasi
    va footeri bilan. Status 404, lekin Next 16 bunday sahifani `__next_error__` qobig'i bilan beradi va mazmunni
    brauzer chizadi (React SSR xato chegarasini bilmaydi);
  - til `x-nafis-locale` sarlavhasidan, bo'lmasa cookie'dan (`lib/request-locale.ts`).
