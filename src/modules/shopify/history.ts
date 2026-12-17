import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Period } from "@/lib/calculations/period";
import type { Db } from "@/lib/db/client";
import { getEnv } from "@/lib/env";
import { addDays, zonedInstant } from "@/lib/timezone/civil-date";
import { getSettings, SETTING } from "./settings";
import { MAX_ATTEMPTS, pendingMovementsWhere } from "./stock";

/** Riepilogo per la pagina Shopify. */
export async function shopifyOverview(db: Db) {
  const [onSite, ticked, notUploaded, withError, pending, failed, orders, settings] = await Promise.all([
    db.product.count({ where: { shopifyProductId: { not: null }, archived: false } }),
    db.product.count({ where: { shopifySync: true, archived: false } }),
    db.product.count({ where: { shopifySync: true, archived: false, shopifyProductId: null } }),
    db.product.count({ where: { archived: false, shopifySync: true, shopifyError: { not: null } } }),
    db.stockMovement.count({ where: pendingMovementsWhere() }),
    db.stockMovement.count({ where: { shopifyStatus: "FAILED", shopifyAttempts: { gte: MAX_ATTEMPTS } } }),
    db.shopifyOrder.count(),
    getSettings(db, [SETTING.ordersLastSync, SETTING.lastFullUpdate, SETTING.webhookUri, SETTING.ordersTrackingSince]),
  ]);
  return {
    onSite,
    ticked,
    notUploaded,
    withError,
    pending,
    failed,
    orders,
    ordersLastSync: settings[SETTING.ordersLastSync],
    lastFullUpdate: settings[SETTING.lastFullUpdate],
    webhookActive: Boolean(settings[SETTING.webhookUri]),
    trackingSince: settings[SETTING.ordersTrackingSince],
  };
}

/** Articoli spuntati per Shopify o già sul sito. */
export async function shopifyProducts(db: Db) {
  return db.product.findMany({
    where: { archived: false, OR: [{ shopifySync: true }, { shopifyProductId: { not: null } }] },
    select: {
      id: true,
      internalCode: true,
      description: true,
      shopifyTitle: true,
      online: true,
      shopifyProductId: true,
      shopifySyncedAt: true,
      shopifyError: true,
      salePrice: true,
      variants: { select: { stock: true, shopifyInventoryItemId: true } },
      images: { select: { id: true }, take: 1 },
    },
    orderBy: [{ shopifySyncedAt: { sort: "desc", nulls: "first" } }, { internalCode: "asc" }],
    take: 300,
  });
}

export type HistoryEvent = {
  key: string;
  at: Date;
  kind: "stock" | "order" | "product" | "update";
  title: string;
  detail: string | null;
  quantity?: number;
  status: "ok" | "pending" | "error" | "info";
  statusText: string;
  href?: string;
};

const ACTION_TITLES: Record<string, string> = {
  "shopify.sync": "Articolo caricato sul sito",
  "shopify.update_all": "Aggiorna tutto",
};

/** Storico unico: variazioni di magazzino inviate, ordini online, caricamenti articoli. */
export async function shopifyHistory(db: Db, take = 150): Promise<HistoryEvent[]> {
  const movementWhere: Prisma.StockMovementWhereInput = {
    OR: [
      { type: "ONLINE" },
      { shopifyStatus: { in: ["SENT", "FAILED", "SENDING"] } },
      { shopifyStatus: null, type: { not: "ONLINE" }, variant: { shopifyInventoryItemId: { not: null } } },
    ],
  };
  const [movements, logs] = await Promise.all([
    db.stockMovement.findMany({
      where: movementWhere,
      orderBy: { createdAt: "desc" },
      take,
      select: {
        id: true,
        type: true,
        quantity: true,
        note: true,
        createdAt: true,
        shopifyStatus: true,
        shopifyError: true,
        shopifySentAt: true,
        sale: { select: { id: true, number: true } },
        shopifyOrder: { select: { id: true, name: true } },
        variant: { select: { color: true, size: true, product: { select: { id: true, internalCode: true, description: true } } } },
      },
    }),
    db.auditLog.findMany({
      where: { action: { startsWith: "shopify." } },
      orderBy: { createdAt: "desc" },
      take: 60,
      select: { id: true, action: true, summary: true, entityId: true, createdAt: true },
    }),
  ]);

  const events: HistoryEvent[] = movements.map((m) => {
    const p = m.variant.product;
    const what = `${p.internalCode} ${p.description} · ${m.variant.color} ${m.variant.size}`;
    if (m.type === "ONLINE") {
      return {
        key: `m${m.id}`,
        at: m.createdAt,
        kind: "order" as const,
        title: m.quantity < 0 ? `Venduto sul sito ${m.shopifyOrder?.name ?? ""}`.trim() : `Rientro dal sito ${m.shopifyOrder?.name ?? ""}`.trim(),
        detail: `${what} · magazzino del gestionale ${m.quantity > 0 ? "+" : ""}${m.quantity}`,
        quantity: m.quantity,
        status: "info" as const,
        statusText: "Scaricato dal magazzino",
        href: m.shopifyOrder ? `/ordini-online?q=${encodeURIComponent(m.shopifyOrder.name)}` : undefined,
      };
    }
    const origin = m.sale ? `Cassa n. ${m.sale.number}` : (m.note ?? null);
    const labels = { LOAD: "Carico", SALE: "Vendita in cassa", RETURN: "Rientro in cassa", ADJUST: "Rettifica", VOID: "Annullo vendita" } as const;
    const s = m.shopifyStatus;
    return {
      key: `m${m.id}`,
      at: m.createdAt,
      kind: "stock" as const,
      title: `${labels[m.type as keyof typeof labels] ?? "Movimento"} → Shopify`,
      detail: [what, origin].filter(Boolean).join(" · "),
      quantity: m.quantity,
      status: s === "SENT" ? "ok" : s === "FAILED" ? "error" : "pending",
      statusText: s === "SENT" ? "Inviato" : s === "FAILED" ? (m.shopifyError ?? "Errore") : "In attesa di invio",
      href: `/articoli/${p.id}`,
    };
  });
  for (const l of logs) {
    events.push({
      key: `a${l.id}`,
      at: l.createdAt,
      kind: l.action === "shopify.update_all" ? "update" : "product",
      title: ACTION_TITLES[l.action] ?? l.action,
      detail: l.summary,
      status: "ok",
      statusText: "Fatto",
      href: l.action === "shopify.sync" && l.entityId ? `/articoli/${l.entityId}` : undefined,
    });
  }
  return events.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, take);
}

// ─────────────────────────────── Ordini online ───────────────────────────────

export type OrderFilters = { period: Period; q?: string };

function orderWhere(f: OrderFilters): Prisma.ShopifyOrderWhereInput {
  const tz = getEnv().APP_TIMEZONE;
  const where: Prisma.ShopifyOrderWhereInput = {};
  const range: Prisma.DateTimeFilter = {};
  if (f.period.from) range.gte = zonedInstant(f.period.from, "00:00", tz);
  if (f.period.to) range.lt = zonedInstant(addDays(f.period.to, 1), "00:00", tz);
  if (range.gte || range.lt) where.orderedAt = range;
  if (f.q) {
    const q = f.q.replace(/^#/, "");
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { customerName: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
      { lines: { some: { OR: [{ title: { contains: q, mode: "insensitive" } }, { sku: { contains: q } }] } } },
    ];
  }
  return where;
}

export async function listShopifyOrders(db: Db, f: OrderFilters, take = 200, skip = 0) {
  const where = orderWhere(f);
  const [total, rows, sums] = await Promise.all([
    db.shopifyOrder.count({ where }),
    db.shopifyOrder.findMany({
      where,
      orderBy: { orderedAt: "desc" },
      take,
      skip,
      include: { lines: { orderBy: { title: "asc" }, include: { variant: { select: { color: true, size: true, product: { select: { id: true, internalCode: true } } } } } } },
    }),
    db.shopifyOrder.aggregate({ where: { ...where, cancelledAt: null }, _sum: { total: true }, _count: true }),
  ]);
  const pieces = await db.shopifyOrderLine.aggregate({ where: { order: { ...where, cancelledAt: null } }, _sum: { quantity: true, restocked: true, applied: true } });
  return {
    total,
    rows,
    revenue: sums._sum.total?.toFixed(2) ?? "0.00",
    activeOrders: sums._count,
    pieces: (pieces._sum.quantity ?? 0) - (pieces._sum.restocked ?? 0),
    piecesFromStock: pieces._sum.applied ?? 0,
  };
}

export const FINANCIAL_LABELS: Record<string, string> = {
  PAID: "Pagato",
  PENDING: "In attesa",
  AUTHORIZED: "Autorizzato",
  PARTIALLY_PAID: "Pagato in parte",
  PARTIALLY_REFUNDED: "Rimborsato in parte",
  REFUNDED: "Rimborsato",
  VOIDED: "Annullato",
  EXPIRED: "Scaduto",
};

export const FULFILLMENT_LABELS: Record<string, string> = {
  FULFILLED: "Evaso",
  UNFULFILLED: "Da evadere",
  PARTIALLY_FULFILLED: "Evaso in parte",
  IN_PROGRESS: "In lavorazione",
  ON_HOLD: "In sospeso",
  OPEN: "Aperto",
  PENDING_FULFILLMENT: "Da evadere",
  RESTOCKED: "Rientrato",
  SCHEDULED: "Programmato",
  REQUEST_DECLINED: "Rifiutato",
};
