import type { Metadata } from "next";
import Link from "next/link";
import { MailIcon } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { CountStat } from "@/components/common/stat-card";
import { StatusBadge } from "@/components/common/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { formatDateTime } from "@/lib/format";
import { mailConfigured } from "@/lib/mail/resend";
import { createCampaignAction } from "@/modules/newsletter/actions";
import { CAMPAIGN_STATUS } from "@/modules/newsletter/labels";
import { listCampaigns, newsletterAudience } from "@/modules/newsletter/service";
import { TEMPLATES } from "@/modules/newsletter/templates";

export const metadata: Metadata = { title: "Newsletter" };

export default async function NewsletterPage() {
  await requireUser();
  const [campaigns, audience] = await Promise.all([listCampaigns(prisma), newsletterAudience(prisma)]);
  const ready = mailConfigured();
  return (
    <>
      <PageHeader title="Newsletter" description="Prepara le mail per i clienti iscritti, provale e inviale a tutti" />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <CountStat label="Clienti iscritti" value={audience} hint={<Link href="/clienti?newsletter=si" className="underline">Vedi elenco</Link>} />
        <CountStat label="Mail inviate" value={campaigns.filter((c) => c.status === "SENT").length} />
      </div>
      {!ready && (
        <div className="mb-6 rounded-3xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
          <p className="font-medium">L&apos;invio delle mail non è ancora attivo.</p>
          <p className="text-muted-foreground">
            Puoi già scrivere e preparare le mail. Per inviarle va collegato il servizio email: vedi{" "}
            <Link href="/impostazioni#newsletter" className="underline">
              Impostazioni → Newsletter
            </Link>
            .
          </p>
        </div>
      )}
      <div className="glass mb-6 rounded-3xl p-5">
        <h2 className="mb-1 text-sm font-semibold">Nuova mail</h2>
        <p className="mb-3 text-sm text-muted-foreground">Parti da un modello già scritto e cambialo come vuoi.</p>
        <div className="flex flex-wrap gap-2">
          {TEMPLATES.map((t) => (
            <form key={t.id} action={createCampaignAction.bind(null, t.id)}>
              <Button type="submit" variant={t.id === "vuota" ? "default" : "outline"}>
                {t.label}
              </Button>
            </form>
          ))}
        </div>
      </div>
      {campaigns.length === 0 ? (
        <EmptyState icon={MailIcon} title="Ancora nessuna mail" description="Scegli un modello qui sopra per preparare la prima." />
      ) : (
        <div className="glass overflow-x-auto rounded-3xl">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Mail</TableHead>
                <TableHead>Stato</TableHead>
                <TableHead className="hidden md:table-cell">Creata</TableHead>
                <TableHead className="text-right">Inviate</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {campaigns.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <Link href={`/newsletter/${c.id}`} className="font-medium hover:underline">
                      {c.title}
                    </Link>
                    <span className="block max-w-md truncate text-xs text-muted-foreground">{c.subject || "Senza oggetto"}</span>
                  </TableCell>
                  <TableCell>
                    <StatusBadge tone={CAMPAIGN_STATUS[c.status].tone}>{CAMPAIGN_STATUS[c.status].label}</StatusBadge>
                    {c.sentAt && <span className="block text-xs text-muted-foreground">{formatDateTime(c.sentAt)}</span>}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{formatDateTime(c.createdAt)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {c.status === "DRAFT" ? "—" : c.sent}
                    {c.failed > 0 && <span className="block text-xs text-red-600">{c.failed} non inviate</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
