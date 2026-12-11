import { prisma } from "@/lib/db/client";
import { isCronAuthorized } from "@/lib/auth/cron-auth";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

/**
 * Tiene "sveglio" il database: Neon (piano gratuito) si spegne dopo 5 minuti di inattività
 * e il primo accesso successivo richiede circa un secondo. Un servizio di cron esterno può
 * chiamare questo endpoint ogni 4 minuti nelle ore di lavoro. Esegue solo "SELECT 1".
 */
export async function GET(request: Request) {
  const secret = getEnv().CRON_SECRET;
  if (!secret) return Response.json({ error: "Cron non configurato" }, { status: 503 });
  if (!isCronAuthorized(request, secret)) return Response.json({ error: "Non autorizzato" }, { status: 401 });
  const started = performance.now();
  await prisma.$queryRaw`SELECT 1`;
  return Response.json({ ok: true, dbMs: Math.round(performance.now() - started) }, { headers: { "Cache-Control": "no-store" } });
}
