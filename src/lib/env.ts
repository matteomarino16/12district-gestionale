import { z } from "zod";

const booleanish = z
  .enum(["true", "false", "auto"])
  .default("auto");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url(),
  APP_URL: z.string().url().default("http://localhost:3000"),
  APP_TIMEZONE: z.string().default("Europe/Rome"),
  /** Durata di inattività dopo la quale la sessione scade (ore). */
  SESSION_IDLE_HOURS: z.coerce.number().int().positive().default(168),
  /** Durata massima assoluta di una sessione (giorni). */
  SESSION_ABSOLUTE_DAYS: z.coerce.number().int().positive().default(30),
  /** "auto" = Secure se APP_URL è https. */
  COOKIE_SECURE: booleanish,
  /** Se "true", l'IP client viene letto da X-Forwarded-For (solo dietro un reverse proxy fidato). */
  TRUST_PROXY: z.enum(["true", "false"]).default("false"),
  /** Vercel Blob: dove si salvano le foto degli articoli. Se manca (in locale) si usa storage/foto. */
  BLOB_READ_WRITE_TOKEN: z.string().optional(),
  UPLOAD_DIR: z.string().default("./storage/documents"),
  BACKUP_DIR: z.string().default("./backups"),
  /** Segreto condiviso con il cron di Vercel (Authorization: Bearer …). Almeno 32 caratteri. */
  CRON_SECRET: z.string().min(32).optional(),
  /** Nome del negozio stampato su etichette e scontrini. */
  STORE_NAME: z.string().default("12 District"),
  /** Shopify (facoltativo): dominio nomenegozio.myshopify.com e credenziali dell'app. */
  SHOPIFY_STORE_DOMAIN: z.string().optional(),
  SHOPIFY_CLIENT_ID: z.string().optional(),
  SHOPIFY_CLIENT_SECRET: z.string().optional(),
  SHOPIFY_ADMIN_TOKEN: z.string().optional(),
  /** Sede di magazzino Shopify dove scrivere le quantità (se vuoto: la prima sede attiva). */
  SHOPIFY_LOCATION_ID: z.string().optional(),
  SHOPIFY_API_VERSION: z.string().default("2026-10"),
  /** Indirizzo del negozio, stampato in fondo alle mail della newsletter. */
  STORE_ADDRESS: z.string().optional(),
  /** Sito del negozio (es. https://www.12district.com): link del logo e dei pulsanti nelle mail. */
  STORE_WEBSITE: z.string().url().optional(),
  /** Newsletter: chiave API di Resend e mittente (es. "12 District <news@12district.com>"). */
  RESEND_API_KEY: z.string().optional(),
  NEWSLETTER_FROM: z.string().optional(),
  /** Indirizzo a cui arrivano le risposte dei clienti (facoltativo). */
  NEWSLETTER_REPLY_TO: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | undefined;

export function getEnv(): Env {
  if (cached) return cached;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    // Riporta solo i nomi delle variabili non valide, mai i valori.
    const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Configurazione non valida: controlla le variabili d'ambiente ${fields}`);
  }
  cached = parsed.data;
  return cached;
}

export function isSecureCookie(env: Env = getEnv()): boolean {
  if (env.COOKIE_SECURE === "auto") return env.APP_URL.startsWith("https://");
  return env.COOKIE_SECURE === "true";
}
