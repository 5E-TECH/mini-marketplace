-- Qidiruv so'zlari (mahsulot va kategoriya) va kategoriya SEO maydonlari

-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "search_keywords" VARCHAR(500),
ADD COLUMN     "seo_description_ru" VARCHAR(500),
ADD COLUMN     "seo_description_uz" VARCHAR(500),
ADD COLUMN     "seo_title_ru" VARCHAR(200),
ADD COLUMN     "seo_title_uz" VARCHAR(200);

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "search_keywords" VARCHAR(500);

-- ── Mahsulot triggeri: qidiruv so'zlari ham search_text ga qo'shiladi ──
CREATE OR REPLACE FUNCTION "products_before_write"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."effective_price" := COALESCE(NEW."sale_price", NEW."price");
  NEW."discount_percent" := CASE
    WHEN NEW."sale_price" IS NOT NULL AND NEW."price" > 0 AND NEW."sale_price" < NEW."price"
      THEN round((1 - NEW."sale_price"::numeric / NEW."price") * 100)::int
    ELSE 0
  END;
  NEW."search_text" := "search_key"(concat_ws(' ', NEW."sku", NEW."name_uz", NEW."name_ru", NEW."brand", NEW."search_keywords"));
  RETURN NEW;
END;
$$;

-- Faqat qidiruv so'zlari o'zgarganda ham search_text qayta hisoblansin
DROP TRIGGER "products_before_write" ON "products";
CREATE TRIGGER "products_before_write"
  BEFORE INSERT OR UPDATE OF "price", "sale_price", "effective_price", "discount_percent", "sku", "name_uz", "name_ru", "brand", "search_keywords", "search_text"
  ON "products" FOR EACH ROW EXECUTE FUNCTION "products_before_write"();
