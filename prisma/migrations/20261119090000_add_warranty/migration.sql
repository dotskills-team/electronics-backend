-- CreateEnum
CREATE TYPE "WarrantyType" AS ENUM ('WARRANTY', 'GUARANTEE');

-- AlterTable
ALTER TABLE "products" ADD COLUMN     "warrantyMonths" INTEGER,
ADD COLUMN     "warrantyType" "WarrantyType";

-- AlterTable
ALTER TABLE "sale_items" ADD COLUMN     "warrantyExpiresAt" TIMESTAMPTZ(6),
ADD COLUMN     "warrantyMonths" INTEGER,
ADD COLUMN     "warrantyType" "WarrantyType";
