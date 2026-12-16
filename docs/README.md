# Hujjatlar

## TZ.md

Mijozga berilgan texnik topshiriqning Markdown nusxasi. Asl hujjat onlayn turadi; matn o'zgarsa, shu fayl ham yangilanadi.

## deploy.md

Staging va production serverga chiqarish (OPS-01, OPS-02, OPS-03): egasi uchun — server tanlash, Eskiz DNS, SSH va zaxira kalitlari, Telegram, Meta; dasturchi uchun — birinchi oʻrnatish, bir buyruq bilan yangilash va orqaga qaytarish, migratsiya yiqilsa nima qilish, SSL, kunlik shifrlangan zaxira, tiklash, har oylik xavfsizlik yangilanishlari, deploydan keyingi tekshiruv va lokal sinov. Fayllar: `deploy/`; maxfiy kalitlar tekshiruvi — `.gitleaks.toml`, `.github/workflows/secret-scan.yml`.

## design/

Dizayn kanvasidan olingan ekranlar manbasi (`*.dc.html`) va ularning joylashuvi (`canvas.json`). Fayllar kanvas ichida ishlaydi, brauzerda alohida ochilganda uslublar to'liq chiqmasligi mumkin. Rang, shrift, o'lcham va matnlarni shu fayllardan olish mumkin.

Asosiy ekranlar:

| Bo'lim | Fayllar |
| --- | --- |
| Sayt · mobil | `Main`, `Catalog`, `Product`, `Cart`, `MobileFilter`, `MobileSearch`, `MobileInfo`, `MobileMenu`, `MobilePromo`, `MobileQuickOrder`, `MobileShare`, `Mobile404` |
| Sayt · desktop | `Desktop`, `DesktopCatalog`, `DesktopProduct`, `DesktopCart`, `DesktopSearch`, `DesktopPromo`, `DesktopContact`, `DesktopQuickOrder`, `DesktopShare`, `Desktop404` |
| Buyurtma sahifasi (reklama) | `MobileOrderPage`, `MobileOrderThanks`, `MobileOrderSoldout`, `DesktopOrderPage` |
| Ruscha | `MainRu`, `ProductRu`, `CartRu` |
| Holatlar va UI-kit | `SiteStates`, `UiKit` |
| Admin panel | `AdminLogin`, `AdminReset`, `AdminDashboard`, `AdminProducts`, `AdminProduct`, `AdminCategories`, `AdminPromo`, `AdminPromoList`, `AdminOrders`, `AdminBanners`, `AdminPages`, `AdminLinks`, `AdminSettings`, `AdminLog`, `AdminSidebar` |
| Admin · telefonda | `AdminMobile`, `AdminMobileDashboard`, `AdminMobileProducts`, `AdminMobileMore` |
| Jarayon | `Moodboard`, `Wireframes`, `MainStyleB`, `DesktopStyleB` |

## cards/

Trello'dagi 73 ta kartaning manbasi. Har bir karta `@KOD|ustuvorlik|bog'liqlik` qatori bilan boshlanadi:

- `M:` — maqsad
- `Q:` — qabul mezonlari
- `T:` — test holatlari (Done'dan oldin tekshiriladi)
- `S:` — telefonda (390px) tekshiruv
- `C:` — chekka holatlar

Karta «Bajarildi» ga o'tishi uchun uning barcha `Q`, `T`, `S` va `C` punktlari tekshirilgan bo'lishi kerak.
