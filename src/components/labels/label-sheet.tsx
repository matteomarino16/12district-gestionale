"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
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

export type Settings = {
  layout: "roll" | "a4";
  /** Lunghezza e altezza dell'etichetta così come la leggi (orizzontale). */
  width: number;
  height: number;
  /**
   * "rotated": l'etichetta entra nella stampante dal lato corto (es. 300 × 76 sulla TSC TA210, che stampa
   * al massimo 108 mm di larghezza): il foglio è 76 × 300 e il contenuto viene girato di 90°.
   */
  orientation: "landscape" | "rotated";
  showStore: boolean;
  showDescription: boolean;
  cols: number;
};
export const DEFAULTS: Settings = { layout: "roll", width: 300, height: 76, orientation: "rotated", showStore: true, showDescription: true, cols: 1 };
const STORAGE_KEY = "12d-label-settings-v3";
/** Larghezza massima di stampa della TSC TA210 (testina da 108 mm). */
export const PRINTER_MAX_WIDTH_MM = 108;
const PREVIEW_MAX = 24;
const PX_PER_MM = 96 / 25.4;

const PRESETS = [
  { label: "300 × 76 mm (standard)", width: 300, height: 76 },
  { label: "50 × 30 mm", width: 50, height: 30 },
  { label: "58 × 40 mm", width: 58, height: 40 },
  { label: "62 × 29 mm (Brother)", width: 62, height: 29 },
];

function money(price: string) {
  return new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" }).format(Number(price));
}

const mm = (n: number) => `${n.toFixed(2)}mm`;

/**
 * Etichetta lunga e bassa (es. 300 × 76).
 *   in alto:  logo 12 District | codice articolo, articolo, colore | prezzo
 *   in basso: taglia           | barcode                            |
 */
function WideLabel({ item, s }: { item: LabelItem; s: Settings }) {
  // Il testo è proporzionato sul formato 300 × 76: se l'etichetta è più corta, rimpicciolisce di conseguenza.
  const H = Math.min(s.height, s.width / (300 / 76));
  const pad = H * 0.07;
  const caption = { fontSize: mm(H * 0.065), letterSpacing: "0.08em" };
  return (
    <div
      className="grid h-full w-full"
      style={{
        padding: `${mm(pad)} ${mm(pad * 1.4)}`,
        gridTemplateColumns: "1fr 2.2fr 1fr",
        gridTemplateRows: "1fr 1fr",
        columnGap: mm(pad * 1.5),
        rowGap: mm(pad * 0.6),
      }}
    >
      {/* In alto a sinistra: logo */}
      <div className="flex min-w-0 items-start">
        {s.showStore && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src="/brand/logo-12district.png" alt="12 District" style={{ height: mm(H * 0.42), width: "auto" }} />
        )}
      </div>

      {/* In alto al centro: codice articolo, articolo, colore */}
      <div className="flex min-w-0 flex-col items-center justify-start overflow-hidden text-center leading-tight">
        <div className="max-w-full truncate">
          <span style={caption}>ART. </span>
          <span className="font-mono font-bold" style={{ fontSize: mm(H * 0.1) }}>
            {item.articleCode ?? item.internalCode}
          </span>
          {item.articleCode && (
            <span className="font-mono" style={{ fontSize: mm(H * 0.075) }}>
              {"  ·  "}
              {item.internalCode}
            </span>
          )}
        </div>
        {s.showDescription && (
          <div className="max-w-full truncate font-bold" style={{ fontSize: mm(H * 0.11) }}>
            {item.description}
          </div>
        )}
        <div className="max-w-full truncate uppercase" style={{ fontSize: mm(H * 0.095) }}>
          <span style={caption}>COLORE </span>
          <span className="font-semibold">{item.color}</span>
        </div>
      </div>

      {/* In alto a destra: prezzo */}
      <div className="flex min-w-0 items-start justify-end">
        <div className="leading-none font-black whitespace-nowrap" style={{ fontSize: mm(H * 0.22) }}>
          {money(item.price)}
        </div>
      </div>

      {/* In basso a sinistra: taglia */}
      <div className="flex min-w-0 items-end gap-[1.5mm] leading-none">
        <span style={{ ...caption, paddingBottom: mm(H * 0.03) }}>TAGLIA</span>
        <span className="font-black" style={{ fontSize: mm(H * (item.size.length > 3 ? 0.2 : 0.3)) }}>
          {item.size}
        </span>
      </div>

      {/* In basso al centro: barcode */}
      <div className="flex min-w-0 items-end justify-center">
        <BarcodeSvg value={item.barcode} height={50} showText className="block" style={{ width: mm(H * 1.25), maxWidth: "100%", height: mm(s.height * 0.42) }} />
      </div>
      <div />
    </div>
  );
}

/** Etichetta piccola (cartellino). */
function SmallLabel({ item, s, store }: { item: LabelItem; s: Settings; store: string }) {
  const small = s.height < 28;
  return (
    <div className="flex h-full w-full flex-col" style={{ padding: "1.5mm 2mm" }}>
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

function OneLabel({ item, s, store }: { item: LabelItem; s: Settings; store: string }) {
  const wide = s.width / s.height >= 2.2;
  return (
    <div
      className="label overflow-hidden bg-white text-black"
      style={{ width: mm(s.width), height: mm(s.height), fontFamily: "Helvetica, Arial, sans-serif", boxSizing: "border-box" }}
    >
      {wide ? <WideLabel item={item} s={s} /> : <SmallLabel item={item} s={s} store={store} />}
    </div>
  );
}

/** Una pagina di stampa = una etichetta (su rotolo), eventualmente girata di 90°. */
function PrintPage({ item, s, store }: { item: LabelItem; s: Settings; store: string }) {
  if (s.orientation === "rotated") {
    return (
      <div className="print-page" style={{ width: mm(s.height), height: mm(s.width) }}>
        <div style={{ transform: `rotate(90deg) translateY(-100%)`, transformOrigin: "top left", width: mm(s.width), height: mm(s.height) }}>
          <OneLabel item={item} s={s} store={store} />
        </div>
      </div>
    );
  }
  return (
    <div className="print-page" style={{ width: mm(s.width), height: mm(s.height) }}>
      <OneLabel item={item} s={s} store={store} />
    </div>
  );
}

const subscribeNoop = () => () => {};

/** Impostazioni etichetta salvate su questo dispositivo (condivise da Etichette e Impostazioni). */
export function useLabelSettings(): [Settings, (patch: Partial<Settings>) => void] {
  const [s, setS] = useState<Settings>(DEFAULTS);
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const v = { ...DEFAULTS, ...JSON.parse(saved) } as Settings;
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setS({ ...v, width: clampMm(Number(v.width), DEFAULTS.width), height: clampMm(Number(v.height), DEFAULTS.height) });
      }
    } catch {}
  }, []);
  const update = (patch: Partial<Settings>) =>
    setS((prev) => {
      const next = { ...prev, ...patch };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  return [s, update];
}

export function pageSize(s: Settings) {
  const rotated = s.layout === "roll" && s.orientation === "rotated";
  return { pageW: rotated ? s.height : s.width, pageH: rotated ? s.width : s.height };
}

/** Area di stampa (fuori dall'app, una etichetta per pagina) + formato pagina. */
export function PrintArea({ items, s, store }: { items: (LabelItem & { key: string })[]; s: Settings; store: string }) {
  const mounted = useSyncExternalStore(subscribeNoop, () => true, () => false);
  const { pageW, pageH } = pageSize(s);
  const pageCss =
    s.layout === "roll"
      ? `@page { size: ${pageW}mm ${pageH}mm; margin: 0; }`
      : `@page { size: A4; margin: 8mm; } #print-root { display: grid !important; grid-template-columns: repeat(${s.cols}, ${s.width}mm); gap: 2mm; } #print-root .print-page { break-after: auto; }`;
  return (
    <>
      <style>{`@media print { ${pageCss} }`}</style>
      {mounted &&
        createPortal(
          <div id="print-root">
            {items.map((i) =>
              s.layout === "roll" ? (
                <PrintPage key={i.key} item={i} s={s} store={store} />
              ) : (
                <div key={i.key} className="print-page">
                  <OneLabel item={i} s={s} store={store} />
                </div>
              ),
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

/** Anteprima a schermo di una etichetta, rimpicciolita per stare in `maxPx`. */
export function LabelPreview({ item, s, store, maxPx = 660 }: { item: LabelItem; s: Settings; store: string; maxPx?: number }) {
  return (
    <div className="w-fit shadow-sm ring-1 ring-black/15" style={{ zoom: Math.min(1, maxPx / (s.width * PX_PER_MM)) }}>
      <OneLabel item={item} s={s} store={store} />
    </div>
  );
}
const MIN_MM = 10;
const MAX_MM = 1000;
const clampMm = (n: number, fallback: number) => (Number.isFinite(n) && n > 0 ? Math.min(MAX_MM, Math.max(MIN_MM, Math.round(n * 10) / 10)) : fallback);

/** Campo in millimetri: si scrive liberamente, il valore viene applicato all'uscita dal campo o con Invio. */
function MmInput({ value, onCommit, label }: { value: number; onCommit: (n: number) => void; label: string }) {
  const [text, setText] = useState(String(value));
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setText(String(value));
  }
  const commit = () => {
    const n = clampMm(Number(text.replace(",", ".")), value);
    setText(String(n));
    if (n !== value) onCommit(n);
  };
  return (
    <div className="space-y-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="flex items-center gap-1">
        <Input
          inputMode="decimal"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
          }}
          onFocus={(e) => e.target.select()}
          className="w-20 text-center"
          aria-label={`${label} in mm`}
        />
        <span className="text-sm text-muted-foreground">mm</span>
      </div>
    </div>
  );
}

export function LabelSheet({ items: initial, store, title }: { items: LabelItem[]; store: string; title: string }) {
  const [items, setItems] = useState(initial);
  const [s, update] = useLabelSettings();
  const expanded = useMemo(() => items.flatMap((i) => Array.from({ length: Math.max(0, i.quantity) }, (_, n) => ({ ...i, key: `${i.variantId}-${n}` }))), [items]);

  const { pageW, pageH } = pageSize(s);
  // L'anteprima sta nella colonna: le etichette lunghe vengono rimpicciolite solo a schermo.
  const previewZoom = Math.min(1, 660 / (s.width * PX_PER_MM));

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      <PrintArea items={expanded} s={s} store={store} />
      <div className="min-w-0 space-y-4">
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
          <p className="mb-3 text-sm text-muted-foreground">
            Anteprima: {expanded.length} etichette da {s.width} × {s.height} mm{previewZoom < 1 && ` (rimpicciolite a schermo, in stampa sono a grandezza reale)`}
            {expanded.length > PREVIEW_MAX && ` · mostrate le prime ${PREVIEW_MAX}`}
          </p>
          <div className="flex flex-wrap gap-3" style={{ zoom: previewZoom }}>
            {expanded.slice(0, PREVIEW_MAX).map((i) => (
              <div key={i.key} className="shadow-sm ring-1 ring-black/15">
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
            <NativeSelectOption value="roll">Etichettatrice (una etichetta per foglio)</NativeSelectOption>
            <NativeSelectOption value="a4">Foglio A4 adesivo</NativeSelectOption>
          </NativeSelect>
        </div>
        <div className="space-y-1.5">
          <Label>Formato etichetta (lunghezza × altezza)</Label>
          <div className="flex flex-wrap gap-1">
            {PRESETS.map((p) => (
              <Button key={p.label} size="xs" variant={s.width === p.width && s.height === p.height ? "default" : "outline"} onClick={() => update({ width: p.width, height: p.height })}>
                {p.label}
              </Button>
            ))}
          </div>
          <div className="flex items-end gap-3 pt-1">
            <MmInput label="Lunghezza" value={s.width} onCommit={(width) => update({ width })} />
            <span className="pb-2">×</span>
            <MmInput label="Altezza" value={s.height} onCommit={(height) => update({ height })} />
          </div>
          <p className="text-xs text-muted-foreground">
            Misura libera da {MIN_MM} a {MAX_MM} mm, viene ricordata su questo dispositivo.
            {(s.width !== DEFAULTS.width || s.height !== DEFAULTS.height) && (
              <>
                {" "}
                <button type="button" className="font-medium underline" onClick={() => update({ width: DEFAULTS.width, height: DEFAULTS.height })}>
                  Torna a 300 × 76
                </button>
              </>
            )}
          </p>
        </div>
        {s.layout === "roll" && (
          <div className="space-y-1.5">
            <Label htmlFor="orientation">Orientamento</Label>
            <NativeSelect id="orientation" value={s.orientation} onChange={(e) => update({ orientation: e.target.value as Settings["orientation"] })} className="w-full">
              <NativeSelectOption value="rotated">Entra dal lato corto (TSC TA210, consigliato)</NativeSelectOption>
              <NativeSelectOption value="landscape">Entra dal lato lungo</NativeSelectOption>
            </NativeSelect>
            {pageW > PRINTER_MAX_WIDTH_MM && (
              <p className="text-xs text-amber-700 dark:text-amber-400">
                Così il foglio è largo {pageW} mm: la TSC TA210 stampa al massimo {PRINTER_MAX_WIDTH_MM} mm di larghezza e l&apos;etichetta verrebbe tagliata.
              </p>
            )}
          </div>
        )}
        {s.layout === "a4" && (
          <div className="space-y-1.5">
            <Label htmlFor="cols">Colonne per riga</Label>
            <Input id="cols" type="number" min={1} max={6} value={s.cols} onChange={(e) => update({ cols: Number(e.target.value) || 1 })} className="w-20" />
          </div>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.showStore} onChange={(e) => update({ showStore: e.target.checked })} className="size-4 accent-black" /> Logo / nome negozio
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={s.showDescription} onChange={(e) => update({ showDescription: e.target.checked })} className="size-4 accent-black" /> Descrizione
        </label>
        <Button className="w-full" onClick={() => window.print()} disabled={expanded.length === 0}>
          <PrinterIcon /> Stampa {expanded.length} etichette
        </Button>
        <div className="space-y-1 text-xs text-muted-foreground">
          <p>Nella finestra di stampa:</p>
          <ul className="list-disc space-y-0.5 pl-4">
            <li>stampante: TSC TA210 (o la tua etichettatrice);</li>
            <li>
              formato carta: {pageW} × {pageH} mm (crealo come formato personalizzato se non c&apos;è);
            </li>
            <li>margini &quot;Nessuno&quot;, scala 100%, niente intestazioni e piè di pagina.</li>
          </ul>
          <p>Se esce tagliata o divisa su due, cambia l&apos;orientamento qui sopra. Prova pistola e stampante in Impostazioni.</p>
        </div>
      </aside>
    </div>
  );
}
