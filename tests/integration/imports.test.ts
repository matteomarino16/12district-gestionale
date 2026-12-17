import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { DomainError } = await import("@/lib/action-result");
const { importInputSchema, importProducts, matchProducts } = await import("@/modules/imports/service");
const { createTestDb, createTestUser, resetDb } = await import("./helpers/db");
const { makeProduct } = await import("./helpers/factories");

const db = createTestDb();
let userId: string;

beforeEach(async () => {
  await resetDb(db);
  userId = (await createTestUser(db)).id;
});
afterAll(() => db.$disconnect());

const doc = { type: "INVOICE", number: "F-77", date: "2026-12-10", name: "Fattura F-77", newSupplierName: "Brand Uno" };

describe("carico da file", () => {
  it("abbina per barcode o codice articolo", async () => {
    const p = await makeProduct(db, userId, { articleCode: "FE100" });
    const v = await db.productVariant.findFirstOrThrow({ where: { productId: p.id, size: "M" } });
    const res = await matchProducts(db, [
      { articleCode: "fe100", barcodes: [] },
      { articleCode: null, barcodes: [v.barcode] },
      { articleCode: "NUOVO", barcodes: [] },
    ]);
    expect(res[0]).toMatchObject({ productId: p.id, by: "code", salePrice: "50.00" });
    expect(res[1]).toMatchObject({ productId: p.id, by: "barcode" });
    expect(res[2]).toBeNull();
  });

  it("crea documento, articoli nuovi e carica le taglie su quelli esistenti", async () => {
    const p = await makeProduct(db, userId); // Nero M 5, Nero L 2
    const mBarcode = (await db.productVariant.findFirstOrThrow({ where: { productId: p.id, size: "M" } })).barcode;
    const input = importInputSchema.parse({
      document: doc,
      products: [
        {
          existingProductId: p.id,
          description: "Felpa logo",
          variants: [
            { color: "Nero", size: "M", quantity: 3, barcode: mBarcode },
            { color: "Nero", size: "XL", quantity: 1 },
          ],
        },
        {
          existingProductId: null,
          articleCode: "TS20",
          description: "T-shirt logo",
          costPrice: "9,50",
          salePrice: "24,90",
          variants: [
            { color: "Bianco", size: "s", quantity: 4, barcode: "8001234567890" },
            { color: "Bianco", size: "M", quantity: 2 },
          ],
        },
      ],
    });
    const res = await importProducts(db, userId, input);
    expect(res).toMatchObject({ pieces: 10, created: 1 });

    const stock = Object.fromEntries((await db.productVariant.findMany({ where: { productId: p.id } })).map((v) => [v.size, v.stock]));
    expect(stock).toEqual({ M: 8, L: 2, XL: 1 });
    const ts = await db.product.findFirstOrThrow({ where: { articleCode: "TS20" }, include: { variants: true, supplier: true } });
    expect(ts.supplier?.name).toBe("Brand Uno");
    expect(ts.salePrice.toFixed(2)).toBe("24.90");
    expect(ts.variants.find((v) => v.size === "S")).toMatchObject({ stock: 4, barcode: "8001234567890" });

    const document = await db.purchaseDocument.findUniqueOrThrow({ where: { id: res.documentId }, include: { lines: true } });
    expect(document.lines.reduce((a, l) => a + l.quantity, 0)).toBe(10);
    expect(await db.stockMovement.count({ where: { purchaseDocumentId: res.documentId, type: "LOAD" } })).toBe(4);
  });

  it("tutto o niente: errori su una riga non lasciano carichi a metà", async () => {
    const other = await makeProduct(db, userId, { description: "Altro" });
    const foreign = (await db.productVariant.findFirstOrThrow({ where: { productId: other.id } })).barcode;
    const bad = importInputSchema.parse({
      document: doc,
      products: [
        { description: "Ok", salePrice: "10", variants: [{ color: "Unico", size: "TU", quantity: 1 }] },
        { description: "Barcode altrui", salePrice: "10", variants: [{ color: "Unico", size: "TU", quantity: 1, barcode: foreign }] },
      ],
    });
    await expect(importProducts(db, userId, bad)).rejects.toThrow(/appartiene già all'articolo/);
    expect(await db.purchaseDocument.count()).toBe(0);
    expect(await db.product.count()).toBe(1);

    const noPrice = importInputSchema.parse({ document: doc, products: [{ description: "Senza prezzo", variants: [{ color: "Unico", size: "TU", quantity: 1 }] }] });
    await expect(importProducts(db, userId, noPrice)).rejects.toBeInstanceOf(DomainError);

    // Stesso documento due volte: bloccato.
    const ok = importInputSchema.parse({ document: doc, products: [{ description: "Uno", salePrice: "5", variants: [{ color: "Unico", size: "TU", quantity: 1 }] }] });
    await importProducts(db, userId, ok);
    const again = importInputSchema.parse({ ...ok, document: { ...doc, newSupplierName: undefined, supplierId: (await db.supplier.findFirstOrThrow()).id } });
    await expect(importProducts(db, userId, again)).rejects.toThrow(/già stato caricato/);
  });
});
