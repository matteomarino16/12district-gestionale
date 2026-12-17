"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { PencilIcon, PlusIcon, SaveIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { CrossGridTable } from "@/components/products/cross-grid";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveVariantGridAction } from "@/modules/products/actions";
import type { CrossGrid } from "@/modules/products/service";

type Axis = { id: string; from: string | null; name: string };

let seq = 0;
const newId = () => `new-${++seq}`;

/**
 * Tabella incrociata modificabile: si cambiano quantità, nomi di taglie e colori,
 * e si aggiungono taglie o colori nuovi. Tutto viene salvato con un solo pulsante.
 */
export function GridEditor({ productId, grid, startEditing = false, showSold = true }: { productId: string; grid: CrossGrid; startEditing?: boolean; showSold?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(startEditing);
  const init = () => ({
    rows: grid.colors.map((c) => ({ id: c, from: c, name: c })),
    cols: grid.sizes.map((s) => ({ id: s, from: s, name: s })),
    values: Object.fromEntries(
      grid.colors.flatMap((c) => grid.sizes.map((s) => [`${c}|${s}`, grid.cells[`${c}|${s}`] ? String(grid.cells[`${c}|${s}`]!.stock) : ""])),
    ) as Record<string, string>,
  });
  const [state, setState] = useState(init);
  const { rows, cols, values } = state;

  if (!editing) {
    return (
      <div className="space-y-2">
        <CrossGridTable grid={grid} showSold={showSold} />
        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            setState(init());
            setEditing(true);
          }}
        >
          <PencilIcon /> Modifica quantità, taglie e colori
        </Button>
      </div>
    );
  }

  const isNewCell = (r: Axis, c: Axis) => r.from === null || c.from === null || !grid.cells[`${r.from}|${c.from}`];
  const setValue = (key: string, v: string) => setState((st) => ({ ...st, values: { ...st.values, [key]: v.replace(/[^0-9]/g, "").slice(0, 6) } }));
  const rename = (axis: "rows" | "cols", id: string, name: string) => setState((st) => ({ ...st, [axis]: st[axis].map((a) => (a.id === id ? { ...a, name } : a)) }));
  const addAxis = (axis: "rows" | "cols") => setState((st) => ({ ...st, [axis]: [...st[axis], { id: newId(), from: null, name: "" }] }));
  const removeAxis = (axis: "rows" | "cols", id: string) => setState((st) => ({ ...st, [axis]: st[axis].filter((a) => a.id !== id) }));
  const rowTotal = (r: Axis) => cols.reduce((a, c) => a + (Number(values[`${r.id}|${c.id}`]) || 0), 0);
  const colTotal = (c: Axis) => rows.reduce((a, r) => a + (Number(values[`${r.id}|${c.id}`]) || 0), 0);
  const total = rows.reduce((a, r) => a + rowTotal(r), 0);

  const save = () => {
    if (rows.some((r) => !r.name.trim()) || cols.some((c) => !c.name.trim())) {
      toast.error("Dai un nome a tutti i colori e a tutte le taglie (o togli quelli vuoti).");
      return;
    }
    const cells = rows.flatMap((r) =>
      cols.flatMap((c) => {
        const raw = values[`${r.id}|${c.id}`] ?? "";
        // Una casella esistente svuotata vale 0; una nuova vuota non crea niente.
        if (raw === "" && isNewCell(r, c)) return [];
        return [{ color: r.name.trim(), size: c.name.trim(), stock: Number(raw) || 0 }];
      }),
    );
    start(async () => {
      const res = await saveVariantGridAction(productId, {
        colors: rows.map((r) => ({ from: r.from, to: r.name.trim() })),
        sizes: cols.map((c) => ({ from: c.from, to: c.name.trim() })),
        cells,
      });
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(res.message);
        setEditing(false);
        const url = new URL(window.location.href);
        if (url.searchParams.has("modifica")) {
          url.searchParams.delete("modifica");
          router.replace(`${url.pathname}${url.search}`, { scroll: false });
        } else router.refresh();
      }
    });
  };

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-2xl border bg-background/40">
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-muted/60">
              <th className="px-2 py-2 text-left font-medium whitespace-nowrap">Colore \ Taglia</th>
              {cols.map((c) => (
                <th key={c.id} className="px-1 py-1.5">
                  <div className="flex items-center justify-center gap-0.5">
                    <Input
                      value={c.name}
                      onChange={(e) => rename("cols", c.id, e.target.value.toUpperCase())}
                      placeholder="Taglia"
                      className="h-8 w-16 text-center font-semibold"
                      aria-label={`Nome taglia ${c.from ?? "nuova"}`}
                    />
                    {c.from === null && (
                      <Button size="icon-xs" variant="ghost" onClick={() => removeAxis("cols", c.id)} aria-label="Togli taglia">
                        <XIcon />
                      </Button>
                    )}
                  </div>
                </th>
              ))}
              <th className="px-2 py-2 text-center font-semibold">Totale</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="px-1 py-1.5">
                  <div className="flex items-center gap-0.5">
                    <Input value={r.name} onChange={(e) => rename("rows", r.id, e.target.value)} placeholder="Colore" className="h-8 min-w-28 font-medium" aria-label={`Nome colore ${r.from ?? "nuovo"}`} />
                    {r.from === null && (
                      <Button size="icon-xs" variant="ghost" onClick={() => removeAxis("rows", r.id)} aria-label="Togli colore">
                        <XIcon />
                      </Button>
                    )}
                  </div>
                </td>
                {cols.map((c) => {
                  const key = `${r.id}|${c.id}`;
                  const fresh = isNewCell(r, c);
                  return (
                    <td key={c.id} className="px-1 py-1.5 text-center">
                      <Input
                        inputMode="numeric"
                        value={values[key] ?? ""}
                        onChange={(e) => setValue(key, e.target.value)}
                        onFocus={(e) => e.target.select()}
                        placeholder={fresh ? "—" : "0"}
                        className={`mx-auto h-8 w-16 text-center text-base font-semibold tabular-nums ${fresh ? "border-dashed" : ""}`}
                        aria-label={`Quantità ${r.name} ${c.name}`}
                      />
                    </td>
                  );
                })}
                <td className="bg-muted/30 px-2 py-1.5 text-center font-semibold tabular-nums">{rowTotal(r)}</td>
              </tr>
            ))}
            <tr className="border-t bg-muted/30 font-semibold">
              <td className="px-2 py-2">Totale</td>
              {cols.map((c) => (
                <td key={c.id} className="px-2 py-2 text-center tabular-nums">
                  {colTotal(c)}
                </td>
              ))}
              <td className="px-2 py-2 text-center tabular-nums">{total}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => addAxis("cols")}>
          <PlusIcon /> Taglia
        </Button>
        <Button variant="outline" size="sm" onClick={() => addAxis("rows")}>
          <PlusIcon /> Colore
        </Button>
        <div className="flex-1" />
        <Button variant="ghost" size="sm" onClick={() => setEditing(false)} disabled={pending}>
          Annulla
        </Button>
        <Button size="sm" onClick={save} disabled={pending}>
          <SaveIcon /> {pending ? "Salvo…" : "Salva modifiche"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Scrivi la quantità che hai davvero in negozio: la differenza viene registrata come rettifica. Le caselle tratteggiate sono combinazioni nuove: se metti una quantità viene creata la variante con il suo barcode. Cambiando il nome di una taglia o di un colore si aggiornano tutte le varianti (barcode e storico restano).
      </p>
    </div>
  );
}
