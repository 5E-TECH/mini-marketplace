-- ── Rebrend: «Nafis» → «Tarvuz market» (faqat ma'lumot, sxema o'zgarmaydi) ──
-- Oldin seed qilingan bazalarda (test server ham) eski nom bazaning o'zida turibdi: kodni almashtirish yetmaydi.
-- Har bir buyruq faqat eski seed qiymati AYNAN turgan qatorlarga tegadi: egasi o'zi yozgan nom, matn va brend
-- o'zgarmaydi. Qayta ishga tushirilsa ham xavfsiz — ikkinchi marta mos qator qolmaydi.

-- 1. Do'kon nomi (Sozlamalar › Do'kon). Faqat `name`; telefon, Telegram, Instagram va boshqa maydonlar o'z holicha.
--    Footerdagi ©, feed kanali nomi va brendsiz mahsulotlarning g:brand qiymati shundan olinadi.
UPDATE "settings"
SET "value" = jsonb_set("value", '{name}', to_jsonb('Tarvuz market'::text)),
    "updated_at" = now()
WHERE "key" = 'shop'
  AND "value"->>'name' = 'Nafis';

-- 2. «Biz haqimizda» sahifasi: faqat seed yozgan jumla (matn tuguni butunligicha shu jumla bo'lsa). Sahifaga boshqa
--    matn qo'shilgan bo'lsa ham shu jumla almashadi; qolgan matn, qoralama va boshqa sahifalarga tegilmaydi.
--    `version` oshadi: sahifani ochib turgan admin saqlasa, eski matn ustiga yozilmaydi (409, birlashtirish).
UPDATE "pages"
SET "content_uz" = replace("content_uz"::text,
      '"Nafis — sifatli kiyim, poyabzal va uy buyumlari doʻkoni."',
      '"Tarvuz market — sifatli kiyim, poyabzal va uy buyumlari doʻkoni."')::jsonb,
    "content_ru" = replace("content_ru"::text,
      '"Nafis — магазин качественной одежды, обуви и товаров для дома."',
      '"Tarvuz market — магазин качественной одежды, обуви и товаров для дома."')::jsonb,
    "version" = "version" + 1,
    "updated_at" = now()
WHERE "slug" = 'biz-haqimizda'
  AND (strpos("content_uz"::text, '"Nafis — sifatli kiyim, poyabzal va uy buyumlari doʻkoni."') > 0
    OR strpos("content_ru"::text, '"Nafis — магазин качественной одежды, обуви и товаров для дома."') > 0);

-- 3. Seed'dagi do'konning o'z brendidagi mahsulotlar: brendi «Nafis» VA qisqa tavsifi seed shaklida («Nafis · Paxta»).
--    Egasi o'zi kiritgan «Nafis» brendli mahsulot (boshqa tavsif bilan) o'zgarmaydi. Qidiruv matnini trigger
--    (products_before_write, UPDATE OF brand) qayta hisoblaydi. `version` oshadi — ochiq formadagi eski brend
--    ustiga yozilmaydi. Uzunlik sharti: «Tarvuz market · » 8 belgi uzunroq, 500 belgilik chegaradan oshmasin
--    (migratsiya xatosi API ishga tushishini to'xtatadi).
UPDATE "products"
SET "brand" = 'Tarvuz market',
    "short_description_uz" = 'Tarvuz market · ' || substr("short_description_uz", length('Nafis · ') + 1),
    "short_description_ru" = CASE
      WHEN "short_description_ru" LIKE 'Nafis · %' AND char_length("short_description_ru") <= 492 THEN 'Tarvuz market · ' || substr("short_description_ru", length('Nafis · ') + 1)
      ELSE "short_description_ru"
    END,
    "version" = "version" + 1,
    "updated_at" = now()
WHERE "brand" = 'Nafis'
  AND "short_description_uz" LIKE 'Nafis · %'
  AND char_length("short_description_uz") <= 492;
