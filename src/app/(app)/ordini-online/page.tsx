import type { Metadata } from "next";
import Link from "next/link";
import { DownloadIcon, ReceiptIcon } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { CountStat, MoneyStat } from "@/components/common/stat-card";
import { StatusBadge } from "@/components/common/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { ShopifyImportOrdersButton } from "@/components/shopify/shopify-buttons";
import { ListToolbar } from "@/components/tables/list-toolbar";
import { PeriodFields } from "@/components/tables/period-fields";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { formatCivilDate, formatDateTime, formatMoney } from "@/lib/format";
import { buildQuery, param } from "@/lib/list-params";
import { parsePeriod } from "@/lib/period-params";
import { appToday } from "@/lib/today";
import { FINANCIAL_LABELS, FULFILLMENT_LABELS, listShopifyOrders } from "@/modules/shopify/history";
import { shopifyConfigured } from "@/modules/shopify/service";

export const metadata: Metadata = { title: "Ordini online" };

const PAGE = 100;

export default async function OnlineOrdersPage({ searchParams }: PageProps<"/ordini-online">) {
  await requireUser();
  const sp = await searchParams;
  const period = parsePeriod(sp, appToday(), "month");
  const q = param(sp, "q")?.trim().slice(0, 100);
  const page = Math.max(1, Number.parseInt(param(sp, "page") ?? "1", 10) || 1);
  const data = await listShopifyOrders(prisma, { period, q }, PAGE, (page - 1) * PAGE);
  const pageCount = Math.max(1, Math.ceil(data.total / PAGE));

  return (
    <>
      <PageHeader
        title="Ordini online"
        description={`Ordini del sito · ${period.from ? formatCivilDate(period.from) : "inizio"} → ${period.to ? formatCivilDate(period.to) : "oggi"}`}
        actions={
          <>
            {shopifyConfigured() && <ShopifyImportOrdersButton />}
            <a href={`/api/ordini-online-export${buildQuery(sp, { page: undefined })}`} className={buttonVariants({ variant: "outline" })}>
              <DownloadIcon /> Esporta
            </a>
          </>
        }
      />
      <ListToolbar q={q} placeholder="Numero ordine, cliente, email, articolo, barcode…" resetHref="/ordini-online">
        <PeriodFields period={period} />
      </ListToolbar>

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <CountStat label="Ordini" value={data.activeOrders} hint={data.total > data.activeOrders ? `${data.total - data.activeOrders} annullati` : undefined} />
        <MoneyStat label="Incasso dal sito" value={data.revenue} hint="Ordini non annullati, spedizione compresa" />
        <CountStat label="Pezzi venduti" value={data.pieces} hint="Al netto di annulli e resi" />
        <CountStat label="Scaricati dal magazzino" value={data.piecesFromStock} hint="Solo articoli del gestionale" />
      </div>

      {data.total === 0 ? (
        <EmptyState
          icon={ReceiptIcon}
          title="Nessun ordine online nel periodo"
          description="Gli ordini del sito arrivano da soli. Se ne manca uno, premi «Importa ordini ora»."
        />
      ) : (
        <>
          <div className="glass overflow-x-auto rounded-3xl">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Ordine</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Articoli</TableHead>
                  <TableHead className="text-right">Totale</TableHead>
                  <TableHead>Stato</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.rows.map((o) => (
                  <TableRow key={o.id} className={o.cancelledAt ? "opacity-60" : undefined}>
                    <TableCell className="whitespace-nowrap align-top">{formatDateTime(o.orderedAt)}</TableCell>
                    <TableCell className="whitespace-nowrap align-top font-medium">{o.name}</TableCell>
                    <TableCell className="max-w-48 align-top">
                      <div className="truncate">{o.customerName ?? "—"}</div>
                      {o.email && <div className="truncate text-xs text-muted-foreground">{o.email}</div>}
                    </TableCell>
                    <TableCell className="align-top">
                      <ul className="space-y-1">
                        {o.lines.map((l) => {
                          const net = l.quantity - l.restocked;
                          return (
                            <li key={l.id} className="text-sm">
                              <span className="tabular-nums">{l.quantity}×</span>{" "}
                              {l.variant ? (
                                <Link href={`/articoli/${l.variant.product.id}`} className="hover:underline">
                                  {l.variant.product.internalCode} {l.title}
                                </Link>
                              ) : (
                                l.title
                              )}
                              {l.variantTitle && <span className="text-muted-foreground"> · {l.variantTitle}</span>}
                              <span className="ml-1 text-xs text-muted-foreground">
                                {o.beforeTracking
                                  ? "(prima del collegamento)"
                                  : !l.variant
                                    ? "(non del gestionale)"
                                    : l.applied > 0
                                      ? `(−${l.applied} dal magazzino)`
                                      : net === 0
                                        ? "(rientrato)"
                                        : ""}
                              </span>
                              {l.restocked > 0 && <span className="ml-1 text-xs text-amber-700 dark:text-amber-400">{l.restocked} rientrati</span>}
                            </li>
                          );
                        })}
                      </ul>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right align-top font-medium tabular-nums">{formatMoney(o.total.toFixed(2), o.currency)}</TableCell>
                    <TableCell className="align-top">
                      <div className="flex flex-wrap gap-1">
                        {o.cancelledAt && <StatusBadge tone="danger">Annullato</StatusBadge>}
                        {o.financialStatus && (
                          <StatusBadge tone={o.financialStatus === "PAID" ? "success" : /REFUND/.test(o.financialStatus) ? "warning" : "neutral"}>
                            {FINANCIAL_LABELS[o.financialStatus] ?? o.financialStatus}
                          </StatusBadge>
                        )}
                        {o.fulfillmentStatus && (
                          <StatusBadge tone={o.fulfillmentStatus === "FULFILLED" ? "success" : "info"}>{FULFILLMENT_LABELS[o.fulfillmentStatus] ?? o.fulfillmentStatus}</StatusBadge>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {pageCount > 1 && (
            <div className="mt-4 flex items-center justify-between text-sm">
              <span className="text-muted-foreground">
                Pagina {page} di {pageCount} · {data.total} ordini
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
