import "server-only";
import { DomainError } from "@/lib/action-result";
import { getEnv } from "@/lib/env";

/**
 * Client minimo per la Admin GraphQL API di Shopify.
 *
 * Credenziali (variabili d'ambiente, mai nel codice):
 * - SHOPIFY_STORE_DOMAIN     es. nomenegozio.myshopify.com
 * - SHOPIFY_CLIENT_ID + SHOPIFY_CLIENT_SECRET  app creata nel Dev Dashboard di Shopify
 *   (il token si ottiene in automatico e dura 24 ore), oppure
 * - SHOPIFY_ADMIN_TOKEN      token "shpat_…" di una vecchia app personalizzata creata dall'admin.
 */
export type ShopifyConfig = { domain: string; apiVersion: string; adminToken?: string; clientId?: string; clientSecret?: string; locationId?: string };

export function shopifyConfig(): ShopifyConfig | null {
  const env = getEnv();
  const domain = env.SHOPIFY_STORE_DOMAIN?.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (!domain) return null;
  const hasToken = Boolean(env.SHOPIFY_ADMIN_TOKEN);
  const hasClient = Boolean(env.SHOPIFY_CLIENT_ID && env.SHOPIFY_CLIENT_SECRET);
  if (!hasToken && !hasClient) return null;
  return {
    domain,
    apiVersion: env.SHOPIFY_API_VERSION,
    adminToken: env.SHOPIFY_ADMIN_TOKEN,
    clientId: env.SHOPIFY_CLIENT_ID,
    clientSecret: env.SHOPIFY_CLIENT_SECRET,
    locationId: env.SHOPIFY_LOCATION_ID,
  };
}

let cachedToken: { value: string; expiresAt: number; domain: string } | null = null;

async function accessToken(cfg: ShopifyConfig): Promise<string> {
  if (!cfg.domain.endsWith(".myshopify.com")) {
    throw new DomainError(
      `SHOPIFY_STORE_DOMAIN è "${cfg.domain}": serve l'indirizzo interno che finisce con .myshopify.com (Shopify → Impostazioni → Domini), non il dominio del sito.`,
    );
  }
  if (cfg.adminToken) return cfg.adminToken;
  if (cachedToken && cachedToken.domain === cfg.domain && cachedToken.expiresAt > Date.now()) return cachedToken.value;
  const res = await fetch(`https://${cfg.domain}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ grant_type: "client_credentials", client_id: cfg.clientId!, client_secret: cfg.clientSecret! }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => null)) as { access_token?: string; expires_in?: number; error_description?: string; error?: string } | null;
  if (!res.ok || !body?.access_token) {
    throw new DomainError(`Shopify non ha accettato le credenziali dell'app (${body?.error_description ?? body?.error ?? res.status}). Controlla client ID/secret e che l'app sia installata sul negozio.`);
  }
  // Rinnovo 10 minuti prima della scadenza (24 ore).
  cachedToken = { value: body.access_token, domain: cfg.domain, expiresAt: Date.now() + ((body.expires_in ?? 86_399) - 600) * 1000 };
  return body.access_token;
}

export async function shopifyGraphql<T>(cfg: ShopifyConfig, query: string, variables: Record<string, unknown> = {}, retried = false): Promise<T> {
  const token = await accessToken(cfg);
  let res: Response;
  try {
    res = await fetch(`https://${cfg.domain}/admin/api/${cfg.apiVersion}/graphql.json`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": token },
      body: JSON.stringify({ query, variables }),
      cache: "no-store",
    });
  } catch {
    throw new DomainError("Shopify non raggiungibile: controlla la connessione e il dominio del negozio.");
  }
  if (res.status === 401 || res.status === 403) {
    if (!cfg.adminToken) cachedToken = null;
    throw new DomainError("Shopify ha rifiutato l'accesso: controlla i permessi dell'app (prodotti, magazzino, sedi, pubblicazioni).");
  }
  if (res.status === 404) throw new DomainError("Negozio Shopify non trovato: controlla SHOPIFY_STORE_DOMAIN.");
  const body = (await res.json().catch(() => null)) as { data?: T; errors?: { message: string }[] } | null;
  if (!res.ok || !body) throw new DomainError(`Errore Shopify (${res.status}).`);
  if (body.errors?.length) {
    // Permessi dell'app cambiati (nuova versione rilasciata): il token in memoria ha ancora i vecchi
    // permessi. Se ne chiede uno nuovo e si riprova una volta sola.
    const denied = body.errors.some((e) => /access denied|access scope/i.test(e.message));
    if (denied && !cfg.adminToken && !retried) {
      cachedToken = null;
      return shopifyGraphql<T>(cfg, query, variables, true);
    }
    throw new DomainError(`Errore Shopify: ${body.errors.map((e) => e.message).join("; ").slice(0, 300)}`);
  }
  return body.data as T;
}
