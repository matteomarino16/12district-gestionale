"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { XIcon } from "lucide-react";
import { toast } from "sonner";
import { ScanInput } from "@/components/barcode/scan-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDocumentLineAction } from "@/modules/purchases/actions";
import { lookupCodeAction, type ScanItem } from "@/modules/sales/actions";

/** Carico rapido: ogni lettura aggiunge i pezzi indicati della variante al documento. */
export function LoadScanner({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [qty, setQty] = useState("1");
  const [cost, setCost] = useState("");
  const [picker, setPicker] = useState<ScanItem[] | null>(null);
  const [pending, start] = useTransition();

  const load = (item: ScanItem) =>
    start(async () => {
      const n = Math.max(1, Number.parseInt(qty, 10) || 1);
      const res = await addDocumentLineAction(documentId, item.variantId, n, cost);
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(`+${n} ${item.internalCode} ${item.color} ${item.size}`);
        router.refresh();
      }
    });

  const onScan = (code: string) =>
    start(async () => {
      const res = await lookupCodeAction(code);
      if (res.type === "none") toast.error(`Codice "${res.code}" non trovato: crea l'articolo con "Nuovo articolo su questo documento".`);
      else if (res.type === "variant") load(res.item);
      else if (res.items.length === 1) load(res.items[0]);
      else setPicker(res.items);
    });

  return (
    <div className="glass space-y-3 rounded-3xl p-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="load-qty">Pezzi per lettura</Label>
          <Input id="load-qty" type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} className="w-24" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="load-cost">Costo unitario (vuoto = costo articolo)</Label>
          <Input id="load-cost" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} className="w-40" placeholder="—" />
        </div>
      </div>
      <ScanInput onScan={onScan} busy={pending} placeholder="Spara il barcode o il codice interno per caricare…" />
      {picker && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">
              {picker[0].internalCode} · {picker[0].description}: scegli colore e taglia
            </p>
            <Button size="icon-sm" variant="ghost" onClick={() => setPicker(null)} aria-label="Chiudi">
              <XIcon />
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {picker.map((i) => (
              <Button key={i.variantId} variant="outline" size="sm" onClick={() => load(i)} disabled={pending}>
                {i.color} · {i.size}
              </Button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
