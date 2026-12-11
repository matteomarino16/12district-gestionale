"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon, PencilIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteVariantAction, setStockAction, updateBarcodeAction } from "@/modules/products/actions";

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
      <button type="button" onClick={() => setEditing(true)} className={`tabular-nums underline-offset-2 hover:underline ${stock < 0 ? "text-red-600" : ""}`} title="Rettifica giacenza">
        {stock}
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
