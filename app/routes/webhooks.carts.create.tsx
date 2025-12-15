import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { topic, shop, payload } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  try {
    const cart = payload as any;

    // Note: Cart webhooks have limited data compared to checkout webhooks
    // This is mainly for tracking early-stage abandonment
    console.log(`Cart created: ${cart.id}`);
  } catch (error) {
    console.error("Error processing cart create webhook:", error);
  }

  return new Response();
};
