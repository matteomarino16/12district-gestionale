import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.SHOPIFY_STORE_DOMAIN = "prova-12d.myshopify.com";
process.env.SHOPIFY_ADMIN_TOKEN = "shpat_test";

const { syncProductToShopify } = await import("@/modules/shopify/service");
const { createTestDb, createTestUser, resetDb } = await import("./helpers/db");
const { makeProduct } = await import("./helpers/factories");

const db = createTestDb();
let userId: string;
type Call = { query: string; variables: Record<string, unknown> };
let calls: Call[];

function mockShopify(handler: (c: Call) => unknown) {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: RequestInit) => {
      const c = JSON.parse(String(init.body)) as Call;
      calls.push(c);
      return new Response(JSON.stringify({ data: handler(c) }), { status: 200, headers: { "Content-Type": "application/json" } });
    }),
  );
}

beforeEach(async () => {
  await resetDb(db);
  userId = (await createTestUser(db)).id;
});
afterEach(() => vi.unstubAllGlobals());
afterAll(() => db.$disconnect());

describe("caricamento su Shopify", () => {
  it("crea il prodotto con taglie, colori, prezzo, barcode e quantità", async () => {
    const p = await makeProduct(db, userId, { shopifyTitle: "Felpa 12D", shopifyDescription: "Cotone", online: "on" });
    mockShopify((c) => {
      if (c.query.includes("locations")) return { locations: { nodes: [{ id: "gid://shopify/Location/1" }] } };
      if (c.query.includes("productSet")) return { productSet: { product: { id: "gid://shopify/Product/99", handle: "felpa-logo-000001" }, userErrors: [] } };
      if (c.query.includes("publications")) return { publications: { nodes: [{ id: "gid://shopify/Publication/5", name: "Online Store" }] } };
      if (c.query.includes("publishablePublish")) return { publishablePublish: { userErrors: [] } };
      throw new Error(`query inattesa: ${c.query}`);
    });
    const res = await syncProductToShopify(db, userId, p.id);
    expect(res).toMatchObject({ ok: true, handle: "felpa-logo-000001" });

    const set = calls.find((c) => c.query.includes("productSet"))!;
    const input = set.variables.input as { title: string; status: string; descriptionHtml: string; handle: string; variants: { price: string; barcodes: { value: string }[]; inventoryQuantities: { quantity: number }[]; optionValues: { name: string }[] }[] };
    expect(set.variables.identifier).toEqual({ handle: "felpa-logo-000001" });
    expect(input).toMatchObject({ title: "Felpa 12D", status: "ACTIVE", descriptionHtml: "<p>Cotone</p>" });
    expect(input.variants).toHaveLength(2);
    expect(input.variants.map((v) => [v.optionValues[0].name, v.inventoryQuantities[0].quantity, v.price])).toEqual([
      ["M", 5, "50.00"],
      ["L", 2, "50.00"],
    ]);
    expect(input.variants[0].barcodes[0].value).toMatch(/^20\d{11}$/);
    expect(calls.some((c) => c.query.includes("publishablePublish"))).toBe(true);

    const saved = await db.product.findUniqueOrThrow({ where: { id: p.id } });
    expect(saved.shopifyProductId).toBe("gid://shopify/Product/99");
    expect(saved.shopifyError).toBeNull();
    expect(saved.shopifySyncedAt).not.toBeNull();
  });

  it("al secondo caricamento aggiorna lo stesso prodotto riusando le varianti", async () => {
    const p = await makeProduct(db, userId);
    await db.product.update({ where: { id: p.id }, data: { shopifyProductId: "gid://shopify/Product/99" } });
    const m = await db.productVariant.findFirstOrThrow({ where: { productId: p.id, size: "M" } });
    mockShopify((c) => {
      if (c.query.includes("locations")) return { locations: { nodes: [{ id: "gid://shopify/Location/1" }] } };
      if (c.query.includes("variants(first")) return { product: { variants: { nodes: [{ id: "gid://shopify/ProductVariant/7", sku: m.barcode, selectedOptions: [] }] } } };
      if (c.query.includes("productSet")) return { productSet: { product: { id: "gid://shopify/Product/99", handle: "x" }, userErrors: [] } };
      throw new Error("query inattesa");
    });
    expect((await syncProductToShopify(db, userId, p.id)).ok).toBe(true);
    const set = calls.find((c) => c.query.includes("productSet"))!;
    const input = set.variables.input as { handle?: string; variants: { id?: string; sku: string }[] };
    expect(set.variables.identifier).toEqual({ id: "gid://shopify/Product/99" });
    expect(input.handle).toBeUndefined();
    expect(input.variants.find((v) => v.sku === m.barcode)?.id).toBe("gid://shopify/ProductVariant/7");
  });

  it("invia le foto e la volta dopo le richiama per id, senza doppioni", async () => {
    const p = await makeProduct(db, userId);
    await db.productImage.createMany({
      data: [
        { productId: p.id, url: "https://x.public.blob.vercel-storage.com/a.jpg", pathname: "a.jpg", position: 0 },
        { productId: p.id, url: "https://x.public.blob.vercel-storage.com/b.jpg", pathname: "b.jpg", position: 1 },
        { productId: p.id, url: "/api/foto/locale.jpg", pathname: "local:locale.jpg", position: 2 },
      ],
    });
    const media = { nodes: [{ id: "gid://shopify/MediaImage/1" }, { id: "gid://shopify/MediaImage/2" }] };
    mockShopify((c) => {
      if (c.query.includes("locations")) return { locations: { nodes: [{ id: "gid://shopify/Location/1" }] } };
      if (c.query.includes("variants(first")) return { product: { variants: { nodes: [] } } };
      if (c.query.includes("productSet")) return { productSet: { product: { id: "gid://shopify/Product/99", handle: "x", media }, userErrors: [] } };
      throw new Error("query inattesa");
    });
    const first = await syncProductToShopify(db, userId, p.id);
    expect(first).toMatchObject({ ok: true, warning: expect.stringContaining("1 foto") });
    const files1 = (calls.find((c) => c.query.includes("productSet"))!.variables.input as { files: Record<string, string>[] }).files;
    expect(files1).toEqual([
      expect.objectContaining({ originalSource: "https://x.public.blob.vercel-storage.com/a.jpg", contentType: "IMAGE" }),
      expect.objectContaining({ originalSource: "https://x.public.blob.vercel-storage.com/b.jpg" }),
    ]);

    await syncProductToShopify(db, userId, p.id);
    const files2 = (calls.findLast((c) => c.query.includes("productSet"))!.variables.input as { files: Record<string, string>[] }).files;
    expect(files2).toEqual([{ id: "gid://shopify/MediaImage/1" }, { id: "gid://shopify/MediaImage/2" }]);
  });

  it("senza foto nel gestionale non tocca la galleria su Shopify", async () => {
    const p = await makeProduct(db, userId);
    mockShopify((c) => {
      if (c.query.includes("locations")) return { locations: { nodes: [{ id: "gid://shopify/Location/1" }] } };
      return { productSet: { product: { id: "gid://shopify/Product/99", handle: "x", media: { nodes: [] } }, userErrors: [] } };
    });
    await syncProductToShopify(db, userId, p.id);
    expect(calls.find((c) => c.query.includes("productSet"))!.variables.input).not.toHaveProperty("files");
  });

  it("registra l'errore di Shopify sull'articolo", async () => {
    const p = await makeProduct(db, userId);
    mockShopify((c) => {
      if (c.query.includes("locations")) return { locations: { nodes: [{ id: "gid://shopify/Location/1" }] } };
      return { productSet: { product: null, userErrors: [{ field: ["title"], message: "Title is too long" }] } };
    });
    const res = await syncProductToShopify(db, userId, p.id);
    expect(res).toEqual({ ok: false, error: "Shopify: Title is too long" });
    expect((await db.product.findUniqueOrThrow({ where: { id: p.id } })).shopifyError).toBe("Shopify: Title is too long");
  });
});
