import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, Link } from "@remix-run/react";
import { authenticate } from "../shopify.server";
import db from "../db.server";
import {
  Page,
  Layout,
  Card,
  DataTable,
  Badge,
  Text,
  BlockStack,
  InlineStack,
  Button,
} from "@shopify/polaris";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  // Get all abandoned carts
  const carts = await db.abandonedCart.findMany({
    where: { shop },
    orderBy: { abandonedAt: "desc" },
    take: 100,
    include: {
      offers: {
        where: { status: "ACCEPTED" },
        take: 1,
      },
    },
  });

  // Parse line items for each cart
  const cartsWithDetails = carts.map((cart) => {
    const lineItems = JSON.parse(cart.lineItems);
    const itemCount = lineItems.reduce(
      (sum: number, item: any) => sum + (item.quantity || 0),
      0
    );

    return {
      ...cart,
      itemCount,
      customerName: cart.customerFirstName
        ? `${cart.customerFirstName} ${cart.customerLastName || ""}`.trim()
        : "Anonymous",
    };
  });

  return json({ carts: cartsWithDetails });
};

export default function AbandonedCartsPage() {
  const { carts } = useLoaderData<typeof loader>();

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

  const formatCurrency = (amount: number, currency: string) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: currency || "USD",
    }).format(amount);
  };

  const formatDate = (date: Date | string) => {
    return new Date(date).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  const rows = carts.map((cart) => [
    <Link
      to={`/app/carts/${cart.id}`}
      key={cart.id}
      style={{ color: "#2c6ecb", textDecoration: "none" }}
    >
      {cart.customerName}
    </Link>,
    cart.customerEmail || "—",
    formatCurrency(cart.totalPrice, cart.currency),
    cart.itemCount,
    getStatusBadge(cart.status),
    formatDate(cart.abandonedAt),
    cart.contactAttempts,
    <Link to={`/app/carts/${cart.id}`} key={`action-${cart.id}`}>
      <Button>View</Button>
    </Link>,
  ]);

  const stats = {
    total: carts.length,
    abandoned: carts.filter((c) => c.status === "ABANDONED").length,
    inRecovery: carts.filter((c) => c.status === "IN_RECOVERY").length,
    converted: carts.filter((c) => c.status === "CONVERTED").length,
    totalValue: carts
      .filter((c) => c.status !== "CONVERTED")
      .reduce((sum, c) => sum + c.totalPrice, 0),
  };

  return (
    <Page
      title="Abandoned Carts"
      subtitle="Track and recover abandoned shopping carts"
    >
      <BlockStack gap="500">
        {/* Stats Cards */}
        <Layout>
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd">
                  Total Abandoned
                </Text>
                <Text as="p" variant="heading2xl">
                  {stats.abandoned}
                </Text>
              </BlockStack>
            </Card>
          </Layout.Section>
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd">
                  In Recovery
                </Text>
                <Text as="p" variant="heading2xl">
                  {stats.inRecovery}
                </Text>
              </BlockStack>
            </Card>
          </Layout.Section>
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd">
                  Potential Revenue
                </Text>
                <Text as="p" variant="heading2xl">
                  ${stats.totalValue.toFixed(2)}
                </Text>
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>

        {/* Carts Table */}
        <Card padding="0">
          <DataTable
            columnContentTypes={[
              "text",
              "text",
              "numeric",
              "numeric",
              "text",
              "text",
              "numeric",
              "text",
            ]}
            headings={[
              "Customer",
              "Email",
              "Cart Value",
              "Items",
              "Status",
              "Abandoned",
              "Attempts",
              "Action",
            ]}
            rows={rows}
          />
        </Card>

        {carts.length === 0 && (
          <Card>
            <BlockStack gap="200" align="center" inlineAlign="center">
              <Text as="p" variant="bodyLg" tone="subdued">
                No abandoned carts yet. Carts will appear here when customers
                start checkouts but don't complete them.
              </Text>
            </BlockStack>
          </Card>
        )}
      </BlockStack>
    </Page>
  );
}
