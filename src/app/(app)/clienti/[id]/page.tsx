import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftIcon, Trash2Icon } from "lucide-react";
import { ConfirmAction } from "@/components/common/confirm-action";
import { CountStat, MoneyStat } from "@/components/common/stat-card";
import { StatusBadge } from "@/components/common/status-badge";
import { CustomerForm } from "@/components/customers/customer-form";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { formatCivilDate, formatDateTime, formatMoney } from "@/lib/format";
import { civilFromDb } from "@/lib/timezone/civil-date";
import { uuid } from "@/lib/validation/common";
import { deleteCustomerAction } from "@/modules/customers/actions";
import { getCustomer } from "@/modules/customers/service";
import { KIND_LABELS } from "@/modules/sales/service";

export const metadata: Metadata = { title: "Cliente" };

export default async function CustomerPage({ params }: PageProps<"/clienti/[id]">) {
  await requireUser();
  const { id } = await params;
  if (!uuid.safeParse(id).success) notFound();
  const c = await getCustomer(prisma, id);
  if (!c) notFound();
  const deleteAction = deleteCustomerAction.bind(null, c.id);
  return (
    <>
      <Link href="/clienti" className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> Clienti
      </Link>
      <PageHeader
        title={`${c.firstName} ${c.lastName}`}
        description={`Cliente n. ${c.number} · registrato il ${formatDateTime(c.createdAt)}`}
        actions={
          <ConfirmAction
            trigger={
              <>
                <Trash2Icon /> Cancella scheda
              </>
            }
            title="Cancellare la scheda cliente?"
            description="I dati del cliente vengono eliminati definitivamente (diritto all'oblio). Le sue vendite restano nello storico, senza nome."
            confirmLabel="Cancella"
            action={deleteAction}
          />
        }
      />
      <div className="mb-6 flex flex-wrap gap-2">
        {c.newsletter ? (
          <StatusBadge tone="success">Iscritto alla newsletter{c.newsletterConsentAt && ` dal ${formatCivilDate(c.newsletterConsentAt)}`}</StatusBadge>
        ) : (
          <StatusBadge tone="muted">Non iscritto alla newsletter{c.unsubscribedAt && ` · disiscritto il ${formatCivilDate(c.unsubscribedAt)}`}</StatusBadge>
        )}
      </div>
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <MoneyStat label="Speso in totale" value={c.stats.spent} />
        <CountStat label="Acquisti" value={c.stats.purchases} />
        <CountStat label="Capi acquistati" value={c.stats.pieces} />
      </div>
      <div className="glass mb-6 rounded-3xl p-5">
        <h2 className="mb-3 text-sm font-semibold">Dati del cliente</h2>
        <CustomerForm
          customer={{
            id: c.id,
            firstName: c.firstName,
            lastName: c.lastName,
            email: c.email,
            phone: c.phone,
            birthDate: c.birthDate ? civilFromDb(c.birthDate) : null,
            city: c.city,
            notes: c.notes,
            newsletter: c.newsletter,
          }}
        />
      </div>
      <h2 className="mb-3 text-lg font-semibold">Acquisti</h2>
      {c.sales.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nessun acquisto registrato. In cassa scegli il cliente prima di confermare la vendita.</p>
      ) : (
        <div className="glass overflow-x-auto rounded-3xl">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Operazione</TableHead>
                <TableHead>Capi</TableHead>
                <TableHead className="text-right">Totale</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {c.sales.map((s) => (
                <TableRow key={s.id} className={s.voidedAt ? "opacity-50" : undefined}>
                  <TableCell>{formatCivilDate(s.saleDate)}</TableCell>
                  <TableCell>
                    <Link href={`/vendite/${s.id}`} className="hover:underline">
                      {KIND_LABELS[s.kind]} n. {s.number}
                    </Link>
                    {s.voidedAt && <StatusBadge tone="danger" className="ml-2">Annullata</StatusBadge>}
                  </TableCell>
                  <TableCell className="text-sm">
                    {s.lines.map((l) => `${l.direction === "IN" ? "↩ " : ""}${l.quantity}× ${l.variant.product.description} ${l.variant.color} ${l.variant.size}`).join(", ")}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(s.total)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <p className="mt-6 text-xs text-muted-foreground">
        <Link href={`/cassa?cliente=${c.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
          Nuova vendita per questo cliente
        </Link>
      </p>
    </>
  );
}
