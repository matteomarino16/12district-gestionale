import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.SHOPIFY_STORE_DOMAIN = "prova-12d.myshopify.com";
process.env.SHOPIFY_ADMIN_TOKEN = "shpat_test";

const { pushPendingStock, setAbsoluteStock, movementKey } = await import("@/modules/shopify/stock");
const { saveShopifyOrder } = await import("@/modules/shopify/orders");
const { syncProductToShopify } = await import("@/modules/shopify/service");
const { setVariantStock } = await import("@/modules/products/service");
const { shopifyHistory, shopifyOverview, shopifyProducts, listShopifyOrders } = await import("@/modules/shopify/history");
const { createTestDb, createTestUser, resetDb } = await import("./helpers/db");
const { makeProduct } = await import("./helpers/factories");
type ShopOrder = import("@/modules/shopify/orders").ShopOrder;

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

const okShopify = (c: Call) => {
  if (c.query.includes("locations")) return { locations: { nodes: [{ id: "gid://shopify/Location/1" }] } };
  if (c.query.includes("inventoryAdjustQuantities")) return { inventoryAdjustQuantities: { inventoryAdjustmentGroup: { id: "g" }, userErrors: [] } };
  if (c.query.includes("inventorySetQuantities")) return { inventorySetQuantities: { inventoryAdjustmentGroup: { id: "g" }, userErrors: [] } };
  throw new Error(`query inattesa: ${c.query}`);
};

/** Articolo già collegato a Shopify: M (5 pz) e L (2 pz). */
async function linkedProduct() {
  const p = await makeProduct(db, userId);
  await db.product.update({ where: { id: p.id }, data: { shopifyProductId: "gid://shopify/Product/99" } });
  const vs = await db.productVariant.findMany({ where: { productId: p.id }, orderBy: { size: "desc" } });
  for (const [i, v] of vs.entries()) {
    await db.productVariant.update({
      where: { id: v.id },
      data: { shopifyVariantId: `gid://shopify/ProductVariant/${i + 1}`, shopifyInventoryItemId: `gid://shopify/InventoryItem/${i + 1}`, shopifyLinkedAt: new Date() },
    });
  }
  // I movimenti di creazione erano prima del collegamento.
  await db.stockMovement.updateMany({ data: { shopifyStatus: "SKIPPED" } });
  const m = vs.find((v) => v.size === "M")!;
  const l = vs.find((v) => v.size === "L")!;
  return { p, m, l };
}

function order(over: Partial<ShopOrder> & { lines: { id: string; sku: string | null; quantity: number; variant?: string }[] }): ShopOrder {
  return {
    id: "gid://shopify/Order/1",
    name: "#1001",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    cancelledAt: null,
    email: "cliente@example.com",
    customer: { displayName: "Mario Rossi" },
    displayFinancialStatus: "PAID",
    displayFulfillmentStatus: "UNFULFILLED",
    totalPriceSet: { shopMoney: { amount: "50.00", currencyCode: "EUR" } },
    refunds: [],
    ...over,
    lineItems: {
      nodes: over.lines.map((l) => ({
        id: l.id,
        title: "Felpa logo",
        variantTitle: "M / Nero",
        sku: l.sku,
        quantity: l.quantity,
        variant: l.variant ? { id: l.variant } : null,
        originalUnitPriceSet: { shopMoney: { amount: "50.00" } },
      })),
    },
  };
}

beforeEach(async () => {
  await resetDb(db);
  userId = (await createTestUser(db)).id;
});
afterEach(() => vi.unstubAllGlobals());
afterAll(() => db.$disconnect());

describe("magazzino → Shopify", () => {
  it("invia una rettifica come variazione con chiave stabile e la segna come inviata", async () => {
    const { m } = await linkedProduct();
    await setVariantStock(db, userId, m.id, 3, null); // 5 → 3
    mockShopify(okShopify);
    const res = await pushPendingStock(db);
    expect(res).toEqual({ sent: 1, failed: 0 });
    const adj = calls.find((c) => c.query.includes("inventoryAdjustQuantities"))!;
    const input = adj.variables.input as { changes: { delta: number; inventoryItemId: string; changeFromQuantity: null }[] };
    expect(input.changes).toEqual([{ delta: -2, inventoryItemId: "gid://shopify/InventoryItem/1", locationId: "gid://shopify/Location/1", changeFromQuantity: null }]);
    const mov = await db.stockMovement.findFirstOrThrow({ where: { type: "ADJUST", variantId: m.id, shopifyStatus: "SENT" } });
    expect(adj.variables.key).toBe(movementKey(mov.id));
    expect(adj.variables.key).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);

    // Al giro dopo non c'è più niente da inviare.
    expect(await pushPendingStock(db)).toEqual({ sent: 0, failed: 0 });
  });

  it("se Shopify rifiuta, il movimento resta in errore e si riprova", async () => {
    const { m } = await linkedProduct();
    await setVariantStock(db, userId, m.id, 4, null);
    mockShopify((c) => (c.query.includes("inventoryAdjust") ? { inventoryAdjustQuantities: { userErrors: [{ message: "Item not stocked", code: "x" }] } } : okShopify(c)));
    expect(await pushPendingStock(db)).toMatchObject({ sent: 0, failed: 1, lastError: "Shopify: Item not stocked" });
    expect((await db.stockMovement.findFirstOrThrow({ where: { type: "ADJUST", variantId: m.id }, orderBy: { id: "desc" } })).shopifyStatus).toBe("FAILED");
    mockShopify(okShopify);
    expect(await pushPendingStock(db)).toEqual({ sent: 1, failed: 0 });
  });

  it("non invia i movimenti di articoli non collegati", async () => {
    const p = await makeProduct(db, userId);
    const v = await db.productVariant.findFirstOrThrow({ where: { productId: p.id } });
    await setVariantStock(db, userId, v.id, 1, null);
    mockShopify(okShopify);
    expect(await pushPendingStock(db)).toEqual({ sent: 0, failed: 0 });
    expect(calls).toHaveLength(0);
  });

  it("l'allineamento completo scrive la giacenza e assorbe le variazioni in attesa", async () => {
    const { m, l } = await linkedProduct();
    await setVariantStock(db, userId, m.id, 4, null);
    mockShopify(okShopify);
    expect(await setAbsoluteStock(db)).toBe(2);
    const set = calls.find((c) => c.query.includes("inventorySetQuantities"))!;
    const qs = (set.variables.input as { quantities: { inventoryItemId: string; quantity: number; changeFromQuantity: null }[] }).quantities;
    expect(qs.map((q) => [q.inventoryItemId, q.quantity, q.changeFromQuantity])).toEqual(
      expect.arrayContaining([
        ["gid://shopify/InventoryItem/1", 4, null],
        ["gid://shopify/InventoryItem/2", 2, null],
      ]),
    );
    expect(await pushPendingStock(db)).toEqual({ sent: 0, failed: 0 });
    expect(l.stock).toBe(2);
  });

  it("al caricamento collega le varianti e ne allinea le quantità", async () => {
    const p = await makeProduct(db, userId);
    const vs = await db.productVariant.findMany({ where: { productId: p.id } });
    mockShopify((c) => {
      if (c.query.includes("productSet")) {
        return {
          productSet: {
            product: { id: "gid://shopify/Product/99", handle: "x", media: { nodes: [] }, variants: { nodes: vs.map((v, i) => ({ id: `gid://shopify/ProductVariant/${i}`, sku: v.barcode, inventoryItem: { id: `gid://shopify/InventoryItem/${i}` } })) } },
            userErrors: [],
          },
        };
      }
      return okShopify(c);
    });
    expect((await syncProductToShopify(db, userId, p.id)).ok).toBe(true);
    const linked = await db.productVariant.findMany({ where: { productId: p.id } });
    expect(linked.every((v) => v.shopifyInventoryItemId && v.shopifyLinkedAt)).toBe(true);
    expect(calls.some((c) => c.query.includes("inventorySetQuantities"))).toBe(true);
    // I movimenti di creazione sono compresi nell'allineamento: niente doppioni.
    expect(await pushPendingStock(db)).toEqual({ sent: 0, failed: 0 });
  });
});

describe("ordini online → magazzino", () => {
  it("scarica i pezzi una volta sola, anche se l'ordine arriva più volte", async () => {
    const { m } = await linkedProduct();
    const o = order({ lines: [{ id: "gid://shopify/LineItem/1", sku: m.barcode, quantity: 2 }] });
    expect(await saveShopifyOrder(db, o, new Date(0))).toBe(2);
    expect(await saveShopifyOrder(db, o, new Date(0))).toBe(0);
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: m.id } })).stock).toBe(3);
    const mov = await db.stockMovement.findFirstOrThrow({ where: { type: "ONLINE" } });
    expect(mov).toMatchObject({ quantity: -2, shopifyStatus: "SKIPPED", note: "Ordine online #1001" });
    const saved = await db.shopifyOrder.findUniqueOrThrow({ where: { shopifyId: o.id }, include: { lines: true } });
    expect(saved).toMatchObject({ name: "#1001", customerName: "Mario Rossi" });
    expect(saved.lines[0]).toMatchObject({ applied: 2, variantId: m.id });
    // Gli ordini online non si rimandano a Shopify (li ha già scalati lui).
    mockShopify(okShopify);
    expect(await pushPendingStock(db)).toEqual({ sent: 0, failed: 0 });
  });

  it("con annullo o reso con rientro rimette i pezzi in magazzino", async () => {
    const { m } = await linkedProduct();
    await saveShopifyOrder(db, order({ lines: [{ id: "gid://shopify/LineItem/1", sku: null, variant: "gid://shopify/ProductVariant/1", quantity: 2 }] }), new Date(0));
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: m.id } })).stock).toBe(3);
    const refunded = order({
      cancelledAt: new Date().toISOString(),
      lines: [{ id: "gid://shopify/LineItem/1", sku: null, variant: "gid://shopify/ProductVariant/1", quantity: 2 }],
      refunds: [{ refundLineItems: { nodes: [{ quantity: 2, restockType: "CANCEL", lineItem: { id: "gid://shopify/LineItem/1" } }] } }],
    });
    expect(await saveShopifyOrder(db, refunded, new Date(0))).toBe(2);
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: m.id } })).stock).toBe(5);
  });

  it("gli ordini precedenti al collegamento e gli articoli non del gestionale non toccano il magazzino", async () => {
    const { m } = await linkedProduct();
    const old = order({ createdAt: "2026-01-01T10:00:00Z", lines: [{ id: "gid://shopify/LineItem/1", sku: m.barcode, quantity: 1 }] });
    expect(await saveShopifyOrder(db, old, new Date("2026-06-01T00:00:00Z"))).toBe(0);
    const other = order({ id: "gid://shopify/Order/2", name: "#1002", lines: [{ id: "gid://shopify/LineItem/2", sku: "BUONO-REGALO", quantity: 1 }] });
    expect(await saveShopifyOrder(db, other, new Date(0))).toBe(0);
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: m.id } })).stock).toBe(5);
    expect(await db.shopifyOrder.count()).toBe(2);
  });
});

describe("pagina Shopify e ordini online", () => {
  it("riepilogo, articoli, storico ed elenco ordini", async () => {
    const { m } = await linkedProduct();
    await setVariantStock(db, userId, m.id, 4, null);
    await saveShopifyOrder(db, order({ lines: [{ id: "gid://shopify/LineItem/1", sku: m.barcode, quantity: 1 }] }), new Date(0));
    const o = await shopifyOverview(db);
    expect(o).toMatchObject({ onSite: 1, pending: 1, orders: 1, failed: 0 });
    expect(await shopifyProducts(db)).toHaveLength(1);
    const h = await shopifyHistory(db);
    expect(h.map((e) => e.kind)).toEqual(expect.arrayContaining(["stock", "order"]));
    expect(h.find((e) => e.kind === "order")).toMatchObject({ title: "Venduto sul sito #1001", quantity: -1 });
    const list = await listShopifyOrders(db, { period: { preset: "custom", from: null, to: null }, q: "1001" });
    expect(list).toMatchObject({ total: 1, revenue: "50.00", pieces: 1, piecesFromStock: 1 });
  });
});
