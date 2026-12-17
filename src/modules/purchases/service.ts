import { z } from "zod";
import type { PurchaseDocType } from "@/generated/prisma/client";
import { DomainError } from "@/lib/action-result";
import { audit } from "@/lib/audit";
import type { Db } from "@/lib/db/client";
import { isUniqueViolation } from "@/lib/db/errors";
import { civilToDb } from "@/lib/timezone/civil-date";
import { optionalCivilDate, optionalText, optionalUuid, requiredText } from "@/lib/validation/common";
import { createSupplier } from "@/modules/suppliers/service";

export const DOC_TYPE_LABELS: Record<PurchaseDocType, string> = { DDT: "Bolla (DDT)", INVOICE: "Fattura" };

export const documentInputSchema = z
  .object({
    type: z.enum(["DDT", "INVOICE"], { error: "Scegli il tipo di documento" }),
    number: requiredText("Numero documento", 40),
    date: optionalCivilDate("Data documento"),
    name: requiredText("Nome documento", 160),
    supplierId: optionalUuid,
    newSupplierName: optionalText(120),
    newSupplierType: optionalText(60),
    notes: optionalText(2000),
  })
  .superRefine((v, ctx) => {
    if (!v.date) ctx.addIssue({ code: "custom", path: ["date"], message: "Data documento obbligatoria" });
    if (!v.supplierId && !v.newSupplierName) ctx.addIssue({ code: "custom", path: ["supplierId"], message: "Scegli il fornitore o inseriscine uno nuovo" });
  });
export type DocumentInput = z.infer<typeof documentInputSchema>;

export async function createDocument(db: Db, userId: string, input: DocumentInput) {
  try {
    return await db.$transaction(async (tx) => {
      let supplierId = input.supplierId;
      if (!supplierId) {
        const s = await createSupplier(tx, userId, { name: input.newSupplierName!, type: input.newSupplierType, vatNumber: null, phone: null, email: null, notes: null });
        supplierId = s.id;
      }
      const doc = await tx.purchaseDocument.create({
        data: { type: input.type, number: input.number, date: civilToDb(input.date!), name: input.name, supplierId, notes: input.notes },
      });
      await audit(tx, { userId, action: "purchase.create", entityType: "PurchaseDocument", entityId: doc.id, summary: `${input.type} ${input.number}` });
      return doc;
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new DomainError("Questo documento è già stato caricato per lo stesso fornitore.", { number: ["Numero già presente"] });
    throw err;
  }
}

export async function updateDocument(db: Db, userId: string, id: string, input: DocumentInput) {
  try {
    await db.purchaseDocument.update({
      where: { id },
      data: { type: input.type, number: input.number, date: civilToDb(input.date!), name: input.name, supplierId: input.supplierId ?? undefined, notes: input.notes },
    });
    await audit(db, { userId, action: "purchase.update", entityType: "PurchaseDocument", entityId: id });
  } catch (err) {
    if (isUniqueViolation(err)) throw new DomainError("Questo documento è già stato caricato per lo stesso fornitore.", { number: ["Numero già presente"] });
    throw err;
  }
}

/** Aggiunge pezzi al documento: aumenta la giacenza e registra il movimento di carico. */
export async function addDocumentLine(db: Db, userId: string, documentId: string, variantId: string, quantity: number, unitCost: string | null) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100_000) throw new DomainError("Quantità non valida.");
  await db.$transaction(async (tx) => {
    const variant = await tx.productVariant.findUnique({ where: { id: variantId }, include: { product: { select: { costPrice: true } } } });
    if (!variant) throw new DomainError("Articolo non trovato.");
    const cost = unitCost ?? variant.product.costPrice.toFixed(2);
    await tx.purchaseLine.create({ data: { documentId, variantId, quantity, unitCost: cost } });
    await tx.productVariant.update({ where: { id: variantId }, data: { stock: { increment: quantity } } });
    await tx.stockMovement.create({ data: { variantId, type: "LOAD", quantity, purchaseDocumentId: documentId } });
    await audit(tx, { userId, action: "purchase.line.add", entityType: "PurchaseDocument", entityId: documentId, summary: `+${quantity}` });
  });
}

/** Corregge la quantità di una riga del documento: la giacenza segue la differenza. */
export async function updateDocumentLineQuantity(db: Db, userId: string, lineId: string, quantity: number) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100_000) throw new DomainError("Quantità non valida (per togliere la riga usa il cestino).");
  await db.$transaction(async (tx) => {
    const line = await tx.purchaseLine.findUnique({ where: { id: lineId } });
    if (!line) throw new DomainError("Riga non trovata.");
    const delta = quantity - line.quantity;
    if (delta === 0) return;
    await tx.purchaseLine.update({ where: { id: lineId }, data: { quantity } });
    await tx.productVariant.update({ where: { id: line.variantId }, data: { stock: { increment: delta } } });
    await tx.stockMovement.create({
      data: { variantId: line.variantId, type: delta > 0 ? "LOAD" : "ADJUST", quantity: delta, purchaseDocumentId: line.documentId, note: "Quantità del carico corretta" },
    });
    await audit(tx, { userId, action: "purchase.line.quantity", entityType: "PurchaseDocument", entityId: line.documentId, summary: `${line.quantity} → ${quantity}` });
  });
}

export async function removeDocumentLine(db: Db, userId: string, lineId: string) {
  await db.$transaction(async (tx) => {
    const line = await tx.purchaseLine.findUnique({ where: { id: lineId } });
    if (!line) throw new DomainError("Riga non trovata.");
    await tx.productVariant.update({ where: { id: line.variantId }, data: { stock: { decrement: line.quantity } } });
    await tx.stockMovement.create({
      data: { variantId: line.variantId, type: "ADJUST", quantity: -line.quantity, purchaseDocumentId: line.documentId, note: "Riga di carico rimossa" },
    });
    await tx.purchaseLine.delete({ where: { id: lineId } });
    await audit(tx, { userId, action: "purchase.line.remove", entityType: "PurchaseDocument", entityId: line.documentId, summary: `-${line.quantity}` });
  });
}

export async function deleteDocument(db: Db, userId: string, id: string) {
  const doc = await db.purchaseDocument.findUnique({ where: { id }, select: { _count: { select: { lines: true } } } });
  if (!doc) throw new DomainError("Documento non trovato.");
  if (doc._count.lines > 0) throw new DomainError("Rimuovi prima le righe del documento (la giacenza verrà scalata).");
  await db.$transaction(async (tx) => {
    await tx.stockMovement.updateMany({ where: { purchaseDocumentId: id }, data: { purchaseDocumentId: null } });
    await tx.purchaseDocument.delete({ where: { id } });
    await audit(tx, { userId, action: "purchase.delete", entityType: "PurchaseDocument", entityId: id });
  });
}

export async function listDocuments(db: Db, q: string | undefined, type: PurchaseDocType | undefined) {
  const docs = await db.purchaseDocument.findMany({
    where: {
      type,
      ...(q
        ? { OR: [{ number: { contains: q, mode: "insensitive" } }, { name: { contains: q, mode: "insensitive" } }, { supplier: { name: { contains: q, mode: "insensitive" } } }] }
        : {}),
    },
    include: { supplier: { select: { name: true, type: true } }, lines: { select: { quantity: true, unitCost: true } } },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 300,
  });
  return docs.map((d) => ({
    ...d,
    pieces: d.lines.reduce((a, l) => a + l.quantity, 0),
    value: d.lines.reduce((a, l) => a + Number(l.unitCost) * l.quantity, 0).toFixed(2),
  }));
}

export async function getDocument(db: Db, id: string) {
  return db.purchaseDocument.findUnique({
    where: { id },
    include: {
      supplier: true,
      lines: {
        include: { variant: { include: { product: { select: { id: true, internalCode: true, articleCode: true, description: true, salePrice: true } } } } },
        orderBy: { id: "asc" },
      },
    },
  });
}
