"use client";

import { useState } from "react";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveSupplierAction } from "@/modules/suppliers/actions";

type Values = { id: string; name: string; type: string | null; vatNumber: string | null; phone: string | null; email: string | null; notes: string | null };

export function SupplierForm({ supplier, types, onDone }: { supplier?: Values; types: string[]; onDone?: () => void }) {
  const [key, setKey] = useState(0);
  const { state, pending, onSubmit } = useFormAction(saveSupplierAction, {
    onSuccess: (s) => {
      toast.success(s.success);
      setKey((k) => k + 1);
      onDone?.();
    },
  });
  const err = (k: string) => state?.fieldErrors?.[k];
  return (
    <form key={key} onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-3" noValidate>
      {supplier && <input type="hidden" name="id" value={supplier.id} />}
      <div className="sm:col-span-3">
        <FormAlert state={state} />
      </div>
      <FormField id={`name-${supplier?.id ?? "new"}`} label="Nome" required errors={err("name")}>
        <Input id={`name-${supplier?.id ?? "new"}`} name="name" defaultValue={supplier?.name ?? ""} />
      </FormField>
      <FormField id={`type-${supplier?.id ?? "new"}`} label="Tipo di fornitore" errors={err("type")}>
        <Input id={`type-${supplier?.id ?? "new"}`} name="type" list="supplier-types" defaultValue={supplier?.type ?? ""} />
      </FormField>
      <FormField id={`vat-${supplier?.id ?? "new"}`} label="P. IVA" errors={err("vatNumber")}>
        <Input id={`vat-${supplier?.id ?? "new"}`} name="vatNumber" defaultValue={supplier?.vatNumber ?? ""} />
      </FormField>
      <FormField id={`phone-${supplier?.id ?? "new"}`} label="Telefono" errors={err("phone")}>
        <Input id={`phone-${supplier?.id ?? "new"}`} name="phone" defaultValue={supplier?.phone ?? ""} />
      </FormField>
      <FormField id={`email-${supplier?.id ?? "new"}`} label="Email" errors={err("email")}>
        <Input id={`email-${supplier?.id ?? "new"}`} name="email" type="email" defaultValue={supplier?.email ?? ""} />
      </FormField>
      <FormField id={`notes-${supplier?.id ?? "new"}`} label="Note" errors={err("notes")}>
        <Input id={`notes-${supplier?.id ?? "new"}`} name="notes" defaultValue={supplier?.notes ?? ""} />
      </FormField>
      <datalist id="supplier-types">
        {types.map((t) => (
          <option key={t} value={t} />
        ))}
      </datalist>
      <div className="flex justify-end gap-2 sm:col-span-3">
        {onDone && (
          <Button type="button" variant="ghost" onClick={onDone}>
            Annulla
          </Button>
        )}
        <Button type="submit" disabled={pending}>
          {pending && <Loader2Icon className="animate-spin" />}
          {supplier ? "Salva" : "Aggiungi fornitore"}
        </Button>
      </div>
    </form>
  );
}

export function SupplierRowEdit({ supplier, types }: { supplier: Values; types: string[] }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        Modifica
      </Button>
    );
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-3xl rounded-3xl bg-background p-5 shadow-xl">
        <SupplierForm supplier={supplier} types={types} onDone={() => setOpen(false)} />
      </div>
    </div>
  );
}
