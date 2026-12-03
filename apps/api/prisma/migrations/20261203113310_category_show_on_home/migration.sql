-- BE-07: «Bosh sahifadagi kategoriyalar qatorida» belgisi

-- AlterTable
ALTER TABLE "categories" ADD COLUMN     "show_on_home" BOOLEAN NOT NULL DEFAULT true;
