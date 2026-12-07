-- CreateTable
CREATE TABLE "search_query_stats" (
    "day" DATE NOT NULL,
    "locale" "locale" NOT NULL,
    "query" VARCHAR(100) NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "searches" INTEGER NOT NULL DEFAULT 0,
    "results" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "search_query_stats_pkey" PRIMARY KEY ("day","locale","query")
);

ALTER TABLE "search_query_stats" ADD CONSTRAINT "search_query_stats_searches_check" CHECK ("searches" >= 0);

-- ── Qidiruv kaliti (BE-15): lotin/kirill va apostroflarga chidamli ──
-- «Футболка», «futbolka», «FUTBOLKA!» → futbolka; «Oʻzbek», «O'zbek», «o‘zbek» → ozbek; «NF-1042» → nf 1042.
-- TypeScript'dagi `searchKey()` (src/common/search.ts) bilan aynan bir xil — testda solishtiriladi.
CREATE OR REPLACE FUNCTION "search_key"(input text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT AS $$
  SELECT btrim(regexp_replace(
    translate(replace(replace(replace(replace(replace(replace(replace(replace(lower(input), 'ё', 'yo'), 'ж', 'j'), 'ц', 'ts'), 'ч', 'ch'), 'ш', 'sh'), 'щ', 'sh'), 'ю', 'yu'), 'я', 'ya'), 'абвгдезийклмнопрстуфхыэўқғҳъьʻʼ‘’`´''', 'abvgdeziyklmnoprstufxieoqgh'),
    '[^a-z0-9]+', ' ', 'g'))
$$;

CREATE OR REPLACE FUNCTION "products_before_write"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."effective_price" := COALESCE(NEW."sale_price", NEW."price");
  NEW."discount_percent" := CASE
    WHEN NEW."sale_price" IS NOT NULL AND NEW."price" > 0 AND NEW."sale_price" < NEW."price"
      THEN round((1 - NEW."sale_price"::numeric / NEW."price") * 100)::int
    ELSE 0
  END;
  NEW."search_text" := "search_key"(concat_ws(' ', NEW."sku", NEW."name_uz", NEW."name_ru", NEW."brand"));
  RETURN NEW;
END;
$$;

-- Mavjud mahsulotlar yangi kalit bilan qayta hisoblanadi
UPDATE "products" SET "price" = "price";
