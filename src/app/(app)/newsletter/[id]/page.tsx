import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { StatusBadge } from "@/components/common/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { CampaignEditor } from "@/components/newsletter/campaign-editor";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { mailConfigured } from "@/lib/mail/resend";
import { uuid } from "@/lib/validation/common";
import { CAMPAIGN_STATUS } from "@/modules/newsletter/labels";
import { campaignProgress, emailBrand, newsletterAudience } from "@/modules/newsletter/service";

export const metadata: Metadata = { title: "Mail newsletter" };

export default async function CampaignPage({ params }: PageProps<"/newsletter/[id]">) {
  await requireUser();
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const c = await prisma.campaign.findUnique({ where: { id } });
  if (!c) notFound();
  const [audience, progress] = await Promise.all([newsletterAudience(prisma), campaignProgress(prisma, id)]);
  const { storeName, storeAddress, siteUrl } = emailBrand();
  return (
    <>
      <Link href="/newsletter" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> Newsletter
      </Link>
      <PageHeader title={c.title} actions={<StatusBadge tone={CAMPAIGN_STATUS[c.status].tone}>{CAMPAIGN_STATUS[c.status].label}</StatusBadge>} />
      <CampaignEditor
        campaign={{
          id: c.id,
          status: c.status,
          title: c.title,
          subject: c.subject,
          preheader: c.preheader ?? "",
          body: c.body,
          imageUrl: c.imageUrl ?? "",
          buttonText: c.buttonText ?? "",
          buttonUrl: c.buttonUrl ?? "",
        }}
        audience={audience}
        ready={mailConfigured()}
        brand={{ storeName, storeAddress, siteUrl }}
        progress={progress}
      />
    </>
  );
}
