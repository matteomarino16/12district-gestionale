import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { DomainError } from "@/lib/action-result";
import type { Db } from "@/lib/db/client";
import { getEnv } from "@/lib/env";
import { shopifyConfig, shopifyGraphql, type ShopifyConfig } from "@/lib/shopify/client";
import { getSetting, SETTING, setSetting } from "./settings";

/**
 * Ordini del sito (Shopify) → gestionale.
 *
 * Ogni riga d'ordine collegata a una variante del gestionale scarica i pezzi dal magazzino
 * (movimento ONLINE). Se l'ordine viene annullato o reso con rientro in magazzino, i pezzi
 * rientrano. Per ogni riga si ricorda quanto è già stato scaricato ("applied"), così importare
 * più volte lo stesso ordine non scarica mai due volte.
 */

const ORDER_FIELDS = (withCustomer: boolean) => `
  id name createdAt updatedAt cancelledAt
  ${withCustomer ? "email customer { displayName }" : ""}
  displayFinancialStatus displayFulfillmentStatus
  totalPriceSet { shopMoney { amount currencyCode } }
  lineItems(first: 100) { nodes { id title variantTitle sku quantity variant { id } originalUnitPriceSet { shopMoney { amount } } } }
  refunds(first: 20) { refundLineItems(first: 100) { nodes { quantity restockType lineItem { id } } } }`;

const ORDERS_QUERY = (withCustomer: boolean) => `
query Orders($q: String!, $after: String) {
  orders(first: 20, after: $after, query: $q, sortKey: UPDATED_AT) {
    pageInfo { hasNextPage endCursor }
    nodes { ${ORDER_FIELDS(withCustomer)} }
  }
}`;

const ORDER_QUERY = (withCustomer: boolean) => `
query Order($id: ID!) { order(id: $id) { ${ORDER_FIELDS(withCustomer)} } }`;

export type ShopOrder = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  email?: string | null;
  customer?: { displayName: string } | null;
  displayFinancialStatus: string | null;
  displayFulfillmentStatus: string | null;
  totalPriceSet: { shopMoney: { amount: string; currencyCode: string } };
  lineItems: { nodes: { id: string; title: string; variantTitle: string | null; sku: string | null; quantity: number; variant: { id: string } | null; originalUnitPriceSet: { shopMoney: { amount: string } } }[] };
  refunds: { refundLineItems: { nodes: { quantity: number; restockType: string; lineItem: { id: string } }[] } }[];
};

const RESTOCKED = new Set(["RETURN", "CANCEL", "LEGACY_RESTOCK"]);
/** Prima importazione: si mostrano anche gli ordini degli ultimi giorni (senza toccare il magazzino). */
const FIRST_IMPORT_DAYS = 30;

// Se Shopify non concede i dati dei clienti (nome, email), si importano gli ordini senza.
let customerFieldsAllowed = true;
const isCustomerDenied = (msg: string) => /customer|protected|not approved|access denied/i.test(msg);

async function queryWithFallback<T>(cfg: ShopifyConfig, build: (withCustomer: boolean) => string, variables: Record<string, unknown>): Promise<T> {
  if (customerFieldsAllowed) {
    try {
      return await shopifyGraphql<T>(cfg, build(true), variables);
    } catch (err) {
      if (!(err instanceof DomainError) || !isCustomerDenied(err.message)) throw err;
      customerFieldsAllowed = false;
    }
  }
  return shopifyGraphql<T>(cfg, build(false), variables);
}

export type ImportResult = { orders: number; moved: number };

/** Importa gli ordini nuovi o modificati dall'ultima volta. */
export async function importShopifyOrders(db: Db): Promise<ImportResult> {
  const cfg = shopifyConfig();
  if (!cfg) throw new DomainError("Shopify non è collegato.");
  const now = new Date();
  let trackingSince = await getSetting(db, SETTING.ordersTrackingSince);
  if (!trackingSince) {
    trackingSince = now.toISOString();
    await setSetting(db, SETTING.ordersTrackingSince, trackingSince);
  }
  // Si riparte un minuto prima dell'ultimo aggiornamento visto, per non perdere nulla a cavallo.
  const cursorIso = (await getSetting(db, SETTING.ordersCursor)) ?? new Date(now.getTime() - FIRST_IMPORT_DAYS * 86_400_000).toISOString();
  const since = new Date(new Date(cursorIso).getTime() - 60_000).toISOString();

  const result: ImportResult = { orders: 0, moved: 0 };
  let maxUpdated = cursorIso;
  let after: string | null = null;
  for (let page = 0; page < 25; page++) {
    const data: { orders: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: ShopOrder[] } } = await queryWithFallback(cfg, ORDERS_QUERY, {
      q: `updated_at:>='${since}'`,
      after,
    });
    for (const o of data.orders.nodes) {
      result.moved += await saveShopifyOrder(db, o, new Date(trackingSince));
      result.orders++;
      if (o.updatedAt > maxUpdated) maxUpdated = o.updatedAt;
    }
    if (!data.orders.pageInfo.hasNextPage) break;
    after = data.orders.pageInfo.endCursor;
  }
  await setSetting(db, SETTING.ordersCursor, maxUpdated);
  await setSetting(db, SETTING.ordersLastSync, now.toISOString());
  return result;
}

/** Importa un solo ordine (dall'avviso che Shopify manda quando un ordine viene creato o modificato). */
export async function importShopifyOrder(db: Db, orderGid: string): Promise<number> {
  const cfg = shopifyConfig();
  if (!cfg) throw new DomainError("Shopify non è collegato.");
  let trackingSince = await getSetting(db, SETTING.ordersTrackingSince);
  if (!trackingSince) {
    trackingSince = new Date().toISOString();
    await setSetting(db, SETTING.ordersTrackingSince, trackingSince);
  }
  const data = await queryWithFallback<{ order: ShopOrder | null }>(cfg, ORDER_QUERY, { id: orderGid });
  if (!data.order) return 0;
  return saveShopifyOrder(db, data.order, new Date(trackingSince));
}

/** Salva l'ordine e allinea il magazzino. Restituisce i pezzi spostati (in valore assoluto). */
export async function saveShopifyOrder(db: Db, o: ShopOrder, trackingSince: Date): Promise<number> {
  const restocked = new Map<string, number>();
  for (const r of o.refunds) {
    for (const rl of r.refundLineItems.nodes) {
      if (RESTOCKED.has(rl.restockType)) restocked.set(rl.lineItem.id, (restocked.get(rl.lineItem.id) ?? 0) + rl.quantity);
    }
  }
  const orderedAt = new Date(o.createdAt);
  const beforeTracking = orderedAt < trackingSince;
  const header = {
    name: o.name,
    orderedAt,
    customerName: o.customer?.displayName ?? null,
    email: o.email ?? null,
    total: new Prisma.Decimal(o.totalPriceSet.shopMoney.amount),
    currency: o.totalPriceSet.shopMoney.currencyCode,
    financialStatus: o.displayFinancialStatus,
    fulfillmentStatus: o.displayFulfillmentStatus,
    cancelledAt: o.cancelledAt ? new Date(o.cancelledAt) : null,
    shopifyUpdatedAt: new Date(o.updatedAt),
  };

  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(
        async (tx) => {
          const order = await tx.shopifyOrder.upsert({
            where: { shopifyId: o.id },
            create: { shopifyId: o.id, beforeTracking, ...header },
            update: { ...header, ...(customerFieldsAllowed ? {} : { customerName: undefined, email: undefined }) },
          });
          // Un solo aggiornamento alla volta per ordine (avvisi doppi o importazioni contemporanee).
          await tx.$queryRaw`SELECT "id" FROM "ShopifyOrder" WHERE "id" = ${order.id}::uuid FOR UPDATE`;
          let moved = 0;
          for (const li of o.lineItems.nodes) {
            const existing = await tx.shopifyOrderLine.findUnique({ where: { shopifyLineId: li.id } });
            let variantId = existing?.variantId ?? null;
            if (!variantId && (!existing || existing.applied === 0)) {
              const v =
                (li.variant ? await tx.productVariant.findFirst({ where: { shopifyVariantId: li.variant.id }, select: { id: true } }) : null) ??
                (li.sku ? await tx.productVariant.findUnique({ where: { barcode: li.sku }, select: { id: true } }) : null);
              variantId = v?.id ?? null;
            }
            const back = Math.min(restocked.get(li.id) ?? 0, li.quantity);
            const line = await tx.shopifyOrderLine.upsert({
              where: { shopifyLineId: li.id },
              create: {
                orderId: order.id,
                shopifyLineId: li.id,
                title: li.title,
                variantTitle: li.variantTitle,
                sku: li.sku,
                quantity: li.quantity,
                restocked: back,
                unitPrice: new Prisma.Decimal(li.originalUnitPriceSet.shopMoney.amount),
                variantId,
              },
              update: { title: li.title, variantTitle: li.variantTitle, sku: li.sku, quantity: li.quantity, restocked: back, variantId },
            });
            if (order.beforeTracking || !variantId) continue;
            const target = Math.max(li.quantity - back, 0);
            const delta = target - line.applied;
            if (delta === 0) continue;
            await tx.$queryRaw`SELECT "id" FROM "ProductVariant" WHERE "id" = ${variantId}::uuid FOR UPDATE`;
            await tx.productVariant.update({ where: { id: variantId }, data: { stock: { decrement: delta } } });
            await tx.stockMovement.create({
              data: {
                variantId,
                type: "ONLINE",
                quantity: -delta,
                shopifyOrderId: order.id,
                shopifyStatus: "SKIPPED",
                note: delta > 0 ? `Ordine online ${o.name}` : `Rientro ordine online ${o.name}`,
              },
            });
            await tx.shopifyOrderLine.update({ where: { id: line.id }, data: { applied: target } });
            moved += Math.abs(delta);
          }
          return moved;
        },
        { timeout: 20_000 },
      );
    } catch (err) {
      // Due importazioni dello stesso ordine nuovo nello stesso istante: la seconda riprova.
      if (attempt < 2 && err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") continue;
      throw err;
    }
  }
}

// ─────────────────────────────── Avvisi (webhook) ───────────────────────────────

const WEBHOOK_TOPICS = ["ORDERS_CREATE", "ORDERS_UPDATED"] as const;

export function webhookUri(): string {
  return `${getEnv().APP_URL.replace(/\/$/, "")}/api/shopify/webhook`;
}

/**
 * Chiede a Shopify di avvisare il gestionale a ogni ordine nuovo o modificato.
 * Funziona solo con il gestionale online (indirizzo https pubblico).
 */
export async function ensureOrderWebhooks(db: Db): Promise<{ ok: true; created: number } | { ok: false; error: string }> {
  const cfg = shopifyConfig();
  if (!cfg) return { ok: false, error: "Shopify non è collegato." };
  const uri = webhookUri();
  if (!uri.startsWith("https://") || /localhost|127\.0\.0\.1/.test(uri)) return { ok: false, error: "Gli avvisi degli ordini funzionano solo con il gestionale online." };
  try {
    const list = await shopifyGraphql<{ webhookSubscriptions: { nodes: { id: string; topic: string; uri: string }[] } }>(cfg, `query { webhookSubscriptions(first: 50) { nodes { id topic uri } } }`);
    let created = 0;
    for (const topic of WEBHOOK_TOPICS) {
      if (list.webhookSubscriptions.nodes.some((w) => w.topic === topic && w.uri === uri)) continue;
      const res = await shopifyGraphql<{ webhookSubscriptionCreate: { userErrors: { message: string }[] } }>(
        cfg,
        `mutation Hook($topic: WebhookSubscriptionTopic!, $sub: WebhookSubscriptionInput!) {
          webhookSubscriptionCreate(topic: $topic, webhookSubscription: $sub) { webhookSubscription { id } userErrors { field message } }
        }`,
        { topic, sub: { uri } },
      );
      const errors = res.webhookSubscriptionCreate.userErrors;
      if (errors.length) return { ok: false, error: `Shopify: ${errors.map((e) => e.message).join("; ").slice(0, 300)}` };
      created++;
    }
    await setSetting(db, SETTING.webhookUri, uri);
    return { ok: true, created };
  } catch (err) {
    return { ok: false, error: err instanceof DomainError ? err.message : "Errore imprevisto." };
  }
}
