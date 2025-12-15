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
    // Parse the checkout data
    const checkout = payload as any;

    // Only track if checkout has items and customer info
    if (!checkout.line_items || checkout.line_items.length === 0) {
      return new Response();
    }

    // Check if this checkout already exists
    const existing = await db.abandonedCart.findUnique({
      where: { checkoutId: checkout.id.toString() }
    });

    if (existing) {
      // Update existing record
      await db.abandonedCart.update({
        where: { checkoutId: checkout.id.toString() },
        data: {
          checkoutToken: checkout.token || null,
          checkoutUrl: checkout.abandoned_checkout_url || checkout.web_url || null,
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
    } else {
      // Create new abandoned cart record
      await db.abandonedCart.create({
        data: {
          shop,
          checkoutId: checkout.id.toString(),
          checkoutToken: checkout.token || null,
          checkoutUrl: checkout.abandoned_checkout_url || checkout.web_url || null,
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
          status: "ABANDONED",
          abandonedAt: new Date(),
        }
      });
    }

    console.log(`Tracked checkout ${checkout.id} for shop ${shop}`);
  } catch (error) {
    console.error("Error processing checkout webhook:", error);
  }

  return new Response();
};
