import type { Metadata } from "next";
import { ImportWizard } from "@/components/imports/import-wizard";
import { PageHeader } from "@/components/layout/page-header";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { appToday } from "@/lib/today";
import { supplierOptions } from "@/modules/suppliers/service";

export const metadata: Metadata = { title: "Estrapola prodotti" };

export default async function ImportProductsPage() {
  await requireUser();
  const suppliers = await supplierOptions(prisma);
  return (
    <>
      <PageHeader
        title="Estrapola prodotti"
        description="Carica la fattura o la bolla del fornitore (Excel, PDF, Word): trovo articoli, foto, taglie e quantità, tu controlli e confermi il carico"
      />
      <ImportWizard suppliers={suppliers} today={appToday()} />
    </>
  );
}
