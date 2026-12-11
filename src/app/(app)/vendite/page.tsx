import type { Metadata } from "next";
import Link from "next/link";
import { DownloadIcon, HistoryIcon } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { MoneyStat, CountStat } from "@/components/common/stat-card";
import { StatusBadge } from "@/components/common/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { ListToolbar } from "@/components/tables/list-toolbar";
import { PeriodFields } from "@/components/tables/period-fields";
import { buttonVariants } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { formatCivilDate, formatMoney } from "@/lib/format";
import { buildQuery, param, pickEnum } from "@/lib/list-params";
import { parsePeriod } from "@/lib/period-params";
import { appToday } from "@/lib/today";
import { productFacets } from "@/modules/products/service";
import { salesLines, salesTotals, type SalesFilters } from "@/modules/reports/service";
import { KIND_LABELS } from "@/modules/sales/service";

export const metadata: Metadata = { title: "Storico vendite" };

const PAGE = 200;

export default async function SalesPage({ searchParams }: PageProps<"/vendite">) {
  await requireUser();
  const sp = await searchParams;
  const period = parsePeriod(sp, appToday(), "month");
  const page = Math.max(1, Number.parseInt(param(sp, "page") ?? "1", 10) || 1);
  const filters: SalesFilters = {
    period,
    q: param(sp, "q")?.trim().slice(0, 100),
    kind: pickEnum(param(sp, "tipo"), ["SALE", "EXCHANGE", "RETURN"] as const),
    sector: param(sp, "settore"),
    season: param(sp, "stagione"),
    size: param(sp, "taglia"),
    color: param(sp, "colore"),
  };
  const [totals, lines, facets] = await Promise.all([salesTotals(prisma, filters), salesLines(prisma, filters, PAGE, (page - 1) * PAGE), productFacets(prisma)]);
  const pageCount = Math.max(1, Math.ceil(lines.total / PAGE));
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
        title="Storico vendite"
        description={`${period.from ? formatCivilDate(period.from) : "inizio"} → ${period.to ? formatCivilDate(period.to) : "oggi"}`}
        actions={
          <a href={`/api/vendite-export${buildQuery(sp, { page: undefined })}`} className={buttonVariants({ variant: "outline" })}>
            <DownloadIcon /> Esporta CSV
          </a>
        }
      />
      <ListToolbar q={filters.q} placeholder="Codice interno, codice articolo, barcode, descrizione, cliente…" resetHref="/vendite">
        <PeriodFields period={period} />
        <NativeSelect name="tipo" defaultValue={filters.kind ?? ""} aria-label="Tipo">
          <NativeSelectOption value="">Tutte le operazioni</NativeSelectOption>
          <NativeSelectOption value="SALE">Vendite</NativeSelectOption>
          <NativeSelectOption value="EXCHANGE">Cambi</NativeSelectOption>
          <NativeSelectOption value="RETURN">Resi</NativeSelectOption>
        </NativeSelect>
        {select("settore", "Settore", facets.sectors, filters.sector)}
        {select("stagione", "Stagione", facets.seasons, filters.season)}
        {select("taglia", "Taglia", facets.sizes, filters.size)}
        {select("colore", "Colore", facets.colors, filters.color)}
      </ListToolbar>

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MoneyStat label="Totale venduto" value={totals.netSold} hint={`Lordo ${formatMoney(totals.gross)} · sconti ${formatMoney(totals.discounts)}`} />
        <MoneyStat label="Entrate nette" value={totals.income} hint={`Resi ${formatMoney(totals.returns)} · rientri da cambi ${formatMoney(totals.exchangedIn)}`} />
        <MoneyStat label="Guadagno" value={totals.profit} tone="positive" hint={`Costo merce ${formatMoney(totals.cost)}`} />
        <CountStat label="Pezzi venduti (netti)" value={totals.piecesOut - totals.piecesIn} hint={`${totals.sales} vendite · ${totals.exchanges} cambi · ${totals.returnsCount} resi`} />
      </div>

      {lines.total === 0 ? (
        <EmptyState icon={HistoryIcon} title="Nessuna vendita nel periodo" />
      ) : (
        <>
          <div className="glass overflow-x-auto rounded-3xl">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Op.</TableHead>
                  <TableHead>Codice int.</TableHead>
                  <TableHead className="hidden md:table-cell">Cod. articolo</TableHead>
                  <TableHead>Descrizione</TableHead>
                  <TableHead className="hidden lg:table-cell">Settore</TableHead>
                  <TableHead className="hidden lg:table-cell">Stagione</TableHead>
                  <TableHead>Taglia</TableHead>
                  <TableHead>Colore</TableHead>
                  <TableHead className="text-right">Q.tà</TableHead>
                  <TableHead className="text-right">Prezzo</TableHead>
                  <TableHead className="text-right">Sconto</TableHead>
                  <TableHead className="text-right">Venduto</TableHead>
                  <TableHead className="text-right">Guadagno</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.rows.map((r) => {
                  const isIn = r.direction === "IN";
                  return (
                    <TableRow key={r.lineId} className={isIn ? "bg-amber-500/5" : undefined}>
                      <TableCell className="whitespace-nowrap">{formatCivilDate(r.saleDate)}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        <Link href={`/vendite/${r.saleId}`} className="hover:underline">
                          n. {r.number}
                        </Link>{" "}
                        <StatusBadge tone={r.kind === "SALE" ? "neutral" : r.kind === "EXCHANGE" ? "info" : "warning"}>
                          {KIND_LABELS[r.kind]}
                          {isIn ? " ↩" : ""}
                        </StatusBadge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        <Link href={`/articoli/${r.productId}`} className="hover:underline">
                          {r.internalCode}
                        </Link>
                      </TableCell>
                      <TableCell className="hidden font-mono text-xs md:table-cell">{r.articleCode ?? "—"}</TableCell>
                      <TableCell className="max-w-48 truncate">{r.description}</TableCell>
                      <TableCell className="hidden lg:table-cell">{r.sector ?? "—"}</TableCell>
                      <TableCell className="hidden lg:table-cell">{r.season ?? "—"}</TableCell>
                      <TableCell>{r.size}</TableCell>
                      <TableCell>{r.color}</TableCell>
                      <TableCell className="text-right tabular-nums">{isIn ? -r.quantity : r.quantity}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatMoney(r.unitPrice)}</TableCell>
                      <TableCell className="text-right tabular-nums text-muted-foreground">{Number(r.discount) > 0 ? formatMoney(r.discount) : "—"}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">{formatMoney(isIn ? `-${r.lineTotal}` : r.lineTotal)}</TableCell>
                      <TableCell className={`text-right tabular-nums ${Number(r.profit) < 0 ? "text-red-600" : "text-emerald-700 dark:text-emerald-400"}`}>{formatMoney(r.profit)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
          {pageCount > 1 && (
            <div className="mt-4 flex items-center justify-between text-sm">
              <span className="text-muted-foreground">
                Pagina {page} di {pageCount} · {lines.total} righe
              </span>
              <div className="flex gap-2">
                {page > 1 && (
                  <Link href={buildQuery(sp, { page: page - 1 }) || "?"} className={buttonVariants({ variant: "outline", size: "sm" })}>
                    Precedente
                  </Link>
                )}
                {page < pageCount && (
                  <Link href={buildQuery(sp, { page: page + 1 })} className={buttonVariants({ variant: "outline", size: "sm" })}>
                    Successiva
                  </Link>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </>
  );
}
