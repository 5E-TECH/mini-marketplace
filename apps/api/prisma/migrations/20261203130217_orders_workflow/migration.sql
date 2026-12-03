-- BE-09: buyurtma versiyasi, bekor qilish sababi, qatorda ayrilgan qoldiq

-- AlterTable
ALTER TABLE "order_items" ADD COLUMN     "stock_deducted" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "orders" ADD COLUMN     "cancel_reason" VARCHAR(500),
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

ALTER TABLE "order_items"
  ADD CONSTRAINT "order_items_stock_deducted_valid" CHECK ("stock_deducted" >= 0 AND "stock_deducted" <= "quantity");
