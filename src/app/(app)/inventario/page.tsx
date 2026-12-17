import type { Metadata } from "next";
import Link from "next/link";
import { BoxesIcon, DownloadIcon } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { CountStat, MoneyStat } from "@/components/common/stat-card";
import { StatusBadge } from "@/components/common/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { StockEditor, VariantNameEditor } from "@/components/products/variant-actions";
import { ListToolbar } from "@/components/tables/list-toolbar";
import { buttonVariants } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { formatMoney } from "@/lib/format";
import { buildQuery, param, pickEnum } from "@/lib/list-params";
import { productFacets } from "@/modules/products/service";
import { inventory, type InventoryFilters } from "@/modules/reports/service";

export const metadata: Metadata = { title: "Inventario" };

export default async function InventoryPage({ searchParams }: PageProps<"/inventario">) {
  await requireUser();
  const sp = await searchParams;
  const f: InventoryFilters = {
    q: param(sp, "q")?.trim().slice(0, 100),
    sector: param(sp, "settore"),
    season: param(sp, "stagione"),
    size: param(sp, "taglia"),
    color: param(sp, "colore"),
    online: pickEnum(param(sp, "online"), ["si", "no"] as const),
    stock: pickEnum(param(sp, "giacenza"), ["disponibili", "esauriti", "negativi"] as const),
  };
  const [{ rows, totals }, facets] = await Promise.all([inventory(prisma, f), productFacets(prisma)]);
  const select = (name: string, label: string, values: string[], current?: string) => (
    <NativeSelect name={name} defaultValue={current ?? ""} aria-label={label}>
      <NativeSelectOption value="">{label}</NativeSelectOption>
      {values.map((v) => (
        <NativeSelectOption key={v} value={v}>
          {v}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );

  return (
    <>
      <PageHeader
        title="Inventario"
        description="Tutti i capi in magazzino per colore e taglia"
        actions={
          <a href={`/api/inventario-export${buildQuery(sp, {})}`} className={buttonVariants({ variant: "outline" })}>
            <DownloadIcon /> Esporta CSV
          </a>
        }
      />
      <ListToolbar q={f.q} placeholder="Codice, barcode, descrizione…" resetHref="/inventario">
        {select("settore", "Settore", facets.sectors, f.sector)}
        {select("stagione", "Stagione", facets.seasons, f.season)}
        {select("taglia", "Taglia", facets.sizes, f.size)}
        {select("colore", "Colore", facets.colors, f.color)}
        <NativeSelect name="online" defaultValue={f.online ?? ""} aria-label="Online">
          <NativeSelectOption value="">Sito: tutti</NativeSelectOption>
          <NativeSelectOption value="si">Online sul sito</NativeSelectOption>
          <NativeSelectOption value="no">Non online</NativeSelectOption>
        </NativeSelect>
        <NativeSelect name="giacenza" defaultValue={f.stock ?? ""} aria-label="Giacenza">
          <NativeSelectOption value="">Giacenza: tutte</NativeSelectOption>
          <NativeSelectOption value="disponibili">Disponibili</NativeSelectOption>
          <NativeSelectOption value="esauriti">Esauriti</NativeSelectOption>
          <NativeSelectOption value="negativi">Negativi (da controllare)</NativeSelectOption>
        </NativeSelect>
      </ListToolbar>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <CountStat label="Pezzi in magazzino" value={totals.pieces} hint={`${totals.products} articoli · ${totals.variants} varianti`} />
        <MoneyStat label="Valore a costo" value={totals.cost} />
        <MoneyStat label="Valore al pubblico" value={totals.retail} />
        <MoneyStat label="Guadagno potenziale" value={(Number(totals.retail) - Number(totals.cost)).toFixed(2)} tone="positive" />
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={BoxesIcon} title="Nessun capo corrisponde ai filtri" />
      ) : (
        <div className="glass overflow-x-auto rounded-3xl">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Codice</TableHead>
                <TableHead>Descrizione</TableHead>
                <TableHead className="hidden md:table-cell">Settore</TableHead>
                <TableHead className="hidden md:table-cell">Stagione</TableHead>
                <TableHead>Colore</TableHead>
                <TableHead>Taglia</TableHead>
                <TableHead className="hidden lg:table-cell">Barcode</TableHead>
                <TableHead className="text-right">Costo</TableHead>
                <TableHead className="text-right">Prezzo</TableHead>
                <TableHead className="text-right">Q.tà</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.variantId}>
                  <TableCell className="font-mono text-xs">
                    <Link href={`/articoli/${r.productId}`} className="font-semibold hover:underline">
                      {r.internalCode}
                    </Link>
                    {r.articleCode && <div className="text-muted-foreground">{r.articleCode}</div>}
                  </TableCell>
                  <TableCell>
                    {r.description} {r.online && <StatusBadge tone="info">online</StatusBadge>}
                  </TableCell>
                  <TableCell className="hidden md:table-cell">{r.sector ?? "—"}</TableCell>
                  <TableCell className="hidden md:table-cell">{r.season ?? "—"}</TableCell>
                  <TableCell colSpan={2}>
                    <VariantNameEditor variantId={r.variantId} color={r.color} size={r.size} />
                  </TableCell>
                  <TableCell className="hidden font-mono text-xs lg:table-cell">{r.barcode}</TableCell>
                  <TableCell className="text-right tabular-nums text-muted-foreground">{formatMoney(r.costPrice)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(r.salePrice)}</TableCell>
                  <TableCell className="text-right font-semibold">
                    <StockEditor variantId={r.variantId} stock={r.stock} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {rows.length >= 2000 && <p className="mt-2 text-xs text-muted-foreground">Mostrati i primi 2000 capi: usa i filtri per restringere.</p>}
    </>
  );
}
