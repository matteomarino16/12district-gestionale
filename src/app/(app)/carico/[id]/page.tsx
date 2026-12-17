import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PencilIcon, PlusIcon, TagIcon, Trash2Icon } from "lucide-react";
import { ConfirmAction } from "@/components/common/confirm-action";
import { StatusBadge } from "@/components/common/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { LineQuantityEditor, VariantNameEditor } from "@/components/products/variant-actions";
import { LoadScanner } from "@/components/purchases/load-scanner";
import { buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { formatCivilDate, formatMoney } from "@/lib/format";
import { uuid } from "@/lib/validation/common";
import { deleteDocumentAction, removeDocumentLineAction } from "@/modules/purchases/actions";
import { DOC_TYPE_LABELS, getDocument } from "@/modules/purchases/service";

export const metadata: Metadata = { title: "Documento di carico" };

export default async function DocumentPage({ params, searchParams }: PageProps<"/carico/[id]">) {
  await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  if (!uuid.safeParse(id).success) notFound();
  const doc = await getDocument(prisma, id);
  if (!doc) notFound();
  const pieces = doc.lines.reduce((a, l) => a + l.quantity, 0);
  const value = doc.lines.reduce((a, l) => a + Number(l.unitCost) * l.quantity, 0);
  const created = typeof sp.creato === "string" ? sp.creato : null;

  return (
    <>
      <PageHeader
        title={`${DOC_TYPE_LABELS[doc.type]} n. ${doc.number}`}
        description={`${doc.name} · ${formatCivilDate(doc.date)} · ${doc.supplier.name}${doc.supplier.type ? ` (${doc.supplier.type})` : ""}`}
        actions={
          <>
            <Link href={`/etichette?documento=${doc.id}`} className={buttonVariants({ variant: "outline" })}>
              <TagIcon /> Etichette del carico
            </Link>
            <Link href={`/carico/${doc.id}/modifica`} className={buttonVariants({ variant: "outline" })}>
              <PencilIcon /> Modifica
            </Link>
            <Link href={`/articoli/nuovo?documento=${doc.id}`} className={buttonVariants()}>
              <PlusIcon /> Nuovo articolo su questo documento
            </Link>
          </>
        }
      />
      {created && (
        <p className="mb-4 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm">
          Articolo creato e caricato.{" "}
          <Link href={`/etichette?articoli=${created}`} className="font-medium underline">
            Stampa le sue etichette
          </Link>
        </p>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        <StatusBadge tone="neutral">{pieces} pezzi</StatusBadge>
        <StatusBadge tone="neutral">Valore {formatMoney(value.toFixed(2))}</StatusBadge>
      </div>
      <div className="mb-6">
        <LoadScanner documentId={doc.id} />
      </div>
      {doc.lines.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Nessun articolo caricato. Spara i barcode degli articoli già in anagrafica oppure crea un nuovo articolo su questo documento.
        </p>
      ) : (
        <div className="glass overflow-x-auto rounded-3xl">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Codice</TableHead>
                <TableHead>Descrizione</TableHead>
                <TableHead>Colore e taglia</TableHead>
                <TableHead className="hidden md:table-cell">Barcode</TableHead>
                <TableHead className="text-right">Q.tà</TableHead>
                <TableHead className="text-right">Costo</TableHead>
                <TableHead className="text-right">Totale</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {doc.lines.map((l) => (
                <TableRow key={l.id}>
                  <TableCell className="font-mono text-xs">
                    <Link href={`/articoli/${l.variant.product.id}`} className="font-semibold hover:underline">
                      {l.variant.product.internalCode}
                    </Link>
                  </TableCell>
                  <TableCell>{l.variant.product.description}</TableCell>
                  <TableCell>
                    <VariantNameEditor variantId={l.variant.id} color={l.variant.color} size={l.variant.size} />
                  </TableCell>
                  <TableCell className="hidden font-mono text-xs md:table-cell">{l.variant.barcode}</TableCell>
                  <TableCell className="text-right">
                    <LineQuantityEditor lineId={l.id} quantity={l.quantity} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney(l.unitCost)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatMoney((Number(l.unitCost) * l.quantity).toFixed(2))}</TableCell>
                  <TableCell>
                    <ConfirmAction
                      trigger={<Trash2Icon />}
                      triggerVariant="ghost"
                      title="Rimuovere la riga?"
                      description={`La giacenza di ${l.variant.product.internalCode} ${l.variant.color} ${l.variant.size} verrà scalata di ${l.quantity}.`}
                      confirmLabel="Rimuovi"
                      action={removeDocumentLineAction.bind(null, l.id)}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {doc.lines.length === 0 && (
        <div className="mt-6">
          <ConfirmAction trigger="Elimina documento" title="Eliminare il documento?" description="Il documento è vuoto e verrà eliminato." confirmLabel="Elimina" action={deleteDocumentAction.bind(null, doc.id)} />
        </div>
      )}
      {doc.notes && <p className="mt-6 text-sm whitespace-pre-wrap text-muted-foreground">{doc.notes}</p>}
    </>
  );
}
