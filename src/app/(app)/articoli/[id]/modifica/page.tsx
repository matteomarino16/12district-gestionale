import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/layout/page-header";
import { ProductForm } from "@/components/products/product-form";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { uuid } from "@/lib/validation/common";
import { updateProductAction } from "@/modules/products/actions";
import { productFacets } from "@/modules/products/service";
import { supplierOptions } from "@/modules/suppliers/service";

export const metadata: Metadata = { title: "Modifica articolo" };

export default async function EditProductPage({ params }: PageProps<"/articoli/[id]/modifica">) {
  await requireUser();
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const [p, facets, suppliers] = await Promise.all([prisma.product.findUnique({ where: { id } }), productFacets(prisma), supplierOptions(prisma)]);
  if (!p) notFound();
  return (
    <>
      <PageHeader title={`Modifica ${p.internalCode}`} description={p.description} />
      <div className="glass max-w-4xl rounded-3xl p-5">
        <ProductForm
          action={updateProductAction}
          product={{ ...p, costPrice: p.costPrice.toFixed(2), salePrice: p.salePrice.toFixed(2) }}
          facets={facets}
          suppliers={suppliers}
          cancelHref={`/articoli/${id}`}
        />
      </div>
    </>
  );
}
