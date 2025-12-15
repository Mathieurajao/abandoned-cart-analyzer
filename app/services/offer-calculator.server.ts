import db from "../db.server";
import { calculateCartMargin, type LineItem } from "./margin-calculator.server";
import { calculateCashback } from "./cashback-calculator.server";

export type OfferType =
  | "SHIPPING_DISCOUNT"
  | "ORDER_DISCOUNT"
  | "FREE_GIFT"
  | "GIFT_SET"
  | "GIFT_CARD"
  | "CASHBACK"
  | "COMBO";

export interface OfferOption {
  offerType: OfferType;
  discountType?: "percentage" | "fixed_amount" | "free_shipping";
  discountValue?: number;
  discountCode?: string;
  giftProductId?: string;
  giftProductTitle?: string;
  giftCardValue?: number;
  cashbackValue?: number;
  cashbackMultiplier?: number;
  marginCalculation: {
    originalMargin: number;
    projectedMargin: number;
    marginImpactPercent: number;
    isValid: boolean;
  };
  aiRationale?: string;
}

/**
 * Generate offer options for an abandoned cart
 */
export async function generateOfferOptions(
  shop: string,
  abandonedCartId: string,
  shippingCost: number = 0
): Promise<OfferOption[]> {
  const cart = await db.abandonedCart.findUnique({
    where: { id: abandonedCartId }
  });

  if (!cart) {
    throw new Error("Abandoned cart not found");
  }

  const lineItems: LineItem[] = JSON.parse(cart.lineItems);
  const offers: OfferOption[] = [];

  // 1. Free Shipping Offer
  if (shippingCost > 0) {
    const margin = await calculateCartMargin(shop, lineItems, shippingCost);

    if (margin.isValid) {
      offers.push({
        offerType: "SHIPPING_DISCOUNT",
        discountType: "free_shipping",
        discountValue: shippingCost,
        marginCalculation: {
          originalMargin: margin.originalMargin,
          projectedMargin: margin.projectedMargin,
          marginImpactPercent: margin.marginImpactPercent,
          isValid: margin.isValid,
        },
        aiRationale: "Free shipping removes a common objection and typically has high conversion rates.",
      });
    }
  }

  // 2. Percentage Discounts (5%, 10%, 15%, 20%)
  const percentages = [5, 10, 15, 20];

  for (const percent of percentages) {
    const discountAmount = cart.totalPrice * (percent / 100);
    const margin = await calculateCartMargin(shop, lineItems, discountAmount);

    if (margin.isValid) {
      offers.push({
        offerType: "ORDER_DISCOUNT",
        discountType: "percentage",
        discountValue: percent,
        marginCalculation: {
          originalMargin: margin.originalMargin,
          projectedMargin: margin.projectedMargin,
          marginImpactPercent: margin.marginImpactPercent,
          isValid: margin.isValid,
        },
        aiRationale: `${percent}% off maintains healthy margins while providing meaningful savings.`,
      });
    }
  }

  // 3. Fixed Amount Discounts ($5, $10, $20)
  const fixedAmounts = [5, 10, 20];

  for (const amount of fixedAmounts) {
    // Only offer if it's less than 30% of cart value
    if (amount < cart.totalPrice * 0.3) {
      const margin = await calculateCartMargin(shop, lineItems, amount);

      if (margin.isValid) {
        offers.push({
          offerType: "ORDER_DISCOUNT",
          discountType: "fixed_amount",
          discountValue: amount,
          marginCalculation: {
            originalMargin: margin.originalMargin,
            projectedMargin: margin.projectedMargin,
            marginImpactPercent: margin.marginImpactPercent,
            isValid: margin.isValid,
          },
          aiRationale: `$${amount} off is simple and attractive, especially for price-conscious customers.`,
        });
      }
    }
  }

  // 4. Cashback Offers (5%, 10%)
  const cashbackConfig = await db.cashbackConfig.findUnique({
    where: { shop }
  });

  if (cashbackConfig && cashbackConfig.enabled) {
    const cashbackRates = [5, 10];

    for (const rate of cashbackRates) {
      // Cashback doesn't affect immediate margin (paid later)
      const cashbackValue = calculateCashback(
        cart.totalPrice,
        rate,
        "spend", // Assume best-case multiplier
        cashbackConfig
      );

      const margin = await calculateCartMargin(shop, lineItems, 0);

      offers.push({
        offerType: "CASHBACK",
        cashbackValue,
        cashbackMultiplier: cashbackConfig.spendMultiplier,
        marginCalculation: {
          originalMargin: margin.originalMargin,
          projectedMargin: margin.projectedMargin - cashbackValue, // Account for future cost
          marginImpactPercent: ((margin.projectedMargin - cashbackValue - margin.originalMargin) / margin.originalMargin) * 100,
          isValid: true, // Cashback is deferred
        },
        aiRationale: `${rate}% cashback incentivizes future purchases and builds loyalty.`,
      });
    }
  }

  // 5. Gift Card Offer (10% of cart value as gift card)
  const giftCardValue = cart.totalPrice * 0.1;
  const marginWithGiftCard = await calculateCartMargin(shop, lineItems, 0);

  offers.push({
    offerType: "GIFT_CARD",
    giftCardValue,
    marginCalculation: {
      originalMargin: marginWithGiftCard.originalMargin,
      projectedMargin: marginWithGiftCard.projectedMargin - giftCardValue,
      marginImpactPercent: ((marginWithGiftCard.projectedMargin - giftCardValue - marginWithGiftCard.originalMargin) / marginWithGiftCard.originalMargin) * 100,
      isValid: true,
    },
    aiRationale: "Gift card creates future revenue opportunity while closing current sale.",
  });

  // Sort offers by projected margin (highest first)
  offers.sort((a, b) => b.marginCalculation.projectedMargin - a.marginCalculation.projectedMargin);

  return offers;
}

/**
 * Create and save an offer to the database
 */
export async function createOffer(
  abandonedCartId: string,
  offer: OfferOption
) {
  const newOffer = await db.offer.create({
    data: {
      abandonedCartId,
      offerType: offer.offerType,
      discountType: offer.discountType || null,
      discountValue: offer.discountValue || null,
      giftProductId: offer.giftProductId || null,
      giftProductTitle: offer.giftProductTitle || null,
      giftCardValue: offer.giftCardValue || null,
      cashbackValue: offer.cashbackValue || null,
      cashbackMultiplier: offer.cashbackMultiplier || null,
      originalMargin: offer.marginCalculation.originalMargin,
      projectedMargin: offer.marginCalculation.projectedMargin,
      marginImpactPercent: offer.marginCalculation.marginImpactPercent,
      aiRationale: offer.aiRationale || null,
      status: "PENDING",
    }
  });

  return newOffer;
}

/**
 * Mark an offer as presented to customer
 */
export async function presentOffer(offerId: string) {
  return await db.offer.update({
    where: { id: offerId },
    data: {
      status: "PRESENTED",
      presentedAt: new Date(),
    }
  });
}

/**
 * Mark an offer as accepted
 */
export async function acceptOffer(offerId: string) {
  const offer = await db.offer.update({
    where: { id: offerId },
    data: {
      status: "ACCEPTED",
      acceptedAt: new Date(),
    },
    include: {
      abandonedCart: true,
    }
  });

  // Update cart status to IN_RECOVERY
  await db.abandonedCart.update({
    where: { id: offer.abandonedCartId },
    data: {
      status: "IN_RECOVERY",
    }
  });

  return offer;
}

/**
 * Mark an offer as declined
 */
export async function declineOffer(offerId: string) {
  return await db.offer.update({
    where: { id: offerId },
    data: {
      status: "DECLINED",
      declinedAt: new Date(),
    }
  });
}
