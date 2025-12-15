import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const cart = await db.abandonedCart.findFirst({
    where: {
      id: params.id,
      shop,
    },
    include: {
      offers: {
        orderBy: { createdAt: "desc" },
      },
      interactions: {
        orderBy: { createdAt: "desc" },
        take: 10,
      },
    },
  });

  if (!cart) {
    return json({ error: "Cart not found" }, { status: 404 });
  }

  const lineItems = JSON.parse(cart.lineItems);

  return json({
    success: true,
    cart: {
      id: cart.id,
      customerName: cart.customerFirstName,
      totalPrice: cart.totalPrice,
      status: cart.status,
      lineItemCount: lineItems.length,
    },
  });
};
