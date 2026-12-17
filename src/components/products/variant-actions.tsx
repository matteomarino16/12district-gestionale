"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, PencilIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteVariantAction, renameVariantAction, setStockAction, updateBarcodeAction } from "@/modules/products/actions";
import { updateDocumentLineQuantityAction } from "@/modules/purchases/actions";

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean; message?: string; error?: string }>, after?: () => void) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) toast.error(res.error);
      else {
        if (res.message) toast.success(res.message);
        after?.();
        router.refresh();
      }
    });
  return { pending, run };
}

export function BarcodeEditor({ variantId, barcode }: { variantId: string; barcode: string }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(barcode);
  const { pending, run } = useRun();
  if (!editing)
    return (
      <span className="inline-flex items-center gap-1 font-mono text-xs">
        {barcode}
        <Button size="icon-xs" variant="ghost" onClick={() => setEditing(true)} aria-label="Modifica barcode">
          <PencilIcon />
        </Button>
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1">
      <Input value={value} onChange={(e) => setValue(e.target.value)} className="h-7 w-40 font-mono text-xs" autoFocus aria-label="Barcode" />
      <Button size="icon-xs" disabled={pending} onClick={() => run(() => updateBarcodeAction(variantId, value), () => setEditing(false))} aria-label="Salva">
        <CheckIcon />
      </Button>
      <Button size="icon-xs" variant="ghost" onClick={() => setEditing(false)} aria-label="Annulla">
        <XIcon />
      </Button>
    </span>
  );
}

export function StockEditor({ variantId, stock }: { variantId: string; stock: number }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(stock));
  const { pending, run } = useRun();
  if (!editing)
    return (
      <button
        type="button"
        onClick={() => setEditing(true)}
        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 tabular-nums hover:bg-muted ${stock < 0 ? "text-red-600" : ""}`}
        title="Modifica quantità"
      >
        {stock}
        <PencilIcon className="size-3 opacity-40" />
      </button>
    );
  return (
    <span className="inline-flex items-center gap-1">
      <Input value={value} onChange={(e) => setValue(e.target.value)} type="number" min={0} className="h-7 w-16 text-center" autoFocus aria-label="Giacenza contata" />
      <Button size="icon-xs" disabled={pending} onClick={() => run(() => setStockAction(variantId, Number(value), "Rettifica inventario"), () => setEditing(false))} aria-label="Salva">
        <CheckIcon />
      </Button>
      <Button size="icon-xs" variant="ghost" onClick={() => setEditing(false)} aria-label="Annulla">
        <XIcon />
      </Button>
    </span>
  );
}

export function DeleteVariantButton({ variantId }: { variantId: string }) {
  const { pending, run } = useRun();
  return (
    <Button
      size="icon-xs"
      variant="ghost"
      disabled={pending}
      aria-label="Elimina variante"
      onClick={() => {
        if (confirm("Eliminare questa variante? Possibile solo se non è mai stata venduta o caricata da documento.")) run(() => deleteVariantAction(variantId));
      }}
    >
      <Trash2Icon />
    </Button>
  );
}

/** Cambia colore e taglia di una variante (barcode e storico restano). */
export function VariantNameEditor({ variantId, color, size }: { variantId: string; color: string; size: string }) {
  const [editing, setEditing] = useState(false);
  const [c, setC] = useState(color);
  const [sz, setSz] = useState(size);
  const { pending, run } = useRun();
  if (!editing)
    return (
      <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-left hover:bg-muted" title="Modifica colore e taglia">
        <span>{color}</span>
        <span className="font-semibold">{size}</span>
        <PencilIcon className="size-3 opacity-40" />
      </button>
    );
  return (
    <span className="inline-flex items-center gap-1">
      <Input value={c} onChange={(e) => setC(e.target.value)} className="h-7 w-28" autoFocus aria-label="Colore" />
      <Input value={sz} onChange={(e) => setSz(e.target.value.toUpperCase())} className="h-7 w-16 text-center" aria-label="Taglia" />
      <Button size="icon-xs" disabled={pending} onClick={() => run(() => renameVariantAction(variantId, c, sz), () => setEditing(false))} aria-label="Salva">
        <CheckIcon />
      </Button>
      <Button size="icon-xs" variant="ghost" onClick={() => setEditing(false)} aria-label="Annulla">
        <XIcon />
      </Button>
    </span>
  );
}

/** Corregge la quantità di una riga di carico (la giacenza segue). */
export function LineQuantityEditor({ lineId, quantity }: { lineId: string; quantity: number }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(quantity));
  const { pending, run } = useRun();
  if (!editing)
    return (
      <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 tabular-nums hover:bg-muted" title="Modifica quantità caricata">
        {quantity}
        <PencilIcon className="size-3 opacity-40" />
      </button>
    );
  return (
    <span className="inline-flex items-center gap-1">
      <Input value={value} onChange={(e) => setValue(e.target.value)} type="number" min={1} className="h-7 w-16 text-center" autoFocus aria-label="Quantità caricata" />
      <Button size="icon-xs" disabled={pending} onClick={() => run(() => updateDocumentLineQuantityAction(lineId, Number(value)), () => setEditing(false))} aria-label="Salva">
        <CheckIcon />
      </Button>
      <Button size="icon-xs" variant="ghost" onClick={() => setEditing(false)} aria-label="Annulla">
        <XIcon />
      </Button>
    </span>
  );
}
