import { Decimal } from "decimal.js";
import { round2 } from "@/lib/calculations/amounts";

export type CalcOutLine = { quantity: number; unitPrice: Decimal.Value; unitCost: Decimal.Value };
export type CalcInLine = { quantity: number; unitPrice: Decimal.Value; unitCost: Decimal.Value };
export type DiscountInput = { type: "percent" | "amount"; value: Decimal.Value } | null;

export type SaleTotals = {
  kind: "SALE" | "EXCHANGE" | "RETURN";
  itemsTotal: string;
  discount: string;
  returnedTotal: string;
  /** Incasso netto (negativo = rimborso al cliente). */
  total: string;
  /** Guadagno: margine dei capi usciti meno il margine dei capi rientrati. */
  profit: string;
  /** Sconto e totale per ciascuna riga in uscita, nello stesso ordine. */
  outLines: { discount: string; lineTotal: string }[];
  inLines: { lineTotal: string }[];
};

/**
 * Calcola i totali di un'operazione di cassa.
 * Lo sconto vale solo sui capi in uscita ed è ripartito sulle righe in proporzione al valore
 * (l'ultima riga assorbe gli arrotondamenti, così la somma delle quote è esatta).
 */
export function computeSale(out: CalcOutLine[], inLines: CalcInLine[], discount: DiscountInput): SaleTotals {
  if (out.length === 0 && inLines.length === 0) throw new Error("Operazione vuota");
  const gross = out.map((l) => round2(new Decimal(l.unitPrice).times(l.quantity)));
  const itemsTotal = gross.reduce((a, b) => a.plus(b), new Decimal(0));

  let disc = new Decimal(0);
  if (discount && out.length > 0) {
    const v = new Decimal(discount.value);
    disc = discount.type === "percent" ? round2(itemsTotal.times(Decimal.min(v, 100)).div(100)) : round2(Decimal.min(v, itemsTotal));
    if (disc.isNegative()) disc = new Decimal(0);
  }

  const outLines: { discount: string; lineTotal: string }[] = [];
  let allocated = new Decimal(0);
  gross.forEach((g, i) => {
    const share = i === gross.length - 1 ? disc.minus(allocated) : itemsTotal.isZero() ? new Decimal(0) : round2(disc.times(g).div(itemsTotal));
    allocated = allocated.plus(share);
    outLines.push({ discount: share.toFixed(2), lineTotal: g.minus(share).toFixed(2) });
  });

  const inTotals = inLines.map((l) => round2(new Decimal(l.unitPrice).times(l.quantity)));
  const returnedTotal = inTotals.reduce((a, b) => a.plus(b), new Decimal(0));

  let profit = new Decimal(0);
  out.forEach((l, i) => {
    profit = profit.plus(new Decimal(outLines[i].lineTotal).minus(new Decimal(l.unitCost).times(l.quantity)));
  });
  inLines.forEach((l, i) => {
    profit = profit.minus(inTotals[i].minus(new Decimal(l.unitCost).times(l.quantity)));
  });

  const kind = out.length > 0 && inLines.length > 0 ? "EXCHANGE" : out.length > 0 ? "SALE" : "RETURN";
  return {
    kind,
    itemsTotal: itemsTotal.toFixed(2),
    discount: disc.toFixed(2),
    returnedTotal: returnedTotal.toFixed(2),
    total: itemsTotal.minus(disc).minus(returnedTotal).toFixed(2),
    profit: round2(profit).toFixed(2),
    outLines,
    inLines: inTotals.map((t) => ({ lineTotal: t.toFixed(2) })),
  };
}
