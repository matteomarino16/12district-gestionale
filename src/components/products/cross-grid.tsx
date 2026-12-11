import type { CrossGrid } from "@/modules/products/service";
import { cn } from "@/lib/utils";

/** Tabella incrociata colori × taglie: giacenza in grande, venduti sotto. */
export function CrossGridTable({ grid, showSold = true }: { grid: CrossGrid; showSold?: boolean }) {
  if (grid.colors.length === 0) return <p className="text-sm text-muted-foreground">Nessuna variante.</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border bg-background/40">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-muted/60">
            <th className="px-3 py-2 text-left font-medium">Colore \ Taglia</th>
            {grid.sizes.map((s) => (
              <th key={s} className="px-3 py-2 text-center font-semibold">
                {s}
              </th>
            ))}
            <th className="px-3 py-2 text-center font-semibold">Totale</th>
          </tr>
        </thead>
        <tbody>
          {grid.colors.map((c) => (
            <tr key={c} className="border-t">
              <td className="px-3 py-2 font-medium whitespace-nowrap">{c}</td>
              {grid.sizes.map((s) => {
                const cell = grid.cells[`${c}|${s}`];
                return (
                  <td key={s} className="px-3 py-2 text-center tabular-nums">
                    {cell ? (
                      <div>
                        <span className={cn("text-base font-semibold", cell.stock === 0 && "text-muted-foreground", cell.stock < 0 && "text-red-600")}>{cell.stock}</span>
                        {showSold && cell.sold > 0 && <div className="text-[11px] text-emerald-700 dark:text-emerald-400">vend. {cell.sold}</div>}
                      </div>
                    ) : (
                      <span className="text-muted-foreground/40">·</span>
                    )}
                  </td>
                );
              })}
              <td className="bg-muted/30 px-3 py-2 text-center font-semibold tabular-nums">
                {grid.totalsByColor[c].stock}
                {showSold && grid.totalsByColor[c].sold > 0 && <div className="text-[11px] font-normal text-emerald-700 dark:text-emerald-400">vend. {grid.totalsByColor[c].sold}</div>}
              </td>
            </tr>
          ))}
          <tr className="border-t bg-muted/30 font-semibold">
            <td className="px-3 py-2">Totale</td>
            {grid.sizes.map((s) => (
              <td key={s} className="px-3 py-2 text-center tabular-nums">
                {grid.totalsBySize[s].stock}
                {showSold && grid.totalsBySize[s].sold > 0 && <div className="text-[11px] font-normal text-emerald-700 dark:text-emerald-400">vend. {grid.totalsBySize[s].sold}</div>}
              </td>
            ))}
            <td className="px-3 py-2 text-center tabular-nums">
              {grid.total.stock}
              {showSold && <div className="text-[11px] font-normal text-emerald-700 dark:text-emerald-400">vend. {grid.total.sold}</div>}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
