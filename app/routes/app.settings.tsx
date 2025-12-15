import type { LoaderFunctionArgs, ActionFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, useSubmit } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  BlockStack,
  TextField,
  Button,
  Text,
  InlineStack,
  Banner,
  Collapsible,
} from "@shopify/polaris";
import { ChevronDownIcon, ChevronUpIcon } from "@shopify/polaris-icons";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import { useState, useCallback } from "react";
import { fetchProducts, extractProductId, extractVariantId } from "../services/products.server";
import { updateProductMargin } from "../services/margin-calculator.server";

// Type definitions
interface ProductVariant {
  id: string;
  gid: string;
  title: string;
  sku: string | null;
  price: number;
  cost: number | null;
  margin: number | null;
}

interface ProductWithMargins {
  id: string;
  gid: string;
  title: string;
  status: string;
  productCost: number | null;
  variants: ProductVariant[];
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  // Get or create cashback config
  let cashbackConfig = await db.cashbackConfig.findUnique({
    where: { shop },
  });

  if (!cashbackConfig) {
    cashbackConfig = await db.cashbackConfig.create({
      data: {
        shop,
        baseRate: 5.0,
        spendMultiplier: 1.0,
        giftMultiplier: 0.8,
        withdrawMultiplier: 0.5,
        enabled: true,
        expirationDays: 365,
      },
    });
  }

  // Fetch products from Shopify with error handling
  let productsData;
  let productsWithMargins: ProductWithMargins[] = [];

  try {
    productsData = await fetchProducts(request, 50);

    // Fetch existing product margins from database
    const existingMargins = await db.productMargin.findMany({
      where: { shop },
    });

    // Create a map of margins by productId-variantId for easy lookup
    const marginsMap = new Map();
    existingMargins.forEach((margin) => {
      const key = `${margin.productId}-${margin.variantId || "null"}`;
      marginsMap.set(key, margin);
    });

    // Combine product data with margin data
    productsWithMargins = productsData.products.map((product) => {
      const productId = extractProductId(product.id);
      const productMargin = marginsMap.get(`${productId}-null`);

      return {
        id: productId,
        gid: product.id,
        title: product.title,
        status: product.status,
        productCost: productMargin?.costPrice || null,
        variants: product.variants.map((variant) => {
          const variantId = extractVariantId(variant.id);
          const variantMargin = marginsMap.get(`${productId}-${variantId}`);

          return {
            id: variantId,
            gid: variant.id,
            title: variant.title,
            sku: variant.sku,
            price: parseFloat(variant.price),
            cost: variantMargin?.costPrice || null,
            margin: variantMargin?.marginPercent || null,
          };
        }),
      };
    });
  } catch (error) {
    console.error("[Settings] Failed to fetch products from Shopify:", error);
    // Gracefully handle errors by returning empty product list
    // This allows cashback settings to still be accessible
    productsData = {
      products: [],
      pageInfo: { hasNextPage: false, endCursor: null }
    };
  }

  return json({
    cashbackConfig,
    products: productsWithMargins,
    hasMoreProducts: productsData?.pageInfo?.hasNextPage || false,
  });
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;
  const formData = await request.formData();
  const action = formData.get("action");

  if (action === "updateCashback") {
    const baseRate = parseFloat(formData.get("baseRate") as string);

    // Validate base rate
    if (isNaN(baseRate) || baseRate < 0 || baseRate > 100) {
      return json({ success: false, error: "Invalid cashback rate" }, { status: 400 });
    }

    await db.cashbackConfig.upsert({
      where: { shop },
      create: {
        shop,
        baseRate,
        spendMultiplier: 1.0,
        giftMultiplier: 0.8,
        withdrawMultiplier: 0.5,
        expirationDays: 365,
        enabled: true,
      },
      update: {
        baseRate,
      },
    });

    return json({ success: true, type: "cashback" });
  }

  if (action === "updateProductCost") {
    const productId = formData.get("productId") as string;
    const variantId = (formData.get("variantId") as string) || null;
    const costPrice = parseFloat(formData.get("costPrice") as string);
    const retailPrice = parseFloat(formData.get("retailPrice") as string);

    // Validate input
    if (!productId || isNaN(costPrice) || isNaN(retailPrice)) {
      return json({ success: false, error: "Invalid input" }, { status: 400 });
    }

    if (costPrice < 0 || retailPrice <= 0) {
      return json({ success: false, error: "Prices must be positive" }, { status: 400 });
    }

    if (costPrice >= retailPrice) {
      return json({ success: false, error: "Cost must be less than retail price" }, { status: 400 });
    }

    try {
      await updateProductMargin(shop, productId, variantId, costPrice, retailPrice);
      return json({ success: true, type: "productCost" });
    } catch (error) {
      console.error("[Settings] Failed to update product margin:", error);
      return json({ success: false, error: "Failed to update product cost" }, { status: 500 });
    }
  }

  return json({ success: false, error: "Unknown action" }, { status: 400 });
};

export default function SettingsPage() {
  const { cashbackConfig, products } = useLoaderData<typeof loader>();
  const submit = useSubmit();

  const [baseRate, setBaseRate] = useState(cashbackConfig.baseRate.toString());
  const [saved, setSaved] = useState(false);
  const [expandedProducts, setExpandedProducts] = useState<Set<string>>(new Set());
  const [productCosts, setProductCosts] = useState<Record<string, string>>({});
  const [variantCosts, setVariantCosts] = useState<Record<string, string>>({});

  const handleSave = useCallback(() => {
    const formData = new FormData();
    formData.append("action", "updateCashback");
    formData.append("baseRate", baseRate);

    submit(formData, { method: "post" });
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  }, [baseRate, submit]);

  const toggleProductExpanded = useCallback((productId: string) => {
    setExpandedProducts((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      return next;
    });
  }, []);

  const handleProductCostSave = useCallback(
    (productId: string, retailPrice: number) => {
      const costPrice = parseFloat(productCosts[productId]);
      if (isNaN(costPrice) || costPrice <= 0) return;

      // Validate that cost is less than retail price
      if (costPrice >= retailPrice) {
        alert(`Cost ($${costPrice.toFixed(2)}) must be less than retail price ($${retailPrice.toFixed(2)}) to maintain a positive margin.`);
        return;
      }

      const formData = new FormData();
      formData.append("action", "updateProductCost");
      formData.append("productId", productId);
      formData.append("costPrice", costPrice.toString());
      formData.append("retailPrice", retailPrice.toString());

      submit(formData, { method: "post" });
    },
    [productCosts, submit]
  );

  const handleVariantCostSave = useCallback(
    (productId: string, variantId: string, retailPrice: number) => {
      const key = `${productId}-${variantId}`;
      const costPrice = parseFloat(variantCosts[key]);
      if (isNaN(costPrice) || costPrice <= 0) return;

      // Validate that cost is less than retail price
      if (costPrice >= retailPrice) {
        alert(`Cost ($${costPrice.toFixed(2)}) must be less than retail price ($${retailPrice.toFixed(2)}) to maintain a positive margin.`);
        return;
      }

      const formData = new FormData();
      formData.append("action", "updateProductCost");
      formData.append("productId", productId);
      formData.append("variantId", variantId);
      formData.append("costPrice", costPrice.toString());
      formData.append("retailPrice", retailPrice.toString());

      submit(formData, { method: "post" });
    },
    [variantCosts, submit]
  );

  const calculateMargin = useCallback((cost: number, retail: number) => {
    if (retail <= 0) return 0;
    return ((retail - cost) / retail) * 100;
  }, []);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(amount);
  };

  return (
    <Page
      title="Settings"
      subtitle="Configure your abandoned cart recovery settings"
    >
      <BlockStack gap="500">
        {saved && (
          <Banner title="Settings saved successfully" tone="success" onDismiss={() => setSaved(false)} />
        )}

        {/* Cashback Configuration */}
        <Layout>
          <Layout.Section>
            <Card>
              <BlockStack gap="400">
                <Text as="h2" variant="headingMd">
                  Cashback Program
                </Text>

                <TextField
                  label="Base Cashback Rate (%)"
                  type="number"
                  value={baseRate}
                  onChange={setBaseRate}
                  autoComplete="off"
                  helpText="Cashback percentage offered to customers on abandoned cart purchases"
                />

                <InlineStack align="end">
                  <Button variant="primary" onClick={handleSave}>
                    Save Settings
                  </Button>
                </InlineStack>
              </BlockStack>
            </Card>
          </Layout.Section>

          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  About Cashback
                </Text>
                <Text as="p" variant="bodyMd">
                  Cashback incentivizes customers to complete their abandoned cart
                  purchase by offering them in-store credit based on the percentage
                  you configure.
                </Text>
                <Text as="p" variant="bodyMd">
                  This rate determines how much credit customers receive when they
                  complete their purchase after receiving a recovery offer.
                </Text>
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>

        {/* Product Margins */}
        <Layout>
          <Layout.Section>
            <Card>
              <BlockStack gap="400">
                <InlineStack align="space-between" blockAlign="center">
                  <BlockStack gap="200">
                    <Text as="h2" variant="headingMd">
                      Product Margins
                    </Text>
                    <Text as="p" tone="subdued">
                      Configure product costs to calculate optimal discount offers
                      while maintaining profitability. Set costs at product level or
                      override for specific variants.
                    </Text>
                  </BlockStack>
                  <Button onClick={() => window.location.reload()}>
                    Refresh Products
                  </Button>
                </InlineStack>

                {products.length > 0 && (
                  <Banner tone="info">
                    <Text as="p" variant="bodySm">
                      Showing first 50 products. Costs set at variant level will
                      override product-level costs in margin calculations.
                    </Text>
                  </Banner>
                )}

                {products.length === 0 ? (
                  <BlockStack gap="200" align="center" inlineAlign="center">
                    <Text as="p" variant="bodyLg" tone="subdued">
                      No products found in your store. Add products in Shopify to
                      configure margins.
                    </Text>
                  </BlockStack>
                ) : (
                  <BlockStack gap="400">
                    {products.map((product) => {
                      const isExpanded = expandedProducts.has(product.id);
                      const hasMultipleVariants = product.variants.length > 1;
                      const avgPrice =
                        product.variants.reduce((sum: number, v: ProductVariant) => sum + v.price, 0) /
                        product.variants.length;

                      return (
                        <Card key={product.id}>
                          <BlockStack gap="300">
                            {/* Product Header */}
                            <InlineStack align="space-between" blockAlign="center">
                              <BlockStack gap="100">
                                <InlineStack gap="200" blockAlign="center">
                                  <Text as="h3" variant="headingSm" fontWeight="semibold">
                                    {product.title}
                                  </Text>
                                  {hasMultipleVariants && (
                                    <Button
                                      variant="plain"
                                      onClick={() => toggleProductExpanded(product.id)}
                                      icon={isExpanded ? ChevronUpIcon : ChevronDownIcon}
                                    >
                                      {`${product.variants.length} variants`}
                                    </Button>
                                  )}
                                </InlineStack>
                                <Text as="p" variant="bodySm" tone="subdued">
                                  Avg. Price: {formatCurrency(avgPrice)}
                                </Text>
                              </BlockStack>
                            </InlineStack>

                            {/* Product-level cost input */}
                            <InlineStack gap="300" blockAlign="end">
                              <div style={{ width: "200px" }}>
                                <TextField
                                  label="Product Cost"
                                  type="number"
                                  value={
                                    productCosts[product.id] ||
                                    product.productCost?.toString() ||
                                    ""
                                  }
                                  onChange={(value) =>
                                    setProductCosts((prev) => ({
                                      ...prev,
                                      [product.id]: value,
                                    }))
                                  }
                                  placeholder="0.00"
                                  autoComplete="off"
                                  helpText={
                                    product.productCost
                                      ? `Margin: ${calculateMargin(
                                          product.productCost,
                                          avgPrice
                                        ).toFixed(1)}%`
                                      : "Set default cost for all variants"
                                  }
                                />
                              </div>
                              <Button
                                onClick={() =>
                                  handleProductCostSave(product.id, avgPrice)
                                }
                                disabled={!productCosts[product.id]}
                              >
                                Save Cost
                              </Button>
                            </InlineStack>

                            {/* Variant-level overrides */}
                            {hasMultipleVariants && (
                              <Collapsible
                                open={isExpanded}
                                id={`variants-${product.id}`}
                                transition={{
                                  duration: "200ms",
                                  timingFunction: "ease-in-out",
                                }}
                              >
                                <BlockStack gap="300">
                                  <Text as="p" variant="bodySm" fontWeight="semibold">
                                    Variant-Specific Costs
                                  </Text>
                                  {product.variants.map((variant: ProductVariant) => {
                                    const key = `${product.id}-${variant.id}`;
                                    const currentCost =
                                      variant.cost || product.productCost;

                                    return (
                                      <Card key={variant.id} background="bg-surface-secondary">
                                        <BlockStack gap="200">
                                          <InlineStack
                                            align="space-between"
                                            blockAlign="start"
                                          >
                                            <BlockStack gap="050">
                                              <Text as="p" variant="bodyMd">
                                                {variant.title}
                                              </Text>
                                              {variant.sku && (
                                                <Text
                                                  as="p"
                                                  variant="bodySm"
                                                  tone="subdued"
                                                >
                                                  SKU: {variant.sku}
                                                </Text>
                                              )}
                                              <Text
                                                as="p"
                                                variant="bodySm"
                                                tone="subdued"
                                              >
                                                Price: {formatCurrency(variant.price)}
                                              </Text>
                                            </BlockStack>
                                            <InlineStack gap="200" blockAlign="end">
                                              <div style={{ width: "150px" }}>
                                                <TextField
                                                  label="Variant Cost"
                                                  type="number"
                                                  value={
                                                    variantCosts[key] ||
                                                    variant.cost?.toString() ||
                                                    ""
                                                  }
                                                  onChange={(value) =>
                                                    setVariantCosts((prev) => ({
                                                      ...prev,
                                                      [key]: value,
                                                    }))
                                                  }
                                                  placeholder={
                                                    product.productCost
                                                      ? formatCurrency(
                                                          product.productCost
                                                        )
                                                      : "0.00"
                                                  }
                                                  autoComplete="off"
                                                />
                                              </div>
                                              <Button
                                                size="slim"
                                                onClick={() =>
                                                  handleVariantCostSave(
                                                    product.id,
                                                    variant.id,
                                                    variant.price
                                                  )
                                                }
                                                disabled={!variantCosts[key]}
                                              >
                                                Save
                                              </Button>
                                            </InlineStack>
                                          </InlineStack>
                                          {currentCost && (
                                            <Text as="p" variant="bodySm" tone="subdued">
                                              Current margin:{" "}
                                              {calculateMargin(
                                                currentCost,
                                                variant.price
                                              ).toFixed(1)}
                                              %
                                            </Text>
                                          )}
                                        </BlockStack>
                                      </Card>
                                    );
                                  })}
                                </BlockStack>
                              </Collapsible>
                            )}
                          </BlockStack>
                        </Card>
                      );
                    })}
                  </BlockStack>
                )}
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>
      </BlockStack>
    </Page>
  );
}
