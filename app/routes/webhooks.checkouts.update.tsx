import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { topic, shop, session, admin, payload } = await authenticate.webhook(request);

  if (!admin) {
    throw new Response();
  }

  console.log(`Received ${topic} webhook for ${shop}`);

  try {
    const checkout = payload as any;

    // Find existing cart
    const existingCart = await db.abandonedCart.findUnique({
      where: { checkoutId: checkout.id.toString() }
    });

    if (existingCart) {
      // Update the cart with latest info
      await db.abandonedCart.update({
        where: { checkoutId: checkout.id.toString() },
        data: {
          checkoutToken: checkout.token || null,
          cartToken: checkout.cart_token || null,
          customerEmail: checkout.email || checkout.customer?.email || null,
          customerPhone: checkout.phone || checkout.customer?.phone || null,
          customerId: checkout.customer?.id?.toString() || null,
          customerFirstName: checkout.customer?.first_name || null,
          customerLastName: checkout.customer?.last_name || null,
          subtotalPrice: parseFloat(checkout.subtotal_price || 0),
          totalPrice: parseFloat(checkout.total_price || 0),
          totalTax: checkout.total_tax ? parseFloat(checkout.total_tax) : null,
          currency: checkout.currency || "USD",
          lineItems: JSON.stringify(checkout.line_items),
          updatedAt: new Date(),
        }
      });
    }
  } catch (error) {
    console.error("Error processing checkout update webhook:", error);
  }

  return new Response();
};
