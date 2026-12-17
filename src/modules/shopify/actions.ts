"use server";

import { revalidatePath } from "next/cache";
import type { SimpleActionResult } from "@/components/common/confirm-action";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { uuid } from "@/lib/validation/common";
import { syncProductToShopify, testShopifyConnection } from "./service";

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
