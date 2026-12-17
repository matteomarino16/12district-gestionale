"use client";

import { useState } from "react";
import { FormAlert } from "@/components/forms/form-alert";
import { FormField, FormSection } from "@/components/forms/form-field";
import { SubmitBar } from "@/components/forms/submit-bar";
import { useFormAction } from "@/components/forms/use-form-action";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/action-result";
import { formatMoney } from "@/lib/format";
import { VariantGridEditor } from "./variant-grid-editor";

export type ProductFormValues = {
  id: string;
  internalCode: string;
  articleCode: string | null;
  description: string;
  brand: string | null;
  sector: string | null;
  season: string | null;
  costPrice: string;
  salePrice: string;
  online: boolean;
  shopifySync: boolean;
  shopifyTitle: string | null;
  shopifyDescription: string | null;
  supplierId: string | null;
  notes: string | null;
};

type Facets = { sectors: string[]; seasons: string[]; brands: string[]; colors: string[] };

function toNumber(s: string): number | null {
  const t = s.trim().replace(/\s|€/g, "");
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
}

export function ProductForm({
  action,
  product,
  facets,
  suppliers,
  documents,
  defaultDocumentId,
  cancelHref,
}: {
  action: (prev: FormState, data: FormData) => Promise<FormState>;
  product?: ProductFormValues;
  facets: Facets;
  suppliers: { id: string; name: string }[];
  documents?: { id: string; label: string; supplierId: string }[];
  defaultDocumentId?: string;
  cancelHref: string;
}) {
  const { state, pending, onSubmit } = useFormAction(action);
  const err = (k: string) => state?.fieldErrors?.[k];
  const [cost, setCost] = useState(product ? product.costPrice.replace(".", ",") : "");
  const [price, setPrice] = useState(product ? product.salePrice.replace(".", ",") : "");
  const defaultDoc = documents?.find((d) => d.id === defaultDocumentId);
  const [supplierId, setSupplierId] = useState(product?.supplierId ?? defaultDoc?.supplierId ?? "");
  const c = toNumber(cost);
  const p = toNumber(price);
  const margin = c !== null && p !== null && p > 0 ? { value: (p - c).toFixed(2), pct: Math.round(((p - c) / p) * 100), markup: c > 0 ? (p / c).toFixed(2) : null } : null;

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      {product && <input type="hidden" name="id" value={product.id} />}
      <FormAlert state={state} />
      <FormSection title="Articolo">
        <FormField id="description" label="Descrizione" required errors={err("description")} className="sm:col-span-2">
          <Input id="description" name="description" defaultValue={product?.description ?? ""} placeholder="es. Felpa cappuccio logo" aria-invalid={!!err("description")} />
        </FormField>
        <FormField id="internalCode" label="Codice interno negozio" hint={product ? undefined : "Lascia vuoto per generarlo in automatico"} errors={err("internalCode")}>
          <Input id="internalCode" name="internalCode" defaultValue={product?.internalCode ?? ""} autoComplete="off" />
        </FormField>
        <FormField id="articleCode" label="Codice articolo (brand)" errors={err("articleCode")}>
          <Input id="articleCode" name="articleCode" defaultValue={product?.articleCode ?? ""} autoComplete="off" />
        </FormField>
        <FormField id="brand" label="Brand" errors={err("brand")}>
          <Input id="brand" name="brand" list="brands" defaultValue={product?.brand ?? ""} />
          <datalist id="brands">
            {facets.brands.map((b) => (
              <option key={b} value={b} />
            ))}
          </datalist>
        </FormField>
        <FormField id="supplierId" label="Fornitore" errors={err("supplierId")}>
          <NativeSelect id="supplierId" name="supplierId" value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="w-full">
            <NativeSelectOption value="">—</NativeSelectOption>
            {suppliers.map((s) => (
              <NativeSelectOption key={s.id} value={s.id}>
                {s.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </FormField>
        <FormField id="sector" label="Settore" hint="Ragazzo, Junior, Pantalone…" errors={err("sector")}>
          <Input id="sector" name="sector" list="sectors" defaultValue={product?.sector ?? ""} />
          <datalist id="sectors">
            {facets.sectors.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </FormField>
        <FormField id="season" label="Stagione" hint="es. PE26, AI26" errors={err("season")}>
          <Input id="season" name="season" list="seasons" defaultValue={product?.season ?? ""} />
          <datalist id="seasons">
            {facets.seasons.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </FormField>
      </FormSection>

      <FormSection title="Prezzi" description="Costo = quanto paga 12 District il capo">
        <FormField id="costPrice" label="Costo d'acquisto (€)" errors={err("costPrice")}>
          <Input id="costPrice" name="costPrice" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0,00" />
        </FormField>
        <FormField id="salePrice" label="Prezzo di vendita (€)" required errors={err("salePrice")}>
          <Input id="salePrice" name="salePrice" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0,00" aria-invalid={!!err("salePrice")} />
        </FormField>
        {margin && (
          <p className="text-sm text-muted-foreground sm:col-span-2">
            Guadagno per capo <span className="font-medium text-foreground">{formatMoney(margin.value)}</span> · margine {margin.pct}%
            {margin.markup && <> · ricarico ×{margin.markup}</>}
          </p>
        )}
      </FormSection>

      <FormSection title="Online e Shopify" description="Titolo e descrizione che compaiono sul sito. Se il titolo è vuoto si usa la descrizione dell'articolo.">
        <div className="flex items-center gap-2">
          <input type="checkbox" id="online" name="online" defaultChecked={product?.online ?? false} className="size-4 accent-black dark:accent-white" />
          <Label htmlFor="online">Pubblicato sul sito</Label>
        </div>
        <div className="flex items-center gap-2">
          <input type="checkbox" id="shopifySync" name="shopifySync" defaultChecked={product?.shopifySync ?? false} className="size-4 accent-black dark:accent-white" />
          <Label htmlFor="shopifySync">Da caricare su Shopify</Label>
        </div>
        <FormField id="shopifyTitle" label="Titolo su Shopify" errors={err("shopifyTitle")} className="sm:col-span-2">
          <Input id="shopifyTitle" name="shopifyTitle" defaultValue={product?.shopifyTitle ?? ""} placeholder="es. Felpa con cappuccio logo 12 District" />
        </FormField>
        <FormField id="shopifyDescription" label="Descrizione per Shopify" hint="Testo per la pagina del prodotto: materiali, vestibilità, lavaggio… Una riga vuota crea un nuovo paragrafo." errors={err("shopifyDescription")} className="sm:col-span-2">
          <Textarea id="shopifyDescription" name="shopifyDescription" rows={5} defaultValue={product?.shopifyDescription ?? ""} />
        </FormField>
      </FormSection>

      {!product && (
        <FormSection title="Colori, taglie e quantità" description="Ogni combinazione colore/taglia ha il proprio barcode e la propria giacenza">
          {documents && (
            <FormField id="documentId" label="Documento di carico" hint="Le quantità vengono registrate su questa bolla/fattura" className="sm:col-span-2">
              <NativeSelect id="documentId" name="documentId" defaultValue={defaultDocumentId ?? ""} className="w-full">
                <NativeSelectOption value="">Nessuno (giacenza iniziale)</NativeSelectOption>
                {documents.map((d) => (
                  <NativeSelectOption key={d.id} value={d.id}>
                    {d.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </FormField>
          )}
          <VariantGridEditor colorSuggestions={facets.colors} error={err("variants")} />
        </FormSection>
      )}

      <FormSection title="Note">
        <FormField id="notes" label="Note" errors={err("notes")} className="sm:col-span-2">
          <Textarea id="notes" name="notes" rows={2} defaultValue={product?.notes ?? ""} />
        </FormField>
      </FormSection>
      <SubmitBar pending={pending} label={product ? "Salva modifiche" : "Crea articolo"} cancelHref={cancelHref} />
    </form>
  );
}
