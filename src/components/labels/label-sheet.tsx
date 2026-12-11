"use client";

import { useEffect, useMemo, useState } from "react";
import { PrinterIcon } from "lucide-react";
import { BarcodeSvg } from "@/components/barcode/barcode-svg";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

export type LabelItem = {
  variantId: string;
  internalCode: string;
  articleCode: string | null;
  description: string;
  color: string;
  size: string;
  barcode: string;
  price: string;
  quantity: number;
};

type Settings = { layout: "roll" | "a4"; width: number; height: number; showStore: boolean; showDescription: boolean; cols: number };
const DEFAULTS: Settings = { layout: "roll", width: 50, height: 30, showStore: true, showDescription: true, cols: 4 };
const STORAGE_KEY = "12d-label-settings";

const PRESETS = [
  { label: "50 × 30 mm", width: 50, height: 30 },
  { label: "40 × 25 mm", width: 40, height: 25 },
  { label: "58 × 40 mm", width: 58, height: 40 },
  { label: "62 × 29 mm (Brother)", width: 62, height: 29 },
  { label: "57 × 32 mm (Dymo)", width: 57, height: 32 },
];

function money(price: string) {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(Number(price));
}

function OneLabel({ item, s, store }: { item: LabelItem; s: Settings; store: string }) {
  const small = s.height < 28;
  return (
    <div
      className="label flex flex-col overflow-hidden bg-white text-black"
      style={{ width: `${s.width}mm`, height: `${s.height}mm`, padding: "1.5mm 2mm", fontFamily: "Helvetica, Arial, sans-serif" }}
    >
      <div className="flex items-baseline justify-between gap-1 leading-none" style={{ fontSize: small ? "6pt" : "7pt" }}>
        <span className="font-bold">{s.showStore ? store : item.internalCode}</span>
        <span className="font-mono">{s.showStore ? item.internalCode : item.articleCode}</span>
      </div>
      {s.showDescription && !small && (
        <div className="truncate leading-tight" style={{ fontSize: "6.5pt", marginTop: "0.6mm" }}>
          {item.description}
        </div>
      )}
      <div className="flex items-end justify-between leading-none" style={{ marginTop: "0.8mm" }}>
        <div>
          <div style={{ fontSize: "5.5pt" }}>TAGLIA</div>
          <div className="font-black" style={{ fontSize: small ? "11pt" : "14pt" }}>
            {item.size}
          </div>
        </div>
        <div className="min-w-0 flex-1 px-1 text-center">
          <div style={{ fontSize: "5.5pt" }}>COLORE</div>
          <div className="truncate font-semibold" style={{ fontSize: small ? "6.5pt" : "7.5pt" }}>
            {item.color}
          </div>
        </div>
        <div className="text-right font-black" style={{ fontSize: small ? "11pt" : "14pt" }}>
          {money(item.price)}
        </div>
      </div>
      <div className="mt-auto">
        <BarcodeSvg value={item.barcode} height={small ? 22 : 28} showText className="block w-full" />
      </div>
    </div>
  );
}

export function LabelSheet({ items: initial, store, title }: { items: LabelItem[]; store: string; title: string }) {
  const [items, setItems] = useState(initial);
  const [s, setS] = useState<Settings>(DEFAULTS);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (saved) setS({ ...DEFAULTS, ...JSON.parse(saved) });
    } catch {}
  }, []);
  const update = (patch: Partial<Settings>) => {
    const next = { ...s, ...patch };
    setS(next);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  };
  const expanded = useMemo(() => items.flatMap((i) => Array.from({ length: Math.max(0, i.quantity) }, (_, n) => ({ ...i, key: `${i.variantId}-${n}` }))), [items]);

  const pageCss =
    s.layout === "roll"
      ? `@page { size: ${s.width}mm ${s.height}mm; margin: 0; } #print-area .label { break-after: page; page-break-after: always; }`
      : `@page { size: A4; margin: 8mm; } #print-area { display: grid !important; grid-template-columns: repeat(${s.cols}, ${s.width}mm); gap: 2mm; }`;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <style>{`@media print { ${pageCss} }`}</style>
      <div className="space-y-4">
        <div className="glass overflow-x-auto rounded-3xl p-4">
          <h2 className="mb-2 font-semibold">{title}</h2>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-muted-foreground">
                <th className="py-1">Articolo</th>
                <th>Colore</th>
                <th>Taglia</th>
                <th>Prezzo</th>
                <th className="text-right">Etichette</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => (
                <tr key={i.variantId} className="border-t">
                  <td className="py-1.5">
                    <span className="font-mono text-xs font-semibold">{i.internalCode}</span> {i.description}
                  </td>
                  <td>{i.color}</td>
                  <td className="font-medium">{i.size}</td>
                  <td>{money(i.price)}</td>
                  <td className="text-right">
                    <Input
                      type="number"
                      min={0}
                      value={i.quantity}
                      onChange={(e) => setItems((all) => all.map((x) => (x.variantId === i.variantId ? { ...x, quantity: Math.max(0, Number(e.target.value) || 0) } : x)))}
                      className="ml-auto h-8 w-20 text-center"
                      aria-label={`Etichette ${i.internalCode} ${i.color} ${i.size}`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="glass rounded-3xl p-4">
          <p className="mb-3 text-sm text-muted-foreground">Anteprima ({expanded.length} etichette)</p>
          <div id="print-area" className="flex flex-wrap gap-2">
            {expanded.map((i) => (
              <div key={i.key} className="shadow-sm ring-1 ring-black/10 print:shadow-none print:ring-0">
                <OneLabel item={i} s={s} store={store} />
              </div>
            ))}
          </div>
        </div>
      </div>
      <aside className="glass h-fit space-y-4 rounded-3xl p-4 xl:sticky xl:top-24">
        <h2 className="font-semibold">Etichettatrice</h2>
        <div className="space-y-1.5">
          <Label htmlFor="layout">Stampa su</Label>
          <NativeSelect id="layout" value={s.layout} onChange={(e) => update({ layout: e.target.value as Settings["layout"] })} className="w-full">
            <NativeSelectOption value="roll">Rotolo etichette (una per pagina)</NativeSelectOption>
            <NativeSelectOption value="a4">Foglio A4 adesivo</NativeSelectOption>
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label>Formato etichetta</Label>
          <div className="flex flex-wrap gap-1">
            {PRESETS.map((p) => (
              <Button key={p.label} size="xs" variant={s.width === p.width && s.height === p.height ? "default" : "outline"} onClick={() => update({ width: p.width, height: p.height })}>
                {p.label}
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <Input type="number" value={s.width} onChange={(e) => update({ width: Number(e.target.value) || 50 })} className="w-20" aria-label="Larghezza mm" />
            <span>×</span>
            <Input type="number" value={s.height} onChange={(e) => update({ height: Number(e.target.value) || 30 })} className="w-20" aria-label="Altezza mm" />
            <span className="text-sm text-muted-foreground">mm</span>
          </div>
        </div>
        {s.layout === "a4" && (
          <div className="space-y-1.5">
            <Label htmlFor="cols">Colonne per riga</Label>
            <Input id="cols" type="number" min={1} max={6} value={s.cols} onChange={(e) => update({ cols: Number(e.target.value) || 4 })} className="w-20" />
          </div>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.showStore} onChange={(e) => update({ showStore: e.target.checked })} className="size-4 accent-black" /> Nome negozio
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.showDescription} onChange={(e) => update({ showDescription: e.target.checked })} className="size-4 accent-black" /> Descrizione
        </label>
        <Button className="w-full" onClick={() => window.print()} disabled={expanded.length === 0}>
          <PrinterIcon /> Stampa {expanded.length} etichette
        </Button>
        <p className="text-xs text-muted-foreground">
          Nella finestra di stampa scegli l&apos;etichettatrice (Zebra, Brother, Dymo…), formato carta uguale all&apos;etichetta, margini &quot;Nessuno&quot; e scala 100%.
        </p>
      </aside>
    </div>
  );
}
