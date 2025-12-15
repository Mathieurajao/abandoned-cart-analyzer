import type { ActionFunctionArgs } from "@remix-run/node";
import { authenticate } from "../shopify.server";

export const action = async ({ request }: ActionFunctionArgs) => {
  const { topic, shop, payload } = await authenticate.webhook(request);

  console.log(`Received ${topic} webhook for ${shop}`);

  try {
    const cart = payload as any;
    console.log(`Cart updated: ${cart.id}`);
  } catch (error) {
    console.error("Error processing cart update webhook:", error);
  }

  return new Response();
};
