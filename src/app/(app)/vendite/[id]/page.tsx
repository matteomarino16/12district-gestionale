import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/common/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { VoidSaleForm } from "@/components/sales/void-sale-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { formatCivilDate, formatDateTime, formatMoney } from "@/lib/format";
import { uuid } from "@/lib/validation/common";
import { getSale, KIND_LABELS, PAYMENT_LABELS } from "@/modules/sales/service";

export const metadata: Metadata = { title: "Operazione di cassa" };

export default async function SalePage({ params }: PageProps<"/vendite/[id]">) {
  await requireUser();
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const sale = await getSale(prisma, id);
  if (!sale) notFound();
  const total = Number(sale.total);
  const profit = sale.lines.reduce((a, l) => {
    const m = Number(l.lineTotal) - Number(l.unitCost) * l.quantity;
    return a + (l.direction === "OUT" ? m : -m);
  }, 0);

  return (
    <>
      <PageHeader
        title={`${KIND_LABELS[sale.kind]} n. ${sale.number}`}
        description={`${formatCivilDate(sale.saleDate)} · registrata ${formatDateTime(sale.createdAt)}${sale.user ? ` da ${sale.user.name}` : ""}`}
        actions={!sale.voidedAt ? <VoidSaleForm saleId={sale.id} /> : undefined}
      />
      {sale.voidedAt && (
        <p className="mb-4 rounded-2xl border border-red-500/30 bg-red-500/10 p-3 text-sm">
          Annullata il {formatDateTime(sale.voidedAt)}: {sale.voidReason}. Le giacenze sono state ripristinate e l&apos;operazione è esclusa dai totali.
        </p>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="glass overflow-x-auto rounded-3xl">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead />
                <TableHead>Articolo</TableHead>
                <TableHead>Colore · Taglia</TableHead>
                <TableHead className="text-right">Q.tà</TableHead>
                <TableHead className="text-right">Prezzo</TableHead>
                <TableHead className="text-right">Sconto</TableHead>
                <TableHead className="text-right">Totale</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sale.lines.map((l) => (
                <TableRow key={l.id}>
                  <TableCell>{l.direction === "OUT" ? <StatusBadge tone="success">Esce</StatusBadge> : <StatusBadge tone="warning">Rientra</StatusBadge>}</TableCell>
                  <TableCell>
                    <Link href={`/articoli/${l.variant.product.id}`} className="font-medium hover:underline">
                      {l.variant.product.internalCode} · {l.variant.product.description}
                    </Link>
                    <div className="font-mono text-xs text-muted-foreground">{l.variant.barcode}</div>
                    {l.originalSaleLine && (
                      <div className="text-xs text-muted-foreground">
                        acquistato il {formatCivilDate(l.originalSaleLine.sale.saleDate)} ·{" "}
                        <Link href={`/vendite/${l.originalSaleLine.sale.id}`} className="underline">
                          n. {l.originalSaleLine.sale.number}
                        </Link>
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {l.variant.color} · {l.variant.size}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{l.quantity}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(l.unitPrice)}</TableCell>
                  <TableCell className="text-right tabular-nums">{Number(l.discount) > 0 ? formatMoney(l.discount) : "—"}</TableCell>
                  <TableCell className="text-right font-medium tabular-nums">{formatMoney(l.direction === "IN" ? `-${l.lineTotal.toFixed(2)}` : l.lineTotal)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <Card className="h-fit">
          <CardHeader>
            <CardTitle>Riepilogo</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="space-y-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Capi usciti</dt>
                <dd className="tabular-nums">{formatMoney(sale.itemsTotal)}</dd>
              </div>
              {Number(sale.discount) > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Sconto</dt>
                  <dd className="tabular-nums">-{formatMoney(sale.discount)}</dd>
                </div>
              )}
              {Number(sale.returnedTotal) > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Capi rientrati</dt>
                  <dd className="tabular-nums">-{formatMoney(sale.returnedTotal)}</dd>
                </div>
              )}
              <div className="flex justify-between border-t pt-2 text-base font-semibold">
                <dt>{total < 0 ? "Rimborsato" : sale.kind === "EXCHANGE" ? "Differenza pagata" : "Incassato"}</dt>
                <dd className="tabular-nums">{formatMoney(Math.abs(total).toFixed(2))}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Guadagno</dt>
                <dd className="tabular-nums">{formatMoney(profit.toFixed(2))}</dd>
              </div>
              {sale.paymentMethod && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Pagamento</dt>
                  <dd>{PAYMENT_LABELS[sale.paymentMethod]}</dd>
                </div>
              )}
              {sale.customerName && (
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Cliente</dt>
                  <dd>
                    {sale.customerId ? (
                      <Link href={`/clienti/${sale.customerId}`} className="underline">
                        {sale.customerName}
                      </Link>
                    ) : (
                      sale.customerName
                    )}
                  </dd>
                </div>
              )}
            </dl>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
