import { Decimal } from "decimal.js";
import { z } from "zod";
import type { PaymentMethod, Prisma } from "@/generated/prisma/client";
import { DomainError } from "@/lib/action-result";
import { audit } from "@/lib/audit";
import type { Db } from "@/lib/db/client";
import { civilToDb, type CivilDate } from "@/lib/timezone/civil-date";
import { computeSale, type SaleTotals } from "./calc";

const priceString = z
  .string()
  .trim()
  .regex(/^\d{1,8}(\.\d{1,2})?$/, "Prezzo non valido");

export const saleRequestSchema = z.object({
  out: z.array(z.object({ variantId: z.uuid(), quantity: z.number().int().min(1).max(999) })).max(200),
  in: z
    .array(
      z.object({
        variantId: z.uuid(),
        quantity: z.number().int().min(1).max(999),
        /** Riga di vendita originale (se il capo è stato venduto con il gestionale). */
        originalSaleLineId: z.uuid().nullable().optional(),
        /** Prezzo di rientro, usato solo se non c'è la vendita originale. */
        unitPrice: priceString.nullable().optional(),
      }),
    )
    .max(200),
  discount: z
    .object({ type: z.enum(["percent", "amount"]), value: priceString })
    .nullable()
    .optional(),
  paymentMethod: z.enum(["CASH", "CARD", "MIXED", "OTHER"]).nullable().optional(),
  customerName: z.string().trim().max(120).nullable().optional(),
  /** Cliente registrato (scheda Clienti). */
  customerId: z.uuid().nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});
export type SaleRequest = z.infer<typeof saleRequestSchema>;

export type CreatedSale = { id: string; number: number; totals: SaleTotals; warnings: string[] };

/**
 * Registra vendita, cambio o reso in un'unica transazione:
 * prezzi e costi letti dal database (non dal browser), giacenze aggiornate, movimenti registrati.
 */
export async function createSale(db: Db, userId: string, req: SaleRequest, saleDate: CivilDate): Promise<CreatedSale> {
  if (req.out.length === 0 && req.in.length === 0) throw new DomainError("Il carrello è vuoto.");
  return db.$transaction(async (tx) => {
    const ids = [...new Set([...req.out, ...req.in].map((l) => l.variantId))];
    // Lock delle varianti coinvolte: niente giacenze incoerenti con due casse aperte.
    await tx.$queryRaw`SELECT "id" FROM "ProductVariant" WHERE "id" = ANY(${ids}::uuid[]) ORDER BY "id" FOR UPDATE`;
    const variants = await tx.productVariant.findMany({
      where: { id: { in: ids } },
      include: { product: { select: { salePrice: true, costPrice: true, internalCode: true, description: true } } },
    });
    const byId = new Map(variants.map((v) => [v.id, v]));
    for (const id of ids) if (!byId.has(id)) throw new DomainError("Un articolo nel carrello non esiste più. Ricarica la pagina.");

    const warnings: string[] = [];
    const outCalc = req.out.map((l) => {
      const v = byId.get(l.variantId)!;
      if (v.stock - l.quantity < 0) warnings.push(`${v.product.internalCode} ${v.color} ${v.size}: giacenza negativa (${v.stock - l.quantity}). Controlla il carico.`);
      return { ...l, unitPrice: v.product.salePrice.toFixed(2), unitCost: v.product.costPrice.toFixed(2) };
    });

    const inCalc = [];
    for (const l of req.in) {
      const v = byId.get(l.variantId)!;
      if (l.originalSaleLineId) {
        const orig = await tx.saleLine.findUnique({
          where: { id: l.originalSaleLineId },
          include: { sale: { select: { voidedAt: true } }, returns: { where: { sale: { voidedAt: null } }, select: { quantity: true } } },
        });
        if (!orig || orig.direction !== "OUT" || orig.variantId !== l.variantId || orig.sale.voidedAt) {
          throw new DomainError("La vendita originale del capo reso non è valida.");
        }
        const already = orig.returns.reduce((a, r) => a + r.quantity, 0);
        if (already + l.quantity > orig.quantity) {
          throw new DomainError(`${v.product.internalCode} ${v.color} ${v.size}: della vendita originale restano ${orig.quantity - already} pezzi da rendere.`);
        }
        inCalc.push({
          ...l,
          unitPrice: new Decimal(orig.lineTotal.toString()).div(orig.quantity).toDecimalPlaces(2).toFixed(2),
          unitCost: orig.unitCost.toFixed(2),
        });
      } else {
        inCalc.push({ ...l, originalSaleLineId: null, unitPrice: l.unitPrice ?? v.product.salePrice.toFixed(2), unitCost: v.product.costPrice.toFixed(2) });
      }
    }

    let customerName = req.customerName || null;
    if (req.customerId) {
      const c = await tx.customer.findUnique({ where: { id: req.customerId }, select: { firstName: true, lastName: true } });
      if (!c) throw new DomainError("Il cliente scelto non esiste più. Selezionalo di nuovo.");
      customerName = `${c.firstName} ${c.lastName}`.trim();
    }

    const totals = computeSale(outCalc, inCalc, req.discount ?? null);
    const needsPayment = !new Decimal(totals.total).isZero();
    const sale = await tx.sale.create({
      data: {
        kind: totals.kind,
        saleDate: civilToDb(saleDate),
        itemsTotal: totals.itemsTotal,
        returnedTotal: totals.returnedTotal,
        discount: totals.discount,
        total: totals.total,
        paymentMethod: needsPayment ? ((req.paymentMethod ?? "CASH") as PaymentMethod) : null,
        customerName,
        customerId: req.customerId ?? null,
        notes: req.notes || null,
        userId,
      },
    });

    const lines: Prisma.SaleLineCreateManyInput[] = [
      ...outCalc.map((l, i) => ({
        saleId: sale.id,
        variantId: l.variantId,
        direction: "OUT" as const,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        discount: totals.outLines[i].discount,
        lineTotal: totals.outLines[i].lineTotal,
        unitCost: l.unitCost,
      })),
      ...inCalc.map((l, i) => ({
        saleId: sale.id,
        variantId: l.variantId,
        direction: "IN" as const,
        quantity: l.quantity,
        unitPrice: l.unitPrice,
        discount: "0",
        lineTotal: totals.inLines[i].lineTotal,
        unitCost: l.unitCost,
        originalSaleLineId: l.originalSaleLineId ?? null,
      })),
    ];
    await tx.saleLine.createMany({ data: lines });

    for (const l of outCalc) {
      await tx.productVariant.update({ where: { id: l.variantId }, data: { stock: { decrement: l.quantity } } });
      await tx.stockMovement.create({ data: { variantId: l.variantId, type: "SALE", quantity: -l.quantity, saleId: sale.id } });
    }
    for (const l of inCalc) {
      await tx.productVariant.update({ where: { id: l.variantId }, data: { stock: { increment: l.quantity } } });
      await tx.stockMovement.create({ data: { variantId: l.variantId, type: "RETURN", quantity: l.quantity, saleId: sale.id } });
    }
    await audit(tx, { userId, action: `sale.${totals.kind.toLowerCase()}`, entityType: "Sale", entityId: sale.id, summary: `n. ${sale.number} · ${totals.total} €` });
    return { id: sale.id, number: sale.number, totals, warnings };
  });
}

/** Annulla un'operazione registrata per errore: ripristina le giacenze, l'operazione resta nello storico. */
export async function voidSale(db: Db, userId: string, saleId: string, reason: string): Promise<void> {
  if (!reason.trim()) throw new DomainError("Indica il motivo dell'annullamento.");
  await db.$transaction(async (tx) => {
    const sale = await tx.sale.findUnique({ where: { id: saleId }, include: { lines: { include: { returns: { where: { sale: { voidedAt: null } }, select: { id: true } } } } } });
    if (!sale) throw new DomainError("Operazione non trovata.");
    if (sale.voidedAt) throw new DomainError("Operazione già annullata.");
    if (sale.lines.some((l) => l.returns.length > 0)) {
      throw new DomainError("Alcuni capi di questa vendita sono già stati cambiati o resi: annulla prima quelle operazioni.");
    }
    const ids = [...new Set(sale.lines.map((l) => l.variantId))];
    await tx.$queryRaw`SELECT "id" FROM "ProductVariant" WHERE "id" = ANY(${ids}::uuid[]) ORDER BY "id" FOR UPDATE`;
    for (const l of sale.lines) {
      const delta = l.direction === "OUT" ? l.quantity : -l.quantity;
      await tx.productVariant.update({ where: { id: l.variantId }, data: { stock: { increment: delta } } });
      await tx.stockMovement.create({ data: { variantId: l.variantId, type: "VOID", quantity: delta, saleId: sale.id, note: `Annullo n. ${sale.number}` } });
    }
    await tx.sale.update({ where: { id: saleId }, data: { voidedAt: new Date(), voidReason: reason.trim().slice(0, 500) } });
    await audit(tx, { userId, action: "sale.void", entityType: "Sale", entityId: saleId, summary: reason.slice(0, 200) });
  });
}

export async function getSale(db: Db, id: string) {
  return db.sale.findUnique({
    where: { id },
    include: {
      user: { select: { name: true } },
      lines: {
        include: {
          variant: { include: { product: { select: { id: true, internalCode: true, articleCode: true, description: true } } } },
          originalSaleLine: { select: { sale: { select: { id: true, number: true, saleDate: true } } } },
        },
        orderBy: [{ direction: "desc" }],
      },
    },
  });
}

export const PAYMENT_LABELS: Record<PaymentMethod, string> = { CASH: "Contanti", CARD: "Carta / POS", MIXED: "Misto", OTHER: "Altro" };
export const KIND_LABELS = { SALE: "Vendita", EXCHANGE: "Cambio", RETURN: "Reso" } as const;
