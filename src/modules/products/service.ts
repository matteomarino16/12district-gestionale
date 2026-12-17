import { Decimal } from "decimal.js";
import type { Prisma } from "@/generated/prisma/client";
import { DomainError } from "@/lib/action-result";
import { audit } from "@/lib/audit";
import { internalEan13, normalizeCode } from "@/lib/barcode/ean";
import type { Db, DbTx } from "@/lib/db/client";
import { nextCounter } from "@/lib/db/counter";
import { isUniqueViolation } from "@/lib/db/errors";
import { paged, type ListParams } from "@/lib/list-params";
import type { GridEdit, ProductInput, VariantDraft } from "./schema";
import { compareSizes, sortSizes } from "./sizes";

// ───────────────────────────── Codici ─────────────────────────────

export async function nextInternalBarcode(db: DbTx): Promise<string> {
  // Salta eventuali codici già presenti (es. inseriti a mano).
  for (;;) {
    const code = internalEan13(await nextCounter(db, "barcode"));
    const exists = await db.productVariant.findUnique({ where: { barcode: code }, select: { id: true } });
    if (!exists) return code;
  }
}

export async function nextInternalCode(db: DbTx): Promise<string> {
  for (;;) {
    const code = String(await nextCounter(db, "internalCode")).padStart(6, "0");
    const exists = await db.product.findUnique({ where: { internalCode: code }, select: { id: true } });
    if (!exists) return code;
  }
}

function productData(input: ProductInput) {
  return {
    articleCode: input.articleCode,
    description: input.description,
    brand: input.brand,
    sector: input.sector,
    season: input.season?.toUpperCase() ?? null,
    costPrice: input.costPrice ?? "0.00",
    salePrice: input.salePrice,
    online: input.online,
    shopifySync: input.shopifySync,
    shopifyTitle: input.shopifyTitle,
    shopifyDescription: input.shopifyDescription,
    supplierId: input.supplierId,
    notes: input.notes,
  };
}

function uniqueError(err: unknown): never {
  if (isUniqueViolation(err)) {
    const target = String((err as { meta?: { target?: unknown } }).meta?.target ?? "");
    if (target.includes("barcode")) throw new DomainError("Uno dei barcode è già usato da un altro articolo.");
    if (target.includes("internalCode")) throw new DomainError("Codice interno già usato.", { internalCode: ["Codice già usato da un altro articolo"] });
    throw new DomainError("Esiste già una variante con lo stesso colore e taglia.");
  }
  throw err;
}

/** Crea le varianti mancanti; per quelle con quantità registra il carico (documento o giacenza iniziale). */
export async function insertVariants(
  tx: DbTx,
  productId: string,
  drafts: VariantDraft[],
  opts: { documentId?: string | null; unitCost: string },
): Promise<number> {
  let created = 0;
  const seen = new Set<string>();
  for (const d of drafts) {
    const key = `${d.color.toLowerCase()}|${d.size}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const existing = await tx.productVariant.findFirst({
      where: { productId, color: { equals: d.color, mode: "insensitive" }, size: d.size },
    });
    const variant =
      existing ??
      (await tx.productVariant.create({
        data: { productId, color: d.color, size: d.size, barcode: d.barcode ?? (await nextInternalBarcode(tx)) },
      }));
    if (!existing) created++;
    if (d.quantity > 0) {
      await tx.productVariant.update({ where: { id: variant.id }, data: { stock: { increment: d.quantity } } });
      if (opts.documentId) {
        await tx.purchaseLine.create({
          data: { documentId: opts.documentId, variantId: variant.id, quantity: d.quantity, unitCost: opts.unitCost },
        });
      }
      await tx.stockMovement.create({
        data: {
          variantId: variant.id,
          type: opts.documentId ? "LOAD" : "ADJUST",
          quantity: d.quantity,
          purchaseDocumentId: opts.documentId ?? null,
          note: opts.documentId ? null : "Giacenza iniziale",
        },
      });
    }
  }
  return created;
}

export async function createProduct(
  db: Db,
  userId: string,
  input: ProductInput,
  variants: VariantDraft[],
  documentId: string | null,
): Promise<{ id: string }> {
  if (variants.length === 0) throw new DomainError("Indica almeno un colore e una taglia.");
  try {
    return await db.$transaction(async (tx) => {
      const internalCode = input.internalCode ?? (await nextInternalCode(tx));
      const product = await tx.product.create({ data: { ...productData(input), internalCode } });
      await insertVariants(tx, product.id, variants, { documentId, unitCost: input.costPrice ?? "0.00" });
      await audit(tx, { userId, action: "product.create", entityType: "Product", entityId: product.id, summary: `${internalCode} ${input.description}` });
      return { id: product.id };
    });
  } catch (err) {
    uniqueError(err);
  }
}

export async function updateProduct(db: Db, userId: string, id: string, input: ProductInput): Promise<void> {
  try {
    await db.$transaction(async (tx) => {
      const data = productData(input);
      await tx.product.update({ where: { id }, data: input.internalCode ? { ...data, internalCode: input.internalCode } : data });
      await audit(tx, { userId, action: "product.update", entityType: "Product", entityId: id });
    });
  } catch (err) {
    uniqueError(err);
  }
}

export async function addVariants(db: Db, userId: string, productId: string, variants: VariantDraft[], documentId: string | null): Promise<number> {
  if (variants.length === 0) throw new DomainError("Nessuna variante da aggiungere.");
  try {
    return await db.$transaction(async (tx) => {
      const product = await tx.product.findUnique({ where: { id: productId }, select: { costPrice: true } });
      if (!product) throw new DomainError("Articolo non trovato.");
      const n = await insertVariants(tx, productId, variants, { documentId, unitCost: product.costPrice.toFixed(2) });
      await audit(tx, { userId, action: "product.variants.add", entityType: "Product", entityId: productId, summary: `${variants.length} righe` });
      return n;
    });
  } catch (err) {
    uniqueError(err);
  }
}

export async function updateVariantBarcode(db: Db, userId: string, variantId: string, barcode: string): Promise<void> {
  const code = normalizeCode(barcode);
  if (!code || !/^[\x20-\x7e]{1,48}$/.test(code)) throw new DomainError("Barcode non valido.");
  try {
    await db.productVariant.update({ where: { id: variantId }, data: { barcode: code } });
    await audit(db, { userId, action: "variant.barcode", entityType: "ProductVariant", entityId: variantId, summary: code });
  } catch (err) {
    uniqueError(err);
  }
}

/** Rettifica inventariale: imposta la giacenza contata e registra la differenza. */
export async function setVariantStock(db: Db, userId: string, variantId: string, counted: number, note: string | null): Promise<void> {
  if (!Number.isInteger(counted) || counted < 0 || counted > 100_000) throw new DomainError("Quantità non valida.");
  await db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ stock: number }[]>`SELECT "stock" FROM "ProductVariant" WHERE "id" = ${variantId}::uuid FOR UPDATE`;
    if (rows.length === 0) throw new DomainError("Variante non trovata.");
    const delta = counted - rows[0].stock;
    if (delta === 0) return;
    await tx.productVariant.update({ where: { id: variantId }, data: { stock: counted } });
    await tx.stockMovement.create({ data: { variantId, type: "ADJUST", quantity: delta, note: note ?? "Rettifica inventario" } });
    await audit(tx, { userId, action: "variant.stock", entityType: "ProductVariant", entityId: variantId, summary: `${delta > 0 ? "+" : ""}${delta}` });
  });
}

const variantKey = (color: string, size: string) => `${color.toLocaleLowerCase("it")}|${size.toUpperCase()}`;

/** Rinomina colore e/o taglia di una singola variante. */
export async function renameVariant(db: Db, userId: string, variantId: string, color: string, size: string): Promise<void> {
  try {
    await db.$transaction(async (tx) => {
      const v = await tx.productVariant.findUnique({ where: { id: variantId }, select: { productId: true, color: true, size: true } });
      if (!v) throw new DomainError("Variante non trovata.");
      if (v.color === color && v.size === size) return;
      const clash = await tx.productVariant.findFirst({
        where: { productId: v.productId, id: { not: variantId }, color: { equals: color, mode: "insensitive" }, size },
        select: { id: true },
      });
      if (clash) throw new DomainError(`Esiste già la variante ${color} ${size}.`);
      await tx.productVariant.update({ where: { id: variantId }, data: { color, size } });
      await audit(tx, { userId, action: "variant.rename", entityType: "ProductVariant", entityId: variantId, summary: `${v.color} ${v.size} → ${color} ${size}` });
    });
  } catch (err) {
    uniqueError(err);
  }
}

/**
 * Salva la tabella incrociata modificata: rinomina colori e taglie, imposta le quantità
 * (registrando una rettifica per ogni differenza) e crea le varianti nuove.
 */
export async function saveVariantGrid(db: Db, userId: string, productId: string, edit: GridEdit): Promise<{ changed: number; created: number }> {
  const colorMap = new Map(edit.colors.filter((c) => c.from !== null).map((c) => [c.from!, c.to]));
  const sizeMap = new Map(edit.sizes.filter((c) => c.from !== null).map((c) => [c.from!, c.to]));
  for (const list of [edit.colors.map((c) => c.to.toLocaleLowerCase("it")), edit.sizes.map((c) => c.to)]) {
    const dup = list.find((x, i) => list.indexOf(x) !== i);
    if (dup) throw new DomainError(`"${dup}" compare due volte nella tabella.`);
  }
  try {
    return await db.$transaction(async (tx) => {
      const exists = await tx.product.findUnique({ where: { id: productId }, select: { id: true } });
      if (!exists) throw new DomainError("Articolo non trovato.");
      const variants = await tx.$queryRaw<{ id: string; color: string; size: string; stock: number }[]>`
        SELECT "id", "color", "size", "stock" FROM "ProductVariant" WHERE "productId" = ${productId}::uuid FOR UPDATE`;

      // 1. Rinomina: nomi provvisori e poi definitivi, così anche gli scambi (S↔M) funzionano.
      const renamed = variants
        .map((v) => ({ ...v, newColor: colorMap.get(v.color) ?? v.color, newSize: sizeMap.get(v.size) ?? v.size }))
        .filter((v) => v.newColor !== v.color || v.newSize !== v.size);
      const finalKeys = new Map<string, string>();
      for (const v of variants) {
        const r = renamed.find((x) => x.id === v.id);
        const key = variantKey(r?.newColor ?? v.color, r?.newSize ?? v.size);
        if (finalKeys.has(key)) throw new DomainError(`Dopo la modifica ci sarebbero due varianti ${r?.newColor ?? v.color} ${r?.newSize ?? v.size}.`);
        finalKeys.set(key, v.id);
      }
      for (const v of renamed) await tx.productVariant.update({ where: { id: v.id }, data: { color: `~tmp~${v.id}`, size: "~" } });
      for (const v of renamed) await tx.productVariant.update({ where: { id: v.id }, data: { color: v.newColor, size: v.newSize } });

      // 2. Quantità.
      const byKey = new Map(variants.map((v) => {
        const r = renamed.find((x) => x.id === v.id);
        return [variantKey(r?.newColor ?? v.color, r?.newSize ?? v.size), v] as const;
      }));
      let changed = renamed.length;
      let created = 0;
      const seen = new Set<string>();
      for (const c of edit.cells) {
        const key = variantKey(c.color, c.size);
        if (seen.has(key)) continue;
        seen.add(key);
        const v = byKey.get(key);
        if (v) {
          const delta = c.stock - v.stock;
          if (delta === 0) continue;
          await tx.productVariant.update({ where: { id: v.id }, data: { stock: c.stock } });
          await tx.stockMovement.create({ data: { variantId: v.id, type: "ADJUST", quantity: delta, note: "Modifica quantità" } });
          changed++;
        } else if (c.stock > 0) {
          const nv = await tx.productVariant.create({
            data: { productId, color: c.color, size: c.size, stock: c.stock, barcode: await nextInternalBarcode(tx) },
          });
          await tx.stockMovement.create({ data: { variantId: nv.id, type: "ADJUST", quantity: c.stock, note: "Giacenza iniziale" } });
          created++;
        }
      }
      if (changed + created > 0) {
        await audit(tx, { userId, action: "product.grid", entityType: "Product", entityId: productId, summary: `${changed} modifiche, ${created} nuove varianti` });
      }
      return { changed, created };
    });
  } catch (err) {
    uniqueError(err);
  }
}

export async function deleteVariant(db: Db, userId: string, variantId: string): Promise<void> {
  const used = await db.productVariant.findUnique({
    where: { id: variantId },
    select: { _count: { select: { saleLines: true, purchaseLines: true } } },
  });
  if (!used) throw new DomainError("Variante non trovata.");
  if (used._count.saleLines > 0 || used._count.purchaseLines > 0) {
    throw new DomainError("La variante compare in vendite o carichi: non si può eliminare. Porta la giacenza a 0.");
  }
  await db.$transaction(async (tx) => {
    await tx.stockMovement.deleteMany({ where: { variantId } });
    await tx.productVariant.delete({ where: { id: variantId } });
    await audit(tx, { userId, action: "variant.delete", entityType: "ProductVariant", entityId: variantId });
  });
}

export async function setProductFlag(db: Db, userId: string, ids: string[], flag: "online" | "shopifySync" | "archived", value: boolean): Promise<number> {
  const res = await db.product.updateMany({ where: { id: { in: ids } }, data: { [flag]: value } });
  await audit(db, { userId, action: `product.${flag}`, entityType: "Product", summary: `${res.count} articoli → ${value}` });
  return res.count;
}

// ───────────────────────────── Letture ─────────────────────────────

export const PRODUCT_SORTS = ["internalCode", "description", "salePrice", "createdAt"] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export type ProductFilters = {
  sector?: string;
  season?: string;
  size?: string;
  color?: string;
  sold?: "si" | "no";
  online?: "si" | "no";
  shopify?: "si" | "no";
  supplierId?: string;
  archived?: boolean;
};

export function productWhere(q: string | undefined, f: ProductFilters): Prisma.ProductWhereInput {
  const and: Prisma.ProductWhereInput[] = [{ archived: f.archived ?? false }];
  if (q) {
    const code = normalizeCode(q);
    and.push({
      OR: [
        { internalCode: { contains: q, mode: "insensitive" } },
        { articleCode: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
        { brand: { contains: q, mode: "insensitive" } },
        { variants: { some: { barcode: code } } },
      ],
    });
  }
  if (f.sector) and.push({ sector: { equals: f.sector, mode: "insensitive" } });
  if (f.season) and.push({ season: { equals: f.season, mode: "insensitive" } });
  if (f.size) and.push({ variants: { some: { size: { equals: f.size, mode: "insensitive" } } } });
  if (f.color) and.push({ variants: { some: { color: { contains: f.color, mode: "insensitive" } } } });
  if (f.online) and.push({ online: f.online === "si" });
  if (f.shopify) and.push({ shopifySync: f.shopify === "si" });
  if (f.supplierId) and.push({ supplierId: f.supplierId });
  const soldFilter: Prisma.ProductVariantWhereInput = { saleLines: { some: { direction: "OUT", sale: { voidedAt: null } } } };
  if (f.sold === "si") and.push({ variants: { some: soldFilter } });
  if (f.sold === "no") and.push({ variants: { none: soldFilter } });
  return { AND: and };
}

/** Pezzi venduti netti (usciti − rientrati) per variante, escluse le operazioni annullate. */
export async function soldByVariant(db: DbTx, variantIds: string[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (variantIds.length === 0) return map;
  const groups = await db.saleLine.groupBy({
    by: ["variantId", "direction"],
    where: { variantId: { in: variantIds }, sale: { voidedAt: null } },
    _sum: { quantity: true },
  });
  for (const g of groups) {
    const q = g._sum.quantity ?? 0;
    map.set(g.variantId, (map.get(g.variantId) ?? 0) + (g.direction === "OUT" ? q : -q));
  }
  return map;
}

export async function listProducts(db: Db, params: ListParams<ProductSort>, filters: ProductFilters) {
  const where = productWhere(params.q, filters);
  const [total, rows] = await Promise.all([
    db.product.count({ where }),
    db.product.findMany({
      where,
      orderBy: [{ [params.sort]: params.dir }, { id: "asc" }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
      include: { variants: { select: { id: true, color: true, size: true, stock: true } }, supplier: { select: { name: true } } },
    }),
  ]);
  const sold = await soldByVariant(db, rows.flatMap((r) => r.variants.map((v) => v.id)));
  const items = rows.map((r) => ({
    id: r.id,
    internalCode: r.internalCode,
    articleCode: r.articleCode,
    description: r.description,
    brand: r.brand,
    sector: r.sector,
    season: r.season,
    costPrice: r.costPrice.toFixed(2),
    salePrice: r.salePrice.toFixed(2),
    online: r.online,
    shopifySync: r.shopifySync,
    supplier: r.supplier?.name ?? null,
    colors: [...new Set(r.variants.map((v) => v.color))],
    sizes: sortSizes(r.variants.map((v) => v.size)),
    stock: r.variants.reduce((a, v) => a + v.stock, 0),
    sold: r.variants.reduce((a, v) => a + (sold.get(v.id) ?? 0), 0),
  }));
  return paged(items, total, params.page, params.pageSize);
}

/** Valori distinti per i filtri e i suggerimenti dei campi. */
export async function productFacets(db: Db) {
  const [sectors, seasons, brands, sizes, colors] = await Promise.all([
    db.product.findMany({ where: { sector: { not: null } }, distinct: ["sector"], select: { sector: true }, orderBy: { sector: "asc" } }),
    db.product.findMany({ where: { season: { not: null } }, distinct: ["season"], select: { season: true }, orderBy: { season: "desc" } }),
    db.product.findMany({ where: { brand: { not: null } }, distinct: ["brand"], select: { brand: true }, orderBy: { brand: "asc" } }),
    db.productVariant.findMany({ distinct: ["size"], select: { size: true } }),
    db.productVariant.findMany({ distinct: ["color"], select: { color: true }, orderBy: { color: "asc" } }),
  ]);
  const defaultSectors = ["Uomo", "Donna", "Ragazzo", "Junior", "Pantalone", "Accessori", "Scarpe"];
  return {
    sectors: [...new Set([...defaultSectors, ...sectors.map((s) => s.sector!)])].sort((a, b) => a.localeCompare(b, "it")),
    seasons: seasons.map((s) => s.season!),
    brands: brands.map((b) => b.brand!),
    sizes: sortSizes(sizes.map((s) => s.size)),
    colors: colors.map((c) => c.color),
  };
}

/** Tabella incrociata colori × taglie con giacenza e venduto. */
export type CrossGrid = {
  colors: string[];
  sizes: string[];
  cells: Record<string, { variantId: string; barcode: string; stock: number; sold: number } | undefined>;
  totalsByColor: Record<string, { stock: number; sold: number }>;
  totalsBySize: Record<string, { stock: number; sold: number }>;
  total: { stock: number; sold: number };
};

export function buildCrossGrid(variants: { id: string; color: string; size: string; barcode: string; stock: number }[], sold: Map<string, number>): CrossGrid {
  const colors = [...new Set(variants.map((v) => v.color))].sort((a, b) => a.localeCompare(b, "it"));
  const sizes = [...new Set(variants.map((v) => v.size))].sort(compareSizes);
  const cells: CrossGrid["cells"] = {};
  const totalsByColor: CrossGrid["totalsByColor"] = {};
  const totalsBySize: CrossGrid["totalsBySize"] = {};
  const total = { stock: 0, sold: 0 };
  for (const v of variants) {
    const s = sold.get(v.id) ?? 0;
    cells[`${v.color}|${v.size}`] = { variantId: v.id, barcode: v.barcode, stock: v.stock, sold: s };
    totalsByColor[v.color] ??= { stock: 0, sold: 0 };
    totalsBySize[v.size] ??= { stock: 0, sold: 0 };
    totalsByColor[v.color].stock += v.stock;
    totalsByColor[v.color].sold += s;
    totalsBySize[v.size].stock += v.stock;
    totalsBySize[v.size].sold += s;
    total.stock += v.stock;
    total.sold += s;
  }
  return { colors, sizes, cells, totalsByColor, totalsBySize, total };
}

export async function getProductDetail(db: Db, id: string) {
  const product = await db.product.findUnique({
    where: { id },
    include: { supplier: true, variants: true },
  });
  if (!product) return null;
  const variantIds = product.variants.map((v) => v.id);
  const [sold, saleLines, movements] = await Promise.all([
    soldByVariant(db, variantIds),
    db.saleLine.findMany({
      where: { variantId: { in: variantIds } },
      include: { sale: { select: { id: true, number: true, saleDate: true, kind: true, voidedAt: true, customerName: true } }, variant: { select: { color: true, size: true } } },
      orderBy: { sale: { createdAt: "desc" } },
      take: 100,
    }),
    db.stockMovement.findMany({
      where: { variantId: { in: variantIds } },
      include: { variant: { select: { color: true, size: true } }, purchaseDocument: { select: { id: true, type: true, number: true } }, sale: { select: { id: true, number: true } } },
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  ]);
  const variants = [...product.variants].sort((a, b) => a.color.localeCompare(b.color, "it") || compareSizes(a.size, b.size));
  return {
    product,
    variants: variants.map((v) => ({ ...v, sold: sold.get(v.id) ?? 0 })),
    grid: buildCrossGrid(product.variants, sold),
    saleLines,
    movements,
  };
}

// ───────────────────────────── Ricerca per codice ─────────────────────────────

const variantInclude = {
  product: { select: { id: true, internalCode: true, articleCode: true, description: true, brand: true, sector: true, season: true, salePrice: true, costPrice: true, online: true } },
} as const;

export type ScannedVariant = Prisma.ProductVariantGetPayload<{ include: typeof variantInclude }>;

/**
 * Risolve un codice letto dalla pistola o dalla fotocamera:
 * barcode della variante → variante; codice interno o codice articolo → articolo (da scegliere colore/taglia).
 */
export async function resolveCode(db: DbTx, raw: string): Promise<
  | { type: "variant"; variant: ScannedVariant }
  | { type: "product"; productId: string; variants: ScannedVariant[] }
  | { type: "none" }
> {
  const code = normalizeCode(raw);
  if (!code) return { type: "none" };
  const variant = await db.productVariant.findUnique({ where: { barcode: code }, include: variantInclude });
  if (variant) return { type: "variant", variant };
  const product = await db.product.findFirst({
    where: { OR: [{ internalCode: { equals: code, mode: "insensitive" } }, { articleCode: { equals: code, mode: "insensitive" } }] },
    orderBy: { archived: "asc" },
    select: { id: true },
  });
  if (!product) return { type: "none" };
  const variants = await db.productVariant.findMany({ where: { productId: product.id }, include: variantInclude });
  variants.sort((a, b) => a.color.localeCompare(b.color, "it") || compareSizes(a.size, b.size));
  return { type: "product", productId: product.id, variants };
}

/**
 * Vendite di una variante (le più recenti prima), con i pezzi già rientrati:
 * serve a vedere la data d'acquisto del cliente quando riporta un capo.
 */
export async function variantPurchaseHistory(db: DbTx, variantId: string, take = 10) {
  const lines = await db.saleLine.findMany({
    where: { variantId, direction: "OUT", sale: { voidedAt: null } },
    include: {
      sale: { select: { id: true, number: true, saleDate: true, createdAt: true, customerName: true } },
      returns: { where: { sale: { voidedAt: null } }, select: { quantity: true } },
    },
    orderBy: { sale: { createdAt: "desc" } },
    take,
  });
  return lines.map((l) => {
    const returned = l.returns.reduce((a, r) => a + r.quantity, 0);
    return {
      saleLineId: l.id,
      saleId: l.sale.id,
      saleNumber: l.sale.number,
      saleDate: l.sale.saleDate,
      soldAt: l.sale.createdAt,
      customerName: l.sale.customerName,
      quantity: l.quantity,
      returned,
      /** Prezzo effettivamente pagato per pezzo (sconto incluso). */
      paidUnitPrice: new Decimal(l.lineTotal.toString()).div(l.quantity).toDecimalPlaces(2).toFixed(2),
    };
  });
}
