import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { DomainError } from "@/lib/action-result";
import { gridEditSchema } from "@/modules/products/schema";
import { renameVariant, saveVariantGrid } from "@/modules/products/service";
import { addDocumentLine, createDocument, documentInputSchema, updateDocumentLineQuantity } from "@/modules/purchases/service";
import { createTestDb, createTestUser, resetDb } from "./helpers/db";
import { makeProduct } from "./helpers/factories";

const db = createTestDb();
let userId: string;

beforeEach(async () => {
  await resetDb(db);
  userId = (await createTestUser(db)).id;
});
afterAll(() => db.$disconnect());

const stockMap = async (productId: string) =>
  Object.fromEntries((await db.productVariant.findMany({ where: { productId } })).map((v) => [`${v.color} ${v.size}`, v.stock]));

describe("modifica taglie, colori e quantità", () => {
  it("cambia quantità, rinomina una taglia e crea una variante nuova dalla tabella", async () => {
    const p = await makeProduct(db, userId); // Nero M 5, Nero L 2
    const before = await db.productVariant.findFirstOrThrow({ where: { productId: p.id, size: "L" } });
    const edit = gridEditSchema.parse({
      colors: [{ from: "Nero", to: "Nero" }, { from: null, to: "Blu" }],
      sizes: [{ from: "M", to: "M" }, { from: "L", to: "xl" }],
      cells: [
        { color: "Nero", size: "M", stock: 3 },
        { color: "Nero", size: "XL", stock: 2 },
        { color: "Blu", size: "M", stock: 4 },
      ],
    });
    const res = await saveVariantGrid(db, userId, p.id, edit);
    expect(res).toEqual({ changed: 2, created: 1 });
    expect(await stockMap(p.id)).toEqual({ "Nero M": 3, "Nero XL": 2, "Blu M": 4 });
    // La variante rinominata mantiene id e barcode.
    const after = await db.productVariant.findUniqueOrThrow({ where: { id: before.id } });
    expect(after.size).toBe("XL");
    expect(after.barcode).toBe(before.barcode);
    const adjust = await db.stockMovement.findMany({ where: { variant: { productId: p.id }, type: "ADJUST", note: { not: "Giacenza iniziale" } } });
    expect(adjust.map((m) => m.quantity)).toEqual([-2]);
  });

  it("scambia due taglie senza errori", async () => {
    const p = await makeProduct(db, userId);
    await saveVariantGrid(db, userId, p.id, gridEditSchema.parse({ colors: [{ from: "Nero", to: "Nero" }], sizes: [{ from: "M", to: "L" }, { from: "L", to: "M" }], cells: [] }));
    expect(await stockMap(p.id)).toEqual({ "Nero L": 5, "Nero M": 2 });
  });

  it("rifiuta due taglie con lo stesso nome", async () => {
    const p = await makeProduct(db, userId);
    await expect(
      saveVariantGrid(db, userId, p.id, gridEditSchema.parse({ colors: [{ from: "Nero", to: "Nero" }], sizes: [{ from: "M", to: "L" }, { from: "L", to: "L" }], cells: [] })),
    ).rejects.toBeInstanceOf(DomainError);
  });

  it("rinomina una singola variante e blocca i doppioni", async () => {
    const p = await makeProduct(db, userId);
    const m = await db.productVariant.findFirstOrThrow({ where: { productId: p.id, size: "M" } });
    await renameVariant(db, userId, m.id, "Grigio", "M");
    expect(await stockMap(p.id)).toEqual({ "Grigio M": 5, "Nero L": 2 });
    await expect(renameVariant(db, userId, m.id, "nero", "L")).rejects.toThrow("Esiste già");
  });

  it("corregge la quantità di una riga di carico e aggiorna la giacenza", async () => {
    const p = await makeProduct(db, userId);
    const m = await db.productVariant.findFirstOrThrow({ where: { productId: p.id, size: "M" } });
    const doc = await createDocument(db, userId, documentInputSchema.parse({ type: "DDT", number: "1", date: "2026-12-01", name: "Bolla", newSupplierName: "Fornitore" }));
    await addDocumentLine(db, userId, doc.id, m.id, 10, null);
    const line = await db.purchaseLine.findFirstOrThrow({ where: { documentId: doc.id } });
    await updateDocumentLineQuantity(db, userId, line.id, 4);
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: m.id } })).stock).toBe(9);
    expect((await db.purchaseLine.findUniqueOrThrow({ where: { id: line.id } })).quantity).toBe(4);
  });
});
