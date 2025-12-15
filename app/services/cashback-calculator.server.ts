import db from "../db.server";

export type CashbackUsageMethod = "spend" | "gift" | "withdraw";

export interface CashbackCalculation {
  baseCashback: number;
  multiplier: number;
  finalCashback: number;
  usageMethod: CashbackUsageMethod;
}

/**
 * Calculate cashback value based on order total and usage method
 */
export function calculateCashback(
  orderTotal: number,
  cashbackRate: number,
  usageMethod: CashbackUsageMethod,
  config?: {
    spendMultiplier: number;
    giftMultiplier: number;
    withdrawMultiplier: number;
  }
): number {
  const defaultMultipliers = {
    spendMultiplier: 1.0,
    giftMultiplier: 0.8,
    withdrawMultiplier: 0.5,
  };

  const multipliers = config || defaultMultipliers;

  const baseCashback = orderTotal * (cashbackRate / 100);

  let multiplier = 1.0;
  switch (usageMethod) {
    case "spend":
      multiplier = multipliers.spendMultiplier;
      break;
    case "gift":
      multiplier = multipliers.giftMultiplier;
      break;
    case "withdraw":
      multiplier = multipliers.withdrawMultiplier;
      break;
  }

  return baseCashback * multiplier;
}

/**
 * Get all cashback scenarios for an order
 */
export async function getCashbackScenarios(
  shop: string,
  orderTotal: number,
  customRate?: number
): Promise<CashbackCalculation[]> {
  const config = await db.cashbackConfig.findUnique({
    where: { shop }
  });

  if (!config || !config.enabled) {
    return [];
  }

  const rate = customRate || config.baseRate;
  const baseCashback = orderTotal * (rate / 100);

  const scenarios: CashbackCalculation[] = [
    {
      baseCashback,
      multiplier: config.spendMultiplier,
      finalCashback: calculateCashback(orderTotal, rate, "spend", config),
      usageMethod: "spend",
    },
    {
      baseCashback,
      multiplier: config.giftMultiplier,
      finalCashback: calculateCashback(orderTotal, rate, "gift", config),
      usageMethod: "gift",
    },
    {
      baseCashback,
      multiplier: config.withdrawMultiplier,
      finalCashback: calculateCashback(orderTotal, rate, "withdraw", config),
      usageMethod: "withdraw",
    },
  ];

  return scenarios;
}

/**
 * Get or create cashback configuration for a shop
 */
export async function getOrCreateCashbackConfig(shop: string) {
  let config = await db.cashbackConfig.findUnique({
    where: { shop }
  });

  if (!config) {
    config = await db.cashbackConfig.create({
      data: {
        shop,
        baseRate: 5.0,
        spendMultiplier: 1.0,
        giftMultiplier: 0.8,
        withdrawMultiplier: 0.5,
        enabled: true,
        expirationDays: 365,
      }
    });
  }

  return config;
}

/**
 * Update cashback configuration
 */
export async function updateCashbackConfig(
  shop: string,
  updates: {
    baseRate?: number;
    spendMultiplier?: number;
    giftMultiplier?: number;
    withdrawMultiplier?: number;
    enabled?: boolean;
    expirationDays?: number;
  }
) {
  return await db.cashbackConfig.update({
    where: { shop },
    data: updates,
  });
}

/**
 * Calculate cashback value presentation text
 */
export function formatCashbackOffer(
  orderTotal: number,
  rate: number,
  config: {
    spendMultiplier: number;
    giftMultiplier: number;
    withdrawMultiplier: number;
  }
): string {
  const spendCashback = calculateCashback(orderTotal, rate, "spend", config);
  const giftCashback = calculateCashback(orderTotal, rate, "gift", config);
  const withdrawCashback = calculateCashback(orderTotal, rate, "withdraw", config);

  return `Get ${rate}% cashback on your purchase:
  • $${spendCashback.toFixed(2)} if you spend it in our store (${config.spendMultiplier}x multiplier)
  • $${giftCashback.toFixed(2)} if you gift it to someone (${config.giftMultiplier}x multiplier)
  • $${withdrawCashback.toFixed(2)} if you withdraw as cash (${config.withdrawMultiplier}x multiplier)`;
}
