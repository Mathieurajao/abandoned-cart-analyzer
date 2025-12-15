// Email and SMS templates with merge field support

export interface TemplateMergeFields {
  customerFirstName?: string;
  customerEmail?: string;
  discountCode: string;
  discountValue: string;
  checkoutUrl: string;
  cartTotal: string;
  expiryDate: string;
  productNames: string;
}

export interface MessageTemplate {
  id: string;
  name: string;
  type: "EMAIL" | "SMS";
  subject?: string; // For emails
  body: string;
  category: "SHIPPING" | "DISCOUNT" | "CASHBACK" | "GIFT_CARD";
}

// Predefined templates
export const emailTemplates: MessageTemplate[] = [
  {
    id: "free-shipping-email",
    name: "Free Shipping Offer",
    type: "EMAIL",
    category: "SHIPPING",
    subject: "{{customerFirstName}}, we'll cover shipping for you! 📦",
    body: `Hi {{customerFirstName}},

We noticed you left {{productNames}} in your cart. We want to make it easy for you to complete your order!

🎁 **Special Offer: FREE SHIPPING**
Use code: **{{discountCode}}**

Your cart total: {{cartTotal}}
✅ You save: {{discountValue}} on shipping

Complete your order here:
{{checkoutUrl}}

This offer expires on {{expiryDate}}, so don't wait!

Happy shopping,
Your Store Team`,
  },
  {
    id: "percentage-discount-email",
    name: "Percentage Discount Offer",
    type: "EMAIL",
    category: "DISCOUNT",
    subject: "{{customerFirstName}}, save {{discountValue}} on your order!",
    body: `Hi {{customerFirstName}},

Still thinking about {{productNames}}?

We'd love to help you complete your purchase with a special discount just for you!

💰 **Save {{discountValue}} with code: {{discountCode}}**

Your cart: {{cartTotal}}
After discount: You'll save big!

Complete your order now:
{{checkoutUrl}}

⏰ Hurry! This exclusive offer expires {{expiryDate}}.

Best regards,
Your Store Team`,
  },
  {
    id: "cashback-email",
    name: "Cashback Reward Offer",
    type: "EMAIL",
    category: "CASHBACK",
    subject: "Earn {{discountValue}} cashback on your order!",
    body: `Hi {{customerFirstName}},

Complete your purchase and earn {{discountValue}} in store credit!

🎯 **Cashback Offer Details:**
- Cart total: {{cartTotal}}
- Earn: {{discountValue}} in store credit
- Use your credit on future purchases

Complete your order here:
{{checkoutUrl}}

This cashback offer expires on {{expiryDate}}.

Happy shopping,
Your Store Team`,
  },
];

export const smsTemplates: MessageTemplate[] = [
  {
    id: "free-shipping-sms",
    name: "Free Shipping SMS",
    type: "SMS",
    category: "SHIPPING",
    body: `Hi {{customerFirstName}}! We'll cover shipping on your {{cartTotal}} order. Use code {{discountCode}} by {{expiryDate}}: {{checkoutUrl}}`,
  },
  {
    id: "discount-sms",
    name: "Discount SMS",
    type: "SMS",
    category: "DISCOUNT",
    body: `{{customerFirstName}}, save {{discountValue}} on your order! Code: {{discountCode}} Expires {{expiryDate}}. Shop now: {{checkoutUrl}}`,
  },
  {
    id: "cashback-sms",
    name: "Cashback SMS",
    type: "SMS",
    category: "CASHBACK",
    body: `Earn {{discountValue}} cashback! Complete your {{cartTotal}} order by {{expiryDate}}: {{checkoutUrl}}`,
  },
];

/**
 * Merge fields into template
 */
export function renderTemplate(
  template: string,
  fields: TemplateMergeFields
): string {
  let rendered = template;

  // Replace all merge fields
  Object.entries(fields).forEach(([key, value]) => {
    const regex = new RegExp(`{{${key}}}`, "g");
    rendered = rendered.replace(regex, value || "");
  });

  // Remove any remaining unreplaced fields
  rendered = rendered.replace(/{{[^}]+}}/g, "");

  return rendered;
}

/**
 * Get template by ID
 */
export function getTemplateById(templateId: string): MessageTemplate | null {
  const allTemplates = [...emailTemplates, ...smsTemplates];
  return allTemplates.find((t) => t.id === templateId) || null;
}

/**
 * Get templates by type
 */
export function getTemplatesByType(type: "EMAIL" | "SMS"): MessageTemplate[] {
  return type === "EMAIL" ? emailTemplates : smsTemplates;
}

/**
 * Get templates by category
 */
export function getTemplatesByCategory(
  category: string
): MessageTemplate[] {
  const allTemplates = [...emailTemplates, ...smsTemplates];
  return allTemplates.filter((t) => t.category === category);
}

/**
 * Validate email address
 */
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/**
 * Validate phone number (basic validation)
 */
export function isValidPhone(phone: string): boolean {
  // Remove all non-digit characters
  const cleaned = phone.replace(/\D/g, "");
  // Check if it's between 10 and 15 digits (international format)
  return cleaned.length >= 10 && cleaned.length <= 15;
}

/**
 * Format phone number for display
 */
export function formatPhoneNumber(phone: string): string {
  const cleaned = phone.replace(/\D/g, "");

  if (cleaned.length === 10) {
    // US format: (XXX) XXX-XXXX
    return `(${cleaned.slice(0, 3)}) ${cleaned.slice(3, 6)}-${cleaned.slice(6)}`;
  } else if (cleaned.length === 11 && cleaned.startsWith("1")) {
    // US format with country code: +1 (XXX) XXX-XXXX
    return `+1 (${cleaned.slice(1, 4)}) ${cleaned.slice(4, 7)}-${cleaned.slice(7)}`;
  }

  return phone; // Return original if doesn't match expected format
}
