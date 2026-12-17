"use client";

import { useState } from "react";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { FormAlert } from "@/components/forms/form-alert";
import { FormField } from "@/components/forms/form-field";
import { useFormAction } from "@/components/forms/use-form-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { saveCustomerAction } from "@/modules/customers/actions";
import { NEWSLETTER_CONSENT_TEXT } from "@/modules/customers/schema";

export type CustomerValues = {
  id: string;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  birthDate: string | null;
  city: string | null;
  notes: string | null;
  newsletter: boolean;
};

/** Spunta del consenso newsletter, con il testo che il cliente deve accettare. */
export function NewsletterConsent({ id, defaultChecked, name = "newsletter" }: { id: string; defaultChecked?: boolean; name?: string }) {
  return (
    <label htmlFor={id} className="flex items-start gap-2 rounded-2xl border p-3 text-sm">
      <input id={id} name={name} type="checkbox" defaultChecked={defaultChecked} className="mt-0.5 size-4 accent-primary" />
      <span>
        <span className="font-medium">Iscritto alla newsletter</span>
        <span className="block text-xs text-muted-foreground">{NEWSLETTER_CONSENT_TEXT}</span>
      </span>
    </label>
  );
}

export function CustomerForm({ customer, onDone }: { customer?: CustomerValues; onDone?: () => void }) {
  const [key, setKey] = useState(0);
  const { state, pending, onSubmit } = useFormAction(saveCustomerAction, {
    onSuccess: (s) => {
      toast.success(s.success);
      if (!customer) setKey((k) => k + 1);
      onDone?.();
    },
  });
  const err = (k: string) => state?.fieldErrors?.[k];
  const id = (k: string) => `${k}-${customer?.id ?? "new"}`;
  return (
    <form key={key} onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" noValidate>
      {customer && <input type="hidden" name="id" value={customer.id} />}
      <div className="sm:col-span-2 lg:col-span-3">
        <FormAlert state={state} />
      </div>
      <FormField id={id("firstName")} label="Nome" required errors={err("firstName")}>
        <Input id={id("firstName")} name="firstName" autoComplete="off" defaultValue={customer?.firstName ?? ""} />
      </FormField>
      <FormField id={id("lastName")} label="Cognome" required errors={err("lastName")}>
        <Input id={id("lastName")} name="lastName" autoComplete="off" defaultValue={customer?.lastName ?? ""} />
      </FormField>
      <FormField id={id("email")} label="Email" errors={err("email")}>
        <Input id={id("email")} name="email" type="email" autoComplete="off" defaultValue={customer?.email ?? ""} />
      </FormField>
      <FormField id={id("phone")} label="Telefono" errors={err("phone")}>
        <Input id={id("phone")} name="phone" type="tel" autoComplete="off" defaultValue={customer?.phone ?? ""} />
      </FormField>
      <FormField id={id("birthDate")} label="Data di nascita" hint="Facoltativa: utile per gli auguri e la tessera punti" errors={err("birthDate")}>
        <Input id={id("birthDate")} name="birthDate" type="date" defaultValue={customer?.birthDate ?? ""} />
      </FormField>
      <FormField id={id("city")} label="Città" errors={err("city")}>
        <Input id={id("city")} name="city" autoComplete="off" defaultValue={customer?.city ?? ""} />
      </FormField>
      <FormField id={id("notes")} label="Note" className="sm:col-span-2 lg:col-span-3" errors={err("notes")}>
        <Input id={id("notes")} name="notes" placeholder="es. taglia preferita, gusti…" defaultValue={customer?.notes ?? ""} />
      </FormField>
      <div className="sm:col-span-2 lg:col-span-3">
        <NewsletterConsent id={id("newsletter")} defaultChecked={customer?.newsletter} />
      </div>
      <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
        {onDone && (
          <Button type="button" variant="ghost" onClick={onDone}>
            Annulla
          </Button>
        )}
        <Button type="submit" disabled={pending}>
          {pending && <Loader2Icon className="animate-spin" />}
          {customer ? "Salva" : "Registra cliente"}
        </Button>
      </div>
    </form>
  );
}

/** Pulsante "Nuovo cliente" che apre il modulo sopra l'elenco. */
export function NewCustomerPanel() {
  const [open, setOpen] = useState(false);
  if (!open) return <Button onClick={() => setOpen(true)}>Nuovo cliente</Button>;
  return (
    <div className="fixed inset-0 z-40 flex items-start justify-center overflow-y-auto bg-black/40 p-4 sm:items-center">
      <div className="w-full max-w-3xl rounded-3xl bg-background p-5 shadow-xl">
        <h2 className="mb-3 text-lg font-semibold">Nuovo cliente</h2>
        <CustomerForm onDone={() => setOpen(false)} />
      </div>
    </div>
  );
}
