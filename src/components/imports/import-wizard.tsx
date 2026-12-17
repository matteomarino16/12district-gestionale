"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertTriangleIcon, FileUpIcon, Loader2Icon, PlusIcon, RotateCcwIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/common/confirm-action";
import { StatusBadge } from "@/components/common/status-badge";
import { FormField } from "@/components/forms/form-field";
import { preparePhoto } from "@/components/products/product-photos";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "@/lib/utils";
import { confirmImportAction, matchImportAction } from "@/modules/imports/actions";
import { uploadProductImageAction } from "@/modules/products/image-actions";
import { DEFAULT_COLOR, extractBest, guessDocument, suggestedPrice, type Extraction } from "@/modules/imports/extract";
import { ACCEPTED_FILES, readFile } from "@/modules/imports/readers";
import type { ProductMatch } from "@/modules/imports/service";

type Supplier = { id: string; name: string; type: string | null };
type VariantRow = { key: number; color: string; size: string; quantity: string; barcode: string; sizeGuessed: boolean };
type Item = {
  key: string;
  include: boolean;
  articleCode: string;
  description: string;
  costPrice: string;
  salePrice: string;
  salePriceTouched: boolean;
  match: ProductMatch;
  useMatch: boolean;
  images: number[];
  variants: VariantRow[];
};

const MAX_PHOTOS = 10;
let seq = 0;
const it = (n: string | null) => (n ? n.replace(".", ",") : "");
const toNumber = (s: string) => Number(s.replace(/\./g, "").replace(",", ".").trim());
const pieces = (i: Item) => i.variants.reduce((a, v) => a + (Number(v.quantity) || 0), 0);

function itemsFrom(e: Extraction, markup: number): Item[] {
  return e.products.map((p) => ({
    key: p.key,
    include: true,
    articleCode: p.articleCode ?? "",
    description: p.description,
    costPrice: it(p.unitCost),
    salePrice: it(suggestedPrice(p.unitCost, markup)),
    salePriceTouched: false,
    match: null,
    useMatch: false,
    images: p.images.slice(0, MAX_PHOTOS),
    variants: p.variants.map((v) => ({ key: seq++, color: v.color, size: v.size, quantity: String(v.quantity), barcode: v.barcode ?? "", sizeGuessed: v.sizeGuessed })),
  }));
}

export function ImportWizard({ suppliers, today }: { suppliers: Supplier[]; today: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [extractions, setExtractions] = useState<Extraction[]>([]);
  const [tableIndex, setTableIndex] = useState(0);
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [imageBlobs, setImageBlobs] = useState<Blob[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [markup, setMarkup] = useState("2,5");
  const [docType, setDocType] = useState<"INVOICE" | "DDT">("INVOICE");
  const [docNumber, setDocNumber] = useState("");
  const [docDate, setDocDate] = useState(today);
  const [docName, setDocName] = useState("");
  const [supplierId, setSupplierId] = useState(suppliers.length ? "" : "__new");
  const [newSupplier, setNewSupplier] = useState("");
  const [status, setStatus] = useState<string | null>(null);

  useEffect(() => () => imageUrls.forEach((u) => URL.revokeObjectURL(u)), [imageUrls]);

  const extraction = extractions[tableIndex] ?? null;
  const markupNumber = toNumber(markup);

  async function load(file: File) {
    setReading(true);
    setFileName(file.name);
    try {
      const res = await readFile(file);
      const { best, all } = extractBest(res.tables);
      imageUrls.forEach((u) => URL.revokeObjectURL(u));
      setImageBlobs(res.images);
      setImageUrls(res.images.map((b) => URL.createObjectURL(b)));
      setExtractions(all);
      const index = best ? all.indexOf(best) : 0;
      setTableIndex(Math.max(0, index));
      const guess = guessDocument(res.text);
      if (guess.type) setDocType(guess.type);
      setDocNumber(guess.number ?? "");
      setDocDate(guess.date ?? today);
      setDocName(file.name.replace(/\.[^.]+$/, ""));
      await prepareItems(all[index] ?? null);
      if (!best) toast.error("Non ho trovato prodotti in questo file: controlla che sia la fattura o la bolla con l'elenco degli articoli.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Non riesco a leggere questo file.");
      setFileName(null);
    } finally {
      setReading(false);
      if (input.current) input.current.value = "";
    }
  }

  async function prepareItems(e: Extraction | null) {
    if (!e) {
      setItems([]);
      return;
    }
    const next = itemsFrom(e, markupNumber);
    setItems(next);
    try {
      const matches = await matchImportAction(next.map((i) => ({ articleCode: i.articleCode || null, barcodes: i.variants.map((v) => v.barcode).filter(Boolean) })));
      setItems((cur) =>
        cur.map((i, k) => {
          const m = matches[k] ?? null;
          if (!m) return i;
          return { ...i, match: m, useMatch: true, salePrice: i.salePriceTouched ? i.salePrice : it(m.salePrice) };
        }),
      );
    } catch {
      // Senza abbinamento si possono comunque creare articoli nuovi.
    }
  }

  function reset() {
    setExtractions([]);
    setItems([]);
    setFileName(null);
  }

  const update = (key: string, patch: Partial<Item>) => setItems((cur) => cur.map((i) => (i.key === key ? { ...i, ...patch } : i)));
  const updateVariant = (key: string, vkey: number, patch: Partial<VariantRow>) =>
    setItems((cur) => cur.map((i) => (i.key === key ? { ...i, variants: i.variants.map((v) => (v.key === vkey ? { ...v, ...patch, sizeGuessed: patch.size !== undefined ? false : v.sizeGuessed } : v)) } : i)));

  function applyMarkup(value: string) {
    setMarkup(value);
    const m = toNumber(value);
    setItems((cur) => cur.map((i) => (i.salePriceTouched || (i.match && i.useMatch) ? i : { ...i, salePrice: it(suggestedPrice(i.costPrice ? String(toNumber(i.costPrice)) : null, m)) })));
  }

  const included = items.filter((i) => i.include);
  const totals = useMemo(() => ({ products: included.length, pieces: included.reduce((a, i) => a + pieces(i), 0), newOnes: included.filter((i) => !(i.match && i.useMatch)).length }), [included]);
  const guessedSizes = included.reduce((a, i) => a + i.variants.filter((v) => v.sizeGuessed).length, 0);

  async function confirm() {
    const payload = {
      document: {
        type: docType,
        number: docNumber,
        date: docDate,
        name: docName || `${docType === "INVOICE" ? "Fattura" : "Bolla"} ${docNumber}`,
        supplierId: supplierId && supplierId !== "__new" ? supplierId : null,
        newSupplierName: supplierId === "__new" ? newSupplier : null,
        newSupplierType: null,
        notes: fileName ? `Caricato dal file ${fileName}` : null,
      },
      products: included.map((i) => ({
        existingProductId: i.match && i.useMatch ? i.match.productId : null,
        articleCode: i.articleCode,
        description: i.description,
        brand: null,
        costPrice: i.costPrice,
        salePrice: i.salePrice,
        variants: i.variants.filter((v) => Number(v.quantity) > 0).map((v) => ({ color: v.color || DEFAULT_COLOR, size: v.size, quantity: Number(v.quantity), barcode: v.barcode || null })),
      })),
    };
    const res = await confirmImportAction(payload);
    if (!res.ok) return res;

    // Foto: agli articoli nuovi e a quelli che non ne hanno ancora.
    let uploaded = 0;
    const jobs = included.flatMap((item, k) => {
      const target = res.products[k];
      const wantsPhotos = target && (target.isNew || (item.match?.imageCount ?? 0) === 0);
      return wantsPhotos ? item.images.map((img) => ({ productId: target.productId, img })) : [];
    });
    for (const [n, job] of jobs.entries()) {
      setStatus(`Carico le foto: ${n + 1} di ${jobs.length}…`);
      try {
        const { blob, width, height } = await preparePhoto(imageBlobs[job.img]);
        const fd = new FormData();
        fd.set("productId", job.productId);
        fd.set("photo", new File([blob], "foto.jpg", { type: "image/jpeg" }));
        fd.set("width", String(width));
        fd.set("height", String(height));
        const up = await uploadProductImageAction(fd);
        if (up.ok) uploaded++;
      } catch {
        // Una foto illeggibile non blocca il carico.
      }
    }
    setStatus(null);
    router.push(`/carico/${res.documentId}`);
    return { ok: true as const, message: `Caricati ${res.pieces} pezzi (${res.created} articoli nuovi${uploaded ? `, ${uploaded} foto` : ""})` };
  }

  // ───────────────────────── Scelta file ─────────────────────────
  if (!extraction || reading) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          disabled={reading}
          onClick={() => input.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const f = e.dataTransfer.files[0];
            if (f) void load(f);
          }}
          className={cn(
            "glass flex w-full flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed p-12 text-center transition hover:border-foreground/40",
            dragging && "border-foreground/60 bg-foreground/5",
          )}
        >
          {reading ? <Loader2Icon className="size-10 animate-spin text-muted-foreground" /> : <FileUpIcon className="size-10 text-muted-foreground" />}
          <span className="text-lg font-semibold">{reading ? `Leggo ${fileName}…` : "Scegli o trascina qui la fattura"}</span>
          <span className="max-w-md text-sm text-muted-foreground">
            Excel (.xlsx), PDF, Word (.docx) o CSV. Il file viene letto su questo dispositivo: trovo i prodotti, le taglie, le quantità e le foto, poi controlli tutto prima di caricare.
          </span>
        </button>
        <input ref={input} type="file" accept={ACCEPTED_FILES} hidden onChange={(e) => e.target.files?.[0] && void load(e.target.files[0])} />
        <p className="text-xs text-muted-foreground">
          Funziona meglio con i file originali del fornitore (non con le scansioni o le foto della fattura: lì il testo non è leggibile). Se una colonna non viene riconosciuta, puoi correggere tutto nella tabella.
        </p>
      </div>
    );
  }

  // ───────────────────────── Revisione ─────────────────────────
  return (
    <div className="space-y-6 pb-44 lg:pb-24">
      <div className="glass space-y-4 rounded-3xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-semibold">{fileName}</h2>
            <p className="text-xs text-muted-foreground">
              Colonne riconosciute: {extraction.columns.map((c) => c.label).join(" · ") || "nessuna"}
              {imageUrls.length > 0 && ` · ${imageUrls.length} immagini nel file`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {extractions.length > 1 && (
              <NativeSelect
                aria-label="Tabella del file"
                value={String(tableIndex)}
                onChange={(e) => {
                  const k = Number(e.target.value);
                  setTableIndex(k);
                  void prepareItems(extractions[k]);
                }}
              >
                {extractions.map((x, k) => (
                  <NativeSelectOption key={k} value={String(k)}>
                    {x.table} ({x.products.length} articoli)
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            )}
            <Button variant="outline" onClick={reset}>
              <RotateCcwIcon /> Cambia file
            </Button>
          </div>
        </div>
        {extraction.warnings.map((w) => (
          <p key={w} className="flex items-start gap-2 rounded-2xl bg-amber-500/10 px-3 py-2 text-sm text-amber-800 dark:text-amber-300">
            <AlertTriangleIcon className="mt-0.5 size-4 shrink-0" /> {w}
          </p>
        ))}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormField id="docType" label="Documento" required>
            <NativeSelect id="docType" value={docType} onChange={(e) => setDocType(e.target.value as "INVOICE" | "DDT")} className="w-full">
              <NativeSelectOption value="INVOICE">Fattura</NativeSelectOption>
              <NativeSelectOption value="DDT">Bolla (DDT)</NativeSelectOption>
            </NativeSelect>
          </FormField>
          <FormField id="docNumber" label="Numero" required>
            <Input id="docNumber" value={docNumber} onChange={(e) => setDocNumber(e.target.value)} autoComplete="off" />
          </FormField>
          <FormField id="docDate" label="Data" required>
            <Input id="docDate" type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} />
          </FormField>
          <FormField id="supplierId" label="Fornitore" required>
            <NativeSelect id="supplierId" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="w-full">
              <NativeSelectOption value="">Scegli…</NativeSelectOption>
              {suppliers.map((s) => (
                <NativeSelectOption key={s.id} value={s.id}>
                  {s.name}
                </NativeSelectOption>
              ))}
              <NativeSelectOption value="__new">+ Nuovo fornitore</NativeSelectOption>
            </NativeSelect>
          </FormField>
          {supplierId === "__new" && (
            <FormField id="newSupplier" label="Nome nuovo fornitore" required>
              <Input id="newSupplier" value={newSupplier} onChange={(e) => setNewSupplier(e.target.value)} />
            </FormField>
          )}
          <FormField id="docName" label="Nome documento" className="lg:col-span-2">
            <Input id="docName" value={docName} onChange={(e) => setDocName(e.target.value)} />
          </FormField>
          <FormField id="markup" label="Ricarico sul costo" hint="Prezzo di vendita suggerito = costo × ricarico, arrotondato a ,90">
            <Input id="markup" inputMode="decimal" value={markup} onChange={(e) => applyMarkup(e.target.value)} />
          </FormField>
        </div>
      </div>

      <div className="space-y-3">
        {items.map((item, idx) => (
          <ProductCard
            key={item.key}
            index={idx}
            item={item}
            imageUrls={imageUrls}
            onChange={(patch) => update(item.key, patch)}
            onVariant={(vkey, patch) => updateVariant(item.key, vkey, patch)}
          />
        ))}
      </div>

      <div className="glass-strong fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5rem)] z-30 rounded-3xl px-4 py-3 lg:bottom-3 lg:left-[17.25rem]">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm">
            <strong>{totals.products}</strong> articoli ({totals.newOnes} nuovi) · <strong>{totals.pieces}</strong> pezzi
            {guessedSizes > 0 && <span className="text-amber-700 dark:text-amber-300"> · {guessedSizes} taglie da controllare</span>}
            {status && <span className="text-muted-foreground"> · {status}</span>}
          </p>
          <ConfirmAction
            trigger={<>Conferma e carica in magazzino</>}
            triggerVariant="default"
            variant="default"
            title={`Caricare ${totals.pieces} pezzi in magazzino?`}
            description={`Crea ${docType === "INVOICE" ? "la fattura" : "la bolla"} ${docNumber || "(senza numero)"}, ${totals.newOnes} articoli nuovi e aggiunge le quantità a ${totals.products - totals.newOnes} articoli già presenti. Le quantità vanno anche su Shopify per gli articoli collegati. Potrai correggere le righe dal documento di carico.`}
            confirmLabel="Carica"
            action={confirm}
          />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Dopo il carico trovi il documento in <Link href="/carico" className="underline">Carico magazzino</Link> e puoi stampare le etichette.
      </p>
    </div>
  );
}

function ProductCard({
  index,
  item,
  imageUrls,
  onChange,
  onVariant,
}: {
  index: number;
  item: Item;
  imageUrls: string[];
  onChange: (patch: Partial<Item>) => void;
  onVariant: (vkey: number, patch: Partial<VariantRow>) => void;
}) {
  const matched = item.match && item.useMatch;
  const id = (f: string) => `p${index}-${f}`;
  return (
    <div className={cn("glass rounded-3xl p-4 transition", !item.include && "opacity-50")}>
      <div className="flex flex-wrap items-start gap-4">
        <label className="flex items-center gap-2 pt-1 text-sm font-medium">
          <Checkbox checked={item.include} onCheckedChange={(v) => onChange({ include: v === true })} aria-label="Includi nel carico" />
          {index + 1}
        </label>

        <div className="flex flex-wrap gap-2">
          {item.images.map((img) => (
            <div key={img} className="relative size-20 overflow-hidden rounded-xl border bg-muted">
              {/* eslint-disable-next-line @next/next/no-img-element -- anteprima locale del file */}
              <img src={imageUrls[img]} alt="" className="size-full object-cover" />
              <button
                type="button"
                onClick={() => onChange({ images: item.images.filter((x) => x !== img) })}
                className="absolute top-1 right-1 rounded-full bg-background/90 p-0.5"
                aria-label="Togli foto"
              >
                <XIcon className="size-3.5" />
              </button>
            </div>
          ))}
          {item.images.length === 0 && <div className="flex size-20 items-center justify-center rounded-xl border border-dashed text-center text-[11px] text-muted-foreground">Nessuna foto</div>}
        </div>

        <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_2fr_7rem_7rem]">
          <FormField id={id("code")} label="Codice fornitore">
            <Input id={id("code")} value={item.articleCode} onChange={(e) => onChange({ articleCode: e.target.value })} disabled={!!matched} />
          </FormField>
          <FormField id={id("desc")} label="Descrizione" required>
            <Input id={id("desc")} value={item.description} onChange={(e) => onChange({ description: e.target.value })} disabled={!!matched} />
          </FormField>
          <FormField id={id("cost")} label="Costo €">
            <Input id={id("cost")} inputMode="decimal" value={item.costPrice} onChange={(e) => onChange({ costPrice: e.target.value })} />
          </FormField>
          <FormField id={id("price")} label="Vendita €" required={!matched}>
            <Input
              id={id("price")}
              inputMode="decimal"
              value={item.salePrice}
              onChange={(e) => onChange({ salePrice: e.target.value, salePriceTouched: true })}
              disabled={!!matched}
              aria-invalid={!matched && !item.salePrice ? true : undefined}
            />
          </FormField>
          <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-4">
            {item.match ? (
              <>
                <StatusBadge tone={matched ? "info" : "muted"}>
                  {matched ? "Già in magazzino" : "Simile a un articolo esistente"}: {item.match.internalCode}
                </StatusBadge>
                <Link href={`/articoli/${item.match.productId}`} target="_blank" className="text-xs underline">
                  {item.match.description}
                </Link>
                <label className="flex items-center gap-1.5 text-xs">
                  <Checkbox checked={item.useMatch} onCheckedChange={(v) => onChange({ useMatch: v === true })} />
                  aggiungi le quantità a questo articolo {item.match.by === "barcode" ? "(stesso barcode)" : "(stesso codice)"}
                </label>
              </>
            ) : (
              <StatusBadge tone="success">Articolo nuovo</StatusBadge>
            )}
          </div>
        </div>
      </div>

      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[520px] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="px-1 py-1 font-medium">Colore</th>
              <th className="px-1 py-1 font-medium">Taglia</th>
              <th className="px-1 py-1 font-medium">Pezzi</th>
              <th className="px-1 py-1 font-medium">Barcode (se c&apos;è)</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody>
            {item.variants.map((v) => (
              <tr key={v.key}>
                <td className="px-1 py-1">
                  <Input value={v.color} onChange={(e) => onVariant(v.key, { color: e.target.value })} aria-label="Colore" className="h-8" />
                </td>
                <td className="px-1 py-1">
                  <Input
                    value={v.size}
                    onChange={(e) => onVariant(v.key, { size: e.target.value.toUpperCase() })}
                    aria-label="Taglia"
                    className={cn("h-8 w-24 uppercase", v.sizeGuessed && "border-amber-500 bg-amber-500/10")}
                    title={v.sizeGuessed ? "Taglia non trovata nel file: controllala" : undefined}
                  />
                </td>
                <td className="px-1 py-1">
                  <Input type="number" min={0} value={v.quantity} onChange={(e) => onVariant(v.key, { quantity: e.target.value })} aria-label="Pezzi" className="h-8 w-20" />
                </td>
                <td className="px-1 py-1">
                  <Input value={v.barcode} onChange={(e) => onVariant(v.key, { barcode: e.target.value })} aria-label="Barcode" className="h-8 font-mono" />
                </td>
                <td className="px-1 py-1">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label="Togli taglia"
                    onClick={() => onChange({ variants: item.variants.filter((x) => x.key !== v.key) })}
                    disabled={item.variants.length === 1}
                  >
                    <Trash2Icon />
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <Button
          size="sm"
          variant="ghost"
          className="mt-1"
          onClick={() => {
            const last = item.variants[item.variants.length - 1];
            onChange({ variants: [...item.variants, { key: seq++, color: last?.color ?? DEFAULT_COLOR, size: "", quantity: "1", barcode: "", sizeGuessed: false }] });
          }}
        >
          <PlusIcon /> Aggiungi taglia
        </Button>
        <span className="ml-2 text-xs text-muted-foreground">{pieces(item)} pz</span>
      </div>
    </div>
  );
}
