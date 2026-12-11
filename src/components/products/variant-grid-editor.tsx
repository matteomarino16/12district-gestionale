"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { compareSizes, SIZE_PRESETS, splitList } from "@/modules/products/sizes";

/**
 * Griglia colori × taglie con le quantità da caricare.
 * Produce il campo nascosto "variants" (JSON) letto dalla Server Action.
 */
export function VariantGridEditor({
  initialColors = "",
  initialSizes = "",
  colorSuggestions = [],
  quantityLabel = "Pezzi da caricare",
  error,
}: {
  initialColors?: string;
  initialSizes?: string;
  colorSuggestions?: string[];
  quantityLabel?: string;
  error?: string[];
}) {
  const [colorsText, setColorsText] = useState(initialColors);
  const [sizesText, setSizesText] = useState(initialSizes);
  const [qty, setQty] = useState<Record<string, string>>({});
  const colors = useMemo(() => splitList(colorsText), [colorsText]);
  const sizes = useMemo(() => splitList(sizesText, true).sort(compareSizes), [sizesText]);
  const variants = colors.flatMap((c) => sizes.map((s) => ({ color: c, size: s, quantity: Number.parseInt(qty[`${c}|${s}`] ?? "0", 10) || 0 })));
  const total = variants.reduce((a, v) => a + v.quantity, 0);

  const fillAll = (n: string) => {
    const next: Record<string, string> = {};
    for (const v of variants) next[`${v.color}|${v.size}`] = n;
    setQty(next);
  };

  return (
    <div className="space-y-4 sm:col-span-2">
      <input type="hidden" name="variants" value={JSON.stringify(variants)} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="colors">Colori</Label>
          <Input id="colors" list="color-suggestions" value={colorsText} onChange={(e) => setColorsText(e.target.value)} placeholder="es. Nero, Bianco, Blu navy" />
          <datalist id="color-suggestions">
            {colorSuggestions.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <p className="text-xs text-muted-foreground">Separati da virgola</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sizes">Taglie</Label>
          <Input id="sizes" value={sizesText} onChange={(e) => setSizesText(e.target.value)} placeholder="es. S, M, L, XL" />
          <div className="flex flex-wrap gap-1">
            {SIZE_PRESETS.map((p) => (
              <Button key={p.label} type="button" size="xs" variant="outline" onClick={() => setSizesText(p.sizes)}>
                {p.label}
              </Button>
            ))}
          </div>
        </div>
      </div>
      {error?.length ? <p className="text-sm text-destructive">{error[0]}</p> : null}
      {variants.length > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">
              {quantityLabel} · {variants.length} varianti · <span className="tabular-nums">{total} pz</span>
            </p>
            <div className="flex gap-1">
              <Button type="button" size="xs" variant="ghost" onClick={() => fillAll("1")}>
                Tutte a 1
              </Button>
              <Button type="button" size="xs" variant="ghost" onClick={() => fillAll("0")}>
                Azzera
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto rounded-2xl border">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/50">
                  <th className="px-3 py-2 text-left font-medium">Colore \ Taglia</th>
                  {sizes.map((s) => (
                    <th key={s} className="px-2 py-2 text-center font-medium">
                      {s}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {colors.map((c) => (
                  <tr key={c} className="border-t">
                    <td className="px-3 py-1.5 font-medium whitespace-nowrap">{c}</td>
                    {sizes.map((s) => (
                      <td key={s} className="px-1 py-1">
                        <Input
                          type="number"
                          min={0}
                          inputMode="numeric"
                          className="h-8 w-16 text-center"
                          value={qty[`${c}|${s}`] ?? ""}
                          placeholder="0"
                          onChange={(e) => setQty((q) => ({ ...q, [`${c}|${s}`]: e.target.value }))}
                          aria-label={`${c} ${s}`}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">I barcode interni vengono generati automaticamente; puoi sostituirli con l&apos;EAN del brand dalla scheda articolo.</p>
        </div>
      )}
    </div>
  );
}
