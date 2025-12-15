import type { LoaderFunctionArgs } from "@remix-run/node";
import { json, redirect } from "@remix-run/node";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  // Create sample abandoned cart
  const cart = await db.abandonedCart.create({
    data: {
      shop: shop,
      checkoutId: 'sample-' + Date.now(),
      checkoutToken: 'sample-token-' + Date.now(),
      checkoutUrl: 'https://checkout.shopify.com/sample',
      cartToken: 'sample-cart-token',
      customerEmail: 'customer@example.com',
      customerPhone: '+1234567890',
      customerId: 'sample-customer-id',
      customerFirstName: 'John',
      customerLastName: 'Doe',
      subtotalPrice: 99.99,
      totalPrice: 109.99,
      totalTax: 10.00,
      currency: 'USD',
      lineItems: JSON.stringify([
        {
          title: 'Sample Product 1',
          quantity: 2,
          price: '29.99',
          variant_id: '12345',
        },
        {
          title: 'Sample Product 2',
          quantity: 1,
          price: '39.99',
          variant_id: '67890',
        }
      ]),
      status: 'ABANDONED',
      abandonedAt: new Date(),
      contactAttempts: 0,
    },
  });

  // Redirect to the newly created cart
  return redirect(`/app/carts/${cart.id}`);
};

export default function CreateSample() {
  return null;
}
