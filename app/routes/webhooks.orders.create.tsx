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
    const order = payload as any;

    // Try to find the abandoned cart by checkout ID or customer email
    let cart = null;

    if (order.checkout_id) {
      cart = await db.abandonedCart.findUnique({
        where: { checkoutId: order.checkout_id.toString() }
      });
    }

    // If not found by checkout ID, try customer email
    if (!cart && order.email) {
      const carts = await db.abandonedCart.findMany({
        where: {
          customerEmail: order.email,
          status: { in: ["ABANDONED", "CONTACTED", "IN_RECOVERY"] }
        },
        orderBy: { createdAt: "desc" },
        take: 1
      });

      if (carts.length > 0) {
        cart = carts[0];
      }
    }

    // Mark the cart as converted
    if (cart) {
      await db.abandonedCart.update({
        where: { id: cart.id },
        data: {
          status: "CONVERTED",
          convertedOrderId: order.id.toString(),
          recoveredAt: new Date(),
        }
      });

      console.log(`Marked cart ${cart.id} as CONVERTED (Order ${order.id})`);
    }
  } catch (error) {
    console.error("Error processing order create webhook:", error);
  }

  return new Response();
};
