import { timingSafeEqual } from "node:crypto";

/** Verifica "Authorization: Bearer <CRON_SECRET>" in tempo costante. */
export function isCronAuthorized(request: Request, secret: string): boolean {
  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(request.headers.get("authorization") ?? "");
  return received.length === expected.length && timingSafeEqual(received, expected);
}
