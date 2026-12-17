import { z } from "zod";
import { DomainError } from "@/lib/action-result";
import { audit } from "@/lib/audit";
import type { Db } from "@/lib/db/client";
import { isUniqueViolation } from "@/lib/db/errors";
import { civilToDb } from "@/lib/timezone/civil-date";
import { optionalMoney, optionalText, optionalUuid, requiredText } from "@/lib/validation/common";
import { variantDraftSchema } from "@/modules/products/schema";
import { insertVariants, nextInternalCode } from "@/modules/products/service";
import { documentInputSchema } from "@/modules/purchases/service";
import { createSupplier } from "@/modules/suppliers/service";

// ───────────────────────────── Abbinamento ─────────────────────────────

export const matchQuerySchema = z
  .array(z.object({ articleCode: z.string().trim().max(80).nullable(), barcodes: z.array(z.string().trim().max(48)).max(200) }))
  .max(500);
export type MatchQuery = z.infer<typeof matchQuerySchema>;

export type ProductMatch = {
  productId: string;
  internalCode: string;
  description: string;
  salePrice: string;
  costPrice: string;
  imageCount: number;
  by: "barcode" | "code";
} | null;

/** Cerca gli articoli già in magazzino: prima per barcode delle taglie, poi per codice articolo del fornitore. */
export async function matchProducts(db: Db, items: MatchQuery): Promise<ProductMatch[]> {
  const barcodes = [...new Set(items.flatMap((i) => i.barcodes).filter(Boolean))];
  const codes = [...new Set(items.map((i) => i.articleCode).filter((c): c is string => !!c))];
  const select = { id: true, internalCode: true, articleCode: true, description: true, salePrice: true, costPrice: true, _count: { select: { images: true } } } as const;
  const [byBarcode, byCode] = await Promise.all([
    barcodes.length ? db.productVariant.findMany({ where: { barcode: { in: barcodes } }, select: { barcode: true, product: { select } } }) : [],
    codes.length
      ? db.product.findMany({ where: { archived: false, OR: codes.map((c) => ({ articleCode: { equals: c, mode: "insensitive" as const } })) }, select, orderBy: { createdAt: "desc" } })
      : [],
  ]);
  const toMatch = (p: (typeof byCode)[number], by: "barcode" | "code"): ProductMatch => ({
    productId: p.id,
    internalCode: p.internalCode,
    description: p.description,
    salePrice: p.salePrice.toFixed(2),
    costPrice: p.costPrice.toFixed(2),
    imageCount: p._count.images,
    by,
  });
  return items.map((i) => {
    const hit = byBarcode.find((v) => i.barcodes.includes(v.barcode));
    if (hit) return toMatch(hit.product, "barcode");
    const code = i.articleCode?.toLowerCase();
    const p = code ? byCode.find((x) => x.articleCode?.toLowerCase() === code) : undefined;
    return p ? toMatch(p, "code") : null;
  });
}

// ───────────────────────────── Carico ─────────────────────────────

export const importProductSchema = z.object({
  existingProductId: optionalUuid,
  articleCode: optionalText(80),
  description: requiredText("Descrizione", 200),
  brand: optionalText(80),
  costPrice: optionalMoney({ label: "Costo" }),
  salePrice: optionalMoney({ label: "Prezzo di vendita" }),
  variants: z.array(variantDraftSchema).min(1, "Indica almeno una taglia").max(300),
});

export const importInputSchema = z.object({
  document: documentInputSchema,
  products: z.array(importProductSchema).min(1, "Nessun articolo da caricare").max(500),
});
export type ImportInput = z.infer<typeof importInputSchema>;

export type ImportResult = { documentId: string; pieces: number; created: number; products: { productId: string; isNew: boolean }[] };

/**
 * Crea il documento di carico, gli articoli nuovi e le taglie mancanti, e aumenta la giacenza:
 * tutto o niente, così una fattura non resta caricata a metà.
 */
export async function importProducts(db: Db, userId: string, input: ImportInput): Promise<ImportResult> {
  const doc = input.document;
  try {
    return await db.$transaction(
      async (tx) => {
        let supplierId = doc.supplierId;
        if (!supplierId) {
          const s = await createSupplier(tx, userId, { name: doc.newSupplierName!, type: doc.newSupplierType, vatNumber: null, phone: null, email: null, notes: null });
          supplierId = s.id;
        }
        const document = await tx.purchaseDocument.create({
          data: { type: doc.type, number: doc.number, date: civilToDb(doc.date!), name: doc.name, supplierId, notes: doc.notes },
        });
        const result: ImportResult = { documentId: document.id, pieces: 0, created: 0, products: [] };

        for (const [index, p] of input.products.entries()) {
          const row = `Riga ${index + 1} (${p.description})`;
          let productId: string;
          let unitCost: string;
          if (p.existingProductId) {
            const existing = await tx.product.findUnique({ where: { id: p.existingProductId }, select: { id: true, costPrice: true } });
            if (!existing) throw new DomainError(`${row}: l'articolo abbinato non esiste più.`);
            productId = existing.id;
            unitCost = p.costPrice ?? existing.costPrice.toFixed(2);
          } else {
            if (!p.salePrice) throw new DomainError(`${row}: manca il prezzo di vendita.`);
            const internalCode = await nextInternalCode(tx);
            const created = await tx.product.create({
              data: {
                internalCode,
                articleCode: p.articleCode,
                description: p.description,
                brand: p.brand,
                costPrice: p.costPrice ?? "0.00",
                salePrice: p.salePrice,
                supplierId,
              },
            });
            productId = created.id;
            unitCost = p.costPrice ?? "0.00";
            result.created++;
            await audit(tx, { userId, action: "product.create", entityType: "Product", entityId: productId, summary: `${internalCode} ${p.description} (da file)` });
          }

          // Taglie con barcode già noto: si carica proprio quella variante.
          const rest = [];
          for (const v of p.variants) {
            const known = v.barcode ? await tx.productVariant.findUnique({ where: { barcode: v.barcode }, select: { id: true, productId: true, product: { select: { internalCode: true } } } }) : null;
            if (!known) {
              rest.push(v);
              continue;
            }
            if (known.productId !== productId) throw new DomainError(`${row}: il barcode ${v.barcode} appartiene già all'articolo ${known.product.internalCode}. Abbina la riga a quell'articolo o togli il barcode.`);
            if (v.quantity > 0) {
              await tx.productVariant.update({ where: { id: known.id }, data: { stock: { increment: v.quantity } } });
              await tx.purchaseLine.create({ data: { documentId: document.id, variantId: known.id, quantity: v.quantity, unitCost } });
              await tx.stockMovement.create({ data: { variantId: known.id, type: "LOAD", quantity: v.quantity, purchaseDocumentId: document.id } });
            }
          }
          await insertVariants(tx, productId, rest, { documentId: document.id, unitCost });
          result.pieces += p.variants.reduce((a, v) => a + v.quantity, 0);
          result.products.push({ productId, isNew: !p.existingProductId });
        }

        await audit(tx, {
          userId,
          action: "purchase.import",
          entityType: "PurchaseDocument",
          entityId: document.id,
          summary: `${doc.number}: ${input.products.length} articoli, ${result.pieces} pz (${result.created} nuovi)`,
        });
        return result;
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
  } catch (err) {
    if (isUniqueViolation(err)) {
      const target = String((err as { meta?: { target?: unknown } }).meta?.target ?? "");
      if (target.includes("barcode")) throw new DomainError("Uno dei barcode è già usato da un altro articolo.");
      throw new DomainError("Questo documento è già stato caricato per lo stesso fornitore (stesso numero).", { number: ["Numero già presente"] });
    }
    throw err;
  }
}
