import type { Metadata } from "next";
import Link from "next/link";
import { BarcodeIcon } from "lucide-react";
import { ScanNavigate } from "@/components/barcode/scan-navigate";
import { EmptyState } from "@/components/common/empty-state";
import { StatusBadge } from "@/components/common/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { CrossGridTable } from "@/components/products/cross-grid";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { formatCivilDate, formatDateTime, formatMoney } from "@/lib/format";
import { param } from "@/lib/list-params";
import { buildCrossGrid, productWhere, resolveCode, soldByVariant, variantPurchaseHistory } from "@/modules/products/service";

export const metadata: Metadata = { title: "Verifica barcode" };

export default async function SearchPage({ searchParams }: PageProps<"/cerca">) {
  await requireUser();
  const q = param(await searchParams, "q")?.trim().slice(0, 100);
  const res = q ? await resolveCode(prisma, q) : null;

  let body: React.ReactNode = null;
  if (q && res?.type === "variant") {
    const v = res.variant;
    const history = await variantPurchaseHistory(prisma, v.id, 20);
    body = (
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardDescription>Barcode {v.barcode}</CardDescription>
            <CardTitle className="text-xl">
              <Link href={`/articoli/${v.product.id}`} className="hover:underline">
                {v.product.internalCode} · {v.product.description}
              </Link>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <StatusBadge tone="neutral">Colore {v.color}</StatusBadge>
              <StatusBadge tone="neutral">Taglia {v.size}</StatusBadge>
              <StatusBadge tone={v.stock > 0 ? "success" : "danger"}>Giacenza {v.stock}</StatusBadge>
              {v.product.online && <StatusBadge tone="info">Online</StatusBadge>}
            </div>
            <p className="text-3xl font-semibold tabular-nums">{formatMoney(v.product.salePrice)}</p>
            <p className="text-sm text-muted-foreground">
              {[v.product.articleCode && `Cod. articolo ${v.product.articleCode}`, v.product.brand, v.product.sector, v.product.season].filter(Boolean).join(" · ")}
            </p>
            <div className="flex flex-wrap gap-2">
              <Link href="/cassa" className={buttonVariants({ size: "sm" })}>
                Vai in cassa (cambio/reso)
              </Link>
              <Link href={`/tabella?q=${encodeURIComponent(v.barcode)}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                Tabella incrociata
              </Link>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Data di acquisto del cliente</CardTitle>
            <CardDescription>Vendite registrate di questo colore/taglia, dalla più recente</CardDescription>
          </CardHeader>
          <CardContent>
            {history.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nessuna vendita registrata per questo barcode.</p>
            ) : (
              <ul className="divide-y">
                {history.map((h) => (
                  <li key={h.saleLineId} className="flex items-center justify-between gap-2 py-2.5">
                    <div>
                      <p className="text-lg font-semibold">{formatCivilDate(h.saleDate)}</p>
                      <p className="text-xs text-muted-foreground">
                        ore {formatDateTime(h.soldAt).split(" ")[1]} ·{" "}
                        <Link href={`/vendite/${h.saleId}`} className="underline">
                          scontrino n. {h.saleNumber}
                        </Link>
                        {h.customerName && ` · ${h.customerName}`}
                      </p>
                    </div>
                    <div className="text-right text-sm">
                      <p className="tabular-nums">
                        {h.quantity} × {formatMoney(h.paidUnitPrice)}
                      </p>
                      {h.returned > 0 && <StatusBadge tone="warning">già reso {h.returned}</StatusBadge>}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    );
  } else if (q && res?.type === "product") {
    const sold = await soldByVariant(prisma, res.variants.map((v) => v.id));
    const p = res.variants[0]?.product;
    body = p ? (
      <section className="glass space-y-3 rounded-3xl p-4">
        <Link href={`/articoli/${p.id}`} className="text-lg font-semibold hover:underline">
          {p.internalCode} · {p.description} · {formatMoney(p.salePrice)}
        </Link>
        <p className="text-sm text-muted-foreground">Codice dell&apos;articolo: spara il barcode della singola etichetta per vedere la data di acquisto.</p>
        <CrossGridTable grid={buildCrossGrid(res.variants, sold)} />
      </section>
    ) : (
      <EmptyState icon={BarcodeIcon} title="Articolo senza varianti" />
    );
  } else if (q) {
    const found = await prisma.product.findMany({ where: productWhere(q, {}), take: 30, orderBy: { createdAt: "desc" }, include: { variants: { select: { stock: true } } } });
    body =
      found.length === 0 ? (
        <EmptyState icon={BarcodeIcon} title={`Nessun risultato per "${q}"`} />
      ) : (
        <ul className="glass divide-y rounded-3xl px-4">
          {found.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-3">
              <Link href={`/articoli/${p.id}`} className="hover:underline">
                <span className="font-mono text-sm font-semibold">{p.internalCode}</span> · {p.description}
                <span className="text-sm text-muted-foreground"> {[p.articleCode, p.sector, p.season].filter(Boolean).join(" · ")}</span>
              </Link>
              <span className="text-sm whitespace-nowrap tabular-nums">
                {formatMoney(p.salePrice)} · {p.variants.reduce((a, v) => a + v.stock, 0)} pz
              </span>
            </li>
          ))}
        </ul>
      );
  }

  return (
    <>
      <PageHeader title="Verifica barcode" description="Spara un'etichetta con la pistola o il telefono: prezzo, giacenza e data di acquisto del cliente" />
      <div className="glass mb-6 rounded-3xl p-4">
        <ScanNavigate placeholder="Barcode, codice interno, codice articolo o descrizione…" />
      </div>
      {body}
    </>
  );
}
