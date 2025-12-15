import { authenticate } from "../shopify.server";

export interface CreateDiscountCodeParams {
  shop: string;
  request: Request;
  offerType: "SHIPPING_DISCOUNT" | "ORDER_DISCOUNT" | "GIFT_CARD";
  discountValue: number;
  discountType?: "percentage" | "fixed_amount";
  cartId: string;
  customerEmail?: string;
}

export interface DiscountCodeResult {
  code: string;
  shopifyDiscountId: string;
  offerType: string;
  discountValue: number;
  expiresAt?: string;
}

/**
 * Creates a discount code in Shopify for a specific offer
 */
export async function createDiscountCode(
  params: CreateDiscountCodeParams
): Promise<DiscountCodeResult> {
  const { admin } = await authenticate.admin(params.request);

  const {
    offerType,
    discountValue,
    discountType = "percentage",
    cartId,
    customerEmail,
  } = params;

  // Generate a unique code
  const timestamp = Date.now().toString(36).toUpperCase();
  const randomStr = Math.random().toString(36).substring(2, 6).toUpperCase();
  const code = `CART${timestamp}${randomStr}`;

  // Set expiration to 7 days from now
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + 7);
  const expiresAtISO = expiresAt.toISOString();

  let discountResponse;

  if (offerType === "SHIPPING_DISCOUNT") {
    // Create free shipping discount
    const mutation = `
      mutation discountCodeBasicCreate($basicCodeDiscount: DiscountCodeBasicInput!) {
        discountCodeBasicCreate(basicCodeDiscount: $basicCodeDiscount) {
          codeDiscountNode {
            id
            codeDiscount {
              ... on DiscountCodeBasic {
                title
                codes(first: 1) {
                  edges {
                    node {
                      code
                    }
                  }
                }
              }
            }
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    discountResponse = await admin.graphql(mutation, {
      variables: {
        basicCodeDiscount: {
          title: `Free Shipping - Cart Recovery ${cartId.substring(0, 8)}`,
          code: code,
          startsAt: new Date().toISOString(),
          endsAt: expiresAtISO,
          customerSelection: {
            all: true,
          },
          customerGets: {
            value: {
              discountOnQuantity: {
                quantity: "1",
                effect: {
                  percentage: 0,
                },
              },
            },
            items: {
              all: true,
            },
          },
          appliesOncePerCustomer: true,
          usageLimit: 1,
        },
      },
    });
  } else if (offerType === "ORDER_DISCOUNT") {
    // Create order discount (percentage or fixed amount)
    const mutation = `
      mutation discountCodeBasicCreate($basicCodeDiscount: DiscountCodeBasicInput!) {
        discountCodeBasicCreate(basicCodeDiscount: $basicCodeDiscount) {
          codeDiscountNode {
            id
            codeDiscount {
              ... on DiscountCodeBasic {
                title
                codes(first: 1) {
                  edges {
                    node {
                      code
                    }
                  }
                }
              }
            }
          }
          userErrors {
            field
            message
          }
        }
      }
    `;

    const valueInput =
      discountType === "percentage"
        ? { percentage: discountValue / 100 }
        : { fixedAmount: { amount: discountValue.toString() } };

    discountResponse = await admin.graphql(mutation, {
      variables: {
        basicCodeDiscount: {
          title: `${discountValue}${discountType === "percentage" ? "%" : "$"} Off - Cart Recovery ${cartId.substring(0, 8)}`,
          code: code,
          startsAt: new Date().toISOString(),
          endsAt: expiresAtISO,
          customerSelection: {
            all: true,
          },
          customerGets: {
            value: valueInput,
            items: {
              all: true,
            },
          },
          appliesOncePerCustomer: true,
          usageLimit: 1,
        },
      },
    });
  }

  const responseJson = await discountResponse!.json();
  const data = responseJson.data?.discountCodeBasicCreate;

  if (data?.userErrors && data.userErrors.length > 0) {
    throw new Error(
      `Failed to create discount: ${data.userErrors.map((e: any) => e.message).join(", ")}`
    );
  }

  const discountId = data?.codeDiscountNode?.id;
  if (!discountId) {
    throw new Error("Failed to create discount code");
  }

  return {
    code,
    shopifyDiscountId: discountId,
    offerType,
    discountValue,
    expiresAt: expiresAtISO,
  };
}

/**
 * Gets the checkout URL with the discount code applied
 */
export function getCheckoutUrlWithDiscount(
  checkoutUrl: string,
  discountCode: string
): string {
  const url = new URL(checkoutUrl);
  url.searchParams.set("discount", discountCode);
  return url.toString();
}
