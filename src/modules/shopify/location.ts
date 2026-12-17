import "server-only";
import { DomainError } from "@/lib/action-result";
import { shopifyGraphql, type ShopifyConfig } from "@/lib/shopify/client";

let cachedLocation: string | null = null;

/** Sede di magazzino Shopify dove si scrivono le quantità (SHOPIFY_LOCATION_ID o la prima attiva). */
export async function locationId(cfg: ShopifyConfig): Promise<string> {
  if (cfg.locationId) return cfg.locationId.startsWith("gid://") ? cfg.locationId : `gid://shopify/Location/${cfg.locationId}`;
  if (cachedLocation) return cachedLocation;
  const data = await shopifyGraphql<{ locations: { nodes: { id: string }[] } }>(cfg, `{ locations(first: 1, query: "active:true") { nodes { id } } }`);
  const id = data.locations.nodes[0]?.id;
  if (!id) throw new DomainError("Su Shopify non c'è nessuna sede di magazzino attiva.");
  cachedLocation = id;
  return id;
}
