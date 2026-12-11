import { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db/client";
import type { Period } from "@/lib/calculations/period";
import { civilToDb } from "@/lib/timezone/civil-date";

export type SalesFilters = {
  period: Period;
  q?: string;
  kind?: "SALE" | "EXCHANGE" | "RETURN";
  sector?: string;
  season?: string;
  size?: string;
  color?: string;
};

function filterSql(f: SalesFilters): Prisma.Sql {
  const parts: Prisma.Sql[] = [Prisma.sql`s."voidedAt" IS NULL`];
  if (f.period.from) parts.push(Prisma.sql`s."saleDate" >= ${civilToDb(f.period.from)}`);
  if (f.period.to) parts.push(Prisma.sql`s."saleDate" <= ${civilToDb(f.period.to)}`);
  if (f.kind) parts.push(Prisma.sql`s."kind" = ${f.kind}::"SaleKind"`);
  if (f.sector) parts.push(Prisma.sql`p."sector" ILIKE ${f.sector}`);
  if (f.season) parts.push(Prisma.sql`p."season" ILIKE ${f.season}`);
  if (f.size) parts.push(Prisma.sql`v."size" ILIKE ${f.size}`);
  if (f.color) parts.push(Prisma.sql`v."color" ILIKE ${"%" + f.color + "%"}`);
  if (f.q) {
    const like = `%${f.q}%`;
    parts.push(
      Prisma.sql`(p."internalCode" ILIKE ${like} OR p."articleCode" ILIKE ${like} OR p."description" ILIKE ${like} OR v."barcode" = ${f.q} OR s."customerName" ILIKE ${like})`,
    );
  }
  return Prisma.join(parts, " AND ");
}

const FROM = Prisma.sql`
  FROM "SaleLine" l
  JOIN "Sale" s ON s."id" = l."saleId"
  JOIN "ProductVariant" v ON v."id" = l."variantId"
  JOIN "Product" p ON p."id" = v."productId"`;

export type SalesTotals = {
  /** Venduto a prezzo pieno. */
  gross: string;
  discounts: string;
  /** Venduto netto (dopo gli sconti). */
  netSold: string;
  /** Valore dei resi (rimborsati). */
  returns: string;
  /** Valore dei capi rientrati nei cambi. */
  exchangedIn: string;
  /** Entrate nette di cassa: venduto netto − rientri. */
  income: string;
  /** Costo della merce venduta (al netto dei rientri). */
  cost: string;
  profit: string;
  piecesOut: number;
  piecesIn: number;
  sales: number;
  exchanges: number;
  returnsCount: number;
};

export async function salesTotals(db: Db, f: SalesFilters): Promise<SalesTotals> {
  const where = filterSql(f);
  const [row] = await db.$queryRaw<
    {
      gross: string | null;
      discounts: string | null;
      net_sold: string | null;
      returns: string | null;
      exchanged_in: string | null;
      cost_out: string | null;
      cost_in: string | null;
      in_total: string | null;
      pieces_out: bigint | null;
      pieces_in: bigint | null;
      sales: bigint;
      exchanges: bigint;
      returns_count: bigint;
    }[]
  >`
    SELECT
      COALESCE(SUM(l."unitPrice" * l."quantity") FILTER (WHERE l."direction" = 'OUT'), 0)::text AS gross,
      COALESCE(SUM(l."discount") FILTER (WHERE l."direction" = 'OUT'), 0)::text AS discounts,
      COALESCE(SUM(l."lineTotal") FILTER (WHERE l."direction" = 'OUT'), 0)::text AS net_sold,
      COALESCE(SUM(l."lineTotal") FILTER (WHERE l."direction" = 'IN' AND s."kind" = 'RETURN'), 0)::text AS returns,
      COALESCE(SUM(l."lineTotal") FILTER (WHERE l."direction" = 'IN' AND s."kind" = 'EXCHANGE'), 0)::text AS exchanged_in,
      COALESCE(SUM(l."lineTotal") FILTER (WHERE l."direction" = 'IN'), 0)::text AS in_total,
      COALESCE(SUM(l."unitCost" * l."quantity") FILTER (WHERE l."direction" = 'OUT'), 0)::text AS cost_out,
      COALESCE(SUM(l."unitCost" * l."quantity") FILTER (WHERE l."direction" = 'IN'), 0)::text AS cost_in,
      SUM(l."quantity") FILTER (WHERE l."direction" = 'OUT') AS pieces_out,
      SUM(l."quantity") FILTER (WHERE l."direction" = 'IN') AS pieces_in,
      COUNT(DISTINCT s."id") FILTER (WHERE s."kind" = 'SALE') AS sales,
      COUNT(DISTINCT s."id") FILTER (WHERE s."kind" = 'EXCHANGE') AS exchanges,
      COUNT(DISTINCT s."id") FILTER (WHERE s."kind" = 'RETURN') AS returns_count
    ${FROM}
    WHERE ${where}`;
  const n = (v: string | null) => Number(v ?? 0);
  const income = n(row.net_sold) - n(row.in_total);
  const cost = n(row.cost_out) - n(row.cost_in);
  return {
    gross: n(row.gross).toFixed(2),
    discounts: n(row.discounts).toFixed(2),
    netSold: n(row.net_sold).toFixed(2),
    returns: n(row.returns).toFixed(2),
    exchangedIn: n(row.exchanged_in).toFixed(2),
    income: income.toFixed(2),
    cost: cost.toFixed(2),
    profit: (income - cost).toFixed(2),
    piecesOut: Number(row.pieces_out ?? 0),
    piecesIn: Number(row.pieces_in ?? 0),
    sales: Number(row.sales),
    exchanges: Number(row.exchanges),
    returnsCount: Number(row.returns_count),
  };
}

export type SalesLineRow = {
  lineId: string;
  saleId: string;
  number: number;
  saleDate: Date;
  createdAt: Date;
  kind: "SALE" | "EXCHANGE" | "RETURN";
  direction: "OUT" | "IN";
  productId: string;
  internalCode: string;
  articleCode: string | null;
  description: string;
  sector: string | null;
  season: string | null;
  size: string;
  color: string;
  quantity: number;
  unitPrice: string;
  discount: string;
  lineTotal: string;
  unitCost: string;
  profit: string;
  customerName: string | null;
};

export async function salesLines(db: Db, f: SalesFilters, limit = 500, offset = 0): Promise<{ rows: SalesLineRow[]; total: number }> {
  const where = filterSql(f);
  const [{ count }] = await db.$queryRaw<{ count: bigint }[]>`SELECT COUNT(*) AS count ${FROM} WHERE ${where}`;
  const rows = await db.$queryRaw<
    (Omit<SalesLineRow, "profit" | "unitPrice" | "discount" | "lineTotal" | "unitCost"> & Record<"unitPrice" | "discount" | "lineTotal" | "unitCost", string>)[]
  >`
    SELECT l."id" AS "lineId", s."id" AS "saleId", s."number", s."saleDate", s."createdAt", s."kind"::text AS "kind", l."direction"::text AS "direction",
      p."id" AS "productId", p."internalCode", p."articleCode", p."description", p."sector", p."season", v."size", v."color",
      l."quantity", l."unitPrice"::text AS "unitPrice", l."discount"::text AS "discount", l."lineTotal"::text AS "lineTotal",
      l."unitCost"::text AS "unitCost", s."customerName"
    ${FROM}
    WHERE ${where}
    ORDER BY s."createdAt" DESC, l."direction" DESC
    LIMIT ${limit} OFFSET ${offset}`;
  return {
    total: Number(count),
    rows: rows.map((r) => {
      const margin = Number(r.lineTotal) - Number(r.unitCost) * r.quantity;
      return { ...r, profit: (r.direction === "OUT" ? margin : -margin).toFixed(2) };
    }),
  };
}

/** Andamento giornaliero (entrate e guadagno) per il grafico della dashboard. */
export async function dailySeries(db: Db, from: Date, to: Date) {
  return db.$queryRaw<{ day: Date; income: string; profit: string; pieces: bigint }[]>`
    SELECT s."saleDate" AS day,
      SUM(CASE WHEN l."direction" = 'OUT' THEN l."lineTotal" ELSE -l."lineTotal" END)::text AS income,
      SUM(CASE WHEN l."direction" = 'OUT' THEN l."lineTotal" - l."unitCost" * l."quantity" ELSE -(l."lineTotal" - l."unitCost" * l."quantity") END)::text AS profit,
      SUM(CASE WHEN l."direction" = 'OUT' THEN l."quantity" ELSE -l."quantity" END) AS pieces
    FROM "SaleLine" l JOIN "Sale" s ON s."id" = l."saleId"
    WHERE s."voidedAt" IS NULL AND s."saleDate" BETWEEN ${from} AND ${to}
    GROUP BY s."saleDate" ORDER BY s."saleDate"`;
}

export async function topProducts(db: Db, from: Date, to: Date, take = 8) {
  return db.$queryRaw<{ productId: string; internalCode: string; description: string; pieces: bigint; income: string }[]>`
    SELECT p."id" AS "productId", p."internalCode", p."description",
      SUM(CASE WHEN l."direction" = 'OUT' THEN l."quantity" ELSE -l."quantity" END) AS pieces,
      SUM(CASE WHEN l."direction" = 'OUT' THEN l."lineTotal" ELSE -l."lineTotal" END)::text AS income
    FROM "SaleLine" l JOIN "Sale" s ON s."id" = l."saleId"
      JOIN "ProductVariant" v ON v."id" = l."variantId" JOIN "Product" p ON p."id" = v."productId"
    WHERE s."voidedAt" IS NULL AND s."saleDate" BETWEEN ${from} AND ${to}
    GROUP BY p."id" HAVING SUM(CASE WHEN l."direction" = 'OUT' THEN l."quantity" ELSE -l."quantity" END) > 0
    ORDER BY pieces DESC, income DESC LIMIT ${take}`;
}

export type InventoryFilters = { q?: string; sector?: string; season?: string; online?: "si" | "no"; stock?: "disponibili" | "esauriti" | "negativi"; size?: string; color?: string };

function inventoryWhere(f: InventoryFilters): Prisma.Sql {
  const parts: Prisma.Sql[] = [Prisma.sql`p."archived" = false`];
  if (f.sector) parts.push(Prisma.sql`p."sector" ILIKE ${f.sector}`);
  if (f.season) parts.push(Prisma.sql`p."season" ILIKE ${f.season}`);
  if (f.online) parts.push(Prisma.sql`p."online" = ${f.online === "si"}`);
  if (f.size) parts.push(Prisma.sql`v."size" ILIKE ${f.size}`);
  if (f.color) parts.push(Prisma.sql`v."color" ILIKE ${"%" + f.color + "%"}`);
  if (f.stock === "disponibili") parts.push(Prisma.sql`v."stock" > 0`);
  if (f.stock === "esauriti") parts.push(Prisma.sql`v."stock" = 0`);
  if (f.stock === "negativi") parts.push(Prisma.sql`v."stock" < 0`);
  if (f.q) {
    const like = `%${f.q}%`;
    parts.push(Prisma.sql`(p."internalCode" ILIKE ${like} OR p."articleCode" ILIKE ${like} OR p."description" ILIKE ${like} OR v."barcode" = ${f.q})`);
  }
  return Prisma.join(parts, " AND ");
}

export async function inventory(db: Db, f: InventoryFilters) {
  const where = inventoryWhere(f);
  const rows = await db.$queryRaw<
    {
      variantId: string;
      productId: string;
      internalCode: string;
      articleCode: string | null;
      description: string;
      sector: string | null;
      season: string | null;
      online: boolean;
      color: string;
      size: string;
      barcode: string;
      stock: number;
      costPrice: string;
      salePrice: string;
    }[]
  >`
    SELECT v."id" AS "variantId", p."id" AS "productId", p."internalCode", p."articleCode", p."description", p."sector", p."season", p."online",
      v."color", v."size", v."barcode", v."stock", p."costPrice"::text AS "costPrice", p."salePrice"::text AS "salePrice"
    FROM "ProductVariant" v JOIN "Product" p ON p."id" = v."productId"
    WHERE ${where}
    ORDER BY p."internalCode", v."color", v."size"
    LIMIT 2000`;
  const [tot] = await db.$queryRaw<{ pieces: bigint | null; cost: string | null; retail: string | null; variants: bigint; products: bigint }[]>`
    SELECT SUM(GREATEST(v."stock", 0)) AS pieces,
      SUM(GREATEST(v."stock", 0) * p."costPrice")::text AS cost,
      SUM(GREATEST(v."stock", 0) * p."salePrice")::text AS retail,
      COUNT(*) AS variants, COUNT(DISTINCT p."id") AS products
    FROM "ProductVariant" v JOIN "Product" p ON p."id" = v."productId"
    WHERE ${where}`;
  return {
    rows,
    totals: {
      pieces: Number(tot.pieces ?? 0),
      cost: Number(tot.cost ?? 0).toFixed(2),
      retail: Number(tot.retail ?? 0).toFixed(2),
      variants: Number(tot.variants),
      products: Number(tot.products),
    },
  };
}
