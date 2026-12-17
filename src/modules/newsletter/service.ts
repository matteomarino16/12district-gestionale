import { z } from "zod";
import { DomainError } from "@/lib/action-result";
import { audit } from "@/lib/audit";
import type { Db } from "@/lib/db/client";
import { getEnv } from "@/lib/env";
import { sendBatch } from "@/lib/mail/resend";
import { optionalText, requiredText } from "@/lib/validation/common";
import { renderEmail, type EmailContent, type EmailContext } from "./render";
import { TEMPLATES } from "./templates";

const httpsUrl = optionalText(1000).refine((v) => v === null || /^https:\/\/\S+$/i.test(v), "Il link deve iniziare con https://");

export const campaignInputSchema = z.object({
  title: requiredText("Nome della mail", 120),
  subject: z.string().trim().max(200, "Massimo 200 caratteri"),
  preheader: optionalText(200),
  body: z.string().max(20_000, "Testo troppo lungo"),
  imageUrl: httpsUrl,
  buttonText: optionalText(60),
  buttonUrl: httpsUrl,
});
export type CampaignInput = z.infer<typeof campaignInputSchema>;

/** Dati del negozio usati nella grafica della mail. */
export function emailBrand() {
  const env = getEnv();
  return {
    storeName: env.STORE_NAME,
    logoUrl: `${env.APP_URL.replace(/\/$/, "")}/brand/logo-12district.png`,
    storeAddress: env.STORE_ADDRESS ?? null,
    siteUrl: env.STORE_WEBSITE ?? null,
  };
}

export function unsubscribeUrl(token: string): string {
  return `${getEnv().APP_URL.replace(/\/$/, "")}/disiscriviti/${token}`;
}

export async function newsletterAudience(db: Db) {
  return db.customer.count({ where: { newsletter: true, email: { not: null } } });
}

export async function createCampaign(db: Db, userId: string, templateId: string) {
  const t = TEMPLATES.find((x) => x.id === templateId) ?? TEMPLATES[0];
  const site = getEnv().STORE_WEBSITE ?? null;
  const c = await db.campaign.create({
    data: {
      title: t.title,
      subject: t.subject,
      preheader: t.preheader || null,
      body: t.body,
      buttonText: t.buttonText && site ? t.buttonText : null,
      buttonUrl: t.buttonText && site ? site : null,
    },
  });
  await audit(db, { userId, action: "campaign.create", entityType: "Campaign", entityId: c.id, summary: c.title });
  return c;
}

async function draft(db: Db, id: string) {
  const c = await db.campaign.findUnique({ where: { id } });
  if (!c) throw new DomainError("Mail non trovata.");
  if (c.status !== "DRAFT") throw new DomainError("Questa mail è già stata inviata e non si può più modificare. Duplicala per riusarla.");
  return c;
}

export async function updateCampaign(db: Db, id: string, input: CampaignInput) {
  await draft(db, id);
  await db.campaign.update({ where: { id }, data: input });
}

export async function deleteCampaign(db: Db, userId: string, id: string) {
  const c = await draft(db, id);
  await db.campaign.delete({ where: { id } });
  await audit(db, { userId, action: "campaign.delete", entityType: "Campaign", entityId: id, summary: c.title });
}

export async function duplicateCampaign(db: Db, userId: string, id: string) {
  const c = await db.campaign.findUnique({ where: { id } });
  if (!c) throw new DomainError("Mail non trovata.");
  const copy = await db.campaign.create({
    data: { title: `${c.title} (copia)`, subject: c.subject, preheader: c.preheader, body: c.body, imageUrl: c.imageUrl, buttonText: c.buttonText, buttonUrl: c.buttonUrl },
  });
  await audit(db, { userId, action: "campaign.create", entityType: "Campaign", entityId: copy.id, summary: copy.title });
  return copy;
}

export async function listCampaigns(db: Db) {
  const campaigns = await db.campaign.findMany({ orderBy: { createdAt: "desc" } });
  const counts = await db.campaignSend.groupBy({ by: ["campaignId", "status"], _count: { _all: true } });
  return campaigns.map((c) => {
    const of = (s: string) => counts.find((x) => x.campaignId === c.id && x.status === s)?._count._all ?? 0;
    return { ...c, sent: of("SENT"), failed: of("FAILED"), pending: of("PENDING") };
  });
}

export async function campaignProgress(db: Db, id: string) {
  const counts = await db.campaignSend.groupBy({ by: ["status"], where: { campaignId: id }, _count: { _all: true } });
  const of = (s: string) => counts.find((x) => x.status === s)?._count._all ?? 0;
  return { sent: of("SENT"), failed: of("FAILED"), pending: of("PENDING") };
}

function checkReady(c: EmailContent) {
  if (!c.subject.trim()) throw new DomainError("Scrivi l'oggetto della mail.");
  if (!c.body.trim()) throw new DomainError("Scrivi il testo della mail.");
}

/** Mail di prova a un indirizzo qualsiasi (es. il proprio), con un nome di esempio. */
export async function sendTest(db: Db, id: string, to: string) {
  const c = await db.campaign.findUnique({ where: { id } });
  if (!c) throw new DomainError("Mail non trovata.");
  checkReady(c);
  const ctx: EmailContext = { ...emailBrand(), firstName: "Giulia", unsubscribeUrl: unsubscribeUrl("prova") };
  const m = renderEmail(c, ctx);
  await sendBatch([{ to, subject: `[PROVA] ${m.subject}`, html: m.html, text: m.text }]);
}

/**
 * Prepara l'invio: fissa l'elenco dei destinatari (iscritti con email) e blocca la mail.
 * Gli invii veri avvengono a blocchi con `processCampaign`, che si può richiamare finché ne restano.
 */
export async function startCampaign(db: Db, userId: string, id: string) {
  return db.$transaction(async (tx) => {
    const c = await tx.campaign.findUnique({ where: { id } });
    if (!c) throw new DomainError("Mail non trovata.");
    if (c.status === "SENT") throw new DomainError("Questa mail è già stata inviata.");
    checkReady(c);
    if (c.status === "DRAFT") {
      const recipients = await tx.customer.findMany({ where: { newsletter: true, email: { not: null } }, select: { id: true, email: true, firstName: true } });
      if (recipients.length === 0) throw new DomainError("Nessun cliente è iscritto alla newsletter.");
      await tx.campaignSend.createMany({
        data: recipients.map((r) => ({ campaignId: id, customerId: r.id, email: r.email!, firstName: r.firstName })),
        skipDuplicates: true,
      });
      await tx.campaign.update({ where: { id }, data: { status: "SENDING" } });
      await audit(tx, { userId, action: "campaign.send", entityType: "Campaign", entityId: id, summary: `${c.title} · ${recipients.length} destinatari` });
    }
  });
}

const BATCH = 100;

/** Invia i destinatari in attesa, a blocchi da 100, entro `budgetMs`. */
export async function processCampaign(db: Db, id: string, budgetMs = 40_000, send = sendBatch) {
  const started = Date.now();
  const c = await db.campaign.findUnique({ where: { id } });
  if (!c) throw new DomainError("Mail non trovata.");
  if (c.status === "DRAFT") throw new DomainError("La mail non è ancora stata avviata.");
  const brand = emailBrand();
  while (Date.now() - started < budgetMs) {
    const batch = await db.campaignSend.findMany({
      where: { campaignId: id, status: "PENDING" },
      include: { customer: { select: { newsletter: true, unsubscribeToken: true } } },
      orderBy: { id: "asc" },
      take: BATCH,
    });
    if (batch.length === 0) break;
    // Chi si è disiscritto nel frattempo non riceve la mail.
    const gone = batch.filter((s) => !s.customer?.newsletter);
    if (gone.length) await db.campaignSend.updateMany({ where: { id: { in: gone.map((s) => s.id) } }, data: { status: "FAILED", error: "Disiscritto prima dell'invio" } });
    const ok = batch.filter((s) => s.customer?.newsletter);
    if (ok.length) {
      const messages = ok.map((s) => {
        const url = unsubscribeUrl(s.customer!.unsubscribeToken);
        const m = renderEmail(c, { ...brand, firstName: s.firstName, unsubscribeUrl: url });
        return { to: s.email, subject: m.subject, html: m.html, text: m.text, unsubscribeUrl: url };
      });
      try {
        await send(messages, `${id}-${ok[0].id}-${ok.length}`);
        await db.campaignSend.updateMany({ where: { id: { in: ok.map((s) => s.id) } }, data: { status: "SENT", sentAt: new Date(), error: null } });
      } catch (err) {
        if (err instanceof DomainError) {
          // Errore di configurazione o limite: i destinatari restano in attesa e si può riprendere.
          return { ...(await campaignProgress(db, id)), error: err.message };
        }
        throw err;
      }
    }
    if (batch.length < BATCH) break;
    await new Promise((r) => setTimeout(r, 600));
  }
  const progress = await campaignProgress(db, id);
  if (progress.pending === 0 && c.status !== "SENT") await db.campaign.update({ where: { id }, data: { status: "SENT", sentAt: new Date() } });
  return { ...progress, error: null as string | null };
}
