import { after } from "next/server";
import { prisma } from "@/lib/db/client";
import { getEnv } from "@/lib/env";
import { verifyShopifyWebhook } from "@/lib/shopify/webhook";
import { importShopifyOrder } from "@/modules/shopify/orders";
import { queueShopifyPush } from "@/modules/shopify/schedule";

export const dynamic = "force-dynamic";

/**
 * Avvisi di Shopify (ordine creato o modificato). La firma si verifica con il segreto
 * dell'app; poi l'ordine si rilegge da Shopify (non ci si fida del contenuto dell'avviso)
 * e si scarica il magazzino.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  const env = getEnv();
  if (!verifyShopifyWebhook(raw, request.headers.get("x-shopify-hmac-sha256"), env.SHOPIFY_CLIENT_SECRET)) {
    return Response.json({ error: "Firma non valida" }, { status: 401 });
  }
  const shop = request.headers.get("x-shopify-shop-domain");
  if (env.SHOPIFY_STORE_DOMAIN && shop && shop !== env.SHOPIFY_STORE_DOMAIN.replace(/^https?:\/\//, "").replace(/\/.*$/, "")) {
    return Response.json({ ok: true, ignored: "altro negozio" });
  }
  let payload: { admin_graphql_api_id?: unknown; id?: unknown };
  try {
    payload = JSON.parse(raw) as typeof payload;
  } catch {
    return Response.json({ error: "Corpo non valido" }, { status: 400 });
  }
  const gid =
    typeof payload.admin_graphql_api_id === "string" && payload.admin_graphql_api_id.startsWith("gid://shopify/Order/")
      ? payload.admin_graphql_api_id
      : typeof payload.id === "number" || typeof payload.id === "string"
        ? `gid://shopify/Order/${payload.id}`
        : null;
  if (!gid) return Response.json({ ok: true, ignored: "nessun ordine" });
  // Shopify vuole una risposta entro pochi secondi: l'importazione avviene subito dopo.
  after(async () => {
    try {
      await importShopifyOrder(prisma, gid);
    } catch (err) {
      console.error("Shopify webhook: importazione ordine non riuscita", err);
    }
  });
  queueShopifyPush();
  return Response.json({ ok: true });
}
