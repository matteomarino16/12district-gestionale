import "server-only";
import { after } from "next/server";
import { prisma } from "@/lib/db/client";
import { shopifyConfig } from "@/lib/shopify/client";
import { pushPendingStock } from "./stock";

/**
 * Dopo una vendita, un carico o una rettifica: invia le variazioni di magazzino a Shopify
 * subito dopo aver risposto, così la cassa non aspetta Shopify. Se Shopify non risponde,
 * i movimenti restano in attesa e partono al giro successivo (o con "Riprova" / "Aggiorna tutto").
 */
export function queueShopifyPush(): void {
  if (!shopifyConfig()) return;
  after(async () => {
    try {
      const res = await pushPendingStock(prisma);
      if (res.failed) console.warn(`Shopify: ${res.failed} variazioni di magazzino non inviate (${res.lastError ?? "errore"})`);
    } catch (err) {
      console.error("Shopify stock push", err);
    }
  });
}
