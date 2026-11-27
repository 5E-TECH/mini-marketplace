# Kichik marketplace — Texnik topshiriq (TZ), muddat va narx

Nov 15, 2026 · @Shodiyor

Tavsiya: **«Standart» paket — taxminan $5,400 va 10 hafta.** Bunga dizayn, foydalanuvchi sayti, kengaytirilgan matn muharriri bilan admin panel, chegirmalar, Meta/Instagram reklamaga tayyorlik, server va 1 oy kafolat kiradi. Arzonroq «Start» varianti — taxminan $2,700 va 6 hafta. Narxlar O'zbekiston bozoridagi o'rta darajali jamoa stavkalari bo'yicha taxminiy; so'mdagi ekvivalenti to'lov kunidagi Markaziy bank kursi bo'yicha.

## 1. Maqsad va doira

Loyiha — bitta sotuvchining (Buyurtmachining) o'z tovarlarini sotadigan kichik onlayn do'koni va uni boshqaradigan admin panel. Asosiy trafik Instagram va Facebook reklamasidan keladi, shuning uchun har bir mahsulot sahifasi reklama uchun to'g'ridan-to'g'ri havola bo'lib xizmat qiladi.

**Sotuvchi faqat bitta — Buyurtmachining o'zi.** Mahsulotlarni faqat u admin panel orqali qo'yadi va sotadi. Boshqa sotuvchilar ro'yxatdan o'tishi, do'kon ochishi, sotuvchi kabineti va komissiya hisobi tizimda yo'q.

**Saytda to'lov qabul qilinmaydi.** Sayt Click, Payme yoki boshqa to'lov tizimlariga ulanmaydi. To'lov va yetkazish shartlarini sotuvchi mahsulot qo'shayotganda kengaytirilgan matn muharririda o'zi istagancha yozadi (6.1-bo'lim), hisob-kitobni esa mijoz bilan to'g'ridan-to'g'ri qiladi.

**Tizim nima qila olishi kerak:**

- Mijoz mahsulotlar ro'yxatini ko'radi, kategoriya va narx bo'yicha saralaydi, qidiradi.
- Har bir mahsulotning alohida detail sahifasi bor: rasmlar, to'liq tavsif, xususiyatlar, narx va chegirma.
- Mijoz ro'yxatdan o'tmasdan buyurtma beradi (ism + telefon); buyurtma admin panelga va Telegram guruhga tushadi.
- Admin panel orqali mahsulot qo'shiladi, tahrirlanadi, yashiriladi va ularga muddatli chegirmalar e'lon qilinadi.
- Detail sahifa yoki bitta mahsulotning buyurtma sahifasi havolasi Meta Ads Manager'ga qo'yilganda to'g'ri ko'rinadi (rasm, nom, narx) va reklama natijalari (ko'rish, savat, buyurtma) Meta'da hisoblanadi.
- Dizayn (UI/UX) to'liq Ijrochi tomonidan ishlab chiqiladi.

**Hisob-kitob uchun taxminlar** (o'zgarsa, narx qayta ko'riladi):

- 5,000 tagacha mahsulot, 2 darajali kategoriyalar.
- Ikki til: o'zbekcha (lotin) va ruscha.
- Mahsulot variantlari (rang/o'lcham, alohida qoldiq bilan) — qo'shimcha xizmat.
- Logotip Buyurtmachida bor; mahsulot rasmlari va matnlarini Buyurtmachi taqdim etadi.

## 2. Tizim arxitekturasi

Sayt va admin panel bitta Backend API orqali ishlaydi; Meta bilan aloqa ikki yo'nalishda boradi — reklama mijozni olib keladi, sayt va server natijani qaytaradi.

&#91;embedded content: Tizim arxitekturasi · 6 qism va Meta bilan aloqa\]

Mijoz harakatlari Meta'ga ikki yo'l bilan yetadi: brauzerdan (Pixel) va serverdan (Conversions API), shuning uchun hodisalar yo'qolmaydi. Admin panel reklama havolasini tayyorlaydi, uni Ads Manager'ga qo'lda qo'yasiz.

## 3. Foydalanuvchi sayti

Sayt mobil qurilma uchun birinchi navbatda loyihalanadi, chunki Instagram trafigining asosiy qismi telefondan keladi. Barcha sahifalar o'zbek va rus tillarida.

| Sahifa / blok | Funksiyalar |
| --- | --- |
| Header va footer | Logotip, qidiruv, kategoriyalar menyusi, til almashtirish, savat soni; footerda kontaktlar va ijtimoiy tarmoqlar; Telegram / qo'ng'iroq suzuvchi tugmasi |
| Bosh sahifa | Banner slayder, «Aksiyalar» bloki, kategoriyalar, «Yangi» va «Xit» mahsulotlar |
| Katalog / kategoriya | Mahsulot kartochkalari (rasm, nom, narx, eski narx, «-20%» belgisi); filtrlar: narx oralig'i, kategoriya, mavjudlik, faqat chegirmadagilar; saralash: arzon, qimmat, yangi, ommabop; «Yana yuklash» |
| Qidiruv | Nom va artikul bo'yicha, yozish paytida takliflar |
| Aksiyalar sahifasi | Hozir faol barcha chegirmali mahsulotlar |
| Mahsulot detail sahifasi | 4-bo'limda batafsil |
| Savat | Ro'yxatdan o'tmasdan; miqdorni o'zgartirish, o'chirish, jami summa |
| Buyurtma berish | Ism, telefon (+998 niqobi), manzil, yetkazish usuli (olib ketish / kuryer), izoh |
| Buyurtma qabul qilindi | Buyurtma raqami va keyingi qadamlar |
| Buyurtma sahifasi (reklama uchun) | Bitta mahsulot va buyurtma formasi bitta sahifada; o'z havolasi bor, unga to'g'ridan-to'g'ri target yoqiladi (4.1-bo'lim) |
| Statik sahifalar | Biz haqimizda, Yetkazib berish va to'lov, Aloqa (xarita bilan), Ommaviy oferta, Maxfiylik siyosati, 404 |

Buyurtma yuborilganda mijozga ekranda tasdiq chiqadi, Buyurtmachining Telegram guruhiga esa darhol xabar keladi.

## 4. Mahsulot detail sahifasi

Detail sahifa — reklamadan kelgan mijoz birinchi ko'radigan sahifa, shuning uchun u tez ochilishi va xarid qarorini qabul qilish uchun barcha ma'lumotni berishi kerak.

**Manzil (URL):** har bir mahsulotga doimiy, tushunarli havola — `/uz/product/<slug>` va `/ru/product/<slug>`. Mahsulot nomi o'zgarsa ham eski havola ishlaydi (avtomatik yo'naltirish), shunda ishlayotgan reklamalar buzilmaydi.

**Sahifa tarkibi:**

- Rasm galereyasi: 10 tagacha rasm, kattalashtirish, mobilda surish (swipe); ixtiyoriy video (YouTube havolasi yoki fayl).
- Nom, artikul, brend, «non ushoqlari» (Bosh sahifa › Kategoriya › Mahsulot).
- Narx; chegirma bo'lsa — eski narx ustidan chizilgan, chegirma foizi va aksiya tugashigacha taymer.
- Mavjudlik: Bor / Kam qoldi / Buyurtma asosida / Tugagan.
- Qisqa tavsif va to'liq tavsif — admin kengaytirilgan matn muharririda yozgan kontent: matn, rasm, video, jadval, tugmalar (6.1-bo'lim).
- Xususiyatlar jadvali (masalan: Material — Paxta, O'lcham — 42).
- To'lov va yetkazish shartlari — sotuvchi o'zi yozadi: barcha mahsulotlar uchun umumiy matn yoki shu mahsulotga alohida matn.
- Tugmalar: «Savatga qo'shish», «Bir klikda buyurtma» (ism + telefon), «Telegramda yozish», «Qo'ng'iroq qilish».
- «Ulashish»: havolani nusxalash, Telegram, WhatsApp.
- O'xshash mahsulotlar (shu kategoriyadan).

**Texnik talablar:**

- Sahifa serverda tayyorlanadi (SSR), shunda Meta, Telegram va Google botlari rasm, nom va narxni to'g'ri o'qiydi.
- Har bir sahifada o'z SEO sarlavhasi, tavsifi, kanonik havolasi va schema.org Product ma'lumoti.
- Mobil 4G'da asosiy kontent 2.5 soniyadan tez ochiladi.
- Instagram, Facebook va Telegram ichki brauzerlarida alohida sinovdan o'tkaziladi.

### 4.1. Buyurtma sahifasi (reklama uchun)

Har bir mahsulotning alohida buyurtma sahifasi bor: bitta mahsulot va buyurtma formasi bitta sahifada. Admin uning havolasini oladi, Meta Ads Manager'ga qo'yadi va target yoqadi; mijoz reklamani bosib, boshqa sahifaga o'tmasdan buyurtma beradi.

- **Havola:** `/uz/order/<slug>` va `/ru/order/<slug>`. Mahsulot nomi o'zgarsa, eski havola UTM belgilari bilan birga yangisiga yo'naltiriladi.
- **Tarkibi:** rasmlar, nom, narx va chegirma taymeri, mavjudlik, tavsif, to'lov va yetkazish shartlari, savol-javob. Do'kon menyusi, qidiruv va savat yo'q; «Buyurtma berish» tugmasi telefonda doim ko'rinib turadi.
- **Forma:** ism va telefon (majburiy), miqdor, manzil (ixtiyoriy). Saytda to'lov olinmaydi.
- **Rahmat sahifasi:** alohida manzilda — `/uz/order/<slug>/success`, buyurtma raqami va keyingi qadamlar bilan. Sahifa yangilansa, Purchase qayta yuborilmaydi.
- **Meta hodisalari:** sahifa ochilganda ViewContent, forma to'ldirila boshlaganda InitiateCheckout, buyurtma yuborilganda Purchase (Pixel va Conversions API, bitta event\_id).
- **Buyurtma:** admin panelga va Telegram guruhga «Buyurtma sahifasi» belgisi, UTM va fbclid bilan tushadi.
- **Mahsulot tugasa yoki sotuvdan olinsa:** sahifa 404 bermaydi — «Tugadi» holati, Telegram tugmasi va boshqa mahsulotlar chiqadi.
- **Havola ko'rinishi va SEO:** OG-teglar shu sahifaning o'z manzili bilan beriladi, qidiruv tizimlari uchun kanonik havola — mahsulot sahifasi. Pastda aloqa, ommaviy oferta va maxfiylik siyosati havolalari bor.

## 5. Chegirmalar va aksiyalar moduli

Admin istalgan mahsulotga, kategoriyaga yoki butun do'konga muddatli chegirma e'lon qiladi; chegirma belgilangan vaqtda o'zi yoqiladi va o'zi o'chadi.

| Parametr | Talab |
| --- | --- |
| Chegirma turi | Foiz (masalan, 20%), qat'iy summa (masalan, 50,000 so'm) yoki yangi narx |
| Qamrov | Tanlangan mahsulotlar, bir yoki bir nechta kategoriya, barcha mahsulotlar |
| Muddat | Boshlanish va tugash sanasi/vaqti (Toshkent vaqti); avtomatik yoqilish va o'chish |
| Holatlar | Rejalashtirilgan, Faol, Tugagan, O'chirilgan |
| Bir nechta aksiya to'qnashsa | Eng katta chegirma qo'llanadi, chegirmalar qo'shilmaydi |
| Saytda ko'rinishi | Kartochkada «-20%» belgisi, eski narx chizilgan, bosh sahifada «Aksiyalar» bloki, detail sahifada taymer |
| Himoya | Chegirmali narx tannarxdan past bo'lsa, admin ogohlantiriladi (tannarx faqat adminda ko'rinadi) |
| Meta bilan bog'liqlik | Chegirmali narx OG-teglarga va Meta katalogiga (sale\_price) avtomatik o'tadi |

Promokodlar (mijoz kiritadigan kod) bu modulga kirmaydi — ular 12-bo'limda qo'shimcha xizmat sifatida berilgan.

## 6. Admin panel

Admin panel alohida manzilda ishlaydi (masalan, `admin.domen.uz`), interfeysi o'zbek tilida va telefondan ham ishlatsa bo'ladi.

| Bo'lim | Imkoniyatlar |
| --- | --- |
| Kirish va rollar | Login + parol, parolni tiklash; ikki rol: Administrator (hamma narsa) va Menejer (mahsulot, aksiya, buyurtma); harakatlar jurnali (kim nimani o'zgartirdi) |
| Dashboard | Bugungi va haftalik buyurtmalar, tushum, eng ko'p ko'rilgan mahsulotlar, reklama manbasi (UTM) bo'yicha buyurtmalar |
| Mahsulotlar | Ro'yxat, qidiruv, filtr; qo'shish/tahrirlash (tavsif kengaytirilgan muharrirda — 6.1, uz/ru maydonlar, narx, tannarx, artikul, qoldiq, xususiyatlar, SEO); rasmlarni sudrab yuklash, tartiblash, avtomatik siqish; qoralama / nashr / yashirish; nusxa olish; ommaviy amallar; Excel'ga eksport |
| Kategoriyalar | 2 darajali daraxt, rasm yoki ikonka, tartib |
| Chegirmalar | Aksiya yaratish, mahsulot yoki kategoriya tanlash, muddat, holatlar, saytda oldindan ko'rish |
| Buyurtmalar | Ro'yxat va filtr; holatlar: Yangi → Tasdiqlandi → Yuborildi → Yetkazildi / Bekor qilindi; mijoz ma'lumoti, izoh, reklama manbasi; Excel'ga eksport |
| Bannerlar va bosh sahifa | Slayder bannerlari (uz/ru, havola, muddat), bloklar tartibi |
| Statik sahifalar | Biz haqimizda, Yetkazib berish, Aloqa va boshqa sahifalar matni |
| Reklama havolasi | Mahsulotni va mijoz tushadigan sahifani (buyurtma yoki mahsulot sahifasi) tanlab, UTM belgilari bilan tayyor havola va QR-kod yaratish, bir bosishda nusxalash, reklamaga tayyorlik tekshiruvi (7-bo'lim) |
| Sozlamalar | Kontaktlar, ijtimoiy tarmoqlar, yetkazish narxi, Meta Pixel ID va Conversions API tokeni, Telegram bot va guruh |

### 6.1. Kengaytirilgan matn muharriri

Mahsulot tavsifi Word yoki Notion kabi blokli muharrirda yoziladi: admin tavsif, to'lov va yetkazish shartlari, kafolat, o'lchamlar jadvali va boshqa istalgan ma'lumotni dasturchisiz o'zi joylaydi. Saytda kontent admin ko'rganidek chiqadi va telefonga moslashadi. Muharrir TipTap (ProseMirror) asosida quriladi.

| Guruh | Imkoniyatlar |
| --- | --- |
| Matn formati | Sarlavhalar (H2–H4), qalin, kursiv, tagiga va ustidan chizilgan, matn va fon rangi, tekislash (chap / markaz / o'ng), havolalar |
| Ro'yxat va bloklar | Belgili va raqamli ro'yxat, iqtibos, ajratuvchi chiziq, rangli eslatma bloki (masalan: «Oldindan to'lov — 50%»), ochiladigan savol-javob bloki |
| Jadvallar | Qator va ustun qo'shish/o'chirish, sarlavha qatori, kataklarni birlashtirish; mobilda gorizontal suriladi (o'lchamlar jadvali uchun) |
| Rasm va video | Sudrab tashlab yoki nusxalab rasm qo'yish, o'lcham va joylashuv, rasm izohi va alt-matn, 2–4 rasmli galereya; YouTube, Instagram Reels havolasi yoki video fayl; rasmlar avtomatik siqiladi |
| Tugmalar | Matn ichida «Telegramda yozish», «Qo'ng'iroq qilish», «WhatsApp» yoki istalgan havolali tugma |
| To'lov va yetkazish shartlari | Sozlamalarda bitta umumiy matn yoziladi va barcha mahsulotlarda chiqadi; kerakli mahsulotda o'z matni bilan almashtiriladi |
| Shablonlar | Tez-tez ishlatiladigan bloklarni saqlab, bir bosishda qo'yish; umumiy blok o'zgarsa, u qo'yilgan barcha mahsulotlarda yangilanadi |
| Qulayliklar | Avtosaqlash va qoralama, bekor qilish/qaytarish, «/» buyrug'i bilan blok qo'shish, Word, Google Docs va Telegram'dan nusxalanganda ortiqcha formatni tozalash, belgilar soni, desktop va mobil ko'rinishda oldindan ko'rish |
| Tillar | O'zbekcha va ruscha matn alohida tablarda; bir tildagi matnni nusxalab, ikkinchisini boshlash |
| Xavfsizlik | Saqlangan HTML serverda tozalanadi (XSS himoyasi): faqat ruxsat etilgan teglar va video manbalari o'tadi |

Shu muharrir statik sahifalar (Biz haqimizda, Yetkazib berish va to'lov, Aloqa) uchun ham ishlatiladi.

## 7. Meta / Instagram reklamaga tayyorlik

Istalgan mahsulot havolasini Meta Ads Manager'ga qo'yib, Instagram yoki Facebook'da reklama yoqish mumkin bo'ladi. Reklama natijalari (ko'rish, savat, buyurtma) Meta'da hisoblanadi, shuning uchun algoritm reklamani aynan xarid qiladiganlarga ko'rsatishni o'rganadi.

### 7.1. Havola ko'rinishi (Open Graph)

Har bir detail sahifada serverdan quyidagi teglar beriladi: `og:title`, `og:description`, `og:image` (1200×630, mahsulotning asosiy rasmidan avtomatik), `og:url`, `og:type=product`, `product:price:amount`, `product:price:currency=UZS`, `product:availability`, `product:retailer_item_id`. Havola Telegram, Instagram Direct yoki Facebook'da ulashilganda rasm, nom va narx bilan chiqadi.

### 7.2. Meta Pixel va Conversions API

Hodisalar ham brauzerdan (Pixel), ham serverdan (Conversions API) yuboriladi. Server orqali yuborish iOS cheklovlari va reklama bloklovchilarda yo'qolgan hodisalarni qoplaydi; ikkalasi bitta `event_id` bilan dublikatsiz birlashtiriladi.

| Hodisa | Qachon yuboriladi | Asosiy parametrlar |
| --- | --- | --- |
| PageView | Har bir sahifa ochilganda | — |
| ViewContent | Detail sahifa ochilganda | content\_ids, content\_type=product, value, currency=UZS |
| AddToCart | Savatga qo'shilganda | content\_ids, value, currency |
| InitiateCheckout | Buyurtma formasi ochilganda; buyurtma sahifasida — forma to'ldirila boshlaganda | value, num\_items |
| Purchase | Buyurtma yuborilganda | value, currency, order\_id, event\_id |
| Contact | Telegram yoki qo'ng'iroq tugmasi bosilganda | — |

### 7.3. Meta katalog (mahsulot feed)

Sayt `/feeds/meta.xml` manzilida barcha faol mahsulotlar ro'yxatini avtomatik beradi: id, nom, tavsif, narx, chegirmali narx va muddati, mavjudlik, havola, rasmlar, brend. Commerce Manager uni har soatda yangilaydi. Bu katalog asosidagi dinamik reklamalar (Advantage+ catalog ads) uchun kerak: Meta mahsulotni o'zi tanlab, uni ko'rgan odamga qayta ko'rsatadi. Instagram Shopping (postda mahsulot belgilash) mamlakat bo'yicha cheklangan bo'lishi mumkin, shuning uchun u kafolatlanmaydi.

### 7.4. UTM va reklama havolasi generatori

Admin panelda mahsulotni tanlab, manba (instagram/facebook), kampaniya va e'lon nomi bilan tayyor havola olinadi:

`https://domen.uz/uz/product/qora-krossovka?utm_source=instagram&utm_medium=paid_social&utm_campaign=kuzgi_aksiya&utm_content={{ad.name}}`

Buyurtma sahifasi tanlanganda havola shunday bo'ladi:

`https://domen.uz/uz/order/qora-krossovka?utm_source=instagram&utm_medium=paid_social&utm_campaign=kuzgi_aksiya&utm_content={{ad.name}}`

Sayt UTM belgilari va `fbclid`ni saqlab, buyurtmaga biriktiradi. Natijada dashboardda qaysi kampaniya qancha buyurtma va tushum keltirgani ko'rinadi.

### 7.5. Meta Business sozlamalari (Ijrochi bajaradi)

- Domenni Meta Business Manager'da tasdiqlash (DNS yoki meta-teg orqali).
- Pixel va Conversions API'ni ulash, Events Manager'da test hodisalari bilan tekshirish.
- Katalogni Commerce Manager'ga ulash va Pixel bilan bog'lash.
- Har bir sahifa turini Meta Sharing Debugger'da tekshirish.

Reklama kampaniyasini yaratish, auditoriya tanlash va reklama byudjeti bu loyihaga kirmaydi; kerak bo'lsa, birinchi kampaniyani sozlash qo'shimcha xizmat sifatida beriladi (12-bo'lim).

## 8. Dizayn (UI/UX)

Dizayn Figma'da to'liq Ijrochi tomonidan ishlab chiqiladi: sayt uchun noyob dizayn, admin panel uchun esa tayyor komponentlar kutubxonasi (Ant Design) asosida toza interfeys.

**Jarayon:**

1. Brif: Buyurtmachi brendi, raqobatchilar, yoqqan saytlar namunasi.
2. Moodboard va 2 ta uslub varianti (bosh sahifa misolida) — Buyurtmachi bittasini tanlaydi.
3. Wireframe (sahifalar sxemasi) → yakuniy maketlar → UI-kit (ranglar, shriftlar, tugmalar, kartochkalar).
4. Bosiladigan prototip (telefon uchun) va dasturchilarga topshirish.

**Topshiriladigan maketlar:**

- Sayt: taxminan 12 ekran, har biri desktop (1440 px) va mobil (375 px) uchun — bosh sahifa, katalog, qidiruv natijalari, aksiyalar, detail sahifa, savat, buyurtma, muvaffaqiyat, reklama uchun buyurtma sahifasi, statik sahifa shabloni, 404, menyu va filtr oynalari.
- Admin panel: taxminan 10 ekran — kirish, dashboard, mahsulotlar ro'yxati va formasi, kategoriyalar, aksiyalar, buyurtmalar, bannerlar, reklama havolasi, sozlamalar.
- Har bir bosqichda 2 tadan tuzatish raundi narxga kiradi.

Logotip, brendbuk va reklama kreativlari (Instagram post/stories dizayni) bu bo'limga kirmaydi; kerak bo'lsa — 12-bo'limdagi qo'shimcha xizmatlar.

## 9. Texnik va nofunksional talablar

| Qism | Texnologiya | Nega |
| --- | --- | --- |
| Foydalanuvchi sayti | Next.js (React, TypeScript), Tailwind CSS | Serverda tayyorlangan sahifalar (SSR) — Meta va Google uchun to'g'ri OG/SEO, tez ochilish |
| Admin panel | React + Vite (TypeScript), Ant Design, TipTap muharriri | Tayyor komponentlar hisobiga tez va arzon ishlab chiqish |
| Backend (API) | Node.js, NestJS (TypeScript), Prisma ORM, Swagger | Butun tizim bitta tilda: sayt, admin va server umumiy tiplar va muharrir sxemasidan foydalanadi |
| Ma'lumotlar bazasi | PostgreSQL | Barqaror, mahsulot va buyurtmalar uchun mos |
| Fon vazifalari va kesh | Redis + BullMQ | Rasmlarni siqish, aksiyalarni vaqtida yoqish, Conversions API hodisalari |
| Meta integratsiyasi | Meta'ning rasmiy Node.js SDK'si (facebook-nodejs-business-sdk) | Conversions API va katalog bilan ishonchli ishlash |
| Fayllar | S3-mos xotira (MinIO), sharp orqali WebP/AVIF | Rasmlar avtomatik siqiladi va o'lchamlarga bo'linadi |
| Infratuzilma | Docker, Nginx, GitHub Actions, Let's Encrypt SSL | Bir buyruq bilan yangilash, bepul SSL |
| Monitoring | Sentry, Uptime Kuma | Xatolar va sayt ishlamay qolishi haqida darhol xabar |

**Talablar:**

- **Tezlik:** mobil Lighthouse Performance ≥ 85; asosiy kontent (LCP) ≤ 2.5 s; rasmlar lazy-load.
- **Yuklama:** reklama cho'qqisida 300 ta bir vaqtdagi foydalanuvchida barqaror ishlash; 5,000 tagacha mahsulot.
- **Brauzerlar:** Chrome, Safari (iOS 15+), Firefox, Edge, Yandex Browser; Instagram, Facebook va Telegram ichki brauzerlari.
- **Xavfsizlik:** faqat HTTPS; parollar hash bilan (Argon2/bcrypt); so'rovlar sonini cheklash (rate limit); CSRF/XSS himoyasi; admin harakatlari jurnali.
- **Zaxira nusxa:** ma'lumotlar bazasi va rasmlar har kuni, 14 kun saqlanadi; tiklash sinovdan o'tkaziladi.
- **SEO:** sitemap.xml, robots.txt, kanonik havolalar, uz/ru uchun hreflang, schema.org Product.
- **Hosting:** «Shaxsga doir ma'lumotlar to'g'risida»gi Qonun talabiga ko'ra mijozlar ma'lumoti (ism, telefon, manzil) O'zbekistondagi serverda saqlanadi; buni yurist bilan tasdiqlash tavsiya etiladi.
- **Kod:** Git repozitoriy, README, `.env` namunasi, Docker orqali bir buyruq bilan ishga tushirish; kod to'liq Buyurtmachiga topshiriladi.

## 10. Ish rejasi va muddat

«Standart» paket 10 haftada ishga tushadi, undan keyin 4 hafta bepul kafolat davri boshlanadi. Backend dizayn bilan parallel boshlanadi, shuning uchun umumiy muddat qisqaradi.

&#91;embedded content: Ish rejasi · «Standart» paket, 10 hafta + 4 hafta kafolat\]

Har bir nazorat nuqtasi to'lov bosqichiga bog'langan (14-bo'lim). Muddat Buyurtmachi har bir tasdiq va materialni (rasmlar, matnlar, kirish ma'lumotlari) 2 ish kunida bergan holda saqlanadi; kechikish shu kunlarga muddatni suradi. «Start» paket 6 hafta, «Biznes» paket 12 hafta davom etadi.

## 11. Narx: ish hajmi bo'yicha hisob

«Standart» hajmi 432–576 soat ish va $4,668–$6,226 ni tashkil etadi; tavsiya etilgan qat'iy narx — **$5,400**. Kengaytirilgan matn muharriri bunga 26–38 soat (\~$290–420) qo'shdi. Stavkalar Toshkentdagi o'rta darajali (middle) mutaxassislar uchun bozor o'rtachasi sifatida olingan.

| Ish bloki | Mutaxassis | Soat | Stavka, $/soat | Narx, $ |
| --- | --- | --- | --- | --- |
| Tahlil, TZni yakunlash, wireframe | Biznes-tahlilchi / PM | 16–24 | 10 | 160–240 |
| UI/UX dizayn: sayt (\~12 ekran × desktop/mobil) va admin panel (\~10 ekran) | Dizayner | 64–84 | 10 | 640–840 |
| Backend (NestJS): arxitektura, mahsulot API, chegirmalar, buyurtmalar + Telegram, Conversions API, katalog feed, uz/ru, muharrir uchun rasm yuklash va HTML tozalash, Meta Business sozlash | Backend dasturchi | 104–142 | 12 | 1,248–1,704 |
| Foydalanuvchi sayti: sahifalar, filtrlar, detail (SSR + OG), muharrir bloklarini chiqarish, savat, Pixel, UTM, SEO | Frontend dasturchi | 90–114 | 11 | 990–1,254 |
| Admin panel: mahsulotlar, kategoriyalar, aksiyalar, buyurtmalar, dashboard, reklama havolasi, kengaytirilgan matn muharriri va shablonlar | Frontend dasturchi | 78–104 | 11 | 858–1,144 |
| Testlash: funksional, mobil, ichki brauzerlar, Meta hodisalari | QA muhandis | 30–40 | 8 | 240–320 |
| Server, CI/CD, SSL, zaxira nusxa, monitoring | DevOps | 16–22 | 12 | 192–264 |
| Loyiha boshqaruvi, o'qitish, kontent yuklashda yordam | PM | 34–46 | 10 | 340–460 |
| **Jami** |  | **432–576** |  | **4,668–6,226** |

Jamoa: PM (yarim stavka), dizayner, backend dasturchi, 1–2 frontend dasturchi, QA va DevOps (yarim stavka). Kichik studiya yoki frilanserlar jamoasida narx 20–30% past, yirik agentlikda 1.5–2 baravar yuqori bo'lishi mumkin.

## 12. Paketlar va qo'shimcha xizmatlar

Uchta paket bir xil asosda quriladi, shuning uchun «Start»dan boshlab, keyinroq «Standart» yoki «Biznes»gacha kengaytirish mumkin.

| Paket | Narx | Muddat | Nima kiradi |
| --- | --- | --- | --- |
| Start | \~$2,700 ($2,400–3,100) | 6 hafta | UI-kit asosida yengil dizayn (\~7 ekran), katalog, qidiruv, detail sahifa (SSR + OG), foiz/summa chegirmalari, buyurtma formasi + Telegram, oddiy admin panel va oddiy matn muharriri, Meta Pixel (faqat brauzer), bitta til, server |
| **Standart (tavsiya)** | **\~$5,400** ($4,700–6,200) | **10 hafta** | Ushbu TZdagi hamma narsa: noyob dizayn, uz/ru, filtrlar, aksiyalar moduli, reklama uchun buyurtma sahifasi, kengaytirilgan matn muharriri va shablonlar, Pixel + Conversions API, Meta katalog, UTM va reklama havolasi generatori, dashboard, bannerlar, 1 oy kafolat |
| Biznes | \~$7,600 | 12 hafta | Standart + mahsulot variantlari, foydalanuvchi kabineti, SMS xabarlar, promokodlar, logotip va mini brendbuk |

**Qo'shimcha xizmatlar** (istalgan paketga):

| Xizmat | Narx, $ | Qo'shimcha vaqt |
| --- | --- | --- |
| Mahsulot variantlari (rang/o'lcham, alohida narx va qoldiq) | 400–600 | +1 hafta |
| Foydalanuvchi kabineti (SMS-kod bilan kirish, buyurtmalar tarixi, sevimlilar) | 600–900 | +1.5 hafta |
| SMS xabarnomalar (Eskiz yoki boshqa provayder) | 150–250 | +2–3 kun |
| Promokodlar | 200–300 | +3 kun |
| Logotip va mini brendbuk | 300–700 | parallel |
| Uchinchi til (inglizcha yoki kirill) | 150–250 | +2 kun |
| Excel orqali mahsulotlarni ommaviy import qilish | 200–300 | +3 kun |
| AmoCRM yoki Bitrix24 integratsiyasi | 300–500 | +1 hafta |
| MoySklad yoki 1C bilan qoldiqlarni sinxronlash | 500–1,000 | +1–2 hafta |
| Telegram mini-app do'kon (shu API ustida) | 1,200–2,000 | +3–4 hafta |
| Meta reklama kabineti va birinchi kampaniyani sozlash (targetolog) | 150–300 | +2–3 kun, byudjet alohida |

## 13. Ishga tushgandan keyingi xarajatlar

Saytni ushlab turish oyiga taxminan $25–45 turadi; texnik qo'llab-quvvatlash va reklama byudjeti — alohida va ixtiyoriy.

| Xarajat | Taxminiy narx | Izoh |
| --- | --- | --- |
| VPS server (O'zbekistonda, 2–4 vCPU, 4–8 GB RAM) | $20–40 / oy | Sayt, admin, baza va rasmlar shu yerda |
| Zaxira nusxa uchun xotira | $3–5 / oy | Boshqa serverda saqlanadi |
| Domen (.uz) | $5–15 / yil | Registrator tarifiga bog'liq |
| SSL sertifikat | Bepul | Let's Encrypt, avtomatik yangilanadi |
| Meta Pixel, Conversions API, katalog, Telegram bot | Bepul | — |
| Texnik qo'llab-quvvatlash (ixtiyoriy) | $150–300 / oy | Oyiga 10–20 soat: yangilanishlar, kichik o'zgarishlar, monitoring |
| Reklama byudjeti | Buyurtmachi belgilaydi | To'g'ridan-to'g'ri Meta'ga to'lanadi |

## 14. To'lov tartibi, natijalar va qabul qilish

To'lov to'rt bosqichda, har biri aniq natijaga bog'langan («Standart», $5,400 misolida):

| Bosqich | Ulush | Summa | Qachon |
| --- | --- | --- | --- |
| Avans | 30% | $1,620 | Shartnoma va TZ imzolanganda |
| Dizayn | 30% | $1,620 | Maketlar tasdiqlanganda (3-hafta oxiri) |
| Test versiya | 30% | $1,620 | Test serverda (staging) qabul qilinganda (8-hafta oxiri) |
| Ishga tushirish | 10% | $540 | Sayt ishga tushirilib, hujjatlar topshirilganda (10-hafta) |

**Topshiriladigan natijalar:**

- Figma fayllari (sayt, admin panel, UI-kit).
- To'liq manba kodi Git repozitoriyda va unga egalik huquqi.
- Buyurtmachi domenida ishlayotgan sayt va admin panel.
- Ulangan Meta Pixel, Conversions API va katalog.
- Admin uchun qo'llanma (PDF + qisqa video) va 1 soatlik o'qitish.
- Server, domen va barcha xizmatlarga kirish ma'lumotlari.
- 1 oy bepul kafolat: TZ doirasidagi xatolar tuzatiladi.

**Qabul qilish mezonlari:**

- [ ] TZdagi har bir funksiya test serverda ko'rsatildi va ishlaydi.
- [ ] Detail sahifa va buyurtma sahifasi havolalari Meta Sharing Debugger'da rasm, nom va narx bilan to'g'ri chiqadi.
- [ ] Events Manager'da ViewContent, AddToCart va Purchase hodisalari Pixel va serverdan dublikatsiz keladi; buyurtma sahifasidan yuborilgan buyurtma ham Purchase bo'lib hisoblanadi.
- [ ] Katalog Commerce Manager'da xatosiz yuklanadi.
- [ ] Mobil Lighthouse Performance ≥ 85.
- [ ] Sayt iPhone va Android'da, shu jumladan Instagram ichki brauzerida sinovdan o'tgan.
- [ ] Kritik va yuqori darajadagi xatolar yo'q.

## 15. Doiradan tashqari ishlar va ochiq savollar

**Narxga kirmaydi:** saytda onlayn to'lov qabul qilish; reklama kampaniyasini yuritish va byudjet; mahsulot fotosurati va matnlari; mobil ilova (iOS/Android); kuryer xizmatlari API integratsiyasi; ommaviy oferta va maxfiylik siyosatining yuridik matni. Ularning bir qismi 12-bo'limda qo'shimcha xizmat sifatida berilgan.

**Buyurtmachi javob berishi kerak bo'lgan savollar** (javoblar narx va muddatni aniqlashtiradi):

- [ ] Taxminan nechta mahsulot va kategoriya bo'ladi?
- [ ] Mahsulotlarda variantlar (rang, o'lcham) bormi?
- [ ] Yetkazib berish qanday: o'zlari, kuryer xizmati yoki pochta? Narxi qat'iymi yoki hududga qarab?
- [ ] Logotip va brend ranglari tayyormi?
- [ ] Tillar: o'zbekcha (lotin) va ruscha yetarlimi?
- [ ] Domen tanlanganmi va Meta Business Manager hisobi bormi?
- [ ] Mahsulot rasmlari va tavsiflari tayyormi yoki ularni tayyorlash ham kerakmi?
