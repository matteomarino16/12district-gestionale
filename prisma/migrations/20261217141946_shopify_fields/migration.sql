-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "shopifyDescription" TEXT,
ADD COLUMN     "shopifyError" TEXT,
ADD COLUMN     "shopifyProductId" TEXT,
ADD COLUMN     "shopifySyncedAt" TIMESTAMPTZ(3),
ADD COLUMN     "shopifyTitle" TEXT;
