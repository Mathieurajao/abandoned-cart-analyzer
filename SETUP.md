# Abandoned Cart Recovery App - Setup Guide

## Overview

This Shopify app provides **real-time abandoned cart recovery** with AI-powered deal-making capabilities for customer service agents. Built with Remix, Prisma, and Anthropic's Claude AI.

## Features

### 1. Real-Time Margin Calculation
- Calculate profit margins instantly when negotiating with customers
- Assess multiple offer options while maintaining profitability
- Configure minimum margin thresholds per product

### 2. Flexible Offer System
Agents can offer combinations of:
- **Shipping discounts** - Free or reduced shipping
- **Order discounts** - Percentage or fixed amount off
- **Free gifts** - Add complimentary products
- **Gift sets** - Bundle multiple free items
- **Gift cards** - Provide store credit
- **Cashback** - Variable cashback based on usage

### 3. Cashback with Multipliers
- Base cashback rate (default: 5%)
- **Spend multiplier** (1.0x) - Use in store
- **Gift multiplier** (0.8x) - Gift to someone
- **Withdraw multiplier** (0.5x) - Cash out

### 4. AI Copilot (Claude Integration)
Helps agents:
- Qualify the customer (understand objections)
- Educate them about products/value
- Guide the conversation flow
- Close the sale effectively

## Technology Stack

- **Framework**: Remix (React Router v7)
- **Database**: SQLite (Prisma ORM)
- **Shopify Integration**: @shopify/shopify-app-remix
- **UI**: Polaris (Shopify's design system)
- **AI**: Anthropic Claude API (@anthropic-ai/sdk)
- **Language**: TypeScript

## Project Structure

```
abandoned-cart-app/
├── app/
│   ├── routes/              # Remix routes
│   ├── db.server.ts         # Database connection
│   └── shopify.server.ts    # Shopify API configuration
├── prisma/
│   ├── schema.prisma        # Database schema
│   └── migrations/          # Database migrations
├── shopify.app.toml         # Shopify app configuration
├── .env.example             # Environment variables template
└── package.json             # Dependencies
```

## Database Schema

### Key Models:

1. **AbandonedCart**
   - Tracks abandoned checkouts
   - Customer information
   - Cart financial details
   - Recovery status

2. **Offer**
   - Discount configurations
   - Gift/gift card details
   - Margin calculations (original, projected, impact)
   - Cashback settings

3. **Interaction**
   - Agent-customer conversations
   - AI suggestions
   - Qualification data

4. **ProductMargin**
   - Product cost vs retail price
   - Margin percentage
   - Min/max discount rules

5. **CashbackConfig**
   - Base rate and multipliers
   - Program settings

6. **CopilotConversation**
   - AI conversation history
   - Suggestions tracking

## Setup Instructions

### Prerequisites

- Node.js v18.20+ (v20+ recommended for Polaris v13)
- Shopify Partner account
- Anthropic API key

### 1. Environment Setup

Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```

Fill in your credentials:
```env
SHOPIFY_API_KEY=your_shopify_api_key
SHOPIFY_API_SECRET=your_shopify_api_secret
ANTHROPIC_API_KEY=your_anthropic_api_key
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Database Setup

The database is already initialized. To reset or update:
```bash
npm run prisma migrate dev
npm run prisma generate
```

### 4. Run the App

```bash
npm run dev
```

This will:
- Start the Shopify CLI
- Create a tunnel for local development
- Prompt you to select/create an app in your Partner dashboard
- Launch the development server

## Shopify Configuration

### Required Scopes

The app requests these permissions (configured in [shopify.app.toml](shopify.app.toml)):

- `read_checkouts` / `write_checkouts` - Track abandoned carts
- `read_orders` / `write_orders` - Track conversions
- `read_products` / `write_products` - Access product data
- `read_price_rules` / `write_price_rules` - Create discounts
- `read_discounts` / `write_discounts` - Manage discount codes
- `read_customers` / `write_customers` - Customer information
- `read_gift_cards` / `write_gift_cards` - Gift card offers

### Webhooks Configured

- `carts/create` - New cart created
- `carts/update` - Cart updated
- `checkouts/create` - Checkout started
- `checkouts/update` - Checkout updated
- `orders/create` - Order completed (conversion tracking)
- GDPR compliance webhooks (required for public apps)

## Next Steps: Implementation

### To complete the app, you need to implement:

1. **Webhook Handlers** ([app/routes/webhooks.*.tsx](app/routes/webhooks.*.tsx))
   - Process abandoned cart webhooks
   - Save cart data to database
   - Track conversions

2. **Margin Calculator Service**
   - Calculate current margin from product costs
   - Compute projected margin after discount
   - Validate offers against min margin rules

3. **Offer Calculator Service**
   - Generate offer combinations
   - Calculate discount impacts
   - Compute cashback values

4. **AI Copilot Integration**
   - Connect to Anthropic API
   - Provide conversation context
   - Generate agent suggestions

5. **Agent Dashboard** ([app/routes/app.*.tsx](app/routes/app.*.tsx))
   - List abandoned carts
   - Cart details view
   - Offer calculator interface
   - Conversation interface with AI copilot
   - Real-time margin display

## API Endpoints to Build

### Admin Routes
- `GET /app/carts` - List abandoned carts
- `GET /app/carts/:id` - Cart details
- `POST /app/carts/:id/offers` - Calculate offer options
- `POST /app/carts/:id/apply-offer` - Apply selected offer
- `POST /app/copilot/suggest` - Get AI suggestion

### Webhook Routes
- `POST /webhooks/carts/create` - Cart created
- `POST /webhooks/carts/update` - Cart updated
- `POST /webhooks/checkouts/create` - Checkout created
- `POST /webhooks/checkouts/update` - Checkout updated
- `POST /webhooks/orders/create` - Order created

## Margin Calculation Example

```typescript
// Pseudocode for margin calculation
function calculateOfferMargin(cart, offer) {
  const originalRevenue = cart.totalPrice;
  const originalCost = sumProductCosts(cart.lineItems);
  const originalMargin = originalRevenue - originalCost;

  let discountAmount = 0;
  if (offer.type === 'PERCENTAGE') {
    discountAmount = originalRevenue * (offer.value / 100);
  } else if (offer.type === 'FIXED') {
    discountAmount = offer.value;
  }

  const projectedRevenue = originalRevenue - discountAmount;
  const projectedMargin = projectedRevenue - originalCost;
  const marginImpactPercent = ((projectedMargin - originalMargin) / originalMargin) * 100;

  return {
    originalMargin,
    projectedMargin,
    marginImpactPercent,
    isValid: (projectedMargin / projectedRevenue) >= minMarginPercent
  };
}
```

## Cashback Calculation Example

```typescript
// Pseudocode for cashback calculation
function calculateCashback(orderTotal, usageMethod = 'spend') {
  const config = getCashbackConfig();
  const baseCashback = orderTotal * (config.baseRate / 100);

  const multipliers = {
    spend: config.spendMultiplier,    // 1.0x
    gift: config.giftMultiplier,      // 0.8x
    withdraw: config.withdrawMultiplier // 0.5x
  };

  return baseCashback * multipliers[usageMethod];
}
```

## AI Copilot Integration Example

```typescript
import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY
});

async function getAgentSuggestion(context) {
  const message = await anthropic.messages.create({
    model: 'claude-sonnet-4-5-20250929',
    max_tokens: 1024,
    messages: [{
      role: 'user',
      content: `You are an expert sales assistant helping recover an abandoned cart.

      Customer Context:
      - Cart Value: $${context.cartValue}
      - Products: ${context.products.join(', ')}
      - Customer Message: "${context.customerMessage}"

      Available Offers:
      ${context.availableOffers.map(o => `- ${o.type}: ${o.description}`).join('\n')}

      What should the agent say next? Provide a brief, empathetic response that addresses the customer's concern and guides toward closing the sale.`
    }]
  });

  return message.content[0].text;
}
```

## Testing

1. **Create test abandoned carts** in your development store
2. **Trigger webhooks** using Shopify CLI:
   ```bash
   shopify webhook trigger --topic=checkouts/create
   ```
3. **Test the dashboard** by accessing the app in your store admin

## Deployment

When ready for production:

1. Update environment variables for production
2. Deploy to a hosting platform (Fly.io, Heroku, Vercel)
3. Run migrations: `npm run setup`
4. Deploy: `npm run deploy`

See [Shopify deployment docs](https://shopify.dev/docs/apps/deployment/web) for detailed instructions.

## Resources

- [Shopify App Remix Docs](https://shopify.dev/docs/api/shopify-app-remix)
- [Anthropic API Docs](https://docs.anthropic.com/)
- [Prisma Docs](https://www.prisma.io/docs)
- [Shopify Webhooks](https://shopify.dev/docs/apps/build/webhooks)
- [Polaris Design System](https://polaris.shopify.com/)

## Support

For issues or questions:
1. Check [README.md](README.md) for general Shopify app guidance
2. Review Shopify's [troubleshooting guide](https://shopify.dev/docs/apps/tools/cli/troubleshooting)
3. Consult the [Anthropic documentation](https://docs.anthropic.com/)

## License

This app template is provided as-is for your Shopify app development.
