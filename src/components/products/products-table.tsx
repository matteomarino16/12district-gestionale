"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { StatusBadge } from "@/components/common/status-badge";
import { ShopifySyncButton } from "@/components/shopify/shopify-buttons";
import { PencilIcon } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoney } from "@/lib/format";
import { setProductFlagAction } from "@/modules/products/actions";

export type ProductRow = {
  id: string;
  internalCode: string;
  articleCode: string | null;
  description: string;
  brand: string | null;
  sector: string | null;
  season: string | null;
  costPrice: string;
  salePrice: string;
  online: boolean;
  shopifySync: boolean;
  colors: string[];
  sizes: string[];
  stock: number;
  sold: number;
};

export function ProductsTable({ rows, header }: { rows: ProductRow[]; header: React.ReactNode }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const apply = (ids: string[], flag: "online" | "shopifySync" | "archived", value: boolean) =>
    start(async () => {
      const res = await setProductFlagAction(ids, flag, value);
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(res.message);
        router.refresh();
      }
    });

  const ids = [...selected];
  return (
    <>
      {header}
      {selected.size > 0 && (
        <div className="glass-strong sticky top-20 z-10 mb-3 flex flex-wrap items-center gap-2 rounded-2xl p-2 text-sm">
          <span className="px-2 font-medium">{selected.size} selezionati</span>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => apply(ids, "shopifySync", true)}>
            Spunta per Shopify
          </Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => apply(ids, "shopifySync", false)}>
            Togli da Shopify
          </Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => apply(ids, "online", true)}>
            Segna online
          </Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => apply(ids, "online", false)}>
            Segna non online
          </Button>
          <Link href={`/etichette?articoli=${ids.join(",")}`} className="rounded-full px-3 py-1 font-medium hover:bg-muted">
            Stampa etichette
          </Link>
          <ShopifySyncButton ids={ids} size="sm" variant="default" label={`Carica su Shopify (${ids.length})`} />
          <a href={`/api/shopify-export?ids=${ids.join(",")}`} className="rounded-full px-3 py-1 font-medium hover:bg-muted">
            Esporta CSV Shopify
          </a>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Deseleziona
          </Button>
        </div>
      )}
      <div className="glass overflow-x-auto rounded-3xl">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-8">
                <input
                  type="checkbox"
                  aria-label="Seleziona tutti"
                  checked={allSelected}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)))}
                  className="size-4 accent-black dark:accent-white"
                />
              </TableHead>
              <TableHead>Codice</TableHead>
              <TableHead>Descrizione</TableHead>
              <TableHead className="hidden lg:table-cell">Settore · Stagione</TableHead>
              <TableHead className="hidden xl:table-cell">Taglie · Colori</TableHead>
              <TableHead className="text-right">Costo</TableHead>
              <TableHead className="text-right">Prezzo</TableHead>
              <TableHead className="text-right">Giac.</TableHead>
              <TableHead className="text-right">Venduti</TableHead>
              <TableHead className="text-center">Online</TableHead>
              <TableHead className="text-center">Shopify</TableHead>
              <TableHead className="w-10">
                <span className="sr-only">Modifica</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id} data-state={selected.has(r.id) ? "selected" : undefined}>
                <TableCell>
                  <input type="checkbox" aria-label={`Seleziona ${r.internalCode}`} checked={selected.has(r.id)} onChange={() => toggle(r.id)} className="size-4 accent-black dark:accent-white" />
                </TableCell>
                <TableCell className="font-mono text-xs">
                  <Link href={`/articoli/${r.id}`} className="font-semibold hover:underline">
                    {r.internalCode}
                  </Link>
                  {r.articleCode && <div className="text-muted-foreground">{r.articleCode}</div>}
                </TableCell>
                <TableCell>
                  <Link href={`/articoli/${r.id}`} className="font-medium hover:underline">
                    {r.description}
                  </Link>
                  {r.brand && <div className="text-xs text-muted-foreground">{r.brand}</div>}
                </TableCell>
                <TableCell className="hidden text-sm lg:table-cell">
                  {r.sector ?? "—"} · {r.season ?? "—"}
                </TableCell>
                <TableCell className="hidden max-w-56 text-xs text-muted-foreground xl:table-cell">
                  <div className="truncate">{r.sizes.join(" ")}</div>
                  <div className="truncate">{r.colors.join(", ")}</div>
                </TableCell>
                <TableCell className="text-right tabular-nums text-muted-foreground">{formatMoney(r.costPrice)}</TableCell>
                <TableCell className="text-right font-medium tabular-nums">{formatMoney(r.salePrice)}</TableCell>
                <TableCell className="text-right">
                  <Link
                    href={`/articoli/${r.id}?modifica=1#tabella`}
                    title="Modifica quantità e taglie"
                    className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 tabular-nums hover:bg-muted ${r.stock < 0 ? "text-red-600" : r.stock === 0 ? "text-muted-foreground" : ""}`}
                  >
                    {r.stock}
                    <PencilIcon className="size-3 opacity-40" />
                  </Link>
                </TableCell>
                <TableCell className="text-right tabular-nums">{r.sold > 0 ? <StatusBadge tone="success">{r.sold}</StatusBadge> : <span className="text-muted-foreground">no</span>}</TableCell>
                <TableCell className="text-center">
                  <input
                    type="checkbox"
                    aria-label="Online sul sito"
                    checked={r.online}
                    disabled={pending}
                    onChange={() => apply([r.id], "online", !r.online)}
                    className="size-4 accent-emerald-600"
                  />
                </TableCell>
                <TableCell className="text-center">
                  <input
                    type="checkbox"
                    aria-label="Da caricare su Shopify"
                    checked={r.shopifySync}
                    disabled={pending}
                    onChange={() => apply([r.id], "shopifySync", !r.shopifySync)}
                    className="size-4 accent-emerald-600"
                  />
                </TableCell>
                <TableCell>
                  <Link href={`/articoli/${r.id}/modifica`} className={buttonVariants({ variant: "ghost", size: "icon-xs" })} aria-label={`Modifica ${r.internalCode}`} title="Modifica articolo">
                    <PencilIcon />
                  </Link>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
