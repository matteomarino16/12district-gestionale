import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.DATABASE_URL ??= "postgresql://test@localhost/test";
process.env.SHOPIFY_STORE_DOMAIN = "prova-12d.myshopify.com";
process.env.SHOPIFY_CLIENT_ID = "id";
process.env.SHOPIFY_CLIENT_SECRET = "secret";
delete process.env.SHOPIFY_ADMIN_TOKEN;

const { shopifyConfig, shopifyGraphql } = await import("@/lib/shopify/client");

afterEach(() => vi.unstubAllGlobals());

describe("client Shopify", () => {
  it("se i permessi sono cambiati chiede un token nuovo e riprova una volta", async () => {
    let tokens = 0;
    const used: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        if (url.endsWith("/admin/oauth/access_token")) return Response.json({ access_token: `tok${++tokens}`, expires_in: 86399 });
        const token = (init.headers as Record<string, string>)["X-Shopify-Access-Token"];
        used.push(token);
        if (token === "tok1") return Response.json({ errors: [{ message: "Access denied for productSet field. Required access: `write_products` access scope." }] });
        return Response.json({ data: { ok: true } });
      }),
    );
    await expect(shopifyGraphql(shopifyConfig()!, "{ shop { name } }")).resolves.toEqual({ ok: true });
    expect(used).toEqual(["tok1", "tok2"]);
  });

  it("non riprova all'infinito se l'accesso resta negato", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/admin/oauth/access_token")) return Response.json({ access_token: "tokX", expires_in: 86399 });
        return Response.json({ errors: [{ message: "Access denied for productSet field." }] });
      }),
    );
    await expect(shopifyGraphql(shopifyConfig()!, "{ shop { name } }")).rejects.toThrow("Access denied");
  });
});
