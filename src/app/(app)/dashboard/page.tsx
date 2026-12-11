import type { Metadata } from "next";
import Link from "next/link";
import { BarcodeIcon, PackagePlusIcon, PlusIcon, ShoppingCartIcon } from "lucide-react";
import { CountStat, MoneyStat } from "@/components/common/stat-card";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/auth/dal";
import { periodRange } from "@/lib/calculations/period";
import { prisma } from "@/lib/db/client";
import { formatCivilDate, formatDateTime, formatMoney } from "@/lib/format";
import { addDays, civilFromDb, civilToDb } from "@/lib/timezone/civil-date";
import { appToday } from "@/lib/today";
import { dailySeries, inventory, salesTotals, topProducts } from "@/modules/reports/service";
import { KIND_LABELS } from "@/modules/sales/service";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  await requireUser();
  const today = appToday();
  const month = periodRange("month", today);
  const from30 = addDays(today, -29);
  const [day, monthTotals, stock, series, top, recent, lowStock] = await Promise.all([
    salesTotals(prisma, { period: periodRange("day", today) }),
    salesTotals(prisma, { period: month }),
    inventory(prisma, {}),
    dailySeries(prisma, civilToDb(from30), civilToDb(today)),
    topProducts(prisma, civilToDb(month.from!), civilToDb(month.to!)),
    prisma.sale.findMany({ orderBy: { createdAt: "desc" }, take: 8, include: { _count: { select: { lines: true } } } }),
    prisma.productVariant.findMany({
      where: { stock: { lte: 0 }, product: { archived: false }, saleLines: { some: {} } },
      include: { product: { select: { id: true, internalCode: true, description: true } } },
      orderBy: { stock: "asc" },
      take: 8,
    }),
  ]);

  const byDay = new Map(series.map((s) => [civilFromDb(s.day), s]));
  const days = Array.from({ length: 30 }, (_, i) => addDays(from30, i));
  const max = Math.max(1, ...series.map((s) => Number(s.income)));

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`Oggi ${formatCivilDate(today)}`}
        actions={
          <>
            <Link href="/carico/nuovo" className={buttonVariants({ variant: "outline" })}>
              <PackagePlusIcon /> Carico
            </Link>
            <Link href="/articoli/nuovo" className={buttonVariants({ variant: "outline" })}>
              <PlusIcon /> Articolo
            </Link>
            <Link href="/cassa" className={buttonVariants()}>
              <ShoppingCartIcon /> Apri cassa
            </Link>
          </>
        }
      />

      <h2 className="mb-2 text-sm font-medium text-muted-foreground">Oggi</h2>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MoneyStat label="Incasso netto" value={day.income} hint={`${day.sales} vendite · ${day.exchanges} cambi · ${day.returnsCount} resi`} />
        <MoneyStat label="Guadagno" value={day.profit} tone="positive" />
        <CountStat label="Pezzi venduti" value={day.piecesOut - day.piecesIn} />
        <MoneyStat label="Sconti concessi" value={day.discounts} />
      </div>

      <h2 className="mb-2 text-sm font-medium text-muted-foreground">Questo mese</h2>
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MoneyStat label="Entrate" value={monthTotals.income} hint={`Venduto ${formatMoney(monthTotals.netSold)} · resi ${formatMoney(monthTotals.returns)}`} />
        <MoneyStat label="Guadagno" value={monthTotals.profit} tone="positive" hint={`Costo merce ${formatMoney(monthTotals.cost)}`} />
        <CountStat label="Operazioni" value={monthTotals.sales + monthTotals.exchanges + monthTotals.returnsCount} hint={`${monthTotals.exchanges} cambi · ${monthTotals.returnsCount} resi`} />
        <MoneyStat label="Magazzino (a costo)" value={stock.totals.cost} hint={`${stock.totals.pieces} pz · al pubblico ${formatMoney(stock.totals.retail)}`} />
      </div>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Entrate ultimi 30 giorni</CardTitle>
          <CardDescription>Incasso netto giornaliero</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex h-40 items-end gap-1" role="img" aria-label="Grafico entrate degli ultimi 30 giorni">
            {days.map((d) => {
              const v = Number(byDay.get(d)?.income ?? 0);
              return (
                <div key={d} className="group relative flex h-full flex-1 items-end">
                  <div className="w-full rounded-t-md bg-primary/80 transition-colors group-hover:bg-primary" style={{ height: `${Math.max(v > 0 ? 3 : 0, (v / max) * 100)}%` }} />
                  <span className="pointer-events-none absolute -top-7 left-1/2 hidden -translate-x-1/2 rounded-md bg-popover px-2 py-0.5 text-xs whitespace-nowrap shadow group-hover:block">
                    {formatCivilDate(d)} · {formatMoney(v.toFixed(2))}
                  </span>
                </div>
              );
            })}
          </div>
          <div className="mt-1 flex justify-between text-xs text-muted-foreground">
            <span>{formatCivilDate(from30)}</span>
            <span>{formatCivilDate(today)}</span>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Ultime operazioni</CardTitle>
          </CardHeader>
          <CardContent>
            {recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nessuna vendita ancora.</p>
            ) : (
              <ul className="divide-y text-sm">
                {recent.map((s) => (
                  <li key={s.id} className={`flex justify-between gap-2 py-2 ${s.voidedAt ? "opacity-50 line-through" : ""}`}>
                    <Link href={`/vendite/${s.id}`} className="hover:underline">
                      n. {s.number} · {KIND_LABELS[s.kind]} · {formatDateTime(s.createdAt)}
                    </Link>
                    <span className="tabular-nums">{formatMoney(s.total)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Più venduti del mese</CardTitle>
          </CardHeader>
          <CardContent>
            {top.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nessuna vendita questo mese.</p>
            ) : (
              <ol className="divide-y text-sm">
                {top.map((t) => (
                  <li key={t.productId} className="flex justify-between gap-2 py-2">
                    <Link href={`/articoli/${t.productId}`} className="truncate hover:underline">
                      {t.internalCode} · {t.description}
                    </Link>
                    <span className="whitespace-nowrap tabular-nums">
                      {Number(t.pieces)} pz · {formatMoney(t.income)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Esauriti (già venduti)</CardTitle>
            <CardDescription>Taglie/colori a zero da riassortire</CardDescription>
          </CardHeader>
          <CardContent>
            {lowStock.length === 0 ? (
              <p className="text-sm text-muted-foreground">Niente da riassortire.</p>
            ) : (
              <ul className="divide-y text-sm">
                {lowStock.map((v) => (
                  <li key={v.id} className="flex justify-between gap-2 py-2">
                    <Link href={`/articoli/${v.product.id}`} className="truncate hover:underline">
                      {v.product.internalCode} · {v.product.description} · {v.color} {v.size}
                    </Link>
                    <span className={`tabular-nums ${v.stock < 0 ? "text-red-600" : "text-muted-foreground"}`}>{v.stock}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
      <div className="mt-6 lg:hidden">
        <Link href="/cerca" className={buttonVariants({ variant: "outline", className: "w-full" })}>
          <BarcodeIcon /> Verifica un barcode
        </Link>
      </div>
    </>
  );
}
