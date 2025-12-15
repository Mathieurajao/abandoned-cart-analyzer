import db from "../db.server";

export interface LineItem {
  product_id: string;
  variant_id?: string;
  quantity: number;
  price: string;
  title: string;
}

export interface MarginCalculation {
  originalMargin: number;
  originalMarginPercent: number;
  projectedMargin: number;
  projectedMarginPercent: number;
  marginImpact: number;
  marginImpactPercent: number;
  isValid: boolean;
  totalCost: number;
  totalRevenue: number;
  projectedRevenue: number;
}

/**
 * Calculate the margin for a cart with line items
 */
export async function calculateCartMargin(
  shop: string,
  lineItems: LineItem[],
  discountAmount: number = 0
): Promise<MarginCalculation> {
  let totalCost = 0;
  let totalRevenue = 0;

  // Calculate cost and revenue for each line item
  for (const item of lineItems) {
    const productId = item.product_id.toString();
    const variantId = item.variant_id?.toString();
    const quantity = item.quantity;
    const itemRevenue = parseFloat(item.price) * quantity;

    // Try to find margin configuration for this product/variant
    let marginConfig = await db.productMargin.findFirst({
      where: {
        shop,
        productId,
        variantId: variantId || null,
      }
    });

    // If no specific variant config, try product-level config
    if (!marginConfig && variantId) {
      marginConfig = await db.productMargin.findFirst({
        where: {
          shop,
          productId,
          variantId: null,
        }
      });
    }

    if (marginConfig) {
      const itemCost = marginConfig.costPrice * quantity;
      totalCost += itemCost;
    } else {
      // If no margin config exists, assume a default 40% margin (60% cost ratio)
      // This is a fallback - merchants should configure actual costs
      const estimatedCost = itemRevenue * 0.6;
      totalCost += estimatedCost;

      console.warn(`No margin config for product ${productId}, variant ${variantId}. Using estimated cost.`);
    }

    totalRevenue += itemRevenue;
  }

  // Calculate original margin
  const originalMargin = totalRevenue - totalCost;
  const originalMarginPercent = (originalMargin / totalRevenue) * 100;

  // Calculate projected margin after discount
  const projectedRevenue = totalRevenue - discountAmount;
  const projectedMargin = projectedRevenue - totalCost;
  const projectedMarginPercent = (projectedMargin / projectedRevenue) * 100;

  // Calculate margin impact
  const marginImpact = projectedMargin - originalMargin;
  const marginImpactPercent = ((projectedMargin - originalMargin) / originalMargin) * 100;

  // Get minimum margin threshold (use first product's config or default 20%)
  const firstProductId = lineItems[0]?.product_id.toString();
  let minMarginPercent = 20;

  if (firstProductId) {
    const config = await db.productMargin.findFirst({
      where: { shop, productId: firstProductId }
    });
    if (config) {
      minMarginPercent = config.minMarginPercent;
    }
  }

  // Check if projected margin meets minimum threshold
  const isValid = projectedMarginPercent >= minMarginPercent && projectedMargin > 0;

  return {
    originalMargin,
    originalMarginPercent,
    projectedMargin,
    projectedMarginPercent,
    marginImpact,
    marginImpactPercent,
    isValid,
    totalCost,
    totalRevenue,
    projectedRevenue,
  };
}

/**
 * Get or create default margin configuration for a product
 */
export async function getOrCreateProductMargin(
  shop: string,
  productId: string,
  variantId: string | null,
  retailPrice: number,
  productTitle?: string,
  variantTitle?: string,
  sku?: string
) {
  let margin = await db.productMargin.findFirst({
    where: {
      shop,
      productId,
      variantId: variantId || null,
    }
  });

  if (!margin) {
    // Create default margin config (assuming 40% margin as default)
    const estimatedCost = retailPrice * 0.6;
    const marginPercent = 40;

    margin = await db.productMargin.create({
      data: {
        shop,
        productId,
        variantId: variantId || null,
        costPrice: estimatedCost,
        retailPrice,
        marginPercent,
        minMarginPercent: 20,
        maxDiscountPercent: 30,
        productTitle: productTitle || null,
        variantTitle: variantTitle || null,
        sku: sku || null,
      }
    });

    console.log(`Created default margin config for product ${productId}`);
  }

  return margin;
}

/**
 * Update product margin configuration
 */
export async function updateProductMargin(
  shop: string,
  productId: string,
  variantId: string | null,
  costPrice: number,
  retailPrice: number
) {
  const marginPercent = ((retailPrice - costPrice) / retailPrice) * 100;

  const margin = await db.productMargin.upsert({
    where: {
      shop_productId_variantId: {
        shop,
        productId,
        variantId: variantId || null,
      }
    },
    create: {
      shop,
      productId,
      variantId: variantId || null,
      costPrice,
      retailPrice,
      marginPercent,
      minMarginPercent: 20,
      maxDiscountPercent: 30,
    },
    update: {
      costPrice,
      retailPrice,
      marginPercent,
    }
  });

  return margin;
}
