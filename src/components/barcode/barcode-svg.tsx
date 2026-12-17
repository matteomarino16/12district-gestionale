import type { CSSProperties } from "react";
import { code128Bars } from "@/lib/barcode/code128";

/** Barcode Code 128 in SVG vettoriale: nitido su qualsiasi stampante di etichette. */
export function BarcodeSvg({
  value,
  height = 40,
  className,
  style,
  showText = false,
}: {
  value: string;
  height?: number;
  className?: string;
  style?: CSSProperties;
  showText?: boolean;
}) {
  let data: ReturnType<typeof code128Bars>;
  try {
    data = code128Bars(value);
  } catch {
    return <span className="text-xs text-destructive">Barcode non stampabile</span>;
  }
  const textH = showText ? 10 : 0;
  return (
    <svg
      viewBox={`0 0 ${data.width} ${height + textH}`}
      preserveAspectRatio="none"
      className={className}
      style={style}
      role="img"
      aria-label={`Barcode ${value}`}
      shapeRendering="crispEdges"
    >
      <rect width={data.width} height={height + textH} fill="#fff" />
      {data.bars.map((b, i) => (
        <rect key={i} x={b.x} y={0} width={b.w} height={height} fill="#000" />
      ))}
      {showText && (
        <text x={data.width / 2} y={height + 8.5} textAnchor="middle" fontSize={9} fontFamily="ui-monospace, monospace" fill="#000">
          {value}
        </text>
      )}
    </svg>
  );
}
