/*
  Warnings:

  - You are about to drop the column `expiredAt` on the `Offer` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "AbandonedCart" ADD COLUMN "checkoutUrl" TEXT;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Offer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "abandonedCartId" TEXT NOT NULL,
    "offerType" TEXT NOT NULL,
    "discountType" TEXT,
    "discountValue" REAL,
    "discountCode" TEXT,
    "giftProductId" TEXT,
    "giftProductTitle" TEXT,
    "giftProductVariantId" TEXT,
    "giftCardValue" REAL,
    "giftCardCode" TEXT,
    "originalMargin" REAL NOT NULL,
    "projectedMargin" REAL NOT NULL,
    "marginImpactPercent" REAL NOT NULL,
    "cashbackValue" REAL,
    "cashbackMultiplier" REAL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "presentedAt" DATETIME,
    "sentAt" DATETIME,
    "acceptedAt" DATETIME,
    "declinedAt" DATETIME,
    "expiresAt" DATETIME,
    "shopifyDiscountId" TEXT,
    "aiRationale" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Offer_abandonedCartId_fkey" FOREIGN KEY ("abandonedCartId") REFERENCES "AbandonedCart" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Offer" ("abandonedCartId", "acceptedAt", "aiRationale", "cashbackMultiplier", "cashbackValue", "createdAt", "declinedAt", "discountCode", "discountType", "discountValue", "giftCardCode", "giftCardValue", "giftProductId", "giftProductTitle", "giftProductVariantId", "id", "marginImpactPercent", "offerType", "originalMargin", "presentedAt", "projectedMargin", "status", "updatedAt") SELECT "abandonedCartId", "acceptedAt", "aiRationale", "cashbackMultiplier", "cashbackValue", "createdAt", "declinedAt", "discountCode", "discountType", "discountValue", "giftCardCode", "giftCardValue", "giftProductId", "giftProductTitle", "giftProductVariantId", "id", "marginImpactPercent", "offerType", "originalMargin", "presentedAt", "projectedMargin", "status", "updatedAt" FROM "Offer";
DROP TABLE "Offer";
ALTER TABLE "new_Offer" RENAME TO "Offer";
CREATE INDEX "Offer_abandonedCartId_idx" ON "Offer"("abandonedCartId");
CREATE INDEX "Offer_status_idx" ON "Offer"("status");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
