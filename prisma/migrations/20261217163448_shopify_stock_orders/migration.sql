-- CreateEnum
CREATE TYPE "ShopifyPushStatus" AS ENUM ('SENDING', 'SENT', 'FAILED', 'SKIPPED');

-- AlterEnum
ALTER TYPE "MovementType" ADD VALUE 'ONLINE';

-- AlterTable
ALTER TABLE "ProductVariant" ADD COLUMN     "shopifyInventoryItemId" TEXT,
ADD COLUMN     "shopifyLinkedAt" TIMESTAMPTZ(3),
ADD COLUMN     "shopifyVariantId" TEXT;

-- AlterTable
ALTER TABLE "StockMovement" ADD COLUMN     "shopifyAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "shopifyError" TEXT,
ADD COLUMN     "shopifyOrderId" UUID,
ADD COLUMN     "shopifySentAt" TIMESTAMPTZ(3),
ADD COLUMN     "shopifyStatus" "ShopifyPushStatus";

-- CreateTable
CREATE TABLE "ShopifyOrder" (
    "id" UUID NOT NULL,
    "shopifyId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "orderedAt" TIMESTAMPTZ(3) NOT NULL,
    "customerName" TEXT,
    "email" TEXT,
    "total" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "financialStatus" TEXT,
    "fulfillmentStatus" TEXT,
    "cancelledAt" TIMESTAMPTZ(3),
    "beforeTracking" BOOLEAN NOT NULL DEFAULT false,
    "shopifyUpdatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ShopifyOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShopifyOrderLine" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "shopifyLineId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "variantTitle" TEXT,
    "sku" TEXT,
    "quantity" INTEGER NOT NULL,
    "restocked" INTEGER NOT NULL DEFAULT 0,
    "unitPrice" DECIMAL(12,2) NOT NULL,
    "variantId" UUID,
    "applied" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ShopifyOrderLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AppSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "AppSetting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShopifyOrder_shopifyId_key" ON "ShopifyOrder"("shopifyId");

-- CreateIndex
CREATE INDEX "ShopifyOrder_orderedAt_idx" ON "ShopifyOrder"("orderedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ShopifyOrderLine_shopifyLineId_key" ON "ShopifyOrderLine"("shopifyLineId");

-- CreateIndex
CREATE INDEX "ShopifyOrderLine_orderId_idx" ON "ShopifyOrderLine"("orderId");

-- CreateIndex
CREATE INDEX "ShopifyOrderLine_variantId_idx" ON "ShopifyOrderLine"("variantId");

-- CreateIndex
CREATE INDEX "ProductVariant_shopifyVariantId_idx" ON "ProductVariant"("shopifyVariantId");

-- CreateIndex
CREATE INDEX "StockMovement_shopifyStatus_createdAt_idx" ON "StockMovement"("shopifyStatus", "createdAt");

-- AddForeignKey
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_shopifyOrderId_fkey" FOREIGN KEY ("shopifyOrderId") REFERENCES "ShopifyOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopifyOrderLine" ADD CONSTRAINT "ShopifyOrderLine_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ShopifyOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ShopifyOrderLine" ADD CONSTRAINT "ShopifyOrderLine_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;
