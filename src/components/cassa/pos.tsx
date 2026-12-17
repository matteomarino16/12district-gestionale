"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowDownLeftIcon, ArrowUpRightIcon, CheckCircle2Icon, Loader2Icon, MinusIcon, PlusIcon, Trash2Icon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { ScanInput } from "@/components/barcode/scan-input";
import { CustomerPicker } from "@/components/cassa/customer-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCivilDate, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { CustomerOption } from "@/modules/customers/service";
import { computeSale } from "@/modules/sales/calc";
import {
  createSaleAction,
  lookupCodeAction,
  purchaseHistoryAction,
  type PurchaseHistoryItem,
  type ScanItem,
} from "@/modules/sales/actions";

type Mode = "vendita" | "cambio" | "reso";
type Target = "OUT" | "IN";

type OutRow = { key: string; item: ScanItem; quantity: number };
type InRow = {
  key: string;
  item: ScanItem;
  quantity: number;
  history: PurchaseHistoryItem[] | null;
  originalSaleLineId: string | null;
  manualPrice: string;
};

const MODES: { id: Mode; label: string; hint: string }[] = [
  { id: "vendita", label: "Vendita", hint: "Spara i capi da vendere" },
  { id: "cambio", label: "Cambio", hint: "Spara prima il capo vecchio che il cliente riporta, poi il nuovo" },
  { id: "reso", label: "Reso", hint: "Spara il capo reso: vedi la data d'acquisto e il rimborso" },
];

const PAYMENTS = [
  { id: "CASH", label: "Contanti" },
  { id: "CARD", label: "Carta / POS" },
  { id: "MIXED", label: "Misto" },
  { id: "OTHER", label: "Altro" },
] as const;

function priceToApi(input: string): string | null {
  const s = input.trim().replace(/\s|€/g, "").replace(/\.(?=\d{3}(,|$))/g, "").replace(",", ".");
  return /^\d{1,8}(\.\d{1,2})?$/.test(s) ? s : null;
}

function variantLabel(i: ScanItem) {
  return `${i.color} · ${i.size}`;
}

export function Pos({ initialCustomer = null }: { initialCustomer?: CustomerOption | null }) {
  const [mode, setMode] = useState<Mode>("vendita");
  const [target, setTarget] = useState<Target>("OUT");
  const [outRows, setOutRows] = useState<OutRow[]>([]);
  const [inRows, setInRows] = useState<InRow[]>([]);
  const [picker, setPicker] = useState<{ items: ScanItem[]; target: Target } | null>(null);
  const [discountType, setDiscountType] = useState<"percent" | "amount">("percent");
  const [discountValue, setDiscountValue] = useState("");
  const [payment, setPayment] = useState<(typeof PAYMENTS)[number]["id"]>("CASH");
  const [customer, setCustomer] = useState<CustomerOption | null>(initialCustomer);
  const [busy, startLookup] = useTransition();
  const [saving, startSave] = useTransition();
  const [last, setLast] = useState<{ id: string; number: number; kind: string; total: string } | null>(null);

  const switchMode = (m: Mode) => {
    setMode(m);
    setTarget(m === "vendita" ? "OUT" : "IN");
  };

  const addItem = (item: ScanItem, to: Target) => {
    setLast(null);
    if (to === "OUT") {
      setOutRows((rows) => {
        const existing = rows.find((r) => r.item.variantId === item.variantId);
        if (existing) return rows.map((r) => (r === existing ? { ...r, quantity: r.quantity + 1 } : r));
        return [...rows, { key: crypto.randomUUID(), item, quantity: 1 }];
      });
      if (item.stock <= 0) toast.warning(`${item.internalCode} ${variantLabel(item)}: giacenza ${item.stock}`);
      return;
    }
    const key = crypto.randomUUID();
    setInRows((rows) => [...rows, { key, item, quantity: 1, history: null, originalSaleLineId: null, manualPrice: item.salePrice.replace(".", ",") }]);
    purchaseHistoryAction(item.variantId).then((history) => {
      setInRows((rows) =>
        rows.map((r) => {
          if (r.key !== key) return r;
          const firstAvailable = history.find((h) => h.quantity - h.returned > 0);
          return { ...r, history, originalSaleLineId: firstAvailable?.saleLineId ?? null };
        }),
      );
    });
    // Nel cambio, dopo il capo vecchio si spara il nuovo.
    if (mode === "cambio") setTarget("OUT");
  };

  const onScan = (code: string) => {
    const to = target;
    startLookup(async () => {
      const res = await lookupCodeAction(code);
      if (res.type === "none") {
        toast.error(`Nessun articolo con codice "${res.code}"`);
        return;
      }
      if (res.type === "variant") {
        addItem(res.item, to);
        return;
      }
      if (res.items.length === 1) addItem(res.items[0], to);
      else setPicker({ items: res.items, target: to });
    });
  };

  const discount = useMemo(() => {
    const v = priceToApi(discountValue);
    return v && Number(v) > 0 ? { type: discountType, value: v } : null;
  }, [discountType, discountValue]);

  const inPrice = (r: InRow): string => {
    const orig = r.history?.find((h) => h.saleLineId === r.originalSaleLineId);
    return orig ? orig.paidUnitPrice : (priceToApi(r.manualPrice) ?? "0");
  };

  const totals = useMemo(() => {
    if (outRows.length === 0 && inRows.length === 0) return null;
    return computeSale(
      outRows.map((r) => ({ quantity: r.quantity, unitPrice: r.item.salePrice, unitCost: 0 })),
      inRows.map((r) => ({ quantity: r.quantity, unitPrice: inPrice(r), unitCost: 0 })),
      discount,
    );
  }, [outRows, inRows, discount]);

  const reset = () => {
    setOutRows([]);
    setInRows([]);
    setDiscountValue("");
    setCustomer(null);
    setPayment("CASH");
    setTarget(mode === "vendita" ? "OUT" : "IN");
  };

  const confirm = () => {
    if (!totals) return;
    if (inRows.some((r) => !r.originalSaleLineId && priceToApi(r.manualPrice) === null)) {
      toast.error("Inserisci il prezzo di rientro dei capi senza vendita registrata.");
      return;
    }
    startSave(async () => {
      let res;
      try {
        res = await createSaleAction({
          out: outRows.map((r) => ({ variantId: r.item.variantId, quantity: r.quantity })),
          in: inRows.map((r) => ({
            variantId: r.item.variantId,
            quantity: r.quantity,
            originalSaleLineId: r.originalSaleLineId,
            unitPrice: r.originalSaleLineId ? null : priceToApi(r.manualPrice),
          })),
          discount,
          paymentMethod: payment,
          customerId: customer?.id ?? null,
        });
      } catch {
        toast.error("Operazione non registrata: connessione assente o app aggiornata. Ricarica la pagina.");
        return;
      }
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      res.warnings.forEach((w) => toast.warning(w));
      toast.success(`Registrata operazione n. ${res.number}`);
      setLast({ id: res.id, number: res.number, kind: res.kind, total: res.total });
      reset();
    });
  };

  const totalNum = totals ? Number(totals.total) : 0;
  const totalLabel = !totals ? "Totale" : totalNum < 0 ? "Da restituire al cliente" : inRows.length > 0 && outRows.length > 0 ? "Differenza da pagare" : "Totale da pagare";

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-4">
        <div className="glass flex flex-wrap gap-1 rounded-full p-1">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => switchMode(m.id)}
              className={cn(
                "flex-1 rounded-full px-4 py-2 text-sm font-medium transition-all",
                mode === m.id ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="glass space-y-3 rounded-3xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-muted-foreground">{MODES.find((m) => m.id === mode)!.hint}</p>
            {mode === "cambio" && (
              <div className="flex gap-1 rounded-full bg-muted p-1 text-xs font-medium">
                <button type="button" onClick={() => setTarget("IN")} className={cn("rounded-full px-3 py-1", target === "IN" && "bg-amber-500 text-white")}>
                  ← Capo vecchio (rientra)
                </button>
                <button type="button" onClick={() => setTarget("OUT")} className={cn("rounded-full px-3 py-1", target === "OUT" && "bg-emerald-600 text-white")}>
                  Capo nuovo (esce) →
                </button>
              </div>
            )}
          </div>
          <ScanInput onScan={onScan} busy={busy} placeholder={target === "IN" ? "Spara il barcode del capo VECCHIO (rientro)…" : "Spara il barcode del capo da vendere…"} />
          {busy && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2Icon className="size-3 animate-spin" /> Ricerca…
            </p>
          )}
        </div>

        {picker && (
          <div className="glass space-y-3 rounded-3xl p-4">
            <div className="flex items-center justify-between">
              <p className="font-medium">
                {picker.items[0].internalCode} · {picker.items[0].description} — scegli colore e taglia
              </p>
              <Button variant="ghost" size="icon" onClick={() => setPicker(null)} aria-label="Chiudi">
                <XIcon />
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {picker.items.map((i) => (
                <Button
                  key={i.variantId}
                  variant="outline"
                  className="h-auto flex-col items-start py-2"
                  onClick={() => {
                    addItem(i, picker.target);
                    setPicker(null);
                  }}
                >
                  <span>{variantLabel(i)}</span>
                  <span className={cn("text-xs", i.stock > 0 ? "text-muted-foreground" : "text-red-600")}>giac. {i.stock}</span>
                </Button>
              ))}
            </div>
          </div>
        )}

        {inRows.length > 0 && (
          <section className="glass space-y-2 rounded-3xl p-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-400">
              <ArrowDownLeftIcon className="size-4" /> Capi che rientrano ({mode === "reso" ? "reso" : "cambio"})
            </h2>
            {inRows.map((r) => (
              <div key={r.key} className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      {r.item.internalCode} · {r.item.description}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {variantLabel(r.item)} · barcode {r.item.barcode}
                    </p>
                  </div>
                  <QtyControl value={r.quantity} onChange={(q) => setInRows((rows) => (q === 0 ? rows.filter((x) => x !== r) : rows.map((x) => (x === r ? { ...x, quantity: q } : x))))} />
                </div>
                <div className="mt-2 text-sm">
                  {r.history === null ? (
                    <p className="flex items-center gap-2 text-muted-foreground">
                      <Loader2Icon className="size-3 animate-spin" /> Cerco la data di acquisto…
                    </p>
                  ) : r.history.length === 0 ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-amber-700 dark:text-amber-400">Nessuna vendita registrata per questo capo. Prezzo di rientro:</span>
                      <Input
                        value={r.manualPrice}
                        onChange={(e) => setInRows((rows) => rows.map((x) => (x === r ? { ...x, manualPrice: e.target.value } : x)))}
                        className="h-8 w-28"
                        inputMode="decimal"
                        aria-label="Prezzo di rientro"
                      />
                      <span>€</span>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <p className="text-xs font-medium text-muted-foreground uppercase">Data di acquisto del cliente</p>
                      {r.history.map((h) => {
                        const available = h.quantity - h.returned;
                        return (
                          <label key={h.saleLineId} className={cn("flex items-center gap-2 rounded-xl px-2 py-1", available <= 0 && "opacity-50")}>
                            <input
                              type="radio"
                              name={`orig-${r.key}`}
                              checked={r.originalSaleLineId === h.saleLineId}
                              disabled={available <= 0}
                              onChange={() => setInRows((rows) => rows.map((x) => (x === r ? { ...x, originalSaleLineId: h.saleLineId } : x)))}
                            />
                            <span className="font-semibold">{formatCivilDate(h.saleDate)}</span>
                            <span className="text-muted-foreground">
                              scontrino n. {h.saleNumber} · pagato {formatMoney(h.paidUnitPrice)}
                              {h.customerName ? ` · ${h.customerName}` : ""}
                              {h.returned > 0 ? ` · già reso ${h.returned}/${h.quantity}` : ""}
                            </span>
                          </label>
                        );
                      })}
                      <label className="flex items-center gap-2 rounded-xl px-2 py-1">
                        <input
                          type="radio"
                          name={`orig-${r.key}`}
                          checked={r.originalSaleLineId === null}
                          onChange={() => setInRows((rows) => rows.map((x) => (x === r ? { ...x, originalSaleLineId: null } : x)))}
                        />
                        <span>Acquisto non in elenco, prezzo:</span>
                        <Input
                          value={r.manualPrice}
                          onChange={(e) => setInRows((rows) => rows.map((x) => (x === r ? { ...x, manualPrice: e.target.value, originalSaleLineId: null } : x)))}
                          className="h-7 w-24"
                          inputMode="decimal"
                          aria-label="Prezzo di rientro"
                        />
                      </label>
                    </div>
                  )}
                </div>
                <p className="mt-1 text-right text-sm font-medium tabular-nums">− {formatMoney((Number(inPrice(r)) * r.quantity).toFixed(2))}</p>
              </div>
            ))}
          </section>
        )}

        {(outRows.length > 0 || mode !== "reso") && (
          <section className="glass space-y-2 rounded-3xl p-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-400">
              <ArrowUpRightIcon className="size-4" /> {mode === "cambio" ? "Capi nuovi" : "Carrello"}
            </h2>
            {outRows.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">Nessun capo. Spara un barcode per iniziare.</p>
            ) : (
              outRows.map((r) => (
                <div key={r.key} className="flex items-center justify-between gap-3 rounded-2xl border p-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {r.item.internalCode} · {r.item.description}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {variantLabel(r.item)} · {formatMoney(r.item.salePrice)} · giac. {r.item.stock}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <QtyControl value={r.quantity} onChange={(q) => setOutRows((rows) => (q === 0 ? rows.filter((x) => x !== r) : rows.map((x) => (x === r ? { ...x, quantity: q } : x))))} />
                    <span className="w-24 text-right font-medium tabular-nums">{formatMoney((Number(r.item.salePrice) * r.quantity).toFixed(2))}</span>
                  </div>
                </div>
              ))
            )}
          </section>
        )}
      </div>

      <aside className="glass h-fit space-y-4 rounded-3xl p-4 xl:sticky xl:top-24">
        <h2 className="font-semibold">Riepilogo</h2>
        {outRows.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-sm font-medium">Sconto (facoltativo)</p>
            <div className="flex gap-2">
              <div className="flex rounded-xl bg-muted p-0.5 text-sm">
                {(["percent", "amount"] as const).map((t) => (
                  <button key={t} type="button" onClick={() => setDiscountType(t)} className={cn("rounded-lg px-3 py-1.5", discountType === t && "bg-background shadow")}>
                    {t === "percent" ? "%" : "€"}
                  </button>
                ))}
              </div>
              <Input value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} inputMode="decimal" placeholder={discountType === "percent" ? "es. 10" : "es. 5,00"} aria-label="Sconto" />
            </div>
            <div className="flex flex-wrap gap-1">
              {[10, 20, 30, 50].map((p) => (
                <Button
                  key={p}
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setDiscountType("percent");
                    setDiscountValue(String(p));
                  }}
                >
                  −{p}%
                </Button>
              ))}
            </div>
          </div>
        )}

        <dl className="space-y-1 text-sm">
          <Row label={`Capi in uscita (${outRows.reduce((a, r) => a + r.quantity, 0)})`} value={totals?.itemsTotal ?? "0"} />
          {totals && Number(totals.discount) > 0 && <Row label="Sconto" value={`-${totals.discount}`} />}
          {inRows.length > 0 && <Row label={`Capi che rientrano (${inRows.reduce((a, r) => a + r.quantity, 0)})`} value={`-${totals?.returnedTotal ?? "0"}`} />}
        </dl>
        <div className={cn("rounded-2xl p-4 text-center", totalNum < 0 ? "bg-amber-500/15" : "bg-primary/5")}>
          <p className="text-sm text-muted-foreground">{totalLabel}</p>
          <p className="text-3xl font-semibold tabular-nums">{formatMoney(Math.abs(totalNum).toFixed(2))}</p>
        </div>

        {totals && totalNum !== 0 && (
          <div className="space-y-1.5">
            <p className="text-sm font-medium">{totalNum < 0 ? "Rimborso con" : "Pagamento"}</p>
            <div className="grid grid-cols-2 gap-1">
              {PAYMENTS.map((p) => (
                <Button key={p.id} type="button" size="sm" variant={payment === p.id ? "default" : "outline"} onClick={() => setPayment(p.id)}>
                  {p.label}
                </Button>
              ))}
            </div>
          </div>
        )}
        <CustomerPicker value={customer} onChange={setCustomer} />

        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={reset} disabled={!totals || saving}>
            <Trash2Icon /> Svuota
          </Button>
          <Button type="button" className="h-11 flex-1 text-base" onClick={confirm} disabled={!totals || saving}>
            {saving ? <Loader2Icon className="animate-spin" /> : <CheckCircle2Icon />}
            {mode === "vendita" ? "Conferma vendita" : mode === "cambio" ? "Conferma cambio" : "Conferma reso"}
          </Button>
        </div>

        {last && (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm">
            <p className="font-medium">
              Operazione n. {last.number} registrata · {formatMoney(last.total)}
            </p>
            <Link href={`/vendite/${last.id}`} className="text-emerald-700 underline dark:text-emerald-400">
              Apri dettaglio
            </Link>
          </div>
        )}
      </aside>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="tabular-nums">{formatMoney(value)}</dd>
    </div>
  );
}

function QtyControl({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="flex items-center gap-1">
      <Button type="button" size="icon-sm" variant="outline" onClick={() => onChange(value - 1)} aria-label={value === 1 ? "Rimuovi" : "Diminuisci"}>
        {value === 1 ? <Trash2Icon /> : <MinusIcon />}
      </Button>
      <span className="w-6 text-center tabular-nums">{value}</span>
      <Button type="button" size="icon-sm" variant="outline" onClick={() => onChange(value + 1)} aria-label="Aumenta">
        <PlusIcon />
      </Button>
    </div>
  );
}
