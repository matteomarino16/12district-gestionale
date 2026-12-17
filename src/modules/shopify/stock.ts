import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { DomainError } from "@/lib/action-result";
import type { Db } from "@/lib/db/client";
import { shopifyConfig, shopifyGraphql, type ShopifyConfig } from "@/lib/shopify/client";
import { locationId } from "./location";

/**
 * Magazzino gestionale → Shopify.
 *
 * Ogni movimento di magazzino (vendita, reso, carico, rettifica, annullo…) di una variante
 * collegata a Shopify viene inviato come variazione (+/−) della quantità "disponibile".
 * Si inviano variazioni e non quantità assolute, così gli ordini fatti nel frattempo sul sito
 * (che Shopify ha già scalato) non vengono sovrascritti.
 *
 * Gli ordini online (movimenti ONLINE) non si rimandano: Shopify li ha già scalati.
 */

const ADJUST = `
mutation Adjust($input: InventoryAdjustQuantitiesInput!, $key: String!) {
  inventoryAdjustQuantities(input: $input) @idempotent(key: $key) {
    inventoryAdjustmentGroup { id }
    userErrors { field message code }
  }
}`;

const SET_QTY = `
mutation SetQty($input: InventorySetQuantitiesInput!, $key: String!) {
  inventorySetQuantities(input: $input) @idempotent(key: $key) {
    inventoryAdjustmentGroup { id }
    userErrors { field message code }
  }
}`;

/** Tentativi massimi per movimento prima di lasciarlo "in errore" (si può riprovare a mano). */
export const MAX_ATTEMPTS = 6;
/** Un invio rimasto "in corso" più a lungo di così si considera interrotto e si riprova. */
const STALE_MS = 2 * 60 * 1000;
const MAX_PER_RUN = 60;

/** Chiave di idempotenza stabile per movimento: se lo stesso invio viene ripetuto, Shopify lo applica una volta sola. */
export function movementKey(id: bigint): string {
  const h = createHash("sha256").update(`12district-movimento-${id}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const REASON: Record<string, string> = { LOAD: "received", RETURN: "restock", VOID: "correction", SALE: "correction", ADJUST: "correction" };

function retriableWhere(now: Date) {
  return {
    OR: [
      { shopifyStatus: null },
      { shopifyStatus: "FAILED" as const, shopifyAttempts: { lt: MAX_ATTEMPTS } },
      { shopifyStatus: "SENDING" as const, shopifySentAt: { lt: new Date(now.getTime() - STALE_MS) } },
    ],
  };
}

/** Movimenti da inviare: varianti collegate, esclusi gli ordini online. */
export function pendingMovementsWhere(now = new Date()) {
  return { type: { not: "ONLINE" as const }, variant: { shopifyInventoryItemId: { not: null } }, ...retriableWhere(now) };
}

export type PushResult = { sent: number; failed: number; lastError?: string };

/** Invia a Shopify i movimenti di magazzino in attesa (e riprova quelli non riusciti). */
export async function pushPendingStock(db: Db, opts: { includeExhausted?: boolean } = {}): Promise<PushResult> {
  const cfg = shopifyConfig();
  const result: PushResult = { sent: 0, failed: 0 };
  if (!cfg) return result;
  const now = new Date();
  if (opts.includeExhausted) {
    // "Riprova": i movimenti che hanno esaurito i tentativi ripartono da capo.
    await db.stockMovement.updateMany({ where: { shopifyStatus: "FAILED", shopifyAttempts: { gte: MAX_ATTEMPTS } }, data: { shopifyAttempts: 0 } });
  }
  const pending = await db.stockMovement.findMany({
    where: pendingMovementsWhere(now),
    select: { id: true, type: true, quantity: true, variant: { select: { shopifyInventoryItemId: true } } },
    orderBy: { id: "asc" },
    take: MAX_PER_RUN,
  });
  if (pending.length === 0) return result;
  let location: string;
  try {
    location = await locationId(cfg);
  } catch (err) {
    result.lastError = err instanceof DomainError ? err.message : "Shopify non raggiungibile.";
    return result;
  }

  for (const m of pending) {
    // Prenotazione: se un'altra richiesta lo sta già inviando, si salta.
    const claimed = await db.stockMovement.updateMany({
      where: { id: m.id, ...retriableWhere(new Date()) },
      data: { shopifyStatus: "SENDING", shopifySentAt: new Date(), shopifyAttempts: { increment: 1 } },
    });
    if (claimed.count !== 1) continue;
    if (m.quantity === 0) {
      await db.stockMovement.update({ where: { id: m.id }, data: { shopifyStatus: "SKIPPED", shopifyError: null } });
      continue;
    }
    try {
      await adjust(cfg, location, m.variant.shopifyInventoryItemId!, m.quantity, REASON[m.type] ?? "correction", `gestionale://12district/movimento/${m.id}`, movementKey(m.id));
      await db.stockMovement.update({ where: { id: m.id }, data: { shopifyStatus: "SENT", shopifySentAt: new Date(), shopifyError: null } });
      result.sent++;
    } catch (err) {
      const message = err instanceof DomainError ? err.message : "Errore imprevisto durante l'invio a Shopify.";
      if (!(err instanceof DomainError)) console.error("Shopify stock push", err);
      await db.stockMovement.update({ where: { id: m.id }, data: { shopifyStatus: "FAILED", shopifyError: message.slice(0, 500) } });
      result.failed++;
      result.lastError = message;
      // Collegamento assente o permessi mancanti: inutile insistere con gli altri adesso.
      if (/non raggiungibile|rifiutato l'accesso|credenziali|access denied/i.test(message)) break;
    }
  }
  return result;
}

async function adjust(cfg: ShopifyConfig, location: string, inventoryItemId: string, delta: number, reason: string, ref: string, key: string) {
  const data = await shopifyGraphql<{ inventoryAdjustQuantities: { userErrors: { message: string; code: string | null }[] } }>(cfg, ADJUST, {
    input: {
      reason,
      name: "available",
      referenceDocumentUri: ref,
      changes: [{ delta, inventoryItemId, locationId: location, changeFromQuantity: null }],
    },
    key,
  });
  const errors = data.inventoryAdjustQuantities.userErrors;
  if (errors.length) throw new DomainError(`Shopify: ${errors.map((e) => e.message).join("; ").slice(0, 300)}`);
}

/**
 * Allinea su Shopify le quantità delle varianti indicate (o di tutte quelle collegate) alla
 * giacenza del gestionale. Le varianti restano bloccate durante l'invio, così una vendita in
 * cassa nello stesso istante aspetta e viene poi inviata come variazione.
 * I movimenti non ancora inviati di queste varianti vengono segnati come "compresi".
 */
export async function setAbsoluteStock(db: Db, variantIds?: string[]): Promise<number> {
  const cfg = shopifyConfig();
  if (!cfg) throw new DomainError("Shopify non è collegato.");
  const location = await locationId(cfg);
  const linked = await db.productVariant.findMany({
    where: { shopifyInventoryItemId: { not: null }, ...(variantIds ? { id: { in: variantIds } } : {}) },
    select: { id: true },
    orderBy: { id: "asc" },
  });
  let done = 0;
  for (let i = 0; i < linked.length; i += 100) {
    const ids = linked.slice(i, i + 100).map((v) => v.id);
    await db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "ProductVariant" WHERE "id" = ANY(${ids}::uuid[]) ORDER BY "id" FOR UPDATE`;
        const rows = await tx.productVariant.findMany({ where: { id: { in: ids } }, select: { id: true, stock: true, shopifyInventoryItemId: true, shopifyLinkedAt: true } });
        const data = await shopifyGraphql<{ inventorySetQuantities: { userErrors: { message: string }[] } }>(cfg, SET_QTY, {
          input: {
            name: "available",
            reason: "correction",
            referenceDocumentUri: `gestionale://12district/allineamento/${new Date().toISOString()}`,
            quantities: rows.map((v) => ({ inventoryItemId: v.shopifyInventoryItemId!, locationId: location, quantity: Math.max(v.stock, 0), changeFromQuantity: null })),
          },
          key: randomUUID(),
        });
        const errors = data.inventorySetQuantities.userErrors;
        if (errors.length) throw new DomainError(`Shopify: ${errors.map((e) => e.message).join("; ").slice(0, 300)}`);
        await tx.stockMovement.updateMany({
          where: { variantId: { in: ids }, type: { not: "ONLINE" }, OR: [{ shopifyStatus: null }, { shopifyStatus: "FAILED" }, { shopifyStatus: "SENDING" }] },
          data: { shopifyStatus: "SKIPPED", shopifyError: "Compreso nell'allineamento delle quantità" },
        });
        const now = new Date();
        await tx.productVariant.updateMany({ where: { id: { in: rows.filter((r) => !r.shopifyLinkedAt).map((r) => r.id) } }, data: { shopifyLinkedAt: now } });
      },
      { timeout: 30_000, maxWait: 10_000 },
    );
    done += ids.length;
  }
  return done;
}
