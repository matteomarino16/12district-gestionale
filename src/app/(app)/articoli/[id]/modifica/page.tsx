import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShopifySyncButton } from "@/components/shopify/shopify-buttons";
import { PageHeader } from "@/components/layout/page-header";
import { GridEditor } from "@/components/products/grid-editor";
import { ProductForm } from "@/components/products/product-form";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { uuid } from "@/lib/validation/common";
import { updateProductAction } from "@/modules/products/actions";
import { buildCrossGrid, productFacets, soldByVariant } from "@/modules/products/service";
import { supplierOptions } from "@/modules/suppliers/service";

export const metadata: Metadata = { title: "Modifica articolo" };

export default async function EditProductPage({ params }: PageProps<"/articoli/[id]/modifica">) {
  await requireUser();
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const [p, facets, suppliers] = await Promise.all([prisma.product.findUnique({ where: { id }, include: { variants: true } }), productFacets(prisma), supplierOptions(prisma)]);
  if (!p) notFound();
  const { variants, ...product } = p;
  const grid = buildCrossGrid(variants, await soldByVariant(prisma, variants.map((v) => v.id)));
  return (
    <>
      <PageHeader title={`Modifica ${p.internalCode}`} description={p.description} actions={<ShopifySyncButton ids={[p.id]} />} />
      <div className="glass max-w-4xl rounded-3xl p-5">
        <ProductForm
          action={updateProductAction}
          product={{ ...product, costPrice: p.costPrice.toFixed(2), salePrice: p.salePrice.toFixed(2) }}
          facets={facets}
          suppliers={suppliers}
          cancelHref={`/articoli/${id}`}
        />
      </div>
      <section className="glass mt-6 max-w-4xl space-y-3 rounded-3xl p-5">
        <h2 className="text-lg font-semibold">Taglie, colori e quantità</h2>
        <GridEditor key={JSON.stringify(grid.cells)} productId={p.id} grid={grid} startEditing showSold={false} />
      </section>
    </>
  );
}
