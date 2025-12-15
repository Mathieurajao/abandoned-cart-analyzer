import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData, Link as RemixLink, useSearchParams } from "@remix-run/react";
import { useState } from "react";
import {
  Page,
  Layout,
  Text,
  Card,
  Button,
  BlockStack,
  InlineStack,
  Badge,
  Select,
  Icon,
  TextField,
} from "@shopify/polaris";
import { ArrowUpIcon, ArrowDownIcon } from "@shopify/polaris-icons";
import { authenticate } from "../shopify.server";
import db from "../db.server";

// Helper function to get date ranges
function getDateRange(range: string, customStart?: string, customEnd?: string) {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // If custom range is selected, use the provided dates
  if (range === 'custom' && customStart && customEnd) {
    return { start: new Date(customStart), end: new Date(customEnd) };
  }

  switch (range) {
    case 'today':
      return { start: today, end: new Date() };
    case 'yesterday':
      const yesterday = new Date(today);
      yesterday.setDate(yesterday.getDate() - 1);
      return { start: yesterday, end: today };
    case 'last7days':
      const last7 = new Date(today);
      last7.setDate(last7.getDate() - 7);
      return { start: last7, end: new Date() };
    case 'last30days':
      const last30 = new Date(today);
      last30.setDate(last30.getDate() - 30);
      return { start: last30, end: new Date() };
    case 'thisMonth':
      return { start: new Date(now.getFullYear(), now.getMonth(), 1), end: new Date() };
    case 'lastMonth':
      const lastMonthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const lastMonthEnd = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
      return { start: lastMonthStart, end: lastMonthEnd };
    default:
      const default7 = new Date(today);
      default7.setDate(default7.getDate() - 7);
      return { start: default7, end: new Date() };
  }
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  // Get date range from URL params
  const url = new URL(request.url);
  const dateRange = url.searchParams.get('range') || 'last7days';
  const customStart = url.searchParams.get('customStart') || undefined;
  const customEnd = url.searchParams.get('customEnd') || undefined;
  const comparisonStart = url.searchParams.get('comparisonStart') || undefined;
  const comparisonEnd = url.searchParams.get('comparisonEnd') || undefined;

  const { start: currentStart, end: currentEnd } = getDateRange(dateRange, customStart, customEnd);

  // Get comparison date range
  let compStart: Date;
  let compEnd: Date;

  if (comparisonStart && comparisonEnd) {
    // Use custom comparison range
    compStart = new Date(comparisonStart);
    compEnd = new Date(comparisonEnd);
  } else {
    // Calculate previous period of same length
    const periodLength = currentEnd.getTime() - currentStart.getTime();
    compEnd = new Date(currentStart);
    compStart = new Date(currentStart.getTime() - periodLength);
  }

  // Current period stats
  const totalCarts = await db.abandonedCart.count({
    where: {
      shop,
      abandonedAt: { gte: currentStart, lte: currentEnd }
    }
  });
  const abandonedCarts = await db.abandonedCart.count({
    where: {
      shop,
      status: "ABANDONED",
      abandonedAt: { gte: currentStart, lte: currentEnd }
    },
  });
  const inRecoveryCarts = await db.abandonedCart.count({
    where: {
      shop,
      status: "IN_RECOVERY",
      abandonedAt: { gte: currentStart, lte: currentEnd }
    },
  });
  const convertedCarts = await db.abandonedCart.count({
    where: {
      shop,
      status: "CONVERTED",
      abandonedAt: { gte: currentStart, lte: currentEnd }
    },
  });

  // Comparison period stats
  const prevTotalCarts = await db.abandonedCart.count({
    where: {
      shop,
      abandonedAt: { gte: compStart, lt: compEnd }
    }
  });
  const prevAbandonedCarts = await db.abandonedCart.count({
    where: {
      shop,
      status: "ABANDONED",
      abandonedAt: { gte: compStart, lt: compEnd }
    },
  });
  const prevInRecoveryCarts = await db.abandonedCart.count({
    where: {
      shop,
      status: "IN_RECOVERY",
      abandonedAt: { gte: compStart, lt: compEnd }
    },
  });
  const prevConvertedCarts = await db.abandonedCart.count({
    where: {
      shop,
      status: "CONVERTED",
      abandonedAt: { gte: compStart, lt: compEnd }
    },
  });

  // Get recent carts (from current period)
  const recentCarts = await db.abandonedCart.findMany({
    where: {
      shop,
      abandonedAt: { gte: currentStart, lte: currentEnd }
    },
    orderBy: { abandonedAt: "desc" },
    take: 5,
  });

  // Calculate potential revenue
  const potentialRevenue = await db.abandonedCart.aggregate({
    where: {
      shop,
      status: { in: ["ABANDONED", "CONTACTED", "IN_RECOVERY"] },
      abandonedAt: { gte: currentStart, lte: currentEnd }
    },
    _sum: { totalPrice: true },
  });

  const prevPotentialRevenue = await db.abandonedCart.aggregate({
    where: {
      shop,
      status: { in: ["ABANDONED", "CONTACTED", "IN_RECOVERY"] },
      abandonedAt: { gte: compStart, lt: compEnd }
    },
    _sum: { totalPrice: true },
  });

  // Calculate recovered revenue
  const recoveredRevenue = await db.abandonedCart.aggregate({
    where: {
      shop,
      status: "CONVERTED",
      abandonedAt: { gte: currentStart, lte: currentEnd }
    },
    _sum: { totalPrice: true },
  });

  const prevRecoveredRevenue = await db.abandonedCart.aggregate({
    where: {
      shop,
      status: "CONVERTED",
      abandonedAt: { gte: compStart, lt: compEnd }
    },
    _sum: { totalPrice: true },
  });

  const currentPotentialRev = potentialRevenue._sum.totalPrice || 0;
  const currentRecoveredRev = recoveredRevenue._sum.totalPrice || 0;
  const prevPotentialRev = prevPotentialRevenue._sum.totalPrice || 0;
  const prevRecoveredRev = prevRecoveredRevenue._sum.totalPrice || 0;
  const currentConversionRate = totalCarts > 0 ? (convertedCarts / totalCarts) * 100 : 0;
  const prevConversionRate = prevTotalCarts > 0 ? (prevConvertedCarts / prevTotalCarts) * 100 : 0;

  return json({
    dateRange,
    customStart,
    customEnd,
    comparisonStart,
    comparisonEnd,
    stats: {
      total: totalCarts,
      abandoned: abandonedCarts,
      inRecovery: inRecoveryCarts,
      converted: convertedCarts,
      potentialRevenue: currentPotentialRev,
      recoveredRevenue: currentRecoveredRev,
      conversionRate: currentConversionRate,
    },
    comparison: {
      total: prevTotalCarts,
      abandoned: prevAbandonedCarts,
      inRecovery: prevInRecoveryCarts,
      converted: prevConvertedCarts,
      potentialRevenue: prevPotentialRev,
      recoveredRevenue: prevRecoveredRev,
      conversionRate: prevConversionRate,
    },
    recentCarts,
  });
};

export default function Index() {
  const { stats, comparison, recentCarts, dateRange, customStart, customEnd, comparisonStart, comparisonEnd } = useLoaderData<typeof loader>();
  const [searchParams, setSearchParams] = useSearchParams();

  // Local state for custom date inputs
  const [localCustomStart, setLocalCustomStart] = useState(customStart || '');
  const [localCustomEnd, setLocalCustomEnd] = useState(customEnd || '');
  const [localComparisonStart, setLocalComparisonStart] = useState(comparisonStart || '');
  const [localComparisonEnd, setLocalComparisonEnd] = useState(comparisonEnd || '');

  const calculateChange = (current: number, previous: number) => {
    if (previous === 0) return current > 0 ? 100 : 0;
    return ((current - previous) / previous) * 100;
  };

  const handleDateRangeChange = (value: string) => {
    if (value === 'custom') {
      setSearchParams({ range: value });
    } else {
      // Clear custom dates when switching to preset ranges
      setSearchParams({ range: value });
      setLocalCustomStart('');
      setLocalCustomEnd('');
      setLocalComparisonStart('');
      setLocalComparisonEnd('');
    }
  };

  const handleApplyCustomRange = () => {
    const params: Record<string, string> = { range: 'custom' };
    if (localCustomStart) params.customStart = localCustomStart;
    if (localCustomEnd) params.customEnd = localCustomEnd;
    if (localComparisonStart) params.comparisonStart = localComparisonStart;
    if (localComparisonEnd) params.comparisonEnd = localComparisonEnd;
    setSearchParams(params);
  };

  const renderComparison = (current: number, previous: number, isPercentage = false, isCurrency = false) => {
    const change = calculateChange(current, previous);
    const isPositive = change > 0;
    const isNegative = change < 0;

    if (change === 0) return null;

    const displayValue = isCurrency
      ? `$${Math.abs(current - previous).toFixed(2)}`
      : isPercentage
      ? `${Math.abs(change).toFixed(1)}%`
      : Math.abs(change).toFixed(1) + '%';

    return (
      <InlineStack gap="100" blockAlign="center">
        <Icon source={isPositive ? ArrowUpIcon : ArrowDownIcon} tone={isPositive ? "success" : "critical"} />
        <Text as="span" variant="bodySm" tone={isPositive ? "success" : "critical"}>
          {displayValue}
        </Text>
      </InlineStack>
    );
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
    <Page title="Abandoned Cart Recovery Dashboard">
      <BlockStack gap="500">
        {/* Date Range Selector */}
        <Card>
          <BlockStack gap="400">
            <InlineStack align="space-between" blockAlign="center">
              <Text as="h2" variant="headingMd">
                Date Range
              </Text>
              <div style={{ minWidth: "200px" }}>
                <Select
                  label=""
                  labelHidden
                  options={[
                    { label: "Today", value: "today" },
                    { label: "Yesterday", value: "yesterday" },
                    { label: "Last 7 days", value: "last7days" },
                    { label: "Last 30 days", value: "last30days" },
                    { label: "This month", value: "thisMonth" },
                    { label: "Last month", value: "lastMonth" },
                    { label: "Custom Range", value: "custom" },
                  ]}
                  value={dateRange}
                  onChange={handleDateRangeChange}
                />
              </div>
            </InlineStack>

            {dateRange === 'custom' && (
              <BlockStack gap="400">
                <BlockStack gap="300">
                  <Text as="h3" variant="headingSm">Current Period</Text>
                  <InlineStack gap="300">
                    <div style={{ flex: 1 }}>
                      <TextField
                        label="Start Date"
                        type="date"
                        value={localCustomStart}
                        onChange={setLocalCustomStart}
                        autoComplete="off"
                      />
                    </div>
                    <div style={{ flex: 1 }}>
                      <TextField
                        label="End Date"
                        type="date"
                        value={localCustomEnd}
                        onChange={setLocalCustomEnd}
                        autoComplete="off"
                      />
                    </div>
                  </InlineStack>
                </BlockStack>

                <BlockStack gap="300">
                  <Text as="h3" variant="headingSm">Comparison Period (Optional)</Text>
                  <InlineStack gap="300">
                    <div style={{ flex: 1 }}>
                      <TextField
                        label="Start Date"
                        type="date"
                        value={localComparisonStart}
                        onChange={setLocalComparisonStart}
                        autoComplete="off"
                      />
                    </div>
                    <div style={{ flex: 1 }}>
                      <TextField
                        label="End Date"
                        type="date"
                        value={localComparisonEnd}
                        onChange={setLocalComparisonEnd}
                        autoComplete="off"
                      />
                    </div>
                  </InlineStack>
                </BlockStack>

                <InlineStack align="end">
                  <Button onClick={handleApplyCustomRange} variant="primary">
                    Apply Custom Range
                  </Button>
                </InlineStack>
              </BlockStack>
            )}
          </BlockStack>
        </Card>

        {/* Stats Overview */}
        <Layout>
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd" tone="subdued">
                  Total Carts
                </Text>
                <InlineStack gap="200" blockAlign="center">
                  <Text as="p" variant="heading2xl">
                    {stats.total}
                  </Text>
                  {renderComparison(stats.total, comparison.total)}
                </InlineStack>
              </BlockStack>
            </Card>
          </Layout.Section>
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd" tone="subdued">
                  Potential Revenue
                </Text>
                <InlineStack gap="200" blockAlign="center">
                  <Text as="p" variant="heading2xl">
                    ${stats.potentialRevenue.toFixed(2)}
                  </Text>
                  {renderComparison(stats.potentialRevenue, comparison.potentialRevenue, false, true)}
                </InlineStack>
              </BlockStack>
            </Card>
          </Layout.Section>
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd" tone="subdued">
                  Conversion Rate
                </Text>
                <InlineStack gap="200" blockAlign="center">
                  <Text as="p" variant="heading2xl">
                    {stats.conversionRate.toFixed(1)}%
                  </Text>
                  {renderComparison(stats.conversionRate, comparison.conversionRate, true)}
                </InlineStack>
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>

        <Layout>
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd" tone="subdued">
                  Abandoned
                </Text>
                <InlineStack gap="200" blockAlign="center">
                  <Text as="p" variant="heading2xl">
                    {stats.abandoned}
                  </Text>
                  {renderComparison(stats.abandoned, comparison.abandoned)}
                </InlineStack>
              </BlockStack>
            </Card>
          </Layout.Section>
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd" tone="subdued">
                  In Recovery
                </Text>
                <InlineStack gap="200" blockAlign="center">
                  <Text as="p" variant="heading2xl">
                    {stats.inRecovery}
                  </Text>
                  {renderComparison(stats.inRecovery, comparison.inRecovery)}
                </InlineStack>
              </BlockStack>
            </Card>
          </Layout.Section>
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd" tone="subdued">
                  Recovered Revenue
                </Text>
                <InlineStack gap="200" blockAlign="center">
                  <Text as="p" variant="heading2xl">
                    ${stats.recoveredRevenue.toFixed(2)}
                  </Text>
                  {renderComparison(stats.recoveredRevenue, comparison.recoveredRevenue, false, true)}
                </InlineStack>
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>

        {/* Quick Actions */}
        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingLg">
              Quick Actions
            </Text>
            <InlineStack gap="300">
              <RemixLink to="/app/carts" style={{ textDecoration: "none" }}>
                <Button variant="primary">View All Carts</Button>
              </RemixLink>
            </InlineStack>
          </BlockStack>
        </Card>

        {/* Recent Carts */}
        <Card>
          <BlockStack gap="400">
            <InlineStack align="space-between">
              <Text as="h2" variant="headingLg">
                Recent Abandoned Carts
              </Text>
              <RemixLink to="/app/carts" style={{ textDecoration: "none" }}>
                <Button variant="plain">View all</Button>
              </RemixLink>
            </InlineStack>

            {recentCarts.length === 0 ? (
              <BlockStack gap="200" align="center" inlineAlign="center">
                <Text as="p" variant="bodyLg" tone="subdued">
                  No abandoned carts yet. When customers start checkouts but
                  don't complete them, they'll appear here.
                </Text>
              </BlockStack>
            ) : (
              <BlockStack gap="300">
                {recentCarts.map((cart: any) => (
                  <Card key={cart.id}>
                    <InlineStack align="space-between" blockAlign="center">
                      <BlockStack gap="100">
                        <Text as="p" fontWeight="semibold">
                          {cart.customerFirstName
                            ? `${cart.customerFirstName} ${cart.customerLastName || ""}`
                            : "Anonymous"}
                        </Text>
                        <Text as="p" variant="bodySm" tone="subdued">
                          {cart.customerEmail || "No email"}
                        </Text>
                        <Text as="p" variant="bodySm" tone="subdued">
                          {new Date(cart.abandonedAt).toLocaleString()}
                        </Text>
                      </BlockStack>
                      <InlineStack gap="300" blockAlign="center">
                        <BlockStack gap="100" inlineAlign="end">
                          <Text as="p" fontWeight="semibold">
                            ${cart.totalPrice.toFixed(2)}
                          </Text>
                          {getStatusBadge(cart.status)}
                        </BlockStack>
                        <RemixLink
                          to={`/app/carts/${cart.id}`}
                          style={{ textDecoration: "none" }}
                        >
                          <Button>Recover</Button>
                        </RemixLink>
                      </InlineStack>
                    </InlineStack>
                  </Card>
                ))}
              </BlockStack>
            )}
          </BlockStack>
        </Card>

        {/* Getting Started */}
        <Card>
          <BlockStack gap="300">
            <Text as="h2" variant="headingLg">
              Features
            </Text>
            <BlockStack gap="200">
              <Text as="p">
                ✅ <strong>Real-time Margin Calculation:</strong> See profit
                impact before making offers
              </Text>
              <Text as="p">
                ✅ <strong>Flexible Offers:</strong> Shipping discounts, order
                discounts, free gifts, gift cards, cashback
              </Text>
              <Text as="p">
                ✅ <strong>Cashback with Multipliers:</strong> Variable rates
                based on spend/gift/withdraw usage
              </Text>
              <Text as="p">
                ✅ <strong>AI Copilot:</strong> Claude-powered suggestions to
                help agents qualify, educate, and close
              </Text>
            </BlockStack>
          </BlockStack>
        </Card>
      </BlockStack>
    </Page>
  );
}
