import "server-only";
import { DomainError } from "@/lib/action-result";
import { getEnv } from "@/lib/env";

/**
 * Invio email tramite Resend (https://resend.com), aggiungibile da Vercel → Integrations.
 * Variabili: RESEND_API_KEY, NEWSLETTER_FROM, NEWSLETTER_REPLY_TO (facoltativa).
 */
export type MailMessage = { to: string; subject: string; html: string; text: string; unsubscribeUrl?: string };

export function mailConfigured(): boolean {
  const env = getEnv();
  return !!env.RESEND_API_KEY && !!env.NEWSLETTER_FROM;
}

/** Al massimo 100 messaggi per chiamata (limite di Resend). Restituisce gli id assegnati, nello stesso ordine. */
export async function sendBatch(messages: MailMessage[], idempotencyKey?: string): Promise<string[]> {
  const env = getEnv();
  if (!env.RESEND_API_KEY || !env.NEWSLETTER_FROM) {
    throw new DomainError("L'invio delle mail non è ancora attivo: mancano RESEND_API_KEY e NEWSLETTER_FROM (vedi Impostazioni → Newsletter).");
  }
  if (messages.length === 0) return [];
  if (messages.length > 100) throw new Error("sendBatch: massimo 100 messaggi");
  const payload = messages.map((m) => ({
    from: env.NEWSLETTER_FROM,
    to: [m.to],
    subject: m.subject,
    html: m.html,
    text: m.text,
    ...(env.NEWSLETTER_REPLY_TO ? { reply_to: env.NEWSLETTER_REPLY_TO } : {}),
    ...(m.unsubscribeUrl ? { headers: { "List-Unsubscribe": `<${m.unsubscribeUrl}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
  }));
  let res: Response;
  try {
    res = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: JSON.stringify(payload),
      cache: "no-store",
    });
  } catch {
    throw new DomainError("Servizio email non raggiungibile: controlla la connessione e riprova.");
  }
  const body = (await res.json().catch(() => null)) as { data?: { id: string }[]; message?: string } | null;
  if (!res.ok) {
    if (res.status === 401 || res.status === 403) throw new DomainError(`Resend ha rifiutato la chiave o il mittente: ${body?.message ?? res.status}. Controlla RESEND_API_KEY e che il dominio del mittente sia verificato.`);
    if (res.status === 429) {
      const daily = /daily|quota/i.test(body?.message ?? "");
      throw new DomainError(
        daily
          ? "Raggiunto il limite di mail per oggi del piano Resend (gratis: 100 al giorno). Domani premi \"Riprendi invio\": continua da dove si era fermato, senza doppioni."
          : "Troppe mail in poco tempo: riprova tra un minuto, l'invio riprende da dove si era fermato.",
      );
    }
    throw new DomainError(`Invio non riuscito: ${body?.message ?? `errore ${res.status}`}`);
  }
  return (body?.data ?? []).map((d) => d.id);
}
