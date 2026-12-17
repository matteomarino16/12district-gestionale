import type { Metadata } from "next";
import Link from "next/link";
import { DownloadIcon, UsersIcon } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { CountStat } from "@/components/common/stat-card";
import { StatusBadge } from "@/components/common/status-badge";
import { NewCustomerPanel } from "@/components/customers/customer-form";
import { PageHeader } from "@/components/layout/page-header";
import { ListToolbar } from "@/components/tables/list-toolbar";
import { buttonVariants } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { formatCivilDate, formatMoney } from "@/lib/format";
import { buildQuery, param, pickEnum } from "@/lib/list-params";
import { customerCounts, listCustomers, type CustomerFilter } from "@/modules/customers/service";

export const metadata: Metadata = { title: "Clienti" };

export default async function CustomersPage({ searchParams }: PageProps<"/clienti">) {
  await requireUser();
  const sp = await searchParams;
  const filter: CustomerFilter = { q: param(sp, "q")?.trim().slice(0, 100), newsletter: pickEnum(param(sp, "newsletter"), ["si", "no"] as const) };
  const [rows, counts] = await Promise.all([listCustomers(prisma, filter), customerCounts(prisma)]);
  return (
    <>
      <PageHeader
        title="Clienti"
        description="Registrati in cassa o da qui: acquisti, spesa e iscrizione alla newsletter"
        actions={
          <>
            <a href={`/api/clienti-export${buildQuery(sp, {})}`} className={buttonVariants({ variant: "outline" })}>
              <DownloadIcon /> Esporta CSV
            </a>
            <NewCustomerPanel />
          </>
        }
      />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <CountStat label="Clienti registrati" value={counts.total} />
        <CountStat label="Iscritti alla newsletter" value={counts.newsletter} hint={<Link href="/newsletter" className="underline">Vai alla newsletter</Link>} />
      </div>
      <ListToolbar q={filter.q} placeholder="Nome, cognome, email, telefono o n. cliente…" resetHref="/clienti">
        <NativeSelect name="newsletter" defaultValue={filter.newsletter ?? ""} aria-label="Newsletter">
          <NativeSelectOption value="">Tutti</NativeSelectOption>
          <NativeSelectOption value="si">Iscritti alla newsletter</NativeSelectOption>
          <NativeSelectOption value="no">Non iscritti</NativeSelectOption>
        </NativeSelect>
      </ListToolbar>
      {rows.length === 0 ? (
        <EmptyState
          icon={UsersIcon}
          title={filter.q || filter.newsletter ? "Nessun cliente trovato" : "Ancora nessun cliente"}
          description="Registra i clienti in cassa al momento del pagamento, oppure con il pulsante Nuovo cliente."
        />
      ) : (
        <div className="glass overflow-x-auto rounded-3xl">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-16">N.</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead className="hidden md:table-cell">Contatti</TableHead>
                <TableHead>Newsletter</TableHead>
                <TableHead className="text-right">Acquisti</TableHead>
                <TableHead className="text-right">Speso</TableHead>
                <TableHead className="hidden text-right lg:table-cell">Ultimo acquisto</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="text-muted-foreground tabular-nums">{c.number}</TableCell>
                  <TableCell className="font-medium">
                    <Link href={`/clienti/${c.id}`} className="hover:underline">
                      {c.lastName} {c.firstName}
                    </Link>
                  </TableCell>
                  <TableCell className="hidden text-sm md:table-cell">{[c.email, c.phone].filter(Boolean).join(" · ") || "—"}</TableCell>
                  <TableCell>{c.newsletter ? <StatusBadge tone="success">Iscritto</StatusBadge> : <StatusBadge tone="muted">No</StatusBadge>}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.purchases}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(c.spent)}</TableCell>
                  <TableCell className="hidden text-right lg:table-cell">{c.lastPurchase ? formatCivilDate(c.lastPurchase) : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
