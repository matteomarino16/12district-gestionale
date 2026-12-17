import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { verifyShopifyWebhook } = await import("@/lib/shopify/webhook");

describe("firma degli avvisi Shopify", () => {
  const body = JSON.stringify({ admin_graphql_api_id: "gid://shopify/Order/1" });
  const sign = (secret: string) => createHmac("sha256", secret).update(body, "utf8").digest("base64");

  it("accetta la firma fatta con il segreto dell'app", () => {
    expect(verifyShopifyWebhook(body, sign("segreto"), "segreto")).toBe(true);
  });
  it("rifiuta firme sbagliate, mancanti o senza segreto", () => {
    expect(verifyShopifyWebhook(body, sign("altro"), "segreto")).toBe(false);
    expect(verifyShopifyWebhook(body, null, "segreto")).toBe(false);
    expect(verifyShopifyWebhook(body, sign("segreto"), undefined)).toBe(false);
    expect(verifyShopifyWebhook(`${body} `, sign("segreto"), "segreto")).toBe(false);
  });
});
