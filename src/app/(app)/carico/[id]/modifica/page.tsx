import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { DocumentForm } from "@/components/purchases/document-form";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { civilFromDb } from "@/lib/timezone/civil-date";
import { appToday } from "@/lib/today";
import { uuid } from "@/lib/validation/common";
import { updateDocumentAction } from "@/modules/purchases/actions";
import { SUPPLIER_TYPES, supplierOptions } from "@/modules/suppliers/service";

export const metadata: Metadata = { title: "Modifica documento" };

export default async function EditDocumentPage({ params }: PageProps<"/carico/[id]/modifica">) {
  await requireUser();
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const [doc, suppliers] = await Promise.all([prisma.purchaseDocument.findUnique({ where: { id } }), supplierOptions(prisma)]);
  if (!doc) notFound();
  return (
    <>
      <PageHeader title={`Modifica documento n. ${doc.number}`} />
      <div className="glass max-w-3xl rounded-3xl p-5">
        <DocumentForm
          action={updateDocumentAction}
          doc={{ ...doc, date: civilFromDb(doc.date) }}
          suppliers={suppliers}
          supplierTypes={SUPPLIER_TYPES}
          today={appToday()}
          cancelHref={`/carico/${id}`}
        />
      </div>
    </>
  );
}
