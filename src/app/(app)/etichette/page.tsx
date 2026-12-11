import type { Metadata } from "next";
import Link from "next/link";
import { TagIcon } from "lucide-react";
import { ScanNavigate } from "@/components/barcode/scan-navigate";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { LabelSheet, type LabelItem } from "@/components/labels/label-sheet";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { getEnv } from "@/lib/env";
import { formatCivilDate } from "@/lib/format";
import { param } from "@/lib/list-params";
import { uuid } from "@/lib/validation/common";
import { resolveCode } from "@/modules/products/service";
import { compareSizes } from "@/modules/products/sizes";
import { DOC_TYPE_LABELS } from "@/modules/purchases/service";

export const metadata: Metadata = { title: "Etichette" };

type V = { id: string; color: string; size: string; barcode: string; stock: number; product: { internalCode: string; articleCode: string | null; description: string; salePrice: { toFixed(n: number): string } } };

function toItem(v: V, quantity: number): LabelItem {
  return {
    variantId: v.id,
    internalCode: v.product.internalCode,
    articleCode: v.product.articleCode,
    description: v.product.description,
    color: v.color,
    size: v.size,
    barcode: v.barcode,
    price: v.product.salePrice.toFixed(2),
    quantity,
  };
}

const sortItems = (a: LabelItem, b: LabelItem) => a.internalCode.localeCompare(b.internalCode) || a.color.localeCompare(b.color) || compareSizes(a.size, b.size);
const productSelect = { select: { internalCode: true, articleCode: true, description: true, salePrice: true } } as const;

export default async function LabelsPage({ searchParams }: PageProps<"/etichette">) {
  await requireUser();
  const sp = await searchParams;
  const docId = param(sp, "documento");
  const productIds = (param(sp, "articoli") ?? "").split(",").filter((i) => uuid.safeParse(i).success).slice(0, 200);
  const q = param(sp, "q");
  let items: LabelItem[] = [];
  let title = "";

  if (docId && uuid.safeParse(docId).success) {
    const doc = await prisma.purchaseDocument.findUnique({
      where: { id: docId },
      include: { lines: { include: { variant: { include: { product: productSelect } } } } },
    });
    if (doc) {
      const qty = new Map<string, { v: V; n: number }>();
      for (const l of doc.lines) qty.set(l.variantId, { v: l.variant, n: (qty.get(l.variantId)?.n ?? 0) + l.quantity });
      items = [...qty.values()].map(({ v, n }) => toItem(v, n));
      title = `${DOC_TYPE_LABELS[doc.type]} n. ${doc.number} del ${formatCivilDate(doc.date)} — una etichetta per pezzo caricato`;
    }
  } else if (productIds.length > 0) {
    const variants = await prisma.productVariant.findMany({ where: { productId: { in: productIds } }, include: { product: productSelect } });
    items = variants.map((v) => toItem(v, Math.max(v.stock, 0)));
    title = "Una etichetta per pezzo in magazzino (modificabile)";
  } else if (q) {
    const res = await resolveCode(prisma, q);
    if (res.type === "variant") items = [toItem(res.variant, 1)];
    if (res.type === "product") items = res.variants.map((v) => toItem(v, Math.max(v.stock, 0)));
    title = `Codice ${q}`;
  }
  items.sort(sortItems);

  return (
    <>
      <PageHeader title="Etichette" description="Codice prodotto, taglia, colore, prezzo e barcode per l'etichettatrice" />
      <div className="glass mb-6 rounded-3xl p-4">
        <ScanNavigate placeholder="Spara un barcode o scrivi un codice interno per ristampare l'etichetta…" />
        <p className="mt-2 text-xs text-muted-foreground">
          Puoi anche stampare dalle schede: <Link href="/articoli" className="underline">Articoli</Link> (selezione multipla) o da un{" "}
          <Link href="/carico" className="underline">documento di carico</Link>.
        </p>
      </div>
      {items.length === 0 ? (
        <EmptyState icon={TagIcon} title={q || docId || productIds.length ? "Nessun articolo trovato" : "Scegli cosa stampare"} />
      ) : (
        <LabelSheet key={JSON.stringify(sp)} items={items} store={getEnv().STORE_NAME} title={title} />
      )}
    </>
  );
}
