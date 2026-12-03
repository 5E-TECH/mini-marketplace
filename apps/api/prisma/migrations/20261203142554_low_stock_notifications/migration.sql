-- BE-11: «qoldiq kam» xabari bir marta yuboriladi (har buyurtmada takrorlanmaydi).
-- Qoldiq chegaradan oshsa ilova belgini tozalaydi va keyingi kamayishda xabar yana keladi.
ALTER TABLE "products" ADD COLUMN "low_stock_notified_at" TIMESTAMPTZ(3);
