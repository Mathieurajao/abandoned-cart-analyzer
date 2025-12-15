import type { LoaderFunctionArgs, ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useSubmit, Form } from "@remix-run/react";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { useState } from "react";
import {
  Page,
  Layout,
  Card,
  BlockStack,
  InlineStack,
  Text,
  Badge,
  Button,
  TextField,
  Select,
  Divider,
  Banner,
  List,
  Box,
  RadioButton,
} from "@shopify/polaris";
import { generateOfferOptions } from "../services/offer-calculator.server";
import { getAgentSuggestion } from "../services/ai-copilot.server";
import { getCashbackScenarios } from "../services/cashback-calculator.server";
import { createDiscountCode, getCheckoutUrlWithDiscount } from "../services/discount-code.server";
import type { MessageTemplate, TemplateMergeFields } from "../services/message-templates.server";

// Client-side template preview function (simplified version)
function previewTemplate(template: string, fields: TemplateMergeFields): string {
  let rendered = template;
  Object.entries(fields).forEach(([key, value]) => {
    const regex = new RegExp(`{{${key}}}`, "g");
    rendered = rendered.replace(regex, value || "");
  });
  return rendered;
}

export const loader = async ({ request, params }: LoaderFunctionArgs) => {
  try {
    console.log(`[Cart ${params.id}] Loader starting...`);

    // Import server-only modules inside the loader to avoid client bundling
    const { getTemplatesByType } = await import("../services/message-templates.server");

    console.log(`[Cart ${params.id}] Authenticating...`);
    const { session } = await authenticate.admin(request);
    const shop = session.shop;
    console.log(`[Cart ${params.id}] Authenticated for shop: ${shop}`);

    console.log(`[Cart ${params.id}] Fetching cart from database...`);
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
      console.error(`[Cart ${params.id}] Cart not found in database`);
      throw new Response("Cart not found", { status: 404 });
    }
    console.log(`[Cart ${params.id}] Cart found: ${cart.customerFirstName || 'Anonymous'}`);

    console.log(`[Cart ${params.id}] Parsing lineItems JSON...`);
    const lineItems = JSON.parse(cart.lineItems);
    console.log(`[Cart ${params.id}] LineItems parsed: ${lineItems.length} items`);

    // Generate offer options with error handling
    let offerOptions: any[] = [];
    let cashbackScenarios: any[] = [];

    try {
      console.log(`[Cart ${params.id}] Generating offer options...`);
      offerOptions = await generateOfferOptions(shop, cart.id, 10); // Assume $10 shipping
      console.log(`[Cart ${params.id}] Offer options generated: ${offerOptions.length} offers`);
    } catch (error) {
      console.error(`[Cart ${params.id}] ERROR in generateOfferOptions:`, error);
      // Continue with empty offers rather than crashing
    }

    try {
      console.log(`[Cart ${params.id}] Getting cashback scenarios...`);
      cashbackScenarios = await getCashbackScenarios(shop, cart.totalPrice);
      console.log(`[Cart ${params.id}] Cashback scenarios generated: ${cashbackScenarios.length} scenarios`);
    } catch (error) {
      console.error(`[Cart ${params.id}] ERROR in getCashbackScenarios:`, error);
      // Continue with empty scenarios rather than crashing
    }

    console.log(`[Cart ${params.id}] Getting message templates...`);
    // Get message templates
    const emailTemplates = getTemplatesByType("EMAIL");
    const smsTemplates = getTemplatesByType("SMS");
    console.log(`[Cart ${params.id}] Templates loaded: ${emailTemplates.length} email, ${smsTemplates.length} SMS`);

    console.log(`[Cart ${params.id}] Loader completed successfully`);

    return json({
      cart,
      lineItems,
      offerOptions,
      cashbackScenarios,
      emailTemplates,
      smsTemplates,
    });
  } catch (error) {
    console.error(`[Cart ${params.id}] FATAL ERROR in loader:`, error);
    console.error(`[Cart ${params.id}] Error stack:`, (error as Error).stack);

    // Return error details for debugging instead of throwing
    return json({
      error: true,
      message: (error as Error).message,
      stack: (error as Error).stack,
      cartId: params.id,
      cart: null,
      lineItems: [],
      offerOptions: [],
      cashbackScenarios: [],
      emailTemplates: [],
      smsTemplates: [],
    }, { status: 500 });
  }
};

export const action = async ({ request, params }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const formData = await request.formData();
  const action = formData.get("action");

  if (action === "get-suggestion") {
    const customerMessage = formData.get("customerMessage") as string;

    const cart = await db.abandonedCart.findUnique({
      where: { id: params.id },
    });

    if (!cart) {
      return json({ error: "Cart not found" }, { status: 404 });
    }

    const lineItems = JSON.parse(cart.lineItems);
    const products = lineItems.map((item: any) => item.title);

    const suggestion = await getAgentSuggestion(
      {
        cartValue: cart.totalPrice,
        currency: cart.currency,
        products,
        customerName: cart.customerFirstName || undefined,
        customerEmail: cart.customerEmail || undefined,
        customerMessage: customerMessage || undefined,
      },
      "qualification"
    );

    return json({ suggestion: suggestion.suggestion });
  }

  if (action === "record-interaction") {
    const interactionType = formData.get("interactionType") as string;
    const customerMessage = formData.get("customerMessage") as string;
    const agentMessage = formData.get("agentMessage") as string;
    const channel = formData.get("channel") as string;

    await db.interaction.create({
      data: {
        abandonedCartId: params.id!,
        interactionType: interactionType as any,
        channel: channel || "phone",
        customerMessage: customerMessage || null,
        agentMessage: agentMessage || null,
      },
    });

    // Update cart contact attempts
    await db.abandonedCart.update({
      where: { id: params.id },
      data: {
        contactAttempts: { increment: 1 },
        lastContactedAt: new Date(),
        status: "CONTACTED",
      },
    });

    return json({ success: true });
  }

  if (action === "send-offer") {
    // Import server-only modules inside the action
    const { getTemplatesByType, renderTemplate } = await import("../services/message-templates.server");
    const { sendEmail, sendSMS, textToHtml, createHtmlEmail } = await import("../services/email.server");

    const offerType = formData.get("offerType") as string;
    const discountValue = parseFloat(formData.get("discountValue") as string);
    const discountType = formData.get("discountType") as string;
    const messageType = formData.get("messageType") as string; // EMAIL or SMS
    const templateId = formData.get("templateId") as string;
    const customMessage = formData.get("customMessage") as string;

    const cart = await db.abandonedCart.findUnique({
      where: { id: params.id },
    });

    if (!cart) {
      return json({ error: "Cart not found" }, { status: 404 });
    }

    // Validate contact info
    if (messageType === "EMAIL" && !cart.customerEmail) {
      return json({ error: "Customer email not available" }, { status: 400 });
    }
    if (messageType === "SMS" && !cart.customerPhone) {
      return json({ error: "Customer phone not available" }, { status: 400 });
    }

    try {
      // Create discount code in Shopify
      const discount = await createDiscountCode({
        shop: session.shop,
        request,
        offerType: offerType as any,
        discountValue,
        discountType: discountType as any,
        cartId: cart.id,
        customerEmail: cart.customerEmail || undefined,
      });

      // Get checkout URL with discount applied
      const checkoutUrl = cart.checkoutUrl
        ? getCheckoutUrlWithDiscount(cart.checkoutUrl, discount.code)
        : null;

      // Prepare merge fields
      const lineItems = JSON.parse(cart.lineItems);
      const productNames = lineItems.map((item: any) => item.title).join(", ");
      const expiryDate = discount.expiresAt
        ? new Date(discount.expiresAt).toLocaleDateString()
        : "soon";

      const mergeFields: TemplateMergeFields = {
        customerFirstName: cart.customerFirstName || "there",
        customerEmail: cart.customerEmail || "",
        discountCode: discount.code,
        discountValue:
          discountType === "percentage"
            ? `${discountValue}%`
            : `$${discountValue}`,
        checkoutUrl: checkoutUrl || cart.checkoutUrl || "",
        cartTotal: `$${cart.totalPrice.toFixed(2)}`,
        expiryDate,
        productNames,
      };

      // Send message
      let messageSent = false;
      let messageId: string | undefined;

      if (messageType === "EMAIL" && cart.customerEmail) {
        // Render template or use custom message
        let emailBody = customMessage;
        let emailSubject = "Complete your order";

        if (templateId && !customMessage) {
          const templates = getTemplatesByType("EMAIL");
          const template = templates.find((t) => t.id === templateId);
          if (template) {
            emailSubject = renderTemplate(template.subject || emailSubject, mergeFields);
            emailBody = renderTemplate(template.body, mergeFields);
          }
        }

        const htmlBody = createHtmlEmail(emailSubject, textToHtml(emailBody));
        const result = await sendEmail({
          to: cart.customerEmail,
          subject: emailSubject,
          htmlBody,
          textBody: emailBody,
        });

        messageSent = result.success;
        messageId = result.messageId;
      } else if (messageType === "SMS" && cart.customerPhone) {
        // Render template or use custom message
        let smsBody = customMessage;

        if (templateId && !customMessage) {
          const templates = getTemplatesByType("SMS");
          const template = templates.find((t) => t.id === templateId);
          if (template) {
            smsBody = renderTemplate(template.body, mergeFields);
          }
        }

        const result = await sendSMS({
          to: cart.customerPhone,
          body: smsBody,
        });

        messageSent = result.success;
        messageId = result.messageId;
      }

      // Save offer to database
      const offer = await db.offer.create({
        data: {
          abandonedCartId: cart.id,
          offerType: offerType as any,
          discountType: discountType as any,
          discountValue,
          discountCode: discount.code,
          shopifyDiscountId: discount.shopifyDiscountId,
          status: messageSent ? "SENT" : "PENDING",
          sentAt: messageSent ? new Date() : null,
          expiresAt: discount.expiresAt ? new Date(discount.expiresAt) : null,
          originalMargin: 0, // Will be calculated properly in production
          projectedMargin: 0,
          marginImpactPercent: 0,
        },
      });

      // Update cart status
      await db.abandonedCart.update({
        where: { id: params.id },
        data: {
          status: "IN_RECOVERY",
          lastContactedAt: new Date(),
        },
      });

      // Record interaction
      if (messageSent) {
        await db.interaction.create({
          data: {
            abandonedCartId: cart.id,
            interactionType: "OFFER_PRESENTATION",
            channel: messageType === "EMAIL" ? "email" : "sms",
            agentMessage: `Sent ${offerType} offer with code ${discount.code}`,
          },
        });
      }

      return json({
        success: true,
        discountCode: discount.code,
        checkoutUrl,
        messageSent,
        messageId,
        offerId: offer.id,
      });
    } catch (error) {
      console.error("Error creating offer:", error);
      return json(
        { error: "Failed to create offer: " + (error as Error).message },
        { status: 500 }
      );
    }
  }

  return json({ success: false });
};

export default function CartDetailsPage() {
  const loaderData = useLoaderData<typeof loader>();
  const submit = useSubmit();

  console.log("[CartDetailsPage] Rendering with loader data:", {
    hasError: 'error' in loaderData,
    hasCart: loaderData.cart != null,
    offerCount: loaderData.offerOptions?.length,
  });

  // Handle error state
  if ('error' in loaderData && loaderData.error) {
    console.error("[CartDetailsPage] Error state detected:", loaderData);
    return (
      <Page title="Error Loading Cart">
        <Banner tone="critical">
          <BlockStack gap="200">
            <Text as="p" fontWeight="bold">Failed to load cart</Text>
            <Text as="p">Error: {loaderData.message}</Text>
            <Text as="p" variant="bodySm">Cart ID: {loaderData.cartId}</Text>
            {loaderData.stack && (
              <Box
                padding="400"
                background="bg-surface-secondary"
                borderRadius="200"
              >
                <div style={{ fontFamily: 'monospace', fontSize: '12px', whiteSpace: 'pre-wrap', overflow: 'auto' }}>
                  {loaderData.stack}
                </div>
              </Box>
            )}
          </BlockStack>
        </Banner>
      </Page>
    );
  }

  const { cart, lineItems, offerOptions, cashbackScenarios, emailTemplates, smsTemplates } = loaderData;

  // Additional safety check
  if (!cart) {
    console.error("[CartDetailsPage] Cart is null even though no error flag was set");
    return (
      <Page title="Cart Not Found">
        <Banner tone="warning">
          <Text as="p">Unable to load cart details. The cart may have been deleted.</Text>
        </Banner>
      </Page>
    );
  }

  const [customerMessage, setCustomerMessage] = useState("");
  const [agentMessage, setAgentMessage] = useState("");
  const [aiSuggestion, setAiSuggestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [sendingOffer, setSendingOffer] = useState(false);
  const [sentOfferResult, setSentOfferResult] = useState<{
    code: string;
    checkoutUrl: string | null;
  } | null>(null);

  // Simple offer input state
  const [offerType, setOfferType] = useState<string>("ORDER_DISCOUNT");
  const [discountType, setDiscountType] = useState<string>("percentage");
  const [discountValue, setDiscountValue] = useState<string>("10");
  const [messageType, setMessageType] = useState<"EMAIL" | "SMS">("EMAIL");
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [customMessage, setCustomMessage] = useState("");
  const [previewMessage, setPreviewMessage] = useState("");

  const formatCurrency = (amount: number, currency: string) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
    }).format(amount);
  };

  const handleGetSuggestion = async () => {
    setLoading(true);
    const formData = new FormData();
    formData.append("action", "get-suggestion");
    formData.append("customerMessage", customerMessage);

    try {
      const response = await fetch(window.location.pathname, {
        method: "POST",
        body: formData,
      });

      const data = await response.json();
      setAiSuggestion(data.suggestion);
    } catch (error) {
      console.error("Error getting suggestion:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleRecordInteraction = () => {
    const formData = new FormData();
    formData.append("action", "record-interaction");
    formData.append("interactionType", "QUALIFICATION");
    formData.append("customerMessage", customerMessage);
    formData.append("agentMessage", agentMessage);
    formData.append("channel", "phone");

    submit(formData, { method: "post" });

    // Clear fields
    setCustomerMessage("");
    setAgentMessage("");
    setAiSuggestion("");
  };

  // Update preview when template changes
  const updatePreview = (templateId: string) => {
    const templates = messageType === "EMAIL" ? emailTemplates : smsTemplates;
    const template = templates.find((t: MessageTemplate) => t.id === templateId);

    if (!template) {
      setPreviewMessage("");
      return;
    }

    const productNames = lineItems.map((item: any) => item.title).join(", ");

    const mergeFields: TemplateMergeFields = {
      customerFirstName: cart.customerFirstName || "there",
      customerEmail: cart.customerEmail || "",
      discountCode: "[DISCOUNT_CODE]",
      discountValue:
        discountType === "percentage"
          ? `${discountValue}%`
          : `$${discountValue}`,
      checkoutUrl: cart.checkoutUrl || "[CHECKOUT_URL]",
      cartTotal: `$${cart.totalPrice.toFixed(2)}`,
      expiryDate: "7 days from now",
      productNames,
    };

    let preview = previewTemplate(template.body, mergeFields);
    if (messageType === "EMAIL" && template.subject) {
      preview = `Subject: ${previewTemplate(template.subject, mergeFields)}\n\n${preview}`;
    }

    setPreviewMessage(preview);
  };

  // Handle template selection
  const handleTemplateChange = (templateId: string) => {
    setSelectedTemplate(templateId);
    updatePreview(templateId);
  };

  // Send the offer
  const handleSendOffer = async () => {
    setSendingOffer(true);
    setSentOfferResult(null);

    const formData = new FormData();
    formData.append("action", "send-offer");
    formData.append("offerType", offerType);
    formData.append("discountValue", discountValue);
    formData.append("discountType", discountType);
    formData.append("messageType", messageType);
    formData.append("templateId", selectedTemplate);
    formData.append("customMessage", customMessage);

    try {
      const response = await fetch(window.location.pathname, {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (data.success) {
        setSentOfferResult({
          code: data.discountCode,
          checkoutUrl: data.checkoutUrl,
        });
        // Reset form
        setCustomMessage("");
        setSelectedTemplate("");
        setPreviewMessage("");
      } else {
        alert("Failed to send offer: " + (data.error || "Unknown error"));
      }
    } catch (error) {
      console.error("Error sending offer:", error);
      alert("Failed to send offer");
    } finally {
      setSendingOffer(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const statusConfig: Record<string, { tone: any; label: string }> = {
      ABANDONED: { tone: "warning", label: "Abandoned" },
      CONTACTED: { tone: "info", label: "Contacted" },
      IN_RECOVERY: { tone: "attention", label: "In Recovery" },
      CONVERTED: { tone: "success", label: "Converted" },
      LOST: { tone: "critical", label: "Lost" },
    };

    const config = statusConfig[status] || { tone: undefined, label: status };
    return <Badge tone={config.tone}>{config.label}</Badge>;
  };

  return (
    <Page
      title={`Cart: ${cart.customerFirstName || "Anonymous"}`}
      backAction={{ content: "Carts", url: "/app/carts" }}
      subtitle={`Abandoned ${new Date(cart.abandonedAt).toLocaleString()}`}
      titleMetadata={getStatusBadge(cart.status)}
    >
      <BlockStack gap="500">
        <Layout>
          {/* Left Column - Cart Details */}
          <Layout.Section>
            <BlockStack gap="400">
              {/* Customer Info */}
              <Card>
                <BlockStack gap="300">
                  <Text as="h2" variant="headingMd">
                    Customer Information
                  </Text>
                  <BlockStack gap="200">
                    <InlineStack align="space-between">
                      <Text as="span" tone="subdued">
                        Name
                      </Text>
                      <Text as="span">
                        {cart.customerFirstName
                          ? `${cart.customerFirstName} ${cart.customerLastName || ""}`
                          : "Anonymous"}
                      </Text>
                    </InlineStack>
                    <InlineStack align="space-between">
                      <Text as="span" tone="subdued">
                        Email
                      </Text>
                      <Text as="span">{cart.customerEmail || "—"}</Text>
                    </InlineStack>
                    <InlineStack align="space-between">
                      <Text as="span" tone="subdued">
                        Phone
                      </Text>
                      <Text as="span">{cart.customerPhone || "—"}</Text>
                    </InlineStack>
                    <InlineStack align="space-between">
                      <Text as="span" tone="subdued">
                        Contact Attempts
                      </Text>
                      <Badge>{String(cart.contactAttempts)}</Badge>
                    </InlineStack>
                  </BlockStack>
                </BlockStack>
              </Card>

              {/* Cart Items */}
              <Card>
                <BlockStack gap="300">
                  <Text as="h2" variant="headingMd">
                    Cart Items
                  </Text>
                  <BlockStack gap="200">
                    {lineItems.map((item: any, idx: number) => (
                      <Box key={idx} paddingBlock="200">
                        <InlineStack align="space-between">
                          <BlockStack gap="100">
                            <Text as="p" fontWeight="semibold">
                              {item.title}
                            </Text>
                            <Text as="p" tone="subdued" variant="bodySm">
                              Qty: {item.quantity} × {formatCurrency(parseFloat(item.price), cart.currency)}
                            </Text>
                          </BlockStack>
                          <Text as="p" fontWeight="semibold">
                            {formatCurrency(parseFloat(item.price) * item.quantity, cart.currency)}
                          </Text>
                        </InlineStack>
                      </Box>
                    ))}
                    <Divider />
                    <InlineStack align="space-between">
                      <Text as="p" variant="headingMd">
                        Total
                      </Text>
                      <Text as="p" variant="headingMd">
                        {formatCurrency(cart.totalPrice, cart.currency)}
                      </Text>
                    </InlineStack>
                  </BlockStack>
                </BlockStack>
              </Card>

              {/* Create Best Offer */}
              <Card>
                <BlockStack gap="400">
                  <Text as="h2" variant="headingMd">
                    Send Best Offer to Close Sale
                  </Text>

                  {sentOfferResult && (
                    <Banner title="Offer Sent Successfully!" tone="success">
                      <BlockStack gap="200">
                        <Text as="p">
                          Discount code: <strong>{sentOfferResult.code}</strong>
                        </Text>
                        {sentOfferResult.checkoutUrl && (
                          <Text as="p">
                            Checkout URL:{" "}
                            <a
                              href={sentOfferResult.checkoutUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              {sentOfferResult.checkoutUrl}
                            </a>
                          </Text>
                        )}
                      </BlockStack>
                    </Banner>
                  )}

                  <BlockStack gap="300">
                    {/* Offer Type Selection */}
                    <Select
                      label="Offer Type"
                      options={[
                        { label: "Order Discount", value: "ORDER_DISCOUNT" },
                        { label: "Free Shipping", value: "SHIPPING_DISCOUNT" },
                        { label: "Cashback", value: "CASHBACK" },
                        { label: "Gift Card", value: "GIFT_CARD" },
                      ]}
                      value={offerType}
                      onChange={setOfferType}
                    />

                    {/* Discount Configuration */}
                    {(offerType === "ORDER_DISCOUNT" || offerType === "SHIPPING_DISCOUNT") && (
                      <>
                        <Select
                          label="Discount Type"
                          options={[
                            { label: "Percentage", value: "percentage" },
                            { label: "Fixed Amount", value: "fixed" },
                          ]}
                          value={discountType}
                          onChange={setDiscountType}
                        />

                        <TextField
                          label={discountType === "percentage" ? "Discount Percentage" : "Discount Amount"}
                          type="number"
                          value={discountValue}
                          onChange={setDiscountValue}
                          suffix={discountType === "percentage" ? "%" : cart.currency}
                          autoComplete="off"
                        />
                      </>
                    )}

                    {/* Message Type Selection */}
                    <BlockStack gap="200">
                      <Text as="p" variant="headingSm">
                        Delivery Method
                      </Text>
                      <BlockStack gap="100">
                        <RadioButton
                          label="Email"
                          checked={messageType === "EMAIL"}
                          id="email"
                          name="messageType"
                          onChange={() => setMessageType("EMAIL")}
                          disabled={!cart.customerEmail}
                          helpText={
                            !cart.customerEmail
                              ? "Customer email not available"
                              : cart.customerEmail
                          }
                        />
                        <RadioButton
                          label="SMS"
                          checked={messageType === "SMS"}
                          id="sms"
                          name="messageType"
                          onChange={() => setMessageType("SMS")}
                          disabled={!cart.customerPhone}
                          helpText={
                            !cart.customerPhone
                              ? "Customer phone not available"
                              : cart.customerPhone
                          }
                        />
                      </BlockStack>
                    </BlockStack>

                    {/* Template Selection */}
                    <Select
                      label="Message Template"
                      options={[
                        { label: "Select a template...", value: "" },
                        ...(messageType === "EMAIL" ? emailTemplates : smsTemplates).map(
                          (template: MessageTemplate) => ({
                            label: template.name,
                            value: template.id,
                          })
                        ),
                      ]}
                      value={selectedTemplate}
                      onChange={handleTemplateChange}
                    />

                    {/* Custom Message Override */}
                    <TextField
                      label="Custom Message (Optional)"
                      value={customMessage}
                      onChange={setCustomMessage}
                      multiline={4}
                      autoComplete="off"
                      placeholder="Leave empty to use template, or enter custom message..."
                      helpText="If provided, this will override the selected template"
                    />

                    {/* Message Preview */}
                    {previewMessage && (
                      <BlockStack gap="200">
                        <Text as="p" variant="headingSm">
                          Preview
                        </Text>
                        <Box
                          padding="400"
                          background="bg-surface-secondary"
                          borderRadius="200"
                        >
                          <Text as="p" variant="bodySm">
                            <div
                              style={{
                                whiteSpace: "pre-wrap",
                                fontFamily: "monospace",
                              }}
                            >
                              {previewMessage}
                            </div>
                          </Text>
                        </Box>
                      </BlockStack>
                    )}

                    {/* Send Button */}
                    <Button
                      onClick={handleSendOffer}
                      loading={sendingOffer}
                      variant="primary"
                      fullWidth
                      size="large"
                    >
                      Send Best Offer
                    </Button>
                  </BlockStack>
                </BlockStack>
              </Card>

              {/* Sent Offers History */}
              {cart.offers && cart.offers.length > 0 && (
                <Card>
                  <BlockStack gap="300">
                    <Text as="h2" variant="headingMd">
                      Sent Offers
                    </Text>
                    <BlockStack gap="200">
                      {cart.offers.map((offer: any) => (
                        <Box key={offer.id} paddingBlock="200">
                          <BlockStack gap="100">
                            <InlineStack align="space-between">
                              <Text as="p" fontWeight="semibold">
                                {offer.offerType === "SHIPPING_DISCOUNT"
                                  ? "Free Shipping"
                                  : offer.offerType === "ORDER_DISCOUNT"
                                  ? `${offer.discountValue}${offer.discountType === "percentage" ? "%" : "$"} Off`
                                  : offer.offerType}
                              </Text>
                              <Badge tone={offer.status === "SENT" ? "info" : offer.status === "ACCEPTED" ? "success" : "attention"}>
                                {offer.status}
                              </Badge>
                            </InlineStack>
                            {offer.discountCode && (
                              <Text as="p" variant="bodySm">
                                Code: <strong>{offer.discountCode}</strong>
                              </Text>
                            )}
                            {offer.sentAt && (
                              <Text as="p" variant="bodySm" tone="subdued">
                                Sent: {new Date(offer.sentAt).toLocaleString()}
                              </Text>
                            )}
                            {offer.expiresAt && (
                              <Text as="p" variant="bodySm" tone="subdued">
                                Expires: {new Date(offer.expiresAt).toLocaleString()}
                              </Text>
                            )}
                          </BlockStack>
                          <Divider />
                        </Box>
                      ))}
                    </BlockStack>
                  </BlockStack>
                </Card>
              )}

              {/* Cashback Options */}
              {cashbackScenarios.length > 0 && (
                <Card>
                  <BlockStack gap="300">
                    <Text as="h2" variant="headingMd">
                      Cashback Scenarios
                    </Text>
                    <List type="bullet">
                      {cashbackScenarios.map((scenario, idx) => (
                        <List.Item key={idx}>
                          <strong>{scenario.usageMethod}:</strong>{" "}
                          {formatCurrency(scenario.finalCashback, cart.currency)}{" "}
                          ({scenario.multiplier}x multiplier)
                        </List.Item>
                      ))}
                    </List>
                  </BlockStack>
                </Card>
              )}
            </BlockStack>
          </Layout.Section>

          {/* Right Column - AI Copilot */}
          <Layout.Section variant="oneThird">
            <BlockStack gap="400">
              {/* AI Copilot */}
              <Card>
                <BlockStack gap="300">
                  <Text as="h2" variant="headingMd">
                    AI Copilot
                  </Text>

                  <TextField
                    label="Customer says"
                    value={customerMessage}
                    onChange={setCustomerMessage}
                    multiline={3}
                    autoComplete="off"
                    placeholder="What did the customer say?"
                  />

                  <Button
                    onClick={handleGetSuggestion}
                    loading={loading}
                    variant="primary"
                    fullWidth
                  >
                    Get AI Suggestion
                  </Button>

                  {aiSuggestion && (
                    <Banner title="AI Suggestion" tone="info">
                      <p>{aiSuggestion}</p>
                    </Banner>
                  )}

                  <Divider />

                  <TextField
                    label="Your response"
                    value={agentMessage}
                    onChange={setAgentMessage}
                    multiline={3}
                    autoComplete="off"
                    placeholder="What will you say to the customer?"
                  />

                  <Button onClick={handleRecordInteraction} fullWidth>
                    Record Interaction
                  </Button>
                </BlockStack>
              </Card>

              {/* Recent Interactions */}
              {cart.interactions && cart.interactions.length > 0 && (
                <Card>
                  <BlockStack gap="300">
                    <Text as="h2" variant="headingMd">
                      Recent Interactions
                    </Text>
                    <BlockStack gap="200">
                      {cart.interactions.map((interaction: any) => (
                        <Box key={interaction.id} paddingBlock="200">
                          <BlockStack gap="100">
                            <Text as="p" variant="bodySm" tone="subdued">
                              {new Date(interaction.createdAt).toLocaleString()}
                            </Text>
                            {interaction.customerMessage && (
                              <Text as="p" variant="bodySm">
                                <strong>Customer:</strong> {interaction.customerMessage}
                              </Text>
                            )}
                            {interaction.agentMessage && (
                              <Text as="p" variant="bodySm">
                                <strong>Agent:</strong> {interaction.agentMessage}
                              </Text>
                            )}
                          </BlockStack>
                          <Divider />
                        </Box>
                      ))}
                    </BlockStack>
                  </BlockStack>
                </Card>
              )}
            </BlockStack>
          </Layout.Section>
        </Layout>
      </BlockStack>
    </Page>
  );
}
