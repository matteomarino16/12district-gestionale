import type { Metadata } from "next";
import Link from "next/link";
import { Grid3X3Icon } from "lucide-react";
import { ScanNavigate } from "@/components/barcode/scan-navigate";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { GridEditor } from "@/components/products/grid-editor";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { formatMoney } from "@/lib/format";
import { param } from "@/lib/list-params";
import { buildCrossGrid, productWhere, resolveCode, soldByVariant } from "@/modules/products/service";

export const metadata: Metadata = { title: "Tabella incrociata" };

export default async function CrossTablePage({ searchParams }: PageProps<"/tabella">) {
  await requireUser();
  const q = param(await searchParams, "q")?.trim().slice(0, 100);
  let productIds: string[] = [];
  let highlight: string | null = null;
  if (q) {
    const res = await resolveCode(prisma, q);
    if (res.type === "variant") {
      productIds = [res.variant.product.id];
      highlight = `${res.variant.color} ${res.variant.size}`;
    } else if (res.type === "product") productIds = [res.productId];
    else {
      const found = await prisma.product.findMany({ where: productWhere(q, {}), select: { id: true }, take: 10, orderBy: { createdAt: "desc" } });
      productIds = found.map((f) => f.id);
    }
  }
  const products = await prisma.product.findMany({ where: { id: { in: productIds } }, include: { variants: true } });
  const sold = await soldByVariant(prisma, products.flatMap((p) => p.variants.map((v) => v.id)));

  return (
    <>
      <PageHeader title="Tabella incrociata" description="Spara il barcode o scrivi il codice interno: colori × taglie con giacenza e venduto" />
      <div className="glass mb-6 rounded-3xl p-4">
        <ScanNavigate placeholder="Barcode, codice interno, codice articolo o descrizione…" />
      </div>
      {!q ? null : products.length === 0 ? (
        <EmptyState icon={Grid3X3Icon} title={`Nessun articolo per "${q}"`} />
      ) : (
        <div className="space-y-6">
          {products.map((p) => (
            <section key={p.id} className="glass space-y-3 rounded-3xl p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <Link href={`/articoli/${p.id}`} className="text-lg font-semibold hover:underline">
                    {p.internalCode} · {p.description}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    {[p.articleCode && `cod. art. ${p.articleCode}`, p.brand, p.sector, p.season].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <p className="text-sm">
                  Prezzo <span className="font-semibold">{formatMoney(p.salePrice)}</span> · costo {formatMoney(p.costPrice)}
                </p>
              </div>
              {highlight && productIds.length === 1 && <p className="text-sm">Barcode letto: <span className="font-semibold">{highlight}</span></p>}
              <GridEditor key={p.variants.map((v) => `${v.id}${v.color}${v.size}${v.stock}`).join()} productId={p.id} grid={buildCrossGrid(p.variants, sold)} />
            </section>
          ))}
        </div>
      )}
    </>
  );
}
