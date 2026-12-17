import "server-only";
import type { DbTx } from "@/lib/db/client";

/** Chiavi delle impostazioni interne usate dal collegamento Shopify. */
export const SETTING = {
  /** Ultimo aggiornamento degli ordini già importato (ISO). */
  ordersCursor: "shopify.orders.cursor",
  /** Da quando gli ordini online scaricano il magazzino (ISO): quelli precedenti sono solo in elenco. */
  ordersTrackingSince: "shopify.orders.trackingSince",
  /** Ultima importazione degli ordini riuscita (ISO). */
  ordersLastSync: "shopify.orders.lastSync",
  /** Ultimo "Aggiorna tutto" riuscito (ISO). */
  lastFullUpdate: "shopify.lastFullUpdate",
  /** Indirizzo a cui Shopify invia gli avvisi degli ordini (vuoto = non attivi). */
  webhookUri: "shopify.webhook.uri",
} as const;

export async function getSetting(db: DbTx, key: string): Promise<string | null> {
  return (await db.appSetting.findUnique({ where: { key } }))?.value ?? null;
}

export async function setSetting(db: DbTx, key: string, value: string): Promise<void> {
  await db.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

export async function getSettings(db: DbTx, keys: string[]): Promise<Record<string, string | null>> {
  const rows = await db.appSetting.findMany({ where: { key: { in: keys } } });
  return Object.fromEntries(keys.map((k) => [k, rows.find((r) => r.key === k)?.value ?? null]));
}
