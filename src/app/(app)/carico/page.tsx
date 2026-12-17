import type { Metadata } from "next";
import Link from "next/link";
import { FileSpreadsheetIcon, PackagePlusIcon, PlusIcon } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { StatusBadge } from "@/components/common/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { ListToolbar } from "@/components/tables/list-toolbar";
import { buttonVariants } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { formatCivilDate, formatMoney } from "@/lib/format";
import { param, pickEnum } from "@/lib/list-params";
import { DOC_TYPE_LABELS, listDocuments } from "@/modules/purchases/service";

export const metadata: Metadata = { title: "Carico magazzino" };

export default async function DocumentsPage({ searchParams }: PageProps<"/carico">) {
  await requireUser();
  const sp = await searchParams;
  const q = param(sp, "q")?.trim().slice(0, 100);
  const type = pickEnum(param(sp, "tipo"), ["DDT", "INVOICE"] as const);
  const docs = await listDocuments(prisma, q, type);
  const newButton = (
    <>
      <Link href="/estrapola-prodotti" className={buttonVariants({ variant: "outline" })}>
        <FileSpreadsheetIcon /> Da file (Excel, PDF, Word)
      </Link>
      <Link href="/carico/nuovo" className={buttonVariants()}>
        <PlusIcon /> Nuovo documento
      </Link>
    </>
  );
  return (
    <>
      <PageHeader title="Carico magazzino" description="Bolle di acquisto e fatture: ogni riga caricata aumenta la giacenza" actions={newButton} />
      <ListToolbar q={q} placeholder="Numero, nome documento, fornitore…" resetHref="/carico">
        <NativeSelect name="tipo" defaultValue={type ?? ""} aria-label="Tipo">
          <NativeSelectOption value="">Bolle e fatture</NativeSelectOption>
          <NativeSelectOption value="DDT">Solo bolle</NativeSelectOption>
          <NativeSelectOption value="INVOICE">Solo fatture</NativeSelectOption>
        </NativeSelect>
      </ListToolbar>
      {docs.length === 0 ? (
        <EmptyState icon={PackagePlusIcon} title="Nessun documento di carico" description="Registra una bolla o una fattura d'acquisto e carica gli articoli." action={newButton} />
      ) : (
        <div className="glass overflow-x-auto rounded-3xl">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Data</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Numero</TableHead>
                <TableHead>Nome documento</TableHead>
                <TableHead>Fornitore</TableHead>
                <TableHead className="text-right">Pezzi</TableHead>
                <TableHead className="text-right">Valore</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {docs.map((d) => (
                <TableRow key={d.id}>
                  <TableCell>{formatCivilDate(d.date)}</TableCell>
                  <TableCell>
                    <StatusBadge tone={d.type === "INVOICE" ? "info" : "neutral"}>{DOC_TYPE_LABELS[d.type]}</StatusBadge>
                  </TableCell>
                  <TableCell className="font-mono">
                    <Link href={`/carico/${d.id}`} className="font-semibold hover:underline">
                      {d.number}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <Link href={`/carico/${d.id}`} className="hover:underline">
                      {d.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    {d.supplier.name}
                    {d.supplier.type && <span className="text-xs text-muted-foreground"> · {d.supplier.type}</span>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{d.pieces}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(d.value)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
