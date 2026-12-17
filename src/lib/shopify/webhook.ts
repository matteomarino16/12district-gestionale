import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Verifica la firma di un avviso (webhook) di Shopify: HMAC-SHA256 del corpo grezzo con il
 * segreto dell'app, in base64, nell'intestazione X-Shopify-Hmac-Sha256.
 */
export function verifyShopifyWebhook(rawBody: string, hmacHeader: string | null, secret: string | undefined): boolean {
  if (!hmacHeader || !secret) return false;
  const expected = createHmac("sha256", secret).update(rawBody, "utf8").digest();
  let received: Buffer;
  try {
    received = Buffer.from(hmacHeader, "base64");
  } catch {
    return false;
  }
  return received.length === expected.length && timingSafeEqual(received, expected);
}
