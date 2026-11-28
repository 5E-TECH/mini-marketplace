-- BE-02: ma'lumotlar modeli. Pastdagi «Qo'lda yozilgan qoidalar» bo'limi Prisma sxemasida
-- ifodalanmaydi (CHECK, trigger, kengaytma) — Prisma ularni o'chirmaydi va o'zgartirmaydi.

-- Qidiruv uchun trigram indekslari (nom va artikul bo'yicha qisman moslik)
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

-- CreateEnum
CREATE TYPE "product_status" AS ENUM ('DRAFT', 'PUBLISHED', 'HIDDEN');

-- CreateEnum
CREATE TYPE "discount_type" AS ENUM ('PERCENT', 'AMOUNT', 'FIXED_PRICE');

-- CreateEnum
CREATE TYPE "promotion_scope" AS ENUM ('PRODUCTS', 'CATEGORIES', 'ALL');

-- CreateEnum
CREATE TYPE "promotion_status" AS ENUM ('SCHEDULED', 'ACTIVE', 'ENDED', 'DISABLED');

-- CreateEnum
CREATE TYPE "order_status" AS ENUM ('NEW', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "order_source" AS ENUM ('CART', 'ONE_CLICK', 'ORDER_PAGE');

-- CreateEnum
CREATE TYPE "delivery_method" AS ENUM ('PICKUP', 'COURIER');

-- CreateEnum
CREATE TYPE "locale" AS ENUM ('uz', 'ru');

-- CreateEnum
CREATE TYPE "admin_role" AS ENUM ('ADMIN', 'MANAGER');

-- CreateEnum
CREATE TYPE "media_status" AS ENUM ('PENDING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "banner_target" AS ENUM ('PROMOTION', 'CATEGORY', 'PRODUCT', 'URL');

-- CreateEnum
CREATE TYPE "home_block_type" AS ENUM ('BANNERS', 'PROMOTIONS', 'CATEGORIES', 'NEW_PRODUCTS', 'HIT_PRODUCTS');

-- CreateEnum
CREATE TYPE "page_status" AS ENUM ('DRAFT', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "audit_actor_type" AS ENUM ('ADMIN', 'SYSTEM', 'GUEST');

-- CreateTable
CREATE TABLE "categories" (
    "id" SERIAL NOT NULL,
    "parent_id" INTEGER,
    "slug" VARCHAR(120) NOT NULL,
    "name_uz" VARCHAR(120) NOT NULL,
    "name_ru" VARCHAR(120),
    "position" INTEGER NOT NULL DEFAULT 0,
    "is_visible" BOOLEAN NOT NULL DEFAULT true,
    "icon_id" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "category_slug_redirects" (
    "slug" VARCHAR(120) NOT NULL,
    "category_id" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "category_slug_redirects_pkey" PRIMARY KEY ("slug")
);

-- CreateTable
CREATE TABLE "products" (
    "id" SERIAL NOT NULL,
    "sku" VARCHAR(64) NOT NULL,
    "slug" VARCHAR(200) NOT NULL,
    "status" "product_status" NOT NULL DEFAULT 'DRAFT',
    "category_id" INTEGER,
    "name_uz" VARCHAR(200) NOT NULL,
    "name_ru" VARCHAR(200),
    "short_description_uz" VARCHAR(500),
    "short_description_ru" VARCHAR(500),
    "description_uz" JSONB,
    "description_ru" JSONB,
    "delivery_terms_uz" JSONB,
    "delivery_terms_ru" JSONB,
    "brand" VARCHAR(100),
    "video_url" VARCHAR(500),
    "price" INTEGER NOT NULL,
    "cost_price" INTEGER,
    "sale_price" INTEGER,
    "effective_price" INTEGER NOT NULL DEFAULT 0,
    "active_promotion_id" INTEGER,
    "sale_ends_at" TIMESTAMPTZ(3),
    "stock" INTEGER NOT NULL DEFAULT 0,
    "is_made_to_order" BOOLEAN NOT NULL DEFAULT false,
    "is_new" BOOLEAN NOT NULL DEFAULT false,
    "is_hit" BOOLEAN NOT NULL DEFAULT false,
    "seo_title_uz" VARCHAR(200),
    "seo_title_ru" VARCHAR(200),
    "seo_description_uz" VARCHAR(500),
    "seo_description_ru" VARCHAR(500),
    "view_count" INTEGER NOT NULL DEFAULT 0,
    "order_count" INTEGER NOT NULL DEFAULT 0,
    "search_text" TEXT NOT NULL DEFAULT '',
    "draft" JSONB,
    "draft_saved_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_slug_redirects" (
    "slug" VARCHAR(200) NOT NULL,
    "product_id" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "product_slug_redirects_pkey" PRIMARY KEY ("slug")
);

-- CreateTable
CREATE TABLE "product_images" (
    "id" SERIAL NOT NULL,
    "product_id" INTEGER NOT NULL,
    "media_id" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "alt_uz" VARCHAR(200),
    "alt_ru" VARCHAR(200),

    CONSTRAINT "product_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_attributes" (
    "id" SERIAL NOT NULL,
    "product_id" INTEGER NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "name_uz" VARCHAR(100) NOT NULL,
    "name_ru" VARCHAR(100),
    "value_uz" VARCHAR(300) NOT NULL,
    "value_ru" VARCHAR(300),

    CONSTRAINT "product_attributes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "media" (
    "id" SERIAL NOT NULL,
    "storage_key" VARCHAR(300) NOT NULL,
    "original_name" VARCHAR(255),
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "status" "media_status" NOT NULL DEFAULT 'PENDING',
    "variants" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "media_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotions" (
    "id" SERIAL NOT NULL,
    "name_uz" VARCHAR(120) NOT NULL,
    "name_ru" VARCHAR(120),
    "type" "discount_type" NOT NULL,
    "value" INTEGER NOT NULL,
    "rounding" INTEGER NOT NULL DEFAULT 1000,
    "scope" "promotion_scope" NOT NULL,
    "status" "promotion_status" NOT NULL DEFAULT 'SCHEDULED',
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "show_timer" BOOLEAN NOT NULL DEFAULT true,
    "show_on_home" BOOLEAN NOT NULL DEFAULT true,
    "disabled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "promotions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "promotion_products" (
    "promotion_id" INTEGER NOT NULL,
    "product_id" INTEGER NOT NULL,

    CONSTRAINT "promotion_products_pkey" PRIMARY KEY ("promotion_id","product_id")
);

-- CreateTable
CREATE TABLE "promotion_categories" (
    "promotion_id" INTEGER NOT NULL,
    "category_id" INTEGER NOT NULL,

    CONSTRAINT "promotion_categories_pkey" PRIMARY KEY ("promotion_id","category_id")
);

-- CreateTable
CREATE TABLE "orders" (
    "id" SERIAL NOT NULL,
    "status" "order_status" NOT NULL DEFAULT 'NEW',
    "source" "order_source" NOT NULL,
    "locale" "locale" NOT NULL DEFAULT 'uz',
    "customer_name" VARCHAR(100) NOT NULL,
    "customer_phone" VARCHAR(13) NOT NULL,
    "delivery_method" "delivery_method",
    "address" VARCHAR(500),
    "comment" VARCHAR(1000),
    "admin_note" VARCHAR(2000),
    "subtotal" INTEGER NOT NULL,
    "delivery_fee" INTEGER,
    "total" INTEGER NOT NULL,
    "utm_source" VARCHAR(255),
    "utm_medium" VARCHAR(255),
    "utm_campaign" VARCHAR(255),
    "utm_content" VARCHAR(255),
    "utm_term" VARCHAR(255),
    "fbclid" VARCHAR(500),
    "landing_path" VARCHAR(500),
    "referrer" VARCHAR(500),
    "idempotency_key" VARCHAR(100),
    "public_token" UUID NOT NULL DEFAULT gen_random_uuid(),
    "meta_event_id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "thank_you_viewed_at" TIMESTAMPTZ(3),
    "telegram_sent_at" TIMESTAMPTZ(3),
    "client_ip" VARCHAR(45),
    "user_agent" VARCHAR(500),
    "confirmed_at" TIMESTAMPTZ(3),
    "shipped_at" TIMESTAMPTZ(3),
    "delivered_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "order_items" (
    "id" SERIAL NOT NULL,
    "order_id" INTEGER NOT NULL,
    "product_id" INTEGER,
    "promotion_id" INTEGER,
    "sku" VARCHAR(64) NOT NULL,
    "product_name" VARCHAR(200) NOT NULL,
    "base_price" INTEGER NOT NULL,
    "unit_price" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "line_total" INTEGER NOT NULL,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "banners" (
    "id" SERIAL NOT NULL,
    "title_uz" VARCHAR(150) NOT NULL,
    "title_ru" VARCHAR(150),
    "button_text_uz" VARCHAR(50),
    "button_text_ru" VARCHAR(50),
    "target_type" "banner_target" NOT NULL,
    "promotion_id" INTEGER,
    "category_id" INTEGER,
    "product_id" INTEGER,
    "url" VARCHAR(500),
    "desktop_image_id" INTEGER NOT NULL,
    "mobile_image_id" INTEGER,
    "background_color" VARCHAR(7),
    "position" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "banners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "home_blocks" (
    "id" SERIAL NOT NULL,
    "type" "home_block_type" NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "is_visible" BOOLEAN NOT NULL DEFAULT true,
    "title_uz" VARCHAR(120),
    "title_ru" VARCHAR(120),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "home_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pages" (
    "id" SERIAL NOT NULL,
    "slug" VARCHAR(120) NOT NULL,
    "title_uz" VARCHAR(200) NOT NULL,
    "title_ru" VARCHAR(200),
    "content_uz" JSONB,
    "content_ru" JSONB,
    "status" "page_status" NOT NULL DEFAULT 'DRAFT',
    "show_in_footer" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "seo_title_uz" VARCHAR(200),
    "seo_title_ru" VARCHAR(200),
    "seo_description_uz" VARCHAR(500),
    "seo_description_ru" VARCHAR(500),
    "draft" JSONB,
    "draft_saved_at" TIMESTAMPTZ(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "published_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "editor_templates" (
    "id" SERIAL NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "content_uz" JSONB NOT NULL,
    "content_ru" JSONB,
    "is_shared" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "editor_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_template_usages" (
    "product_id" INTEGER NOT NULL,
    "template_id" INTEGER NOT NULL,

    CONSTRAINT "product_template_usages_pkey" PRIMARY KEY ("product_id","template_id")
);

-- CreateTable
CREATE TABLE "admin_users" (
    "id" SERIAL NOT NULL,
    "login" VARCHAR(50) NOT NULL,
    "password_hash" VARCHAR(255) NOT NULL,
    "full_name" VARCHAR(100) NOT NULL,
    "role" "admin_role" NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "telegram_chat_id" VARCHAR(32),
    "last_login_at" TIMESTAMPTZ(3),
    "password_changed_at" TIMESTAMPTZ(3),
    "deleted_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "admin_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" SERIAL NOT NULL,
    "actor_type" "audit_actor_type" NOT NULL,
    "actor_id" INTEGER,
    "actor_name" VARCHAR(100) NOT NULL,
    "action" VARCHAR(60) NOT NULL,
    "entity_type" VARCHAR(40),
    "entity_id" VARCHAR(40),
    "entity_label" VARCHAR(200),
    "changes" JSONB,
    "ip" VARCHAR(45),
    "user_agent" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- CreateIndex
CREATE INDEX "categories_parent_id_position_idx" ON "categories"("parent_id", "position");

-- CreateIndex
CREATE INDEX "categories_icon_id_idx" ON "categories"("icon_id");

-- CreateIndex
CREATE INDEX "category_slug_redirects_category_id_idx" ON "category_slug_redirects"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "products_sku_key" ON "products"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "products_slug_key" ON "products"("slug");

-- CreateIndex
CREATE INDEX "products_status_category_id_effective_price_idx" ON "products"("status", "category_id", "effective_price");

-- CreateIndex
CREATE INDEX "products_status_published_at_idx" ON "products"("status", "published_at" DESC);

-- CreateIndex
CREATE INDEX "products_status_order_count_view_count_idx" ON "products"("status", "order_count" DESC, "view_count" DESC);

-- CreateIndex
CREATE INDEX "products_category_id_idx" ON "products"("category_id");

-- CreateIndex
CREATE INDEX "products_active_promotion_id_idx" ON "products"("active_promotion_id");

-- CreateIndex
CREATE INDEX "products_search_text_trgm_idx" ON "products" USING GIN ("search_text" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "product_slug_redirects_product_id_idx" ON "product_slug_redirects"("product_id");

-- CreateIndex
CREATE INDEX "product_images_media_id_idx" ON "product_images"("media_id");

-- CreateIndex
CREATE UNIQUE INDEX "product_images_product_id_position_key" ON "product_images"("product_id", "position");

-- CreateIndex
CREATE INDEX "product_attributes_product_id_position_idx" ON "product_attributes"("product_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "media_storage_key_key" ON "media"("storage_key");

-- CreateIndex
CREATE INDEX "media_status_idx" ON "media"("status");

-- CreateIndex
CREATE INDEX "promotions_status_starts_at_idx" ON "promotions"("status", "starts_at");

-- CreateIndex
CREATE INDEX "promotions_status_ends_at_idx" ON "promotions"("status", "ends_at");

-- CreateIndex
CREATE INDEX "promotion_products_product_id_idx" ON "promotion_products"("product_id");

-- CreateIndex
CREATE INDEX "promotion_categories_category_id_idx" ON "promotion_categories"("category_id");

-- CreateIndex
CREATE UNIQUE INDEX "orders_idempotency_key_key" ON "orders"("idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "orders_public_token_key" ON "orders"("public_token");

-- CreateIndex
CREATE INDEX "orders_status_created_at_idx" ON "orders"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "orders_created_at_idx" ON "orders"("created_at");

-- CreateIndex
CREATE INDEX "orders_utm_source_created_at_idx" ON "orders"("utm_source", "created_at");

-- CreateIndex
CREATE INDEX "orders_customer_phone_created_at_idx" ON "orders"("customer_phone", "created_at");

-- CreateIndex
CREATE INDEX "order_items_order_id_idx" ON "order_items"("order_id");

-- CreateIndex
CREATE INDEX "order_items_product_id_idx" ON "order_items"("product_id");

-- CreateIndex
CREATE INDEX "order_items_promotion_id_idx" ON "order_items"("promotion_id");

-- CreateIndex
CREATE INDEX "banners_is_active_position_idx" ON "banners"("is_active", "position");

-- CreateIndex
CREATE INDEX "banners_promotion_id_idx" ON "banners"("promotion_id");

-- CreateIndex
CREATE INDEX "banners_category_id_idx" ON "banners"("category_id");

-- CreateIndex
CREATE INDEX "banners_product_id_idx" ON "banners"("product_id");

-- CreateIndex
CREATE INDEX "banners_desktop_image_id_idx" ON "banners"("desktop_image_id");

-- CreateIndex
CREATE INDEX "banners_mobile_image_id_idx" ON "banners"("mobile_image_id");

-- CreateIndex
CREATE UNIQUE INDEX "home_blocks_type_key" ON "home_blocks"("type");

-- CreateIndex
CREATE UNIQUE INDEX "pages_slug_key" ON "pages"("slug");

-- CreateIndex
CREATE INDEX "pages_status_position_idx" ON "pages"("status", "position");

-- CreateIndex
CREATE INDEX "product_template_usages_template_id_idx" ON "product_template_usages"("template_id");

-- CreateIndex
CREATE UNIQUE INDEX "admin_users_login_key" ON "admin_users"("login");

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_actor_id_created_at_idx" ON "audit_logs"("actor_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_idx" ON "audit_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "audit_logs_action_created_at_idx" ON "audit_logs"("action", "created_at");

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_icon_id_fkey" FOREIGN KEY ("icon_id") REFERENCES "media"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "category_slug_redirects" ADD CONSTRAINT "category_slug_redirects_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "products" ADD CONSTRAINT "products_active_promotion_id_fkey" FOREIGN KEY ("active_promotion_id") REFERENCES "promotions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_slug_redirects" ADD CONSTRAINT "product_slug_redirects_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_images" ADD CONSTRAINT "product_images_media_id_fkey" FOREIGN KEY ("media_id") REFERENCES "media"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_attributes" ADD CONSTRAINT "product_attributes_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_products" ADD CONSTRAINT "promotion_products_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_products" ADD CONSTRAINT "promotion_products_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_categories" ADD CONSTRAINT "promotion_categories_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "promotion_categories" ADD CONSTRAINT "promotion_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "banners" ADD CONSTRAINT "banners_promotion_id_fkey" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "banners" ADD CONSTRAINT "banners_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "banners" ADD CONSTRAINT "banners_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "banners" ADD CONSTRAINT "banners_desktop_image_id_fkey" FOREIGN KEY ("desktop_image_id") REFERENCES "media"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "banners" ADD CONSTRAINT "banners_mobile_image_id_fkey" FOREIGN KEY ("mobile_image_id") REFERENCES "media"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_template_usages" ADD CONSTRAINT "product_template_usages_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_template_usages" ADD CONSTRAINT "product_template_usages_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "editor_templates"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "admin_users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ═══════════════════════ Qo'lda yozilgan qoidalar ═══════════════════════

-- Buyurtma raqamlari 1001 dan boshlanadi
ALTER SEQUENCE "orders_id_seq" RESTART WITH 1001;

-- ── CHECK cheklovlari ──
-- Slug: kichik lotin harflari, raqamlar va bitta tire bilan ajratilgan bo'laklar

ALTER TABLE "categories"
  ADD CONSTRAINT "categories_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  ADD CONSTRAINT "categories_name_uz_not_blank" CHECK (btrim("name_uz") <> ''),
  ADD CONSTRAINT "categories_not_own_parent" CHECK ("parent_id" IS NULL OR "parent_id" <> "id");

ALTER TABLE "category_slug_redirects"
  ADD CONSTRAINT "category_slug_redirects_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

ALTER TABLE "products"
  ADD CONSTRAINT "products_sku_format" CHECK ("sku" = upper(btrim("sku")) AND "sku" <> ''),
  ADD CONSTRAINT "products_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  ADD CONSTRAINT "products_name_uz_not_blank" CHECK (btrim("name_uz") <> ''),
  ADD CONSTRAINT "products_price_non_negative" CHECK ("price" >= 0),
  ADD CONSTRAINT "products_cost_price_non_negative" CHECK ("cost_price" IS NULL OR "cost_price" >= 0),
  ADD CONSTRAINT "products_sale_price_valid" CHECK ("sale_price" IS NULL OR ("sale_price" >= 0 AND "sale_price" <= "price")),
  ADD CONSTRAINT "products_stock_non_negative" CHECK ("stock" >= 0),
  ADD CONSTRAINT "products_counters_non_negative" CHECK ("view_count" >= 0 AND "order_count" >= 0);

ALTER TABLE "product_slug_redirects"
  ADD CONSTRAINT "product_slug_redirects_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

ALTER TABLE "product_images"
  ADD CONSTRAINT "product_images_position_range" CHECK ("position" BETWEEN 0 AND 9);

ALTER TABLE "promotions"
  ADD CONSTRAINT "promotions_value_positive" CHECK ("value" > 0),
  ADD CONSTRAINT "promotions_percent_below_100" CHECK ("type" <> 'PERCENT' OR "value" < 100),
  ADD CONSTRAINT "promotions_rounding_allowed" CHECK ("rounding" IN (1, 1000, 10000)),
  ADD CONSTRAINT "promotions_period_valid" CHECK ("ends_at" > "starts_at");

ALTER TABLE "orders"
  ADD CONSTRAINT "orders_phone_format" CHECK ("customer_phone" ~ '^\+998[0-9]{9}$'),
  ADD CONSTRAINT "orders_customer_name_not_blank" CHECK (btrim("customer_name") <> ''),
  ADD CONSTRAINT "orders_amounts_non_negative" CHECK ("subtotal" >= 0 AND ("delivery_fee" IS NULL OR "delivery_fee" >= 0)),
  ADD CONSTRAINT "orders_total_matches" CHECK ("total" = "subtotal" + COALESCE("delivery_fee", 0)),
  ADD CONSTRAINT "orders_courier_needs_address" CHECK ("delivery_method" IS DISTINCT FROM 'COURIER' OR btrim(coalesce("address", '')) <> '');

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_quantity_positive" CHECK ("quantity" > 0),
  ADD CONSTRAINT "order_items_prices_valid" CHECK ("unit_price" >= 0 AND "unit_price" <= "base_price"),
  ADD CONSTRAINT "order_items_line_total_matches" CHECK ("line_total" = "unit_price" * "quantity");

ALTER TABLE "banners"
  ADD CONSTRAINT "banners_url_safe" CHECK ("url" IS NULL OR "url" ~* '^(https?://|/)'),
  ADD CONSTRAINT "banners_period_valid" CHECK ("starts_at" IS NULL OR "ends_at" IS NULL OR "ends_at" > "starts_at"),
  ADD CONSTRAINT "banners_background_color_hex" CHECK ("background_color" IS NULL OR "background_color" ~ '^#[0-9A-Fa-f]{6}$');

ALTER TABLE "pages"
  ADD CONSTRAINT "pages_slug_format" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');

ALTER TABLE "admin_users"
  ADD CONSTRAINT "admin_users_login_format" CHECK ("login" ~ '^[a-z0-9._-]{3,50}$');

-- ── Mahsulot: saytdagi narx va qidiruv matni avtomatik ──
CREATE FUNCTION "products_before_write"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."effective_price" := COALESCE(NEW."sale_price", NEW."price");
  -- oʻ, o‘, o’, o` kabi yozilishlar bitta apostrofga keltiriladi
  NEW."search_text" := lower(regexp_replace(
    concat_ws(' ', NEW."sku", NEW."name_uz", NEW."name_ru", NEW."brand"),
    '[ʻʼ‘’`´]', '''', 'g'));
  RETURN NEW;
END;
$$;

CREATE TRIGGER "products_before_write"
  BEFORE INSERT OR UPDATE OF "price", "sale_price", "effective_price", "sku", "name_uz", "name_ru", "brand", "search_text"
  ON "products" FOR EACH ROW EXECUTE FUNCTION "products_before_write"();

-- ── Kategoriya: faqat 2 daraja ──
CREATE FUNCTION "categories_check_depth"() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  grandparent_id integer;
BEGIN
  IF NEW."parent_id" IS NULL THEN
    RETURN NEW;
  END IF;

  -- Ota qator qulflanadi: parallel o'zgarishda ham 3-daraja paydo bo'lmaydi
  SELECT "parent_id" INTO grandparent_id FROM "categories" WHERE "id" = NEW."parent_id" FOR SHARE;
  IF grandparent_id IS NOT NULL THEN
    RAISE EXCEPTION 'Kategoriya faqat 2 darajali: ichki kategoriyaga bola qo''shib bo''lmaydi'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'categories_max_depth';
  END IF;

  IF TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM "categories" WHERE "parent_id" = NEW."id") THEN
    RAISE EXCEPTION 'Ichida kategoriyasi bor kategoriyani boshqasiga bola qilib bo''lmaydi'
      USING ERRCODE = 'check_violation', CONSTRAINT = 'categories_max_depth';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER "categories_check_depth"
  BEFORE INSERT OR UPDATE OF "parent_id"
  ON "categories" FOR EACH ROW EXECUTE FUNCTION "categories_check_depth"();

-- ── Harakatlar jurnali: faqat qo'shiladi ──
CREATE FUNCTION "audit_logs_append_only"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Harakatlar jurnalidagi yozuvni o''zgartirib yoki o''chirib bo''lmaydi'
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER "audit_logs_append_only"
  BEFORE UPDATE OR DELETE
  ON "audit_logs" FOR EACH ROW EXECUTE FUNCTION "audit_logs_append_only"();
