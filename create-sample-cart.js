import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function createSampleCart() {
  // Get the first session to find the shop domain
  const session = await prisma.session.findFirst();

  if (!session) {
    console.error('No session found. Please install the app in a Shopify store first.');
    process.exit(1);
  }

  const shop = session.shop;
  console.log(`Creating sample cart for shop: ${shop}`);

  // Create sample abandoned cart
  const cart = await prisma.abandonedCart.create({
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

  console.log('\n✅ Sample cart created successfully!');
  console.log(`\nCart ID: ${cart.id}`);
  console.log(`\nAccess it in your Shopify app at:`);
  console.log(`Apps → Deal Room → Abandoned Carts → View cart for "John Doe"`);
  console.log(`\nOr directly at: /app/carts/${cart.id}`);

  await prisma.$disconnect();
}

createSampleCart().catch((error) => {
  console.error('Error creating sample cart:', error);
  process.exit(1);
});
