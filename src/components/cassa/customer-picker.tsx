"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Loader2Icon, SearchIcon, UserPlusIcon, UserRoundIcon, XIcon } from "lucide-react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/common/status-badge";
import { NewsletterConsent } from "@/components/customers/customer-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { quickCreateCustomerAction, searchCustomersAction } from "@/modules/customers/actions";
import type { CustomerOption } from "@/modules/customers/service";

/** Scelta del cliente in cassa: ricerca tra i registrati o registrazione al volo. */
export function CustomerPicker({ value, onChange }: { value: CustomerOption | null; onChange: (c: CustomerOption | null) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<CustomerOption[]>([]);
  const [creating, setCreating] = useState(false);
  const [searching, startSearch] = useTransition();
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    const n = ++seq.current;
    if (term.length < 2) return;
    const t = setTimeout(() => {
      startSearch(async () => {
        const r = await searchCustomersAction(term);
        if (n === seq.current) setResults(r);
      });
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  if (value) {
    return (
      <div className="flex items-start gap-2 rounded-2xl border p-3 text-sm">
        <UserRoundIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {value.name} <span className="font-normal text-muted-foreground">· n. {value.number}</span>
          </p>
          <p className="truncate text-xs text-muted-foreground">{[value.email, value.phone].filter(Boolean).join(" · ") || "Nessun contatto"}</p>
          <div className="mt-1">{value.newsletter ? <StatusBadge tone="success">Newsletter</StatusBadge> : <StatusBadge tone="muted">Niente newsletter</StatusBadge>}</div>
        </div>
        <Button type="button" size="icon-sm" variant="ghost" onClick={() => onChange(null)} aria-label="Togli cliente">
          <XIcon />
        </Button>
      </div>
    );
  }

  if (creating) {
    return (
      <QuickCustomerForm
        initial={q}
        onCancel={() => setCreating(false)}
        onCreated={(c) => {
          setCreating(false);
          setQ("");
          setResults([]);
          onChange(c);
        }}
      />
    );
  }

  const showResults = q.trim().length >= 2;
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">Cliente</p>
      <div className="relative">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca nome, telefono o email…" aria-label="Cerca cliente" className="pl-8" autoComplete="off" />
        {searching && <Loader2Icon className="absolute top-1/2 right-2.5 size-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
      </div>
      {showResults && (
        <ul className="max-h-56 overflow-y-auto rounded-2xl border">
          {results.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className="w-full px-3 py-2 text-left text-sm hover:bg-muted"
                onClick={() => {
                  onChange(c);
                  setQ("");
                  setResults([]);
                }}
              >
                <span className="font-medium">{c.name}</span>
                <span className="block truncate text-xs text-muted-foreground">{[c.phone, c.email].filter(Boolean).join(" · ") || `n. ${c.number}`}</span>
              </button>
            </li>
          ))}
          {!searching && results.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">Nessun cliente trovato</li>}
        </ul>
      )}
      <Button type="button" variant="outline" size="sm" className="w-full" onClick={() => setCreating(true)}>
        <UserPlusIcon /> Registra nuovo cliente
      </Button>
    </div>
  );
}

function QuickCustomerForm({ initial, onCancel, onCreated }: { initial: string; onCancel: () => void; onCreated: (c: CustomerOption) => void }) {
  const looksLikeContact = /[@\d]/.test(initial);
  const [first, ...rest] = looksLikeContact ? [""] : initial.trim().split(/\s+/);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-2 rounded-2xl border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const payload: Record<string, string> = {};
        fd.forEach((v, k) => {
          if (typeof v === "string") payload[k] = v;
        });
        start(async () => {
          let res;
          try {
            res = await quickCreateCustomerAction(payload);
          } catch {
            toast.error("Cliente non registrato: connessione assente o app aggiornata. Ricarica la pagina.");
            return;
          }
          if (!res.ok) {
            setErrors(res.fieldErrors ?? {});
            toast.error(res.error);
            return;
          }
          toast.success(`Cliente ${res.customer.name} registrato`);
          onCreated(res.customer);
        });
      }}
    >
      <p className="text-sm font-medium">Nuovo cliente</p>
      <div className="grid grid-cols-2 gap-2">
        <Field name="firstName" label="Nome *" defaultValue={first ?? ""} errors={errors.firstName} autoFocus />
        <Field name="lastName" label="Cognome *" defaultValue={rest.join(" ")} errors={errors.lastName} />
      </div>
      <Field name="email" label="Email" type="email" defaultValue={initial.includes("@") ? initial.trim() : ""} errors={errors.email} />
      <Field name="phone" label="Telefono" type="tel" defaultValue={looksLikeContact && !initial.includes("@") ? initial.trim() : ""} errors={errors.phone} />
      <NewsletterConsent id="quick-newsletter" />
      <div className="flex gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Annulla
        </Button>
        <Button type="submit" size="sm" className="flex-1" disabled={pending}>
          {pending && <Loader2Icon className="animate-spin" />} Registra e scegli
        </Button>
      </div>
    </form>
  );
}

function Field({ name, label, errors, ...props }: { name: string; label: string; errors?: string[] } & React.ComponentProps<typeof Input>) {
  return (
    <label className="block space-y-1 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <Input name={name} autoComplete="off" aria-invalid={errors?.length ? true : undefined} {...props} />
      {errors?.[0] && <span className="text-destructive">{errors[0]}</span>}
    </label>
  );
}
