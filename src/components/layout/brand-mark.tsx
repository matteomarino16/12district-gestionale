import { cn } from "@/lib/utils";

/** Rettangoli del marchio "12" (vettoriale, da assets/brand/mark.svg). */
const MARK_RECTS: ReadonlyArray<readonly [number, number, number, number]> = [
  [623, 122, 166, 125],
  [473, 240, 165, 126],
  [623, 359, 166, 489],
  [1033, 122, 331, 125],
  [882, 240, 165, 130],
  [1350, 240, 165, 150],
  [1190, 383, 174, 126],
  [1030, 502, 174, 126],
  [882, 614, 165, 234],
  [882, 723, 482, 125],
  [1350, 614, 165, 119],
];

/** Marchio "12" di 12 District, nel colore del testo (si adatta al tema chiaro/scuro). */
export function BrandMark({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="473 122 1042 726"
      width={size}
      height={Math.round((size * 726) / 1042)}
      className={cn("shrink-0", className)}
      fill="currentColor"
      aria-hidden
    >
      {MARK_RECTS.map(([x, y, w, h]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} rx={12} />
      ))}
    </svg>
  );
}
