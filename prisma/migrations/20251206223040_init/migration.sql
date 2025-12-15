-- CreateTable
CREATE TABLE "AbandonedCart" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shop" TEXT NOT NULL,
    "checkoutId" TEXT NOT NULL,
    "checkoutToken" TEXT,
    "cartToken" TEXT,
    "customerEmail" TEXT,
    "customerPhone" TEXT,
    "customerId" TEXT,
    "customerFirstName" TEXT,
    "customerLastName" TEXT,
    "subtotalPrice" REAL NOT NULL,
    "totalPrice" REAL NOT NULL,
    "totalTax" REAL,
    "currency" TEXT NOT NULL,
    "lineItems" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ABANDONED',
    "abandonedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "recoveredAt" DATETIME,
    "convertedOrderId" TEXT,
    "contactAttempts" INTEGER NOT NULL DEFAULT 0,
    "lastContactedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "Offer" (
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
    "acceptedAt" DATETIME,
    "declinedAt" DATETIME,
    "expiredAt" DATETIME,
    "aiRationale" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Offer_abandonedCartId_fkey" FOREIGN KEY ("abandonedCartId") REFERENCES "AbandonedCart" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Interaction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "abandonedCartId" TEXT NOT NULL,
    "agentId" TEXT,
    "agentName" TEXT,
    "interactionType" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "customerMessage" TEXT,
    "agentMessage" TEXT,
    "aiSuggestion" TEXT,
    "qualificationData" TEXT,
    "outcome" TEXT,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Interaction_abandonedCartId_fkey" FOREIGN KEY ("abandonedCartId") REFERENCES "AbandonedCart" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProductMargin" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shop" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "variantId" TEXT,
    "costPrice" REAL NOT NULL,
    "retailPrice" REAL NOT NULL,
    "marginPercent" REAL NOT NULL,
    "minMarginPercent" REAL NOT NULL DEFAULT 20,
    "maxDiscountPercent" REAL NOT NULL DEFAULT 30,
    "productTitle" TEXT,
    "variantTitle" TEXT,
    "sku" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "CashbackConfig" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "shop" TEXT NOT NULL,
    "baseRate" REAL NOT NULL DEFAULT 5.0,
    "spendMultiplier" REAL NOT NULL DEFAULT 1.0,
    "giftMultiplier" REAL NOT NULL DEFAULT 0.8,
    "withdrawMultiplier" REAL NOT NULL DEFAULT 0.5,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "expirationDays" INTEGER NOT NULL DEFAULT 365,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "CopilotConversation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "abandonedCartId" TEXT NOT NULL,
    "agentId" TEXT,
    "messages" TEXT NOT NULL,
    "suggestions" TEXT,
    "sessionStarted" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sessionEnded" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "AbandonedCart_checkoutId_key" ON "AbandonedCart"("checkoutId");

-- CreateIndex
CREATE INDEX "AbandonedCart_shop_idx" ON "AbandonedCart"("shop");

-- CreateIndex
CREATE INDEX "AbandonedCart_status_idx" ON "AbandonedCart"("status");

-- CreateIndex
CREATE INDEX "AbandonedCart_customerEmail_idx" ON "AbandonedCart"("customerEmail");

-- CreateIndex
CREATE INDEX "Offer_abandonedCartId_idx" ON "Offer"("abandonedCartId");

-- CreateIndex
CREATE INDEX "Offer_status_idx" ON "Offer"("status");

-- CreateIndex
CREATE INDEX "Interaction_abandonedCartId_idx" ON "Interaction"("abandonedCartId");

-- CreateIndex
CREATE INDEX "Interaction_agentId_idx" ON "Interaction"("agentId");

-- CreateIndex
CREATE INDEX "ProductMargin_shop_idx" ON "ProductMargin"("shop");

-- CreateIndex
CREATE UNIQUE INDEX "ProductMargin_shop_productId_variantId_key" ON "ProductMargin"("shop", "productId", "variantId");

-- CreateIndex
CREATE UNIQUE INDEX "CashbackConfig_shop_key" ON "CashbackConfig"("shop");

-- CreateIndex
CREATE INDEX "CopilotConversation_abandonedCartId_idx" ON "CopilotConversation"("abandonedCartId");

-- CreateIndex
CREATE INDEX "CopilotConversation_agentId_idx" ON "CopilotConversation"("agentId");
