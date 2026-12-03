-- BE-06: rasmni siqish (WebP/AVIF, OG) oxirgi urinishda ham yiqilsa — sababi saqlanadi.
-- Asl (tozalangan) rasm baribir ko'rinib turadi.
ALTER TABLE "media" ADD COLUMN "error_message" VARCHAR(300);
