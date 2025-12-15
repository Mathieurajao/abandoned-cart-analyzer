import { authenticate } from "../shopify.server";

export interface ShopifyVariant {
  id: string;
  title: string;
  sku: string | null;
  price: string;
  inventoryQuantity: number;
}

export interface ShopifyProduct {
  id: string;
  title: string;
  handle: string;
  status: string;
  variants: ShopifyVariant[];
}

export interface ProductsResponse {
  products: ShopifyProduct[];
  pageInfo: {
    hasNextPage: boolean;
    endCursor: string | null;
  };
}

/**
 * Fetch products from Shopify using GraphQL Admin API
 */
export async function fetchProducts(
  request: Request,
  first: number = 50,
  after?: string
): Promise<ProductsResponse> {
  const { admin } = await authenticate.admin(request);

  const query = `
    query getProducts($first: Int!, $after: String) {
      products(first: $first, after: $after) {
        edges {
          node {
            id
            title
            handle
            status
            variants(first: 100) {
              edges {
                node {
                  id
                  title
                  sku
                  price
                  inventoryQuantity
                }
              }
            }
          }
          cursor
        }
        pageInfo {
          hasNextPage
          endCursor
        }
      }
    }
  `;

  const response = await admin.graphql(query, {
    variables: {
      first,
      after: after || null,
    },
  });

  const responseJson = await response.json();
  const data = responseJson.data;

  if (!data || !data.products) {
    throw new Error("Failed to fetch products from Shopify");
  }

  // Transform the GraphQL response to our interface
  const products: ShopifyProduct[] = data.products.edges.map((edge: any) => ({
    id: edge.node.id,
    title: edge.node.title,
    handle: edge.node.handle,
    status: edge.node.status,
    variants: edge.node.variants.edges.map((variantEdge: any) => ({
      id: variantEdge.node.id,
      title: variantEdge.node.title,
      sku: variantEdge.node.sku,
      price: variantEdge.node.price,
      inventoryQuantity: variantEdge.node.inventoryQuantity,
    })),
  }));

  return {
    products,
    pageInfo: {
      hasNextPage: data.products.pageInfo.hasNextPage,
      endCursor: data.products.pageInfo.endCursor,
    },
  };
}

/**
 * Extract numeric product ID from Shopify GID
 * Example: "gid://shopify/Product/123456" -> "123456"
 */
export function extractProductId(gid: string): string {
  const parts = gid.split("/");
  return parts[parts.length - 1];
}

/**
 * Extract numeric variant ID from Shopify GID
 * Example: "gid://shopify/ProductVariant/789012" -> "789012"
 */
export function extractVariantId(gid: string): string {
  const parts = gid.split("/");
  return parts[parts.length - 1];
}
