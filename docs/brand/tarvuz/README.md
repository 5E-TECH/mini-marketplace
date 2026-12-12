# Tarvuz market: logo va belgilar

«Nafis» do'koni endi **«Tarvuz market»**. Logo 1-variant «BO'LAK-V» asosida yasalgan. «tarvuz» harflari va V o'rnidagi tarvuz bo'lagi `tarvuz-logo.pdf` 1-sahifasidan o'zgarishsiz olingan. Avval «.uz» turgan joyda endi «market» so'zi turadi: shrift Fredoka Medium 500 (SIL OFL 1.1), harflar path'ga aylantirilgan.

Hamma SVG faqat path'lardan iborat. Ularda shrift, rasm, skript yoki tashqi havola yo'q, shuning uchun saytga shrift ulash shart emas.

## Fayllar: qaysi biri qayerda

| Fayl | Nima | Qayerda |
| --- | --- | --- |
| `tarvuz-market-logo.svg` | Asosiy logo, fonsiz | Oq yoki krem fon: sayt header, footer, admin sidebar, hujjatlar |
| `tarvuz-market-logo-on-dark.svg` | Qorong'i fon uchun: krem harflar, och-yashil po'st, pushti «market» | `#17402A` va boshqa to'q fonlar |
| `tarvuz-market-logo-mono.svg` | Bir rangli (`currentColor`), urug'lar teshik | Rangli fon yoki rasm ustida, muhr, gravyura; balandligi 25 px va undan katta |
| `tarvuz-market-logo-mono-small.svg` | Bir rangli, urug'siz | 16–24 px |
| `tarvuz-market-logo-stacked.svg` | Ikki qatorli: «tarvuz», tagida MARKET | Kvadrat joylar, ijtimoiy tarmoq, OG, tor sidebar. **Header'da ishlatilmaydi** |
| `tarvuz-market-logo-stacked-on-dark.svg` | Ikki qatorli, qorong'i fon uchun | Shu joylar, to'q fonda |
| `tarvuz-market-logo-square.svg`, `tarvuz-market-avatar-1080.png` | 1080×1080, krem fonda ikki qatorli logo, doira shaklida kesilsa ham sig'adi | Telegram va Instagram avatari |
| `tarvuz-mark.svg` | Faqat tarvuz bo'lagi | Dekor, yuklanish belgisi, stiker |
| `tarvuz-app-icon.svg` | Ilova belgisi: to'q yashil plitkada bo'lak, urug'lari bilan | 64 px va undan katta |
| `tarvuz-app-icon-48.svg` | 48–64 px uchun soddalashtirilgan | Admin yig'ilgan sidebar, kichik plitkalar |
| `tarvuz-app-icon-maskable.svg` | To'liq kvadrat (burchaklari yumaloqlanmagan) | iOS va Android maskable PNG manbasi |
| `favicon.svg` | 16–32 px: faqat po'st va et, bo'lak plitkaning ~68 % i | Brauzer tab |
| `favicon.ico` | 16, 32, 48 px | Eski brauzerlar |
| `favicon-32.png`, `favicon-48.png` | PNG favicon; 32 px da och-yashil qatlam bor, 48 px da urug'lar ham | Kerak bo'lsa |
| `apple-touch-icon-180.png` | 180×180, to'liq kvadrat | iOS bosh ekrani |
| `icon-192.png`, `icon-512.png` | Manifest, `purpose: any` | PWA |
| `icon-512-maskable.png` | Manifest, `purpose: maskable` (bo'lak markaziy 80 % ichida) | Android |
| `og-default-1200x630.png` | Krem fon, markazda ikki qatorli logo, pastda po'st chizig'i | `og:image` |
| `tarvuz-market-logo@2x.png` | 640×80, 320×40 da ko'rsatiladi | E-mail, Telegram post |
| `tarvuz-tokens.css` | Ranglar va logo o'lchamlari (CSS o'zgaruvchilar) | Sayt va admin CSS |

## Loyihada qayerda ishlatilgan

**Sayt (`apps/web`, Next.js):**

- `src/app/icon.svg` ← `favicon.svg`
- `src/app/favicon.ico` ← `favicon.ico`
- `src/app/apple-icon.png` ← `apple-touch-icon-180.png`
- `public/og-tarvuz-market.png` ← `og-default-1200x630.png` (yangi nom: Meta va Telegram eski rasmni manzil bo'yicha keshlaydi)
- Header, mobil menyu, 404, buyurtma sahifasi, footer, UI-kit: `src/components/ui/TarvuzLogo.tsx` — `tarvuz-market-logo.svg` va `-on-dark.svg` path'lari inline SVG bo'lib, ranglar `globals.css` dagi `--color-logo-*` tokenlarida (test fayllarni solishtiradi)
- Manifest (`icon-192.png`, `icon-512.png`, `icon-512-maskable.png`) hali ulanmagan: saytda PWA manifest yo'q
- Saytdagi haqiqiy o'lchamlar: header telefonda 28 px (390 px da 224 px, torroq ekranda o'zi kichrayadi), desktopda 24 px (192 px). Desktop header'da 36–40 px sig'maydi: 1280–1440 px da logo, 5 ta kategoriya, «Aksiyalar», qidiruv, til va «Savat» bitta qatorda (72 px) qolishi uchun 24 px tanlangan. Footer 28 px, buyurtma sahifasi footeri 24 px

**Admin (`apps/admin`):**

- `public/favicon.svg` ← `favicon.svg`, `public/favicon.ico` ← `favicon.ico` (SVG belgisiz brauzerlar), `public/apple-touch-icon-180.png` ← `apple-touch-icon-180.png` (iPhone bosh ekrani). `index.html` da pastdagi parchaning birinchi uch qatori (manifest hali yo'q)
- Sidebar, telefon sarlavhasi, kirish sahifasi: `src/components/Logo.tsx` (inline SVG, yon menyuda `width: 184px`, «admin» tagida)
- Yig'ilgan sidebar yo'q, shuning uchun `tarvuz-app-icon-48.svg` hozircha ishlatilmagan

Next.js bo'lmagan sahifa uchun:

```html
<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon-180.png">
<link rel="manifest" href="/manifest.webmanifest">
<meta name="theme-color" content="#17402A">
```

Manifest:

```json
{
  "name": "Tarvuz market",
  "short_name": "Tarvuz market",
  "theme_color": "#17402A",
  "background_color": "#FBF7EE",
  "icons": [
    { "src": "/icons/icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
    { "src": "/icons/icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
    { "src": "/icons/icon-512-maskable.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
  ]
}
```

## O'lchamlar

Bir qatorli logo nisbati 605.1 × 75.8 (~7.98:1). CSS'da faqat bitta o'lcham beriladi: `height` va `width: auto`, yoki `width` va `height: auto`.

| Joy | Balandlik | Kenglik |
| --- | --- | --- |
| Sayt header, desktop | 36–40 px | 287–319 px |
| Telefon header (390 px), burger + qidiruv + savat | 28–30 px | 224–239 px |
| Telefon header, ikkita ikonka | 32 px | 255 px |
| Admin sidebar (232 px, 24 px padding) | ~23 px | `width: 184px` |
| Tor sidebar, ikki qatorli logo | 44 px | ~113 px |
| Admin yig'ilgan sidebar | `tarvuz-app-icon-48.svg`, 32–40 px | |

## Ranglar

Qiymatlar `tarvuz-tokens.css` da. Sayt va admin ranglarni o'sha fayldan oladi, hex qayta yozilmaydi.

| Token | HEX | Nima |
| --- | --- | --- |
| `--tm-ink` | `#163B22` | «tarvuz» harflari |
| `--tm-rind` | `#1F7A3A` | Tarvuz po'sti |
| `--tm-band` | `#DDF2B8` | Po'st ostidagi och-yashil qatlam |
| `--tm-flesh` | `#EF4056` | Tarvuz eti, «market» so'zi |
| `--tm-seed` | `#1A2A1E` | Urug'lar |
| `--tm-cream` | `#FBF7EE` | Och fon; qorong'i fondagi harflar |
| `--tm-tile` | `#17402A` | Ilova belgisi foni, qorong'i fon |
| `--tm-rind-on-dark` | `#4CB05C` | Qorong'i fonda po'st |
| `--tm-pink-on-dark` | `#FF8A97` | Qorong'i fonda «market» |
| `--tm-red` | `#C8283F` | Bir rangli logo uchun qizil fon |

Kontrast: `#163B22` krem fon ustida 11.7:1, krem harflar `#17402A` ustida 10.9:1, `#FF8A97` `#17402A` ustida 5.2:1, krem `#C8283F` ustida 5.1:1. `#EF4056` och fonda 3.6:1. Logo uchun bu yetarli, lekin bu rang oddiy matn rangi sifatida ishlatilmaydi.

## Minimal o'lcham

- Rangli bir qatorli logo: balandligi kamida **20 px** (kengligi ~160 px). Tavsiya: 24 px va undan katta.
- Bir rangli logo: 25 px va undan katta bo'lsa `-mono`, 16–24 px bo'lsa `-mono-small`. 16 px dan kichik qilinmaydi.
- Ikki qatorli logo: balandligi kamida **40 px** (~103 px).
- Belgi: 16–32 px `favicon.svg`, 48–64 px `tarvuz-app-icon-48.svg`, 64 px dan katta `tarvuz-app-icon.svg`.

## Bo'sh joy (clear space)

- Bir qatorli logo: har tomonda kamida **logo balandligining yarmi** bo'sh turadi. Masalan, 32 px logo atrofida 16 px. Telefonda 28 px logo va 16 px chekka bilan bu talab bajariladi.
- Ikki qatorli logo: har tomonda umumiy balandlikning ~30 % i. Bu «tarvuz» qatori balandligining yarmiga teng.
- Ilova belgisi: plitkaning o'zi bo'sh joy vazifasini bajaradi. Bo'lak ustiga hech narsa qo'yilmaydi.

## Bir rangli logo

`-mono` fayllar `currentColor` bilan bo'yaladi. Rang faqat SVG sahifaga inline qo'yilganda yoki CSS mask orqali ishlatilganda o'zgaradi. `<img>` ichida logo qora chiqadi. CSS mask misoli:

```css
.logo-mono {
  height: 28px;
  aspect-ratio: 605.1 / 75.8;
  background: currentColor;
  -webkit-mask: url(/brand/tarvuz-market-logo-mono.svg) center / contain no-repeat;
  mask: url(/brand/tarvuz-market-logo-mono.svg) center / contain no-repeat;
}
```

## Qilinmaydi

- Ranglar almashtirilmaydi. Rangli logo rasm yoki qizil fon ustiga qo'yilmaydi, u yerda bir rangli logo ishlatiladi.
- «market» boshqa shriftda yozilmaydi. Harflar oralig'i, so'zlar orasidagi bo'shliq va o'lchamlar nisbati o'zgartirilmaydi.
- Logo cho'zilmaydi, qiyshaytirilmaydi, aylantirilmaydi. Soya, kontur yoki gradient qo'shilmaydi.
- Ikki qatorli logo sayt header'ida ishlatilmaydi.

## Texnik tafsilotlar

- «market» o'lchami «tarvuz»ning 69 % i. «market»dagi k va t harflarining tepasi «tarvuz»ning x-balandligiga teng. Harflar oralig'i +0.015 em, «tarvuz» va «market» orasidagi bo'shliq 0.18 em.
- Ikki qatorli logoda MARKET bosh harflari «tarvuz» o'lchamining 50 % i. So'z t harfining chap chetidan z harfining o'ng chetigacha cho'zilgan. «tarvuz» bazaviy chizig'idan MARKET'gacha 16/112.5 em.
- Bo'lak qatlamlari bir-birini faqat yoy bo'ylab qoplaydi, shuning uchun bo'lak qirralarida yashil hoshiya chiqmaydi.
- 16 px faviconda po'st kamida 2 px qalinlikda, shuning uchun plitka bilan qo'shilib ketmaydi.
