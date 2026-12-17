import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArchiveIcon, PencilIcon, TagIcon } from "lucide-react";
import { StatusBadge } from "@/components/common/status-badge";
import { ShopifySyncButton } from "@/components/shopify/shopify-buttons";
import { PageHeader } from "@/components/layout/page-header";
import { AddVariantsForm } from "@/components/products/add-variants-form";
import { GridEditor } from "@/components/products/grid-editor";
import { ProductFlagButton } from "@/components/products/product-flag-button";
import { ProductPhotos } from "@/components/products/product-photos";
import { BarcodeEditor, DeleteVariantButton, StockEditor, VariantNameEditor } from "@/components/products/variant-actions";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { MOVEMENT_LABELS } from "@/modules/products/movements";
import { formatCivilDate, formatDateTime, formatMoney } from "@/lib/format";
import { uuid } from "@/lib/validation/common";
import { listProductImages } from "@/modules/products/images";
import { getProductDetail } from "@/modules/products/service";
import { DOC_TYPE_LABELS } from "@/modules/purchases/service";
import { KIND_LABELS } from "@/modules/sales/service";

export const metadata: Metadata = { title: "Articolo" };


export default async function ProductPage({ params, searchParams }: PageProps<"/articoli/[id]">) {
  await requireUser();
  const { id } = await params;
  const editGrid = (await searchParams).modifica === "1";
  if (!uuid.safeParse(id).success) notFound();
  const [detail, docs, photos] = await Promise.all([
    getProductDetail(prisma, id),
    prisma.purchaseDocument.findMany({ orderBy: [{ date: "desc" }, { createdAt: "desc" }], take: 30, include: { supplier: { select: { name: true } } } }),
    listProductImages(prisma, id),
  ]);
  if (!detail) notFound();
  const { product: p, variants, grid, saleLines, movements } = detail;
  const margin = Number(p.salePrice) - Number(p.costPrice);

  return (
    <>
      <PageHeader
        title={`${p.internalCode} · ${p.description}`}
        description={[p.brand, p.articleCode && `cod. art. ${p.articleCode}`, p.sector, p.season].filter(Boolean).join(" · ")}
        actions={
          <>
            <Link href={`/etichette?articoli=${p.id}`} className={buttonVariants({ variant: "outline" })}>
              <TagIcon /> Etichette
            </Link>
            <Link href={`/articoli/${p.id}/modifica`} className={buttonVariants({ variant: "outline" })}>
              <PencilIcon /> Modifica
            </Link>
            <ShopifySyncButton ids={[p.id]} />
            <ProductFlagButton id={p.id} flag="archived" value={!p.archived} label={p.archived ? "Ripristina" : "Archivia"} icon={<ArchiveIcon />} />
          </>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {p.archived && <StatusBadge tone="muted">Archiviato</StatusBadge>}
        <StatusBadge tone={p.online ? "success" : "muted"}>{p.online ? "Online sul sito" : "Non online"}</StatusBadge>
        <StatusBadge tone={p.shopifySync ? "info" : "muted"}>{p.shopifySync ? "Spuntato per Shopify" : "Non su Shopify"}</StatusBadge>
        {p.shopifySyncedAt && !p.shopifyError && <StatusBadge tone="success">Caricato su Shopify il {formatDateTime(p.shopifySyncedAt)}</StatusBadge>}
        {p.shopifyError && <StatusBadge tone="danger">Shopify: {p.shopifyError}</StatusBadge>}
        {p.supplier && <StatusBadge tone="neutral">Fornitore: {p.supplier.name}</StatusBadge>}
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Card size="sm">
          <CardHeader>
            <CardDescription>Prezzo di vendita</CardDescription>
            <CardTitle className="text-xl tabular-nums">{formatMoney(p.salePrice)}</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>Costo (pagato da 12 District)</CardDescription>
            <CardTitle className="text-xl tabular-nums">{formatMoney(p.costPrice)}</CardTitle>
            <p className="text-xs text-muted-foreground">
              Guadagno {formatMoney(margin.toFixed(2))} a capo{Number(p.salePrice) > 0 && ` · ${Math.round((margin / Number(p.salePrice)) * 100)}%`}
            </p>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>In magazzino</CardDescription>
            <CardTitle className="text-xl tabular-nums">{grid.total.stock} pz</CardTitle>
          </CardHeader>
        </Card>
        <Card size="sm">
          <CardHeader>
            <CardDescription>Venduti</CardDescription>
            <CardTitle className="text-xl tabular-nums">{grid.total.sold} pz</CardTitle>
          </CardHeader>
        </Card>
      </div>

      <section className="mb-6 space-y-3">
        <h2 id="foto" className="scroll-mt-24 text-lg font-semibold">
          Foto
        </h2>
        <ProductPhotos productId={p.id} photos={photos.map((f) => ({ id: f.id, url: f.url, shopifyMediaId: f.shopifyMediaId }))} />
      </section>

      <section className="mb-6 space-y-3">
        <h2 id="tabella" className="scroll-mt-24 text-lg font-semibold">
          Tabella incrociata
        </h2>
        <GridEditor key={JSON.stringify(grid.cells)} productId={p.id} grid={grid} startEditing={editGrid} />
        <AddVariantsForm
          productId={p.id}
          colors={grid.colors}
          sizes={grid.sizes}
          documents={docs.map((d) => ({ id: d.id, label: `${DOC_TYPE_LABELS[d.type]} n. ${d.number} del ${formatCivilDate(d.date)} · ${d.supplier.name}` }))}
        />
      </section>

      <section className="mb-6 space-y-3">
        <h2 className="text-lg font-semibold">Varianti e barcode</h2>
        <div className="glass overflow-x-auto rounded-3xl">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Colore e taglia</TableHead>
                <TableHead>Barcode</TableHead>
                <TableHead className="text-right">Giacenza</TableHead>
                <TableHead className="text-right">Venduti</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {variants.map((v) => (
                <TableRow key={v.id}>
                  <TableCell>
                    <VariantNameEditor variantId={v.id} color={v.color} size={v.size} />
                  </TableCell>
                  <TableCell>
                    <BarcodeEditor variantId={v.id} barcode={v.barcode} />
                  </TableCell>
                  <TableCell className="text-right">
                    <StockEditor variantId={v.id} stock={v.stock} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{v.sold}</TableCell>
                  <TableCell>
                    <DeleteVariantButton variantId={v.id} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="text-xs text-muted-foreground">Clicca su colore/taglia, barcode o giacenza per modificarli (ogni cambio di quantità viene registrato nei movimenti).</p>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Vendite, cambi e resi</CardTitle>
          </CardHeader>
          <CardContent>
            {saleLines.length === 0 ? (
              <p className="text-sm text-muted-foreground">Mai venduto.</p>
            ) : (
              <ul className="divide-y text-sm">
                {saleLines.map((l) => (
                  <li key={l.id} className={`flex items-center justify-between gap-2 py-2 ${l.sale.voidedAt ? "opacity-50 line-through" : ""}`}>
                    <Link href={`/vendite/${l.sale.id}`} className="hover:underline">
                      {formatCivilDate(l.sale.saleDate)} · n. {l.sale.number} · {KIND_LABELS[l.sale.kind]} · {l.variant.color} {l.variant.size}
                      {l.sale.customerName && ` · ${l.sale.customerName}`}
                    </Link>
                    <span className={`tabular-nums ${l.direction === "IN" ? "text-amber-700 dark:text-amber-400" : ""}`}>
                      {l.direction === "IN" ? "rientro " : ""}
                      {l.quantity} × {formatMoney((Number(l.lineTotal) / l.quantity).toFixed(2))}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Movimenti di magazzino</CardTitle>
          </CardHeader>
          <CardContent>
            {movements.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nessun movimento.</p>
            ) : (
              <ul className="divide-y text-sm">
                {movements.map((m) => (
                  <li key={m.id.toString()} className="flex items-center justify-between gap-2 py-2">
                    <span>
                      {formatDateTime(m.createdAt)} · {MOVEMENT_LABELS[m.type]} · {m.variant.color} {m.variant.size}
                      {m.purchaseDocument && (
                        <Link href={`/carico/${m.purchaseDocument.id}`} className="ml-1 underline">
                          {DOC_TYPE_LABELS[m.purchaseDocument.type]} {m.purchaseDocument.number}
                        </Link>
                      )}
                      {m.sale && (
                        <Link href={`/vendite/${m.sale.id}`} className="ml-1 underline">
                          n. {m.sale.number}
                        </Link>
                      )}
                      {m.note && <span className="text-muted-foreground"> · {m.note}</span>}
                      {m.shopifyStatus === "SENT" && <span className="text-muted-foreground"> · ✓ Shopify</span>}
                      {m.shopifyStatus === "FAILED" && <span className="text-red-600"> · non inviato a Shopify</span>}
                    </span>
                    <span className={`font-medium tabular-nums ${m.quantity < 0 ? "text-red-600" : "text-emerald-700 dark:text-emerald-400"}`}>
                      {m.quantity > 0 ? "+" : ""}
                      {m.quantity}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
      {p.notes && <p className="mt-6 text-sm whitespace-pre-wrap text-muted-foreground">{p.notes}</p>}
    </>
  );
}
