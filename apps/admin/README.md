# Tarvuz market — admin panel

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
    client.ts           request / api.get…, ApiError, NetworkError, apiEvents (401, 403, aloqa)
    types.ts            Admin, rollar, xato javobi, xato kodlari
    auth.ts, orders.ts, promotions.ts
  auth/
    session.tsx         SessionProvider, useSession(), useAdmin()
    RequireAuth.tsx     kirmagan → /login?next=…; sessiya yo'qolsa keyingi o'tishda kirish sahifasi
    RequireRole.tsx     ruxsat yo'q → «Ruxsat yoʻq» sahifasi (rol ish paytida o'zgarsa — saqlanmagan forma yopilmaydi)
    roles.ts            rollar, nomlari, canAccess
    redirect.ts         /login?next=…&reason=…, xavfsiz `next`
    broadcast.ts        boshqa oynada kirish/chiqish (BroadcastChannel, bo'lmasa localStorage)
    password-rules.ts   yangi parol talablari (API bilan bir xil: 8+ belgi, harf va raqam, ≤ 128)
  layout/               qobiq: AdminLayout, Sidebar, MobileHeader, BottomNav, SessionLost, ConnectionBanner,
                        new-orders (menyudagi yangi buyurtmalar soni), SystemAlerts (`GET /admin/alerts` —
                        Telegram, Conversions API, katalog feed xatolari tepada, har daqiqada; telefonda bitta
                        ixcham qator va «Batafsil»), UserCard, useLogout
  sections/<bo'lim>/    har bir bo'lim o'z papkasida: routes.tsx + sahifalar (ADM-02…13 shu yerda ishlaydi)
    banners/            bosh sahifa: slayder bannerlari (sudrab tartiblash, desktop/mobil rasm, muddat, rang va
                        kontrast), yuqori eʼlon satri, bloklar tartibi (ADM-10)
    ad-links/           reklama havolalari: sahifa (mahsulot, kategoriya, aksiya, bosh sahifa) + manba + kampaniya →
                        UTM havola (qoidasi — products/form/ad-link.ts, mahsulot formasi bilan bitta), nusxalash va
                        saqlash, QR-kod, reklamaga tayyorlik, natijalar jadvali `?period=` (ADM-12)
    pages/              statik sahifalar (ADM-11): ro'yxat, footer tanlovi, tahrirlash ADM-06 muharririda
  pages/                MorePage («Yana»), ForbiddenPage, NotFoundPage, RouteError, UiKitPage (/ui-kit — namuna)
    auth/               kirish (/login) va parolni tiklash (/login/reset: login → Telegram kodi → yangi parol)
  components/           PageHeader, ResponsiveTable, CountBadge, SectionPlaceholder, ApiUnavailablePage, icons, Logo,
                        PasswordInput («Parolni koʻrsatish» tugmasi bilan), PasswordRules (talablar ro'yxati),
                        QrDialog (havola QR-kodi, PNG/SVG), clipboard (`copyText` — bosish ichida chaqiring)
  hooks/                useUnsavedChangesGuard (+ UnsavedChangesBlocker — router'dagi yagona blocker), useIsMobile,
                        useDocumentTitle, useScrollToField
  styles/global.css     --adm-* tokenlari, qobiq, menyu, telefon
  test/                 testlar uchun: soxta API (+ fake-auth-api: blok, parolni tiklash; fake-banners: bannerlar va
                        sayt nimani koʻrsatishi; fake-pages: statik sahifalar, saytdagi sahifa va footer;
                        fake-ad-links: havolalar, tayyorlik, natijalar), renderApp, ekran kengligi, timers (teskari
                        sanoqni surish)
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

- Cookie sessiya bilan (`credentials: 'include'`); javob 30 s kelmasa `NetworkError` (`timedOut`). Fayl yuklash
  (`FormData`/`Blob`) va yuklab olish (`responseType: 'blob'`) uchun chegara 10 daqiqa (vaqtga fayl yuborilishi ham
  kiradi), ularning vaqti tugashi «Server bilan aloqa yoʻq» bannerini chiqarmaydi. Boshqa chegara kerak bo'lsa —
  `timeoutMs`.
- Xato: `ApiError` — `code` (`VALIDATION_ERROR`, `FORBIDDEN`, …), `fields` (`form.setFields` uchun), `message`
  o'zbekcha. Tarmoq yoki 502/503/504 — `NetworkError` / `isUnavailable()`, qobiq tepasida «Server bilan aloqa yoʻq».
  API'ning o'zi bergan 502/503 (tashqi xizmat javob bermadi, masalan `TELEGRAM_UNAVAILABLE`) banner chiqarmaydi —
  xatoni sahifa o'zi ko'rsatadi.
- 401 — sessiya tugagan: sahifa ochiq qoladi, «Sessiya tugadi» oynasi chiqadi, keyingi o'tishda kirish sahifasi,
  kirgach o'sha sahifaga qaytadi. Kirish so'rovlari uchun `ignoreUnauthorized: true`.
- 403 `FORBIDDEN` — rolga ruxsat yo'q. Amal (saqlash, o'chirish) xatosini sahifa o'zi ko'rsatadi; sessiya qatlami esa
  rolni qayta o'qiydi (rol o'zgargan bo'lsa menyu va sahifa ruxsatlari yangilanadi). Ochiq sahifada saqlanmagan
  o'zgarish bo'lsa, u yopilmaydi — tepada «Bu boʻlim siz uchun yopildi» (matnni nusxalab olish uchun), keyingi o'tishda
  «Ruxsat yoʻq». Sahifa yuklanishida (loader) `ApiError` 403 tashlansa — menyu bilan «Ruxsat yoʻq».
- Ilova ochilganda API ishlamasa — «Server bilan aloqa yoʻq» sahifasi, 15 s da bir o'zi qayta uriniladi.
- Bo'lim bo'lagi yuklanmasa: fayl serverda yo'q (404) — «Panel yangilandi»; internet yo'q — «Internet aloqasi yoʻq»
  (yangilash ulanish tiklangach); boshqa holat — «Sahifa yuklanmadi».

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

## Sozlamalar va jurnal

- `/settings` (faqat Administrator) — bitta forma, ichida API bo'limlari (`shop.phone`, `delivery.tashkentCity`…):
  saqlashda faqat o'zgargan bo'lim va maydonlar `PATCH /admin/settings/:section` (Telegram — alohida) bilan
  yuboriladi; bir bo'lim saqlanmasa, qolganlari saqlanadi va qaysi biri qolgani aytiladi. Server maydon xatosi o'sha
  maydon ostida. Tokenlar (Conversions API, Telegram bot) hech qachon ko'rsatilmaydi — oxirgi 4 belgisi va
  «Almashtirish». «Test hodisa» — `POST /track/meta` (PageView) va `GET /admin/meta/capi` holati; «Test xabar» —
  saqlanmagan token/guruh bilan ham sinaydi. Umumiy to'lov matni hozircha oddiy matn maydoni
  (`sections/settings/RichTextField.tsx`, muharrir hujjati sifatida saqlanadi) — ADM-06 muharriri shu joyga qo'yiladi.
- `/settings/log` — filtr (kim, bo'lim, sana) va sahifa manzilda (`?who=admin:2&section=setting&from=…&to=…&page=2`),
  qator bosilsa eski → yangi qiymat, IP, qurilma; «Excel'ga eksport» — o'sha filtr bilan.
- Testlar: `src/test/fake-settings.ts` (`installFakeSettings(api)`, `makeAudit(id, patch)`).

## Statik sahifalar

- `/pages` (faqat Administrator) — ro'yxat saytdagi tartibda, «RU yoʻq» ogohlantirishi, footer belgilari (darhol
  saqlanadi, saytga 1 daqiqada); `/pages/new`, `/pages/:id` — ADM-06 muharriri (`variant="page"`), avtosaqlash serverdagi
  qoralamaga (saytda eski matn qoladi), «Saqlash» nashr qiladi. Doimiy sahifalarning manzili o'zgarmaydi, o'chirilmaydi.
- API cheklovlari: ro'yxatda `version` yo'q (footer belgisi sahifani o'qib, versiya bilan yuboradi), `PATCH` qoralamani
  tozalaydi (footer belgisidan keyin qoralama qayta yoziladi), qoralama joyi sahifaga bitta (boshqa admin bilan umumiy),
  avtosaqlash (`PUT …/draft`) ham `updatedAt` ni yangilaydi («Oxirgi oʻzgarish» — avtosaqlash vaqti bo'lishi mumkin),
  manzil bazada `VARCHAR(120)` (API sxemasi 200 gacha o'tkazadi — forma 120 bilan cheklaydi), rus tili yoqilgani
  `/admin/settings` dan o'qiladi (sahifaning `languages.ru` i sozlamani hisobga olmaydi).

## Sessiya

- `useSession()` — `state`, `login`, `logout`, `revalidate`; himoyalangan sahifada `useAdmin()` (ism, rol).
- Boshqa oynada «Chiqish» — bu oynada «Siz tizimdan chiqdingiz», keyingi amalda kirish so'raladi. Boshqa oynada o'sha
  admin qayta kirsa — bu oyna o'zi tiklanadi; boshqa admin kirsa — tiklanmaydi (sahifadagi ma'lumot avvalgi adminniki).
- Ochilganda sessiya muddati tugagan bo'lsa (`SESSION_EXPIRED`) — `/login?…&reason=expired`, «Sessiya tugagan».
- Oyna fokusga qaytganda `/admin/auth/me` (15 s da bir martadan ko'p emas).

## Saqlanmagan forma

```tsx
const [form] = Form.useForm();
const values = Form.useWatch([], form);
const { allowLeave } = useUnsavedChangesGuard(values !== undefined && form.isFieldsTouched());

const onFinish = async (data: ProductInput) => {
  await api.post('/admin/products', data);
  allowLeave(); // saqlandi — shu o'tish to'xtatilmaydi
  navigate('/products');
};
```

Menyu, orqaga tugmasi va «Chiqish» — «Saqlanmagan oʻzgarishlar bor» oynasi (fokus «Qolish» da); sahifani
yangilash/yopish — brauzer ogohlantirishi. Saqlab, darhol boshqa sahifaga (yoki `navigate(-1)` bilan orqaga) o'tilsa —
`navigate()` dan oldin `allowLeave()`: `form.resetFields()` himoyani faqat keyingi chizishda o'chiradi, `navigate()` esa
shu zahoti tekshiradi (brauzerning «sahifadan chiqasizmi» so'rovi ham chiqmaydi). O'tish bo'lmasa, himoya 1 s ichida qaytadi. Saqlab, sahifada qolinsa — formani toza qilish
(`resetFields`) yetadi.

React Router bitta blocker'ni qo'llaydi, shuning uchun sahifalarda `useBlocker` ni o'zingiz chaqirmang: hook formani
umumiy ro'yxatga yozadi, marshrutlar ildizidagi `UnsavedChangesBlocker` esa hammasini tekshiradi (bir sahifada
bir nechta forma bo'lsa ham). Shu sahifadagi `?tab=` kabi o'zgarishni ham to'xtatish kerak bo'lsa — `shouldBlock`.

## Jadvallar

`<ResponsiveTable columns={…} dataSource={…} renderCard={(row) => …} />` — kompyuterda Ant Design jadvali
(sig'masa gorizontal scroll), telefonda kartochkalar ro'yxati. Kartochkalarda ham `pagination` (server yoki klient
sahifalashi, berilmasa 10 tadan), `onChange` va `locale.emptyText` jadvaldagidek ishlaydi. Ustunlardagi saralash va
filtr (`sortOrder` / `filteredValue` yoki `defaultSortOrder` / `defaultFilteredValue`, `sorter` / `onFilter`) kartalarga
ham qo'llanadi va `onChange` ga boradi; kartalarda ularni o'zgartiradigan tugma yo'q — telefonda sahifa o'zi beradi.

## Formalar

Saqlashda xato bo'lsa birinchi xato maydonga o'tiladi va fokus qo'yiladi (`ConfigProvider`, hamma formaga). Telefonda
maydon ekran o'rtasiga suriladi — tepadagi qator va pastki menyu ostida qolmaydi; oyna (Modal) yoki panel (Drawer)
tanasidagi forma orqadagi sahifani siljitmaydi. Server xatosi `form.setFields` bilan qo'yilsa, o'zi surilmaydi:
komponent tepasida `const scrollToField = useScrollToField(form)`, xato kelganda — `name: apiFieldName(field)` bilan
`setFields`, keyin `scrollToField(apiFieldName(error.fields[0].field))` (API `attributes.0.value` kabi yozadi). Sensorli ekranda matn maydonlari 16 px
(iOS fokusda sahifani kattalashtirmaydi), balandligi 44 px.

## Qoidalar

- **Matnlar** o'zbekcha (lotin), «ʻ» belgisi bilan: `oʻ`, `gʻ`, `maʼlumot`.
- **Ranglar** `theme.ts` (Ant Design) va `global.css` dagi `--adm-*` tokenlari orqali.
- **Telefonda** bosiladigan joylar kamida 44 px; kontent pastki menyu ostida qolmaydi.
- Yangi buyurtma holati o'zgargach menyudagi sonni darhol yangilash: `useNewOrders().refresh()`.
