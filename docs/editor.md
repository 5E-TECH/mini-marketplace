# Muharrir (TZ 6.1) — hujjat sxemasi va qoidalari

Mahsulot tavsifi, «To'lov va yetkazish» matni, statik sahifalar va shablonlar bitta muharrirda (TipTap) yoziladi va bazada **TipTap JSON** ko'rinishida (`jsonb`) saqlanadi. Bu fayl — server (BE-13), admin panel (ADM-06) va sayt (FE-12) uchun umumiy shartnoma: shu yerda yo'q tugun, belgi yoki atribut serverda olib tashlanadi.

Kod: `apps/api/src/editor/` (`sanitize-doc.ts` — qoidalar, `html-to-doc.ts` — HTML import, `editor.schema.ts` — ro'yxat va chegaralar).

## Qachon tozalanadi

| Qayerda | Nima bo'ladi |
| --- | --- |
| Saqlash: mahsulot (`descriptionUz/Ru`, `deliveryTermsUz/Ru`), sahifa (`contentUz/Ru`), `PATCH /admin/settings/deliveryTerms`, shablon | Hujjat yoki HTML tozalanadi, keyin saqlanadi. Ko'rinadigan narsa qolmasa — `null` |
| Avtosaqlash (`PUT /admin/products/:id/draft`, `PUT /admin/pages/:id/draft`) | Forma ichidagi shu maydonlar ham tozalanadi, qolgani o'zgarmaydi |
| Saytga berish (`/catalog/products/:slug`, `/catalog/order-page/:slug`, `/site/pages/:slug`) | Bazadagi matn **yana** tozalanadi (eski yoki qo'lda yozilgan yozuv ham), umumiy blok oddiy matnga aylanadi, rasm manzili joriy `MEDIA_PUBLIC_URL` ga o'giriladi, rasmga fayl ma'lumoti qo'shiladi (pastda «Saytda rasm») |
| `POST /admin/editor/clean` | Saqlamaydi: toza hujjat + nima olib tashlangani (admin ogohlantirishi uchun) |

Maydonga **HTML matn** ham yuborish mumkin (Word, Google Docs, Telegram nusxasi, eski tizim). U brauzer kabi tuzatib o'qiladi (parse5), keyin shu qoidalar bilan tozalanadi.

Sayt matnni **hech qachon xom HTML sifatida chiqarmaydi** — faqat quyidagi tugunlarni o'z komponentlari bilan chizadi.

## Tugunlar

Blok tugunlari:

| Tugun | Atributlar | Ichida |
| --- | --- | --- |
| `paragraph` | `textAlign`: `left` `center` `right` `justify` `null` | matn |
| `heading` | `level`: 2–4 (H1 → H2, H5/H6 → H4), `textAlign` | matn |
| `bulletList` | — | `listItem`+ |
| `orderedList` | `start` (son), `type`: `1` `a` `A` `i` `I` `null` | `listItem`+ |
| `listItem` | — | `paragraph`, keyin istalgan blok |
| `blockquote` | — | bloklar |
| `horizontalRule` | — | — |
| `callout` (eslatma) | `variant`: `info` `success` `warning` `danger` | bloklar |
| `details` (savol-javob) | `open`: boolean | `detailsSummary` (faqat matn) + `detailsContent` (bloklar) |
| `table` | — | `tableRow`+ |
| `tableRow` | — | `tableHeader` / `tableCell` |
| `tableHeader`, `tableCell` | `colspan` 1–50, `rowspan` 1–200, `colwidth`: px[] yoki `null` | bloklar |
| `image` | `src` (majburiy), `alt`, `title`, `caption`, `width`, `height`, `align`: `left` `center` `right`, `mediaId` | — |
| `gallery` | — | `image` × 2–4 |
| `youtube` | `src`, `start` (soniya), `width`, `height` | — |
| `instagram` | `src` | — |
| `video` (o'z fayli) | `src`, `poster` | — |
| `button` | `kind`: `telegram` `phone` `whatsapp` `link`, `text`, `href`, `align` | — |
| `sharedBlock` (umumiy blok) | `templateId` | bloklar (shablon matni) |

Matn ichidagi tugunlar: `text`, `hardBreak`.

Belgilar (marks): `bold`, `italic`, `underline`, `strike`, `link` (`href`, `target`: `_blank`/`null`, `rel`, `class`: `null`), `textStyle` (`color`), `highlight` (`color` yoki yo'q).

## Manbalar va havolalar

- **Rasm (`image.src`, `video.poster`):** faqat o'z xotiramizdagi fayl — `POST /admin/media` qaytargan `url` (`…/media/YYYY/MM/<uuid>/original.jpg` yoki variant). Boshqa saytdagi rasm, `data:` — olib tashlanadi: muharrir avval rasmni yuklashi kerak.
- **Saytda rasm:** saytga berishda fayl bazada bo'lsa (`src` — asl fayl manzili) rasmga qo'shiladi: `naturalWidth`, `naturalHeight` (asl fayl o'lchami) va `sources` — mahsulot rasmlaridagidek AVIF, keyin WebP `srcset` (`[{ "type": "image/avif", "srcset": "…/w400.avif 400w, …/w800.avif 800w" }, …]`; siqish tugaguncha `[]`). Sayt `<picture>` + `sizes` bilan ekranga yetadigan variantni, `width/height` bilan joyni oldindan ajratadi; asl fayl — zaxira. Variant faqat fayl enigacha yasaladi, shuning uchun 1600 px dan tor faylda (infografika, o'lchamlar jadvali) sayt asl faylni ham `srcset` ga eng katta nomzod qilib qo'shadi — rasm 400w dan cho'zilib xira bo'lmaydi. Bu atributlar bazaga saqlanmaydi (saqlashda olib tashlanadi). Bazada yo'q fayl yoki variant manzili — o'zgarishsiz.
- **Video fayl (`video.src`):** o'z xotiramizdagi MP4 yoki WebM.
- **YouTube:** `watch`, `youtu.be`, `shorts`, `embed`, `youtube-nocookie` → `https://www.youtube.com/watch?v=<ID>` (`t=` → `start`). Sayt embed manzilini ID'dan o'zi yasaydi.
- **Instagram:** `/reel/`, `/reels/`, `/tv/` → `https://www.instagram.com/reel/<KOD>/`; videoli post `/p/<KOD>/`.
- Boshqa iframe va video saytlari (Vimeo va h.k.) — olib tashlanadi.
- **Havola (`link.href`):** `https://`, `http://`, sayt ichidagi `/yo'l`, `tel:`, `mailto:`. `javascript:`, `data:`, `vbscript:`, `//boshqa.uz`, `/\boshqa.uz` — belgi olib tashlanadi, matn qoladi.
- **Tugma (`button.href`):** Telegram → `https://t.me/<username>` (`@username` ham bo'ladi), telefon → `tel:+998…`, WhatsApp → `https://wa.me/998…`, havola → `https://…` yoki `/…`. Noto'g'ri bo'lsa — tugma olib tashlanadi. Matni bo'sh bo'lsa — standart («Telegramda yozish», «Qoʻngʻiroq qilish», «WhatsApp», «Batafsil»).
- **Rang:** `#rgb`, `#rrggbb`, `rgb()` → `#rrggbb`. Nomlar, `transparent`, `url(…)`, `var(…)` — olib tashlanadi.

## Tuzatish (buzilgan tuzilma)

- Hujjat darajasidagi matn — paragrafga o'raladi; paragraf ichidagi rasm/video — yoniga chiqadi.
- Noma'lum tugun (`codeBlock`, `div`…) — o'zi olib tashlanadi, matni qoladi. Xavfli tugun (`script`, `style`, `iframe`, `object`, `svg`, `form`…) — ichidagi matn bilan birga.
- Ro'yxat ichida band bo'lmagan element — bandga o'raladi; `<ul>` ichidagi `<ul>` — oldingi bandga.
- Jadval: qisqa qatorlar bo'sh katak bilan to'ldiriladi (birlashgan kataklar hisobga olinadi), jadvaldan chiqib ketgan `rowspan` qisqartiriladi, bo'sh katakka bo'sh paragraf.
- Galereya: 1 rasm — oddiy rasm; 4 tadan ko'p — 4 tadan bo'linadi; bo'sh — olib tashlanadi.
- Savol-javob: sarlavhasi yo'q bo'lsa — bo'sh sarlavha; ortiqcha qism — javobga.
- Word/Google Docs: shrift, o'lcham, `mso-*`, `class`, `lang`, `<o:p>`, shartli izohlar, ro'yxat belgilari («·»), qora rang va shaffof fon — olib tashlanadi. Google Docs'ning `<b style="font-weight:normal">` o'rami qalin emas; `font-weight:700`, `font-style:italic`, `text-decoration` — belgilarga aylanadi.

To'g'ri hujjat **o'zgarmaydi** (saqlab qayta ochilganda bir xil). Tozalash ikki marta qo'llansa ham natija bir xil.

## Chegaralar

| Chegara | Qiymat | Oshsa |
| --- | --- | --- |
| Ichma-ich joylashuv | 40 qavat | 400 `VALIDATION_ERROR`, maydon nomi bilan |
| Elementlar soni (bitta maydon) | 50 000 | 400 |
| HTML uzunligi | 1 000 000 belgi | 400 |
| So'rov hajmi | 2 MB | 413 |

50 rasm va ~100 000 belgilik matn (≈240 KB JSON) saqlash ~40 ms, saytda o'qish ~10 ms (lokal o'lchov).

## Olib tashlash sabablari (`removed[].code`)

`SCRIPT` (skript, `on*` atributlari), `UNKNOWN_NODE`, `EMBED` (ruxsatsiz video/iframe), `EXTERNAL_IMAGE`, `EXTERNAL_VIDEO`, `UNSAFE_LINK`, `BUTTON`, `FORMAT` (ortiqcha uslub), `STRUCTURE` (tuzilma tuzatildi). Har birida `message` (o'zbekcha) va `count`.

## Shablonlar va umumiy bloklar

`/admin/editor/templates` (Administrator va Menejer):

- **Oddiy shablon** (`isShared: false`) — muharrir uning matnini nusxa sifatida qo'yadi; keyin bog'liq emas.
- **Umumiy blok** (`isShared: true`) — mahsulot matniga `{ "type": "sharedBlock", "attrs": { "templateId": 3 }, "content": [...] }` bo'lib qo'yiladi (faqat yuqori qavatda; mahsulot tavsifi va to'lov matnida).
  - Shablon o'zgarsa — u turgan hamma mahsulot shu so'rovning o'zida (bitta tranzaksiyada) yangilanadi; javobda `updatedProducts`. Mahsulot versiyasi oshmaydi.
  - Mahsulot saqlanganda blok ichi har doim shablonning **joriy** matni bilan to'ldiriladi — admin panel eski nusxani yuborsa ham. O'chirilgan yoki umumiy bo'lmagan shablonga havola — oddiy matnga aylanadi.
  - Ruscha matn (`descriptionRu`) ichida shablonning ruscha matni; u bo'lmasa — o'zbekchasi.
  - Turini (`isShared`) keyin o'zgartirib bo'lmaydi.
- **O'chirish:** umumiy blok mahsulotlarda turgan bo'lsa — 409 `TEMPLATE_IN_USE` (`details.usageCount`, `details.products`). Admin tasdiqlagach `?confirm=true`: `content=keep` (standart) — mahsulotlarda matn oddiy matn bo'lib qoladi; `content=remove` — mahsulotlardan ham olib tashlanadi.
- Shablondagi rasm o'zgartirilsa yoki shablon o'chirilsa — boshqa joyda ishlatilmayotgan fayllar xotiradan o'chadi.

## «To'lov va yetkazish» matni

- Umumiy matn — `PATCH /admin/settings/deliveryTerms` (`uz`, `ru`; `null` — o'chirish).
- Mahsulotda alohida matn — `deliveryTermsUz/Ru`. Saytda `deliveryTerms: { source: "product" | "default", content }`: mahsulotniki bo'lsa — u, bo'lmasa (yoki bo'sh bo'lsa) — umumiy matn.

## Avtosaqlash va qoralama

`PUT /admin/products/:id/draft`, `PUT /admin/pages/:id/draft` — formaning holati `draft` ga yoziladi; nashr qilingan matn, versiya va sayt o'zgarmaydi. «Saqlash» (`PATCH`) dan keyin saytda yangi matn, qoralama tozalanadi.
