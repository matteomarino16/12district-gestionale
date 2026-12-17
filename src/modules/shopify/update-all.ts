import "server-only";
import { DomainError } from "@/lib/action-result";
import { audit } from "@/lib/audit";
import type { Db } from "@/lib/db/client";
import { shopifyConfig } from "@/lib/shopify/client";
import { ensureOrderWebhooks, importShopifyOrders } from "./orders";
import { syncProductToShopify } from "./service";
import { SETTING, setSetting } from "./settings";
import { pushPendingStock, setAbsoluteStock } from "./stock";

export const MAX_PRODUCTS_PER_RUN = 40;

export type UpdateAllResult = {
  ordersImported: number;
  piecesFromOrders: number;
  products: number;
  productErrors: string[];
  productsLeft: number;
  variantsAligned: number;
  warnings: string[];
};

/**
 * "Aggiorna tutto":
 * 1. attiva gli avvisi degli ordini (se mancano);
 * 2. importa gli ordini online e scarica il magazzino;
 * 3. carica/aggiorna sul sito gli articoli spuntati (testi, prezzi, taglie, foto);
 * 4. porta le quantità su Shopify uguali a quelle del gestionale.
 */
export async function updateEverything(db: Db, userId: string, offset = 0): Promise<UpdateAllResult> {
  if (!shopifyConfig()) throw new DomainError("Shopify non è collegato: mancano le credenziali (vedi Impostazioni).");
  const warnings: string[] = [];

  const hooks = await ensureOrderWebhooks(db);
  if (!hooks.ok) warnings.push(`Avvisi ordini non attivi: ${hooks.error}`);

  // Prima gli ordini: le quantità allineate al punto 4 devono già tenerne conto.
  const orders = await importShopifyOrders(db);

  const all = await db.product.findMany({ where: { shopifySync: true, archived: false }, select: { id: true }, orderBy: { internalCode: "asc" } });
  const batch = all.slice(offset, offset + MAX_PRODUCTS_PER_RUN);
  const productErrors: string[] = [];
  let products = 0;
  for (const p of batch) {
    const res = await syncProductToShopify(db, userId, p.id);
    if (res.ok) {
      products++;
      if (res.warning) warnings.push(res.warning);
    } else {
      productErrors.push(res.error);
      if (/non è ancora collegato|credenziali|rifiutato l'accesso|non raggiungibile/i.test(res.error)) break;
    }
  }

  // Ordini arrivati durante il caricamento, poi allineamento completo delle quantità.
  const late = await importShopifyOrders(db);
  const variantsAligned = await setAbsoluteStock(db);
  await pushPendingStock(db);

  const result: UpdateAllResult = {
    ordersImported: orders.orders + late.orders,
    piecesFromOrders: orders.moved + late.moved,
    products,
    productErrors,
    productsLeft: Math.max(all.length - offset - batch.length, 0),
    variantsAligned,
    warnings,
  };
  await setSetting(db, SETTING.lastFullUpdate, new Date().toISOString());
  await audit(db, {
    userId,
    action: "shopify.update_all",
    entityType: "Shopify",
    summary: `${products} articoli, ${variantsAligned} quantità, ${result.ordersImported} ordini`,
    data: { ...result, productErrors: productErrors.slice(0, 5), warnings: warnings.slice(0, 5) },
  });
  return result;
}
