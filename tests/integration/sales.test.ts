import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { CivilDate } from "@/lib/timezone/civil-date";
import { resolveCode, variantPurchaseHistory } from "@/modules/products/service";
import { salesTotals } from "@/modules/reports/service";
import { createSale, voidSale } from "@/modules/sales/service";
import { createTestDb, createTestUser, resetDb } from "./helpers/db";
import { makeProduct } from "./helpers/factories";

const db = createTestDb();
let userId: string;
const day = "2026-12-01" as CivilDate;

beforeEach(async () => {
  await resetDb(db);
  userId = (await createTestUser(db)).id;
});
afterAll(() => db.$disconnect());

async function variants(productId: string) {
  return db.productVariant.findMany({ where: { productId }, orderBy: { size: "asc" } });
}

describe("cassa", () => {
  it("crea articolo con barcode interni EAN-13 e giacenza iniziale", async () => {
    const p = await makeProduct(db, userId);
    const vs = await variants(p.id);
    expect(vs).toHaveLength(2);
    expect(vs.every((v) => /^20\d{11}$/.test(v.barcode))).toBe(true);
    expect(vs.map((v) => v.stock).sort()).toEqual([2, 5]);
    const product = await db.product.findUniqueOrThrow({ where: { id: p.id } });
    expect(product.internalCode).toBe("000001");
    const res = await resolveCode(db, "000001");
    expect(res.type).toBe("product");
  });

  it("vendita con sconto scala la giacenza e calcola il guadagno", async () => {
    const p = await makeProduct(db, userId);
    const [l, m] = await variants(p.id);
    const sale = await createSale(db, userId, { out: [{ variantId: m.id, quantity: 2 }], in: [], discount: { type: "percent", value: "10" } }, day);
    expect(sale.totals).toMatchObject({ kind: "SALE", itemsTotal: "100.00", discount: "10.00", total: "90.00", profit: "50.00" });
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: m.id } })).stock).toBe(3);
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: l.id } })).stock).toBe(2);
  });

  it("cambio: il capo vecchio rientra al prezzo pagato e si paga la differenza", async () => {
    const felpa = await makeProduct(db, userId);
    const giacca = await makeProduct(db, userId, { description: "Giacca", salePrice: "80", costPrice: "35" });
    const [, fm] = await variants(felpa.id);
    const [gl] = await variants(giacca.id);
    await createSale(db, userId, { out: [{ variantId: fm.id, quantity: 1 }], in: [], discount: { type: "amount", value: "5" } }, day);
    const history = await variantPurchaseHistory(db, fm.id);
    expect(history[0]).toMatchObject({ paidUnitPrice: "45.00", quantity: 1, returned: 0 });

    const exchange = await createSale(
      db,
      userId,
      { out: [{ variantId: gl.id, quantity: 1 }], in: [{ variantId: fm.id, quantity: 1, originalSaleLineId: history[0].saleLineId }] },
      "2026-12-05" as CivilDate,
    );
    expect(exchange.totals).toMatchObject({ kind: "EXCHANGE", total: "35.00" });
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: fm.id } })).stock).toBe(5);

    // Non si può rendere due volte lo stesso pezzo.
    await expect(
      createSale(db, userId, { out: [], in: [{ variantId: fm.id, quantity: 1, originalSaleLineId: history[0].saleLineId }] }, day),
    ).rejects.toThrow(/restano 0/);

    const totals = await salesTotals(db, { period: { preset: "all", from: null, to: null } });
    // incassi: 45 + 35; guadagno: (45-20) + (80-35) - (45-20) = 45
    expect(totals).toMatchObject({ income: "80.00", profit: "45.00", sales: 1, exchanges: 1 });
  });

  it("annullo ripristina le giacenze ed esclude dai totali", async () => {
    const p = await makeProduct(db, userId);
    const [, m] = await variants(p.id);
    const sale = await createSale(db, userId, { out: [{ variantId: m.id, quantity: 1 }], in: [] }, day);
    await voidSale(db, userId, sale.id, "errore");
    expect((await db.productVariant.findUniqueOrThrow({ where: { id: m.id } })).stock).toBe(5);
    const totals = await salesTotals(db, { period: { preset: "all", from: null, to: null } });
    expect(totals.income).toBe("0.00");
  });
});
