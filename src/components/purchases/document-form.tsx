"use client";

import { useState } from "react";
import { FormAlert } from "@/components/forms/form-alert";
import { FormField, FormSection } from "@/components/forms/form-field";
import { SubmitBar } from "@/components/forms/submit-bar";
import { useFormAction } from "@/components/forms/use-form-action";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { FormState } from "@/lib/action-result";

export type DocumentValues = { id: string; type: "DDT" | "INVOICE"; number: string; date: string; name: string; supplierId: string; notes: string | null };

export function DocumentForm({
  action,
  doc,
  suppliers,
  supplierTypes,
  today,
  cancelHref,
}: {
  action: (prev: FormState, data: FormData) => Promise<FormState>;
  doc?: DocumentValues;
  suppliers: { id: string; name: string; type: string | null }[];
  supplierTypes: string[];
  today: string;
  cancelHref: string;
}) {
  const { state, pending, onSubmit } = useFormAction(action);
  const err = (k: string) => state?.fieldErrors?.[k];
  const [supplierId, setSupplierId] = useState(doc?.supplierId ?? (suppliers.length === 0 ? "__new" : ""));
  const isNew = supplierId === "__new";
  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      {doc && <input type="hidden" name="id" value={doc.id} />}
      <FormAlert state={state} />
      <FormSection title="Documento">
        <FormField id="type" label="Tipo documento" required errors={err("type")}>
          <NativeSelect id="type" name="type" defaultValue={doc?.type ?? "DDT"} className="w-full">
            <NativeSelectOption value="DDT">Bolla di acquisto (DDT)</NativeSelectOption>
            <NativeSelectOption value="INVOICE">Fattura</NativeSelectOption>
          </NativeSelect>
        </FormField>
        <FormField id="date" label="Data documento" required errors={err("date")}>
          <Input id="date" name="date" type="date" defaultValue={doc?.date ?? today} />
        </FormField>
        <FormField id="number" label="Numero documento" required errors={err("number")}>
          <Input id="number" name="number" defaultValue={doc?.number ?? ""} autoComplete="off" />
        </FormField>
        <FormField id="name" label="Nome documento" required hint="es. Riassortimento felpe AI26" errors={err("name")}>
          <Input id="name" name="name" defaultValue={doc?.name ?? ""} />
        </FormField>
      </FormSection>
      <FormSection title="Fornitore">
        <FormField id="supplierId" label="Fornitore" required errors={err("supplierId")} className={isNew ? "" : "sm:col-span-2"}>
          <NativeSelect id="supplierId" name={isNew ? "_supplier" : "supplierId"} value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="w-full">
            <NativeSelectOption value="">Scegli…</NativeSelectOption>
            {suppliers.map((s) => (
              <NativeSelectOption key={s.id} value={s.id}>
                {s.name}
                {s.type ? ` (${s.type})` : ""}
              </NativeSelectOption>
            ))}
            {!doc && <NativeSelectOption value="__new">+ Nuovo fornitore</NativeSelectOption>}
          </NativeSelect>
        </FormField>
        {isNew && (
          <>
            <FormField id="newSupplierName" label="Nome nuovo fornitore" required errors={err("newSupplierName") ?? err("name")}>
              <Input id="newSupplierName" name="newSupplierName" />
            </FormField>
            <FormField id="newSupplierType" label="Tipo di fornitore" errors={err("newSupplierType")}>
              <Input id="newSupplierType" name="newSupplierType" list="supplier-types" placeholder="Brand, Grossista…" />
              <datalist id="supplier-types">
                {supplierTypes.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </FormField>
          </>
        )}
      </FormSection>
      <FormSection title="Note">
        <FormField id="notes" label="Note" className="sm:col-span-2">
          <Textarea id="notes" name="notes" rows={2} defaultValue={doc?.notes ?? ""} />
        </FormField>
      </FormSection>
      <SubmitBar pending={pending} label={doc ? "Salva" : "Crea documento e carica merce"} cancelHref={cancelHref} />
    </form>
  );
}
