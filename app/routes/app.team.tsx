import type { LoaderFunctionArgs } from "@remix-run/node";
import { json } from "@remix-run/node";
import { useLoaderData } from "@remix-run/react";
import {
  Page,
  Layout,
  Card,
  DataTable,
  Text,
  BlockStack,
  Badge,
  InlineStack,
} from "@shopify/polaris";
import { authenticate } from "../shopify.server";
import db from "../db.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  // Get all interactions grouped by agent
  const interactions = await db.interaction.findMany({
    where: {
      abandonedCart: {
        shop,
      },
    },
    include: {
      abandonedCart: true,
    },
    orderBy: {
      createdAt: "desc",
    },
  });

  // Group by agent and calculate stats
  const agentStats = interactions.reduce((acc, interaction) => {
    const agentId = interaction.agentId || "unassigned";
    const agentName = interaction.agentName || "Unassigned";

    if (!acc[agentId]) {
      acc[agentId] = {
        agentId,
        agentName,
        totalInteractions: 0,
        qualifications: 0,
        objectionHandling: 0,
        offerPresentations: 0,
        closings: 0,
        cartValues: [] as number[],
      };
    }

    acc[agentId].totalInteractions++;

    // Count by interaction type
    switch (interaction.interactionType) {
      case "QUALIFICATION":
        acc[agentId].qualifications++;
        break;
      case "OBJECTION_HANDLING":
        acc[agentId].objectionHandling++;
        break;
      case "OFFER_PRESENTATION":
        acc[agentId].offerPresentations++;
        break;
      case "CLOSING":
        acc[agentId].closings++;
        break;
    }

    // Track cart values
    if (interaction.abandonedCart) {
      acc[agentId].cartValues.push(interaction.abandonedCart.totalPrice);
    }

    return acc;
  }, {} as Record<string, any>);

  // Calculate average cart value per agent
  const agentList = Object.values(agentStats).map((agent: any) => {
    const avgCartValue =
      agent.cartValues.length > 0
        ? agent.cartValues.reduce((sum: number, val: number) => sum + val, 0) /
          agent.cartValues.length
        : 0;

    return {
      ...agent,
      avgCartValue,
    };
  });

  // Get recent interactions for activity feed
  const recentInteractions = interactions.slice(0, 10);

  return json({
    agentList,
    recentInteractions,
    totalInteractions: interactions.length,
  });
};

export default function TeamPage() {
  const { agentList, recentInteractions, totalInteractions } =
    useLoaderData<typeof loader>();

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(amount);
  };

  const formatDate = (date: Date | string) => {
    return new Date(date).toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  };

  const getInteractionTypeBadge = (type: string) => {
    const typeConfig: Record<string, { tone: any; label: string }> = {
      QUALIFICATION: { tone: "info", label: "Qualification" },
      OBJECTION_HANDLING: { tone: "warning", label: "Objection" },
      OFFER_PRESENTATION: { tone: "attention", label: "Offer" },
      NEGOTIATION: { tone: "info", label: "Negotiation" },
      EDUCATION: { tone: "success", label: "Education" },
      FOLLOW_UP: { tone: "info", label: "Follow-up" },
      CLOSING: { tone: "success", label: "Closing" },
    };

    const config = typeConfig[type] || { tone: undefined, label: type };
    return <Badge tone={config.tone}>{config.label}</Badge>;
  };

  // Prepare table data for agents
  const agentRows = agentList.map((agent: any) => [
    agent.agentName,
    agent.totalInteractions,
    agent.offerPresentations,
    agent.closings,
    formatCurrency(agent.avgCartValue),
  ]);

  return (
    <Page
      title="Team Performance"
      subtitle="Track agent interactions and recovery efforts"
    >
      <BlockStack gap="500">
        {/* Summary Stats */}
        <Layout>
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd" tone="subdued">
                  Total Interactions
                </Text>
                <Text as="p" variant="heading2xl">
                  {totalInteractions}
                </Text>
              </BlockStack>
            </Card>
          </Layout.Section>
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd" tone="subdued">
                  Active Agents
                </Text>
                <Text as="p" variant="heading2xl">
                  {agentList.length}
                </Text>
              </BlockStack>
            </Card>
          </Layout.Section>
          <Layout.Section variant="oneThird">
            <Card>
              <BlockStack gap="200">
                <Text as="h2" variant="headingMd" tone="subdued">
                  Avg. Cart Value
                </Text>
                <Text as="p" variant="heading2xl">
                  {formatCurrency(
                    agentList.reduce(
                      (sum: number, agent: any) => sum + agent.avgCartValue,
                      0
                    ) / (agentList.length || 1)
                  )}
                </Text>
              </BlockStack>
            </Card>
          </Layout.Section>
        </Layout>

        {/* Agent Performance Table */}
        {agentList.length > 0 ? (
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingLg">
                Agent Performance
              </Text>
              <DataTable
                columnContentTypes={[
                  "text",
                  "numeric",
                  "numeric",
                  "numeric",
                  "numeric",
                ]}
                headings={[
                  "Agent",
                  "Interactions",
                  "Offers Presented",
                  "Closings",
                  "Avg. Cart Value",
                ]}
                rows={agentRows}
              />
            </BlockStack>
          </Card>
        ) : (
          <Card>
            <BlockStack gap="200" align="center" inlineAlign="center">
              <Text as="p" variant="bodyLg" tone="subdued">
                No agent interactions recorded yet. When agents start working
                with customers, their performance will appear here.
              </Text>
            </BlockStack>
          </Card>
        )}

        {/* Recent Activity */}
        {recentInteractions.length > 0 && (
          <Card>
            <BlockStack gap="400">
              <Text as="h2" variant="headingLg">
                Recent Activity
              </Text>
              <BlockStack gap="300">
                {recentInteractions.map((interaction: any) => (
                  <Card key={interaction.id}>
                    <InlineStack align="space-between" blockAlign="start">
                      <BlockStack gap="100">
                        <InlineStack gap="200" blockAlign="center">
                          <Text as="p" fontWeight="semibold">
                            {interaction.agentName || "Unassigned"}
                          </Text>
                          {getInteractionTypeBadge(interaction.interactionType)}
                        </InlineStack>
                        <Text as="p" variant="bodySm" tone="subdued">
                          {interaction.customerMessage
                            ? interaction.customerMessage.substring(0, 100) +
                              (interaction.customerMessage.length > 100
                                ? "..."
                                : "")
                            : "No message"}
                        </Text>
                        <Text as="p" variant="bodySm" tone="subdued">
                          {formatDate(interaction.createdAt)}
                        </Text>
                      </BlockStack>
                      {interaction.abandonedCart && (
                        <Text as="p" fontWeight="semibold">
                          {formatCurrency(interaction.abandonedCart.totalPrice)}
                        </Text>
                      )}
                    </InlineStack>
                  </Card>
                ))}
              </BlockStack>
            </BlockStack>
          </Card>
        )}
      </BlockStack>
    </Page>
  );
}
