# Nafis — admin panel

React 19 + Vite + TypeScript + Ant Design 6. Alohida manzil, faqat kirgan adminlar uchun, o'zbek tilida.
Menyu va sahifalar rolga qarab: Administrator — 9 bo'lim, Menejer — dashboard, mahsulotlar, aksiyalar, buyurtmalar.
900 px dan tor ekranda yon menyu o'rniga pastki menyu (Dashboard, Buyurtmalar, Mahsulotlar, Yana).

## Ishga tushirish

```bash
cp .env.example .env.local   # API va sayt manzili
npm install
npm run dev                  # http://localhost:5173
```

API kerak bo'ladi: repo ildizida `docker compose up -d postgres redis minio api`. Kirish — seed adminlari
(`admin`, `menejer`, parollar API `.env` dagi `SEED_*_PASSWORD` da, [apps/api/README.md](../api/README.md)).

**Port 5173 o'zgarmasin.** API cookie sessiya va CSRF tekshiruvi uchun so'rovni faqat `ADMIN_ORIGINS` dagi manzildan
qabul qiladi (ishlab chiqishda sukut bo'yicha `http://localhost:5173`). Boshqa port yoki domen kerak bo'lsa, uni API'ning
`ADMIN_ORIGINS` ro'yxatiga yozing.

Docker'da: repo ildizida `docker compose up -d --build admin` → http://localhost:5173 (nginx, `ADMIN_PORT`).
Port bir xil, shuning uchun `npm run dev` bilan bir vaqtda emas — kerak bo'lsa `docker compose stop admin`.

| Buyruq                            | Nima qiladi                                                       |
| --------------------------------- | ----------------------------------------------------------------- |
| `npm run dev`                     | Ishlab chiqish serveri (5173)                                     |
| `npm run build`                   | Production build → `dist/` (API ga bog'liq emas)                  |
| `npm run lint`                    | oxlint                                                            |
| `npm run format` / `format:check` | Prettier                                                          |
| `npm run typecheck`               | `tsc`                                                             |
| `npm test`                        | Vitest + Testing Library (qobiq, rollar, sessiya, API klienti, …) |

## Tuzilma

```
src/
  main.tsx              shriftlar, global.css, ilova
  config.ts             VITE_API_URL, VITE_SITE_URL
  app/
    App.tsx             router + provayderlar
    routes.tsx          marshrutlar: /login ochiq; qolgani qobiq ichida, rol tekshiruvi bilan; noma'lum → 404
    sections.ts         bo'limlar ro'yxati: yo'l, nom, ikonka, rollar; yon menyu, pastki menyu va «Yana» tartibi
    theme.ts            Ant Design tokenlari (ranglar, shrift, telefonda 44 px balandlik)
  api/
    client.ts           request / api.get…, ApiError, NetworkError, apiEvents (401, aloqa)
    types.ts            Admin, rollar, xato javobi, xato kodlari
    auth.ts, orders.ts, promotions.ts
  auth/
    session.tsx         SessionProvider, useSession(), useAdmin()
    RequireAuth.tsx     kirmagan → /login?next=…; sessiya yo'qolsa keyingi o'tishda kirish sahifasi
    RequireRole.tsx     ruxsat yo'q → «Ruxsat yoʻq» sahifasi
    roles.ts            rollar, nomlari, canAccess
    redirect.ts         /login?next=…&reason=…, xavfsiz `next`
    broadcast.ts        boshqa oynada kirish/chiqish (BroadcastChannel, bo'lmasa localStorage)
    password-rules.ts   yangi parol talablari (API bilan bir xil: 8+ belgi, harf va raqam, ≤ 128)
  layout/               qobiq: AdminLayout, Sidebar, MobileHeader, BottomNav, SessionLost, ConnectionBanner,
                        new-orders (menyudagi yangi buyurtmalar soni), UserCard, useLogout
  sections/<bo'lim>/    har bir bo'lim o'z papkasida: routes.tsx + sahifalar (ADM-02…13 shu yerda ishlaydi)
  pages/                MorePage («Yana»), ForbiddenPage, NotFoundPage, RouteError, UiKitPage (/ui-kit — namuna)
    auth/               kirish (/login) va parolni tiklash (/login/reset: login → Telegram kodi → yangi parol)
  components/           PageHeader, ResponsiveTable, CountBadge, SectionPlaceholder, ApiUnavailablePage, icons, Logo,
                        PasswordInput («Parolni koʻrsatish» tugmasi bilan), PasswordRules (talablar ro'yxati)
  hooks/                useUnsavedChangesGuard (+ UnsavedChangesBlocker — router'dagi yagona blocker), useIsMobile,
                        useDocumentTitle
  styles/global.css     --adm-* tokenlari, qobiq, menyu, telefon
  test/                 testlar uchun: soxta API (+ fake-auth-api: blok, parolni tiklash), renderApp, ekran kengligi,
                        timers (teskari sanoqni surish)
```

## Yangi sahifa qo'shish

Bo'lim sahifalari faqat o'z papkasida — boshqa kartalar bilan to'qnashmaydi:

```tsx
// src/sections/orders/routes.tsx
export const routes: RouteObject[] = [
  { index: true, lazy: async () => ({ Component: (await import('./OrdersPage')).default }) },
  { path: ':id', lazy: async () => ({ Component: (await import('./OrderPage')).default }) },
];
```

- Sahifa `<PageHeader title="…" />` bilan boshlanadi (h1 va brauzer sarlavhasi).
- Rol `sections.ts` dagi `roles` dan olinadi: Menejerga yopiq bo'lim menyuda ko'rinmaydi, manzil bilan ochilsa
  «Ruxsat yoʻq». API ham tekshiradi — bu faqat qulaylik uchun.
- Yangi bo'lim kerak bo'lsa: `SectionKey` va `SECTIONS` ga yozing, `SIDEBAR` / `MORE_MENU` ga qo'shing.

## API

```ts
const page = await api.get<OrderList>('/admin/orders', { query: { status: 'NEW', page: 1 }, signal });
await api.patch(`/admin/orders/${id}`, { status: 'CONFIRMED' });
```

- Cookie sessiya bilan (`credentials: 'include'`); javob 30 s kelmasa `NetworkError` (`timedOut`).
- Xato: `ApiError` — `code` (`VALIDATION_ERROR`, `FORBIDDEN`, …), `fields` (`form.setFields` uchun), `message`
  o'zbekcha. Tarmoq yoki 502/503/504 — `NetworkError` / `isUnavailable()`, qobiq tepasida «Server bilan aloqa yoʻq».
- 401 — sessiya tugagan: sahifa ochiq qoladi, «Sessiya tugadi» oynasi chiqadi, keyingi o'tishda kirish sahifasi,
  kirgach o'sha sahifaga qaytadi. Kirish so'rovlari uchun `ignoreUnauthorized: true`.
- Ilova ochilganda API ishlamasa — «Server bilan aloqa yoʻq» sahifasi, 15 s da bir o'zi qayta uriniladi.

## Kirish va parolni tiklash

- `/login` — xato parolda «Login yoki parol xato» va qolgan urinishlar, login maydoni joyida qoladi. 5 xatodan keyin
  API shu loginni 15 daqiqaga bloklaydi (429, `retryAfterSeconds`) — sahifada qolgan vaqt jonli sanaladi, boshqa
  login bilan kirish mumkin. «Eslab qolish» — cookie 30 kun (aks holda brauzer yopilganda o'chadi), uni API qo'yadi.
- `/login/reset` — 3 qadam: login → Telegram'dagi 6 xonali kod (nusxadan qo'yish, «Qayta yuborish» 0:45 dan keyin) →
  yangi parol (talablar ko'rinib turadi, bajarilmaguncha tugma faol emas) → «Parol yangilandi» → kirish sahifasi.
  Kod faqat Telegram'ga keladi: lokalda bot tokeni bo'sh bo'lsa, kod kelmaydi — oqim testlarda soxta API bilan.
  Kod yuborilgan login varaqning `sessionStorage`'ida (kod amal qilguncha, `pages/auth/sent-code.ts`): sahifa qayta
  yuklansa — o'sha login uchun kod kiritish qadamida ochiladi, 1-qadamda «Kod yuborish» 429 bersa ham yuborilgan kodga
  qaytiladi (yangi kod so'ralib, Telegram'dagisi bekor bo'lmaydi). Kod ishlatilsa yoki endi ishlamasa — yozuv o'chadi.
  Server rad etgan kod (yoki parol) o'zgartirilmaguncha qayta yuborilmaydi — har yuborish API'dagi urinishni yeydi.
- Tugmani bir necha marta bosish yoki Enter — bitta so'rov (`useSingleFlight`). Telefonda maydon bosilganda tugma
  klaviatura ostida qolmaydi (`useKeepSubmitVisible`).

## Sessiya

- `useSession()` — `state`, `login`, `logout`, `revalidate`; himoyalangan sahifada `useAdmin()` (ism, rol).
- Boshqa oynada «Chiqish» — bu oynada «Siz tizimdan chiqdingiz», keyingi amalda kirish so'raladi. Boshqa oynada qayta
  kirilsa — bu oyna o'zi tiklanadi.
- Oyna fokusga qaytganda `/admin/auth/me` (15 s da bir martadan ko'p emas).

## Saqlanmagan forma

```tsx
const [form] = Form.useForm();
const values = Form.useWatch([], form);
useUnsavedChangesGuard(values !== undefined && form.isFieldsTouched());
```

Menyu, orqaga tugmasi va «Chiqish» — «Saqlanmagan oʻzgarishlar bor» oynasi; sahifani yangilash/yopish — brauzer
ogohlantirishi. Saqlagandan keyin boshqa sahifaga o'tishdan oldin holatni «toza» qiling (aks holda oyna chiqadi).

React Router bitta blocker'ni qo'llaydi, shuning uchun sahifalarda `useBlocker` ni o'zingiz chaqirmang: hook formani
umumiy ro'yxatga yozadi, marshrutlar ildizidagi `UnsavedChangesBlocker` esa hammasini tekshiradi (bir sahifada
bir nechta forma bo'lsa ham). Shu sahifadagi `?tab=` kabi o'zgarishni ham to'xtatish kerak bo'lsa — `shouldBlock`.

## Jadvallar

`<ResponsiveTable columns={…} dataSource={…} renderCard={(row) => …} />` — kompyuterda Ant Design jadvali
(sig'masa gorizontal scroll), telefonda kartochkalar ro'yxati.

## Qoidalar

- **Matnlar** o'zbekcha (lotin), «ʻ» belgisi bilan: `oʻ`, `gʻ`, `maʼlumot`.
- **Ranglar** `theme.ts` (Ant Design) va `global.css` dagi `--adm-*` tokenlari orqali.
- **Telefonda** bosiladigan joylar kamida 44 px; kontent pastki menyu ostida qolmaydi.
- Yangi buyurtma holati o'zgargach menyudagi sonni darhol yangilash: `useNewOrders().refresh()`.
