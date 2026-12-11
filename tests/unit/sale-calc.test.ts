import { describe, expect, it } from "vitest";
import { computeSale } from "@/modules/sales/calc";

describe("computeSale", () => {
  it("vendita semplice senza sconto", () => {
    const r = computeSale([{ quantity: 2, unitPrice: "39.90", unitCost: "15.00" }], [], null);
    expect(r).toMatchObject({ kind: "SALE", itemsTotal: "79.80", discount: "0.00", total: "79.80", profit: "49.80" });
  });

  it("sconto percentuale ripartito sulle righe con somma esatta", () => {
    const r = computeSale(
      [
        { quantity: 1, unitPrice: "10.00", unitCost: "4" },
        { quantity: 1, unitPrice: "10.00", unitCost: "4" },
        { quantity: 1, unitPrice: "10.00", unitCost: "4" },
      ],
      [],
      { type: "amount", value: "10" },
    );
    expect(r.discount).toBe("10.00");
    expect(r.outLines.map((l) => l.discount)).toEqual(["3.33", "3.33", "3.34"]);
    expect(r.total).toBe("20.00");
    expect(r.profit).toBe("8.00");
  });

  it("sconto in euro non supera il totale", () => {
    const r = computeSale([{ quantity: 1, unitPrice: "20", unitCost: "5" }], [], { type: "amount", value: "50" });
    expect(r.discount).toBe("20.00");
    expect(r.total).toBe("0.00");
  });

  it("cambio: calcola la differenza da pagare", () => {
    const r = computeSale([{ quantity: 1, unitPrice: "59.90", unitCost: "25" }], [{ quantity: 1, unitPrice: "49.90", unitCost: "20" }], null);
    expect(r.kind).toBe("EXCHANGE");
    expect(r.total).toBe("10.00");
    // margine nuovo 34.90 − margine restituito 29.90
    expect(r.profit).toBe("5.00");
  });

  it("cambio con capo più economico: differenza negativa da restituire", () => {
    const r = computeSale([{ quantity: 1, unitPrice: "29.90", unitCost: "10" }], [{ quantity: 1, unitPrice: "49.90", unitCost: "20" }], null);
    expect(r.total).toBe("-20.00");
  });

  it("reso", () => {
    const r = computeSale([], [{ quantity: 1, unitPrice: "35.00", unitCost: "12" }], { type: "percent", value: "10" });
    expect(r).toMatchObject({ kind: "RETURN", discount: "0.00", total: "-35.00", profit: "-23.00" });
  });
});
