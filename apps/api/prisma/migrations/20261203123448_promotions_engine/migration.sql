-- BE-08: aksiyalar — chegirma foizi (saralash uchun) va aksiya tavsifi

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "discount_percent" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "promotions" ADD COLUMN     "description_ru" VARCHAR(300),
ADD COLUMN     "description_uz" VARCHAR(300);

-- CreateIndex
CREATE INDEX "products_status_discount_percent_idx" ON "products"("status", "discount_percent" DESC);

-- ── Mahsulot triggeri: chegirma foizi ham avtomatik ──
CREATE OR REPLACE FUNCTION "products_before_write"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."effective_price" := COALESCE(NEW."sale_price", NEW."price");
  NEW."discount_percent" := CASE
    WHEN NEW."sale_price" IS NOT NULL AND NEW."price" > 0 AND NEW."sale_price" < NEW."price"
      THEN round((1 - NEW."sale_price"::numeric / NEW."price") * 100)::int
    ELSE 0
  END;
  -- oʻ, o‘, o’, o` kabi yozilishlar bitta apostrofga keltiriladi
  NEW."search_text" := lower(regexp_replace(
    concat_ws(' ', NEW."sku", NEW."name_uz", NEW."name_ru", NEW."brand"),
    '[ʻʼ‘’`´]', '''', 'g'));
  RETURN NEW;
END;
$$;

DROP TRIGGER "products_before_write" ON "products";
CREATE TRIGGER "products_before_write"
  BEFORE INSERT OR UPDATE OF "price", "sale_price", "effective_price", "discount_percent", "sku", "name_uz", "name_ru", "brand", "search_text"
  ON "products" FOR EACH ROW EXECUTE FUNCTION "products_before_write"();

-- Mavjud mahsulotlar uchun hisoblab qo'yiladi
UPDATE "products" SET "price" = "price";
