-- CreateEnum
CREATE TYPE "ad_link_target" AS ENUM ('ORDER_PAGE', 'PRODUCT_PAGE', 'CATEGORY', 'PROMOTION', 'HOME');

-- CreateTable
CREATE TABLE "product_view_stats" (
    "product_id" INTEGER NOT NULL,
    "day" DATE NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "product_view_stats_pkey" PRIMARY KEY ("product_id","day")
);

-- CreateTable
CREATE TABLE "visit_stats" (
    "id" SERIAL NOT NULL,
    "day" DATE NOT NULL,
    "utm_source" VARCHAR(255) NOT NULL,
    "utm_medium" VARCHAR(255) NOT NULL DEFAULT '',
    "utm_campaign" VARCHAR(255) NOT NULL DEFAULT '',
    "target" VARCHAR(40) NOT NULL DEFAULT '',
    "visits" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "visit_stats_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ad_links" (
    "id" SERIAL NOT NULL,
    "target_type" "ad_link_target" NOT NULL,
    "product_id" INTEGER,
    "category_id" INTEGER,
    "promotion_id" INTEGER,
    "target_key" VARCHAR(40) NOT NULL,
    "target_name" VARCHAR(200) NOT NULL,
    "locale" "locale" NOT NULL DEFAULT 'uz',
    "utm_source" VARCHAR(50) NOT NULL,
    "utm_medium" VARCHAR(50) NOT NULL,
    "utm_campaign" VARCHAR(100) NOT NULL,
    "utm_content" VARCHAR(50) NOT NULL DEFAULT '',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ad_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "product_view_stats_day_idx" ON "product_view_stats"("day");

-- CreateIndex
CREATE UNIQUE INDEX "visit_stats_day_utm_source_utm_medium_utm_campaign_target_key" ON "visit_stats"("day", "utm_source", "utm_medium", "utm_campaign", "target");

-- CreateIndex
CREATE INDEX "ad_links_product_id_idx" ON "ad_links"("product_id");

-- CreateIndex
CREATE INDEX "ad_links_category_id_idx" ON "ad_links"("category_id");

-- CreateIndex
CREATE INDEX "ad_links_promotion_id_idx" ON "ad_links"("promotion_id");

-- CreateIndex
CREATE UNIQUE INDEX "ad_links_target_key_locale_utm_source_utm_medium_utm_campai_key" ON "ad_links"("target_key", "locale", "utm_source", "utm_medium", "utm_campaign", "utm_content");

-- AddForeignKey
ALTER TABLE "product_view_stats" ADD CONSTRAINT "product_view_stats_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_links" ADD CONSTRAINT "ad_links_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_links" ADD CONSTRAINT "ad_links_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ad_links" ADD CONSTRAINT "ad_links_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Hisoblagichlar manfiy bo'lmaydi
ALTER TABLE "product_view_stats" ADD CONSTRAINT "product_view_stats_views_check" CHECK ("views" >= 0);
ALTER TABLE "visit_stats" ADD CONSTRAINT "visit_stats_visits_check" CHECK ("visits" >= 0);
