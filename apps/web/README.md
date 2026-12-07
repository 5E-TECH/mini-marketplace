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
- Bosiladigan elementlar ≥ 44 px (ko'rinishi kichik bo'lsa — `hit-area`).
- **Brauzerlar** (`package.json` → `browserslist`): TZ bo'yicha iOS 15+ va so'nggi Chrome/Firefox/Edge. JS shu
  ro'yxatga moslab yig'iladi (Next'ning standarti Safari 16.4+ edi — iOS 15 da gidratsiya buzilardi). Cheklov:
  iOS 15.0–15.3 Safari CSS `@layer` ni bilmaydi (15.4 da qo'shilgan), Tailwind 4 stillari esa qatlamlarda —
  u yerda sahifa stilsiz ochiladi. iOS 15.4+ da ishlaydi.
