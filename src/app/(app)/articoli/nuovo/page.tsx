import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { ProductForm } from "@/components/products/product-form";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { formatCivilDate } from "@/lib/format";
import { param } from "@/lib/list-params";
import { createProductAction } from "@/modules/products/actions";
import { productFacets } from "@/modules/products/service";
import { DOC_TYPE_LABELS } from "@/modules/purchases/service";
import { supplierOptions } from "@/modules/suppliers/service";

export const metadata: Metadata = { title: "Nuovo articolo" };

export default async function NewProductPage({ searchParams }: PageProps<"/articoli/nuovo">) {
  await requireUser();
  const sp = await searchParams;
  const documentId = param(sp, "documento");
  const [facets, suppliers, docs] = await Promise.all([
    productFacets(prisma),
    supplierOptions(prisma),
    prisma.purchaseDocument.findMany({ orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 50, include: { supplier: { select: { name: true } } } }),
  ]);
  const documents = docs.map((d) => ({ id: d.id, supplierId: d.supplierId, label: `${DOC_TYPE_LABELS[d.type]} n. ${d.number} del ${formatCivilDate(d.date)} · ${d.supplier.name}` }));
  return (
    <>
      <PageHeader title="Nuovo articolo" description="Dati dell'articolo, prezzi, colori e taglie con le quantità" />
      <div className="glass max-w-4xl rounded-3xl p-5">
        <ProductForm
          action={createProductAction}
          facets={facets}
          suppliers={suppliers}
          documents={documents}
          defaultDocumentId={documents.some((d) => d.id === documentId) ? documentId : undefined}
          cancelHref={documentId ? `/carico/${documentId}` : "/articoli"}
        />
      </div>
    </>
  );
}
