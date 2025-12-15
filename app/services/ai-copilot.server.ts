import Anthropic from "@anthropic-ai/sdk";
import db from "../db.server";
import type { OfferOption } from "./offer-calculator.server";

const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY || "",
});

export interface CopilotContext {
  cartValue: number;
  currency: string;
  products: string[];
  customerName?: string;
  customerEmail?: string;
  previousInteractions?: string[];
  availableOffers?: OfferOption[];
  customerMessage?: string;
  agentMessage?: string;
  interactionType?: string;
}

export interface CopilotResponse {
  suggestion: string;
  reasoning?: string;
  recommendedOffer?: string;
}

/**
 * Get AI suggestion for agent based on conversation context
 */
export async function getAgentSuggestion(
  context: CopilotContext,
  conversationType: "qualification" | "objection" | "negotiation" | "closing" = "qualification"
): Promise<CopilotResponse> {
  const systemPrompt = buildSystemPrompt(conversationType);
  const userPrompt = buildUserPrompt(context);

  try {
    const message = await anthropic.messages.create({
      model: process.env.AI_MODEL || "claude-sonnet-4-5-20250929",
      max_tokens: parseInt(process.env.AI_MAX_TOKENS || "1024"),
      system: systemPrompt,
      messages: [
        {
          role: "user",
          content: userPrompt,
        },
      ],
    });

    const suggestion = message.content[0].type === "text" ? message.content[0].text : "";

    return {
      suggestion,
      reasoning: "AI-generated suggestion based on customer context and sales best practices",
    };
  } catch (error) {
    console.error("Error calling Anthropic API:", error);
    return {
      suggestion: "Unable to generate AI suggestion at this time. Please proceed with standard recovery protocol.",
      reasoning: "API error",
    };
  }
}

/**
 * Build system prompt based on conversation type
 */
function buildSystemPrompt(conversationType: string): string {
  const basePrompt = `You are an expert sales assistant helping customer service agents recover abandoned shopping carts. Your role is to:

1. Help agents qualify customers and understand their objections
2. Suggest empathetic, natural responses that build rapport
3. Recommend the best offer based on customer needs and margins
4. Guide agents to close the sale effectively

Keep responses concise (2-3 sentences max) and conversational. Focus on addressing customer concerns while moving toward a purchase decision.`;

  const typeSpecificPrompts = {
    qualification: `
Current Focus: QUALIFICATION
Help the agent understand why the customer abandoned their cart. Ask discovery questions about:
- Budget concerns
- Product fit/features
- Timing/urgency
- Shipping costs
- Trust/credibility concerns`,

    objection: `
Current Focus: OBJECTION HANDLING
The customer has raised an objection. Help the agent:
- Acknowledge the concern empathetically
- Provide reassurance or solutions
- Reframe objections as opportunities
- Keep the conversation moving forward`,

    negotiation: `
Current Focus: NEGOTIATION
The customer is interested but needs an incentive. Help the agent:
- Present offers strategically (start smaller, escalate if needed)
- Emphasize value, not just price
- Create urgency without being pushy
- Position offers as exclusive or time-limited`,

    closing: `
Current Focus: CLOSING
The customer is ready to buy. Help the agent:
- Confirm the decision
- Simplify next steps
- Handle last-minute concerns quickly
- Create positive momentum toward checkout`,
  };

  return basePrompt + (typeSpecificPrompts[conversationType as keyof typeof typeSpecificPrompts] || "");
}

/**
 * Build user prompt with cart context
 */
function buildUserPrompt(context: CopilotContext): string {
  let prompt = `Customer Context:
- Cart Value: ${context.currency} ${context.cartValue.toFixed(2)}
- Products: ${context.products.join(", ")}`;

  if (context.customerName) {
    prompt += `\n- Customer Name: ${context.customerName}`;
  }

  if (context.customerEmail) {
    prompt += `\n- Customer Email: ${context.customerEmail}`;
  }

  if (context.previousInteractions && context.previousInteractions.length > 0) {
    prompt += `\n\nPrevious Conversation:\n${context.previousInteractions.join("\n")}`;
  }

  if (context.customerMessage) {
    prompt += `\n\nCustomer just said: "${context.customerMessage}"`;
  }

  if (context.availableOffers && context.availableOffers.length > 0) {
    prompt += `\n\nAvailable Offers (in order of profitability):`;
    context.availableOffers.slice(0, 5).forEach((offer, idx) => {
      let offerDesc = "";
      if (offer.offerType === "SHIPPING_DISCOUNT") {
        offerDesc = "Free shipping";
      } else if (offer.offerType === "ORDER_DISCOUNT") {
        if (offer.discountType === "percentage") {
          offerDesc = `${offer.discountValue}% off entire order`;
        } else {
          offerDesc = `$${offer.discountValue} off entire order`;
        }
      } else if (offer.offerType === "CASHBACK") {
        offerDesc = `$${offer.cashbackValue?.toFixed(2)} cashback`;
      } else if (offer.offerType === "GIFT_CARD") {
        offerDesc = `$${offer.giftCardValue?.toFixed(2)} gift card`;
      }

      prompt += `\n${idx + 1}. ${offerDesc} (Margin: $${offer.marginCalculation.projectedMargin.toFixed(2)})`;
    });
  }

  prompt += `\n\nWhat should the agent say next? Provide a brief, empathetic response.`;

  return prompt;
}

/**
 * Save copilot conversation to database
 */
export async function saveCopilotConversation(
  abandonedCartId: string,
  agentId: string | undefined,
  messages: Array<{ role: string; content: string }>,
  suggestions: Array<{ suggestion: string; timestamp: Date }>
) {
  const existing = await db.copilotConversation.findFirst({
    where: {
      abandonedCartId,
      agentId: agentId || null,
      sessionEnded: null,
    },
    orderBy: { sessionStarted: "desc" },
  });

  if (existing) {
    // Update existing session
    await db.copilotConversation.update({
      where: { id: existing.id },
      data: {
        messages: JSON.stringify(messages),
        suggestions: JSON.stringify(suggestions),
      },
    });
  } else {
    // Create new session
    await db.copilotConversation.create({
      data: {
        abandonedCartId,
        agentId: agentId || null,
        messages: JSON.stringify(messages),
        suggestions: JSON.stringify(suggestions),
      },
    });
  }
}

/**
 * End copilot session
 */
export async function endCopilotSession(abandonedCartId: string, agentId?: string) {
  const session = await db.copilotConversation.findFirst({
    where: {
      abandonedCartId,
      agentId: agentId || null,
      sessionEnded: null,
    },
    orderBy: { sessionStarted: "desc" },
  });

  if (session) {
    await db.copilotConversation.update({
      where: { id: session.id },
      data: { sessionEnded: new Date() },
    });
  }
}

/**
 * Get best offer recommendation based on customer context
 */
export async function recommendOffer(
  context: CopilotContext,
  offers: OfferOption[]
): Promise<OfferOption | null> {
  if (offers.length === 0) return null;

  // Simple heuristic for now:
  // 1. If customer mentioned shipping costs, recommend free shipping
  // 2. If customer is price-sensitive, recommend percentage discount
  // 3. Otherwise, recommend highest margin offer

  const customerMessage = context.customerMessage?.toLowerCase() || "";

  // Check for shipping concerns
  if (customerMessage.includes("shipping") || customerMessage.includes("delivery")) {
    const shippingOffer = offers.find(o => o.offerType === "SHIPPING_DISCOUNT");
    if (shippingOffer) return shippingOffer;
  }

  // Check for price concerns
  if (
    customerMessage.includes("expensive") ||
    customerMessage.includes("price") ||
    customerMessage.includes("cost") ||
    customerMessage.includes("afford")
  ) {
    const percentageOffer = offers.find(
      o => o.offerType === "ORDER_DISCOUNT" && o.discountType === "percentage"
    );
    if (percentageOffer) return percentageOffer;
  }

  // Default: return highest margin offer
  return offers[0];
}
