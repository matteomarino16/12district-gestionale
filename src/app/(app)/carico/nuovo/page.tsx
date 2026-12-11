import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { DocumentForm } from "@/components/purchases/document-form";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { appToday } from "@/lib/today";
import { createDocumentAction } from "@/modules/purchases/actions";
import { SUPPLIER_TYPES, supplierOptions } from "@/modules/suppliers/service";

export const metadata: Metadata = { title: "Nuovo carico" };

export default async function NewDocumentPage() {
  await requireUser();
  const suppliers = await supplierOptions(prisma);
  return (
    <>
      <PageHeader title="Nuovo carico" description="Bolla di acquisto o fattura: dopo il salvataggio aggiungi gli articoli" />
      <div className="glass max-w-3xl rounded-3xl p-5">
        <DocumentForm action={createDocumentAction} suppliers={suppliers} supplierTypes={SUPPLIER_TYPES} today={appToday()} cancelHref="/carico" />
      </div>
    </>
  );
}
