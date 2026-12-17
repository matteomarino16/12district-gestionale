"use server";

import { revalidatePath } from "next/cache";
import type { SimpleActionResult } from "@/components/common/confirm-action";
import { DomainError } from "@/lib/action-result";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { uuid } from "@/lib/validation/common";
import { importShopifyOrders } from "./orders";
import { syncProductToShopify, testShopifyConnection } from "./service";
import { pushPendingStock } from "./stock";
import { MAX_PRODUCTS_PER_RUN, updateEverything } from "./update-all";

const MAX_PER_CLICK = 40;

/** Carica su Shopify gli articoli indicati, oppure (se `ids` è vuoto) tutti quelli spuntati per Shopify. */
export async function syncToShopifyAction(ids: string[]): Promise<SimpleActionResult> {
  const user = await requireUser();
  let list = (Array.isArray(ids) ? ids : []).filter((i) => uuid.safeParse(i).success);
  if (list.length === 0) {
    list = (await prisma.product.findMany({ where: { shopifySync: true, archived: false }, select: { id: true }, orderBy: { internalCode: "asc" } })).map((p) => p.id);
  }
  if (list.length === 0) return { ok: false, error: "Nessun articolo da caricare: spunta \"Shopify\" sugli articoli." };
  const batch = list.slice(0, MAX_PER_CLICK);
  let done = 0;
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const id of batch) {
    const res = await syncProductToShopify(prisma, user.id, id);
    if (res.ok) {
      done++;
      if (res.warning) warnings.push(res.warning);
    } else {
      errors.push(res.error);
      // Credenziali o collegamento mancanti: inutile continuare con gli altri.
      if (/non è ancora collegato|credenziali|rifiutato l'accesso|non raggiungibile|non trovato: controlla/i.test(res.error)) break;
    }
  }
  revalidatePath("/", "layout");
  const rest = list.length - batch.length;
  if (done === 0) return { ok: false, error: errors[0] ?? "Caricamento non riuscito." };
  const parts = [`${done === 1 ? "1 articolo caricato" : `${done} articoli caricati`} su Shopify`];
  if (errors.length) parts.push(`${errors.length} con errore (${errors[0]})`);
  if (warnings.length) parts.push(warnings[0]);
  if (rest > 0) parts.push(`ne restano ${rest}: premi di nuovo per continuare`);
  return { ok: true, message: parts.join(" · ") };
}

export async function testShopifyAction(): Promise<SimpleActionResult> {
  await requireUser();
  const res = await testShopifyConnection();
  return res.ok ? { ok: true, message: `Collegato a "${res.shop}" · magazzino: ${res.location}` } : { ok: false, error: res.error };
}

function errorText(err: unknown): string {
  if (err instanceof DomainError) return err.message;
  console.error("Shopify", err);
  return "Errore imprevisto: riprova tra poco.";
}

/** "Aggiorna tutto": ordini online, articoli sul sito e quantità. `offset` per i lotti successivi. */
export async function updateAllShopifyAction(offset = 0): Promise<SimpleActionResult & { nextOffset?: number }> {
  const user = await requireUser();
  try {
    const r = await updateEverything(prisma, user.id, Math.max(0, Math.floor(Number(offset) || 0)));
    revalidatePath("/", "layout");
    const parts = [
      `${r.products === 1 ? "1 articolo aggiornato" : `${r.products} articoli aggiornati`} sul sito`,
      `${r.variantsAligned} quantità allineate`,
      r.ordersImported ? `${r.ordersImported} ordini online letti (${r.piecesFromOrders} pz scaricati)` : "nessun ordine online nuovo",
    ];
    if (r.productErrors.length) parts.push(`${r.productErrors.length} articoli con errore (${r.productErrors[0]})`);
    if (r.warnings.length) parts.push(r.warnings[0]);
    if (r.productsLeft > 0) parts.push(`ne restano ${r.productsLeft}: continuo…`);
    if (r.products === 0 && r.productErrors.length) return { ok: false, error: parts.join(" · ") };
    return { ok: true, message: parts.join(" · "), nextOffset: r.productsLeft > 0 ? offset + MAX_PRODUCTS_PER_RUN : undefined };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}

/** Legge subito gli ordini online nuovi e scarica il magazzino. */
export async function importOrdersAction(): Promise<SimpleActionResult> {
  await requireUser();
  try {
    const r = await importShopifyOrders(prisma);
    revalidatePath("/", "layout");
    return { ok: true, message: r.orders ? `${r.orders} ordini letti · ${r.moved} pz scaricati dal magazzino` : "Nessun ordine nuovo" };
  } catch (err) {
    return { ok: false, error: errorText(err) };
  }
}

/** Riprova a inviare le variazioni di magazzino non riuscite. */
export async function retryStockPushAction(): Promise<SimpleActionResult> {
  await requireUser();
  const r = await pushPendingStock(prisma, { includeExhausted: true });
  revalidatePath("/shopify");
  if (r.sent === 0 && r.failed === 0) return { ok: true, message: r.lastError ? r.lastError : "Niente da inviare: è tutto allineato" };
  if (r.failed) return { ok: false, error: `${r.sent} inviati, ${r.failed} ancora in errore: ${r.lastError ?? ""}` };
  return { ok: true, message: `${r.sent} variazioni inviate a Shopify` };
}
