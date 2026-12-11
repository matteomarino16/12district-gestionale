"use client";

import { useState } from "react";
import { Loader2Icon, PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { FormAlert } from "@/components/forms/form-alert";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { addVariantsAction } from "@/modules/products/actions";
import { VariantGridEditor } from "./variant-grid-editor";

/** Aggiunge colori/taglie o carica quantità su un articolo esistente. */
export function AddVariantsForm({
  productId,
  colors,
  sizes,
  documents,
}: {
  productId: string;
  colors: string[];
  sizes: string[];
  documents: { id: string; label: string }[];
}) {
  const [open, setOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const router = useRouter();
  const { state, pending, onSubmit } = useFormAction(addVariantsAction, {
    onSuccess: (s) => {
      toast.success(s.success);
      setFormKey((k) => k + 1);
      setOpen(false);
      router.refresh();
    },
  });
  if (!open)
    return (
      <Button variant="outline" onClick={() => setOpen(true)}>
        <PlusIcon /> Aggiungi colori/taglie o carica pezzi
      </Button>
    );
  return (
    <form key={formKey} onSubmit={onSubmit} className="glass space-y-4 rounded-3xl p-4">
      <input type="hidden" name="productId" value={productId} />
      <FormAlert state={state} />
      <p className="text-sm text-muted-foreground">Le combinazioni già esistenti ricevono le quantità indicate; quelle nuove vengono create con un nuovo barcode.</p>
      <div className="space-y-1.5">
        <Label htmlFor="documentId">Documento di carico</Label>
        <NativeSelect id="documentId" name="documentId" defaultValue="" className="w-full">
          <NativeSelectOption value="">Nessuno (rettifica / giacenza iniziale)</NativeSelectOption>
          {documents.map((d) => (
            <NativeSelectOption key={d.id} value={d.id}>
              {d.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <VariantGridEditor initialColors={colors.join(", ")} initialSizes={sizes.join(", ")} quantityLabel="Pezzi da aggiungere" />
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => setOpen(false)}>
          Annulla
        </Button>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2Icon className="animate-spin" />} Salva
        </Button>
      </div>
    </form>
  );
}
