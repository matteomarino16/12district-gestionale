"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { CopyIcon, Loader2Icon, MonitorIcon, SaveIcon, SendIcon, SmartphoneIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/common/confirm-action";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  deleteCampaignAction,
  duplicateCampaignAction,
  processCampaignAction,
  saveCampaignAction,
  sendTestAction,
  startCampaignAction,
} from "@/modules/newsletter/actions";
import { renderEmail } from "@/modules/newsletter/render";

type Fields = {
  title: string;
  subject: string;
  preheader: string;
  body: string;
  imageUrl: string;
  buttonText: string;
  buttonUrl: string;
};

export type EditorCampaign = Fields & { id: string; status: "DRAFT" | "SENDING" | "SENT" };
type Brand = { storeName: string; storeAddress: string | null; siteUrl: string | null };
type Progress = { sent: number; failed: number; pending: number };

const TEST_KEY = "12d-newsletter-test-email";

export function CampaignEditor({
  campaign,
  audience,
  ready,
  brand,
  progress: initialProgress,
}: {
  campaign: EditorCampaign;
  audience: number;
  ready: boolean;
  brand: Brand;
  progress: Progress;
}) {
  const [f, setF] = useState<Fields>(campaign);
  const [saved, setSaved] = useState<Fields>(campaign);
  const [errors, setErrors] = useState<Record<string, string[] | undefined>>({});
  const [status, setStatus] = useState(campaign.status);
  const [progress, setProgress] = useState(initialProgress);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [view, setView] = useState<"desktop" | "mobile">("desktop");
  const [testTo, setTestTo] = useState("");
  const [origin, setOrigin] = useState("");
  const [saving, startSave] = useTransition();
  const [testing, startTest] = useTransition();
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const locked = status !== "DRAFT";
  const dirty = JSON.stringify(f) !== JSON.stringify(saved);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTestTo(localStorage.getItem(TEST_KEY) ?? "");
    setOrigin(window.location.origin);
  }, []);

  const set = (k: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF((p) => ({ ...p, [k]: e.target.value }));

  const save = async (): Promise<boolean> => {
    if (!dirty || locked) return true;
    let res;
    try {
      res = await saveCampaignAction(campaign.id, { ...f, preheader: f.preheader, imageUrl: f.imageUrl, buttonText: f.buttonText, buttonUrl: f.buttonUrl });
    } catch {
      toast.error("Non salvata: connessione assente o app aggiornata. Ricarica la pagina.");
      return false;
    }
    if (!res.ok) {
      setErrors(res.fieldErrors ?? {});
      toast.error(res.error);
      return false;
    }
    setErrors({});
    setSaved(f);
    return true;
  };

  // Invio a blocchi: ogni chiamata ne spedisce una parte, si continua finché ne restano.
  useEffect(() => {
    if (!sending) return;
    let cancelled = false;
    (async () => {
      while (!cancelled) {
        let res;
        try {
          res = await processCampaignAction(campaign.id);
        } catch {
          setSendError("Connessione interrotta. Premi \"Riprendi invio\": le mail già inviate non partono una seconda volta.");
          break;
        }
        if (!res.ok) {
          setSendError(res.error);
          break;
        }
        setProgress({ sent: res.sent, failed: res.failed, pending: res.pending });
        if (res.error) {
          setSendError(res.error);
          break;
        }
        if (res.pending === 0) {
          setStatus("SENT");
          toast.success(`Newsletter inviata a ${res.sent} clienti`);
          break;
        }
      }
      if (!cancelled) setSending(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [sending, campaign.id]);

  const insertName = () => {
    const el = bodyRef.current;
    if (!el) return;
    const at = el.selectionStart ?? f.body.length;
    setF((p) => ({ ...p, body: `${p.body.slice(0, at)}{{nome}}${p.body.slice(at)}` }));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(at + 8, at + 8);
    });
  };

  const preview = useMemo(
    () =>
      renderEmail(
        { ...f, preheader: f.preheader || null, imageUrl: f.imageUrl || null, buttonText: f.buttonText || null, buttonUrl: f.buttonUrl || null },
        { ...brand, firstName: "Giulia", logoUrl: `${origin}/brand/logo-12district.png`, unsubscribeUrl: "#" },
      ),
    [f, brand, origin],
  );

  const total = progress.sent + progress.failed + progress.pending;
  const err = (k: string) => errors[k]?.[0];

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-4">
        {locked && (
          <div className={cn("rounded-3xl border p-4 text-sm", status === "SENT" ? "border-emerald-500/40 bg-emerald-500/10" : "border-amber-500/40 bg-amber-500/10")}>
            <p className="font-medium">{status === "SENT" ? `Inviata a ${progress.sent} clienti` : sending ? "Invio in corso…" : "Invio non completato"}</p>
            {total > 0 && (
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-black/10">
                <div className="h-full bg-emerald-500 transition-all" style={{ width: `${Math.round(((progress.sent + progress.failed) / total) * 100)}%` }} />
              </div>
            )}
            <p className="mt-2 text-muted-foreground">
              Inviate {progress.sent} · in attesa {progress.pending}
              {progress.failed > 0 && ` · non inviate ${progress.failed} (disiscritti nel frattempo)`}
            </p>
            {sending && <p className="mt-1 text-xs">Lascia aperta questa pagina finché l&apos;invio non è finito.</p>}
            {sendError && <p className="mt-2 text-red-600 dark:text-red-400">{sendError}</p>}
            {status === "SENDING" && !sending && (
              <Button
                className="mt-3"
                size="sm"
                onClick={() => {
                  setSendError(null);
                  setSending(true);
                }}
              >
                <SendIcon /> Riprendi invio
              </Button>
            )}
          </div>
        )}

        <div className="glass space-y-4 rounded-3xl p-5">
          <Field label="Nome della mail" hint="Lo vedi solo tu, nel gestionale" error={err("title")}>
            <Input value={f.title} onChange={set("title")} disabled={locked} />
          </Field>
          <Field label="Oggetto" hint={`${f.subject.length}/200 · meglio sotto i 60 caratteri`} error={err("subject")}>
            <Input value={f.subject} onChange={set("subject")} disabled={locked} placeholder="es. {{nome}}, i regali di Natale ti aspettano" />
          </Field>
          <Field label="Riga di anteprima" hint="Il testo grigio che si vede accanto all'oggetto nella casella di posta" error={err("preheader")}>
            <Input value={f.preheader} onChange={set("preheader")} disabled={locked} />
          </Field>
          <Field
            label="Testo"
            hint="Riga vuota = nuovo paragrafo · **parola** = grassetto · {{nome}} = nome del cliente"
            error={err("body")}
            extra={
              !locked && (
                <Button type="button" size="xs" variant="outline" onClick={insertName}>
                  + Nome cliente
                </Button>
              )
            }
          >
            <Textarea ref={bodyRef} value={f.body} onChange={set("body")} disabled={locked} rows={12} className="min-h-64" />
          </Field>
          <Field label="Immagine (facoltativa)" hint="Link https di una foto, es. da Shopify → Contenuti → File → copia link" error={err("imageUrl")}>
            <Input value={f.imageUrl} onChange={set("imageUrl")} disabled={locked} placeholder="https://cdn.shopify.com/…" />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Pulsante: testo" error={err("buttonText")}>
              <Input value={f.buttonText} onChange={set("buttonText")} disabled={locked} placeholder="es. Scopri le novità" />
            </Field>
            <Field label="Pulsante: link" error={err("buttonUrl")}>
              <Input value={f.buttonUrl} onChange={set("buttonUrl")} disabled={locked} placeholder="https://www.12district.com" />
            </Field>
          </div>
          {!locked && (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={!dirty || saving} onClick={() => startSave(async () => void ((await save()) && toast.success("Bozza salvata")))}>
                {saving ? <Loader2Icon className="animate-spin" /> : <SaveIcon />} {dirty ? "Salva bozza" : "Bozza salvata"}
              </Button>
              <ConfirmAction
                trigger={
                  <>
                    <Trash2Icon /> Elimina bozza
                  </>
                }
                triggerVariant="ghost"
                title="Eliminare questa bozza?"
                description="La mail non è stata inviata a nessuno. L'eliminazione non si può annullare."
                confirmLabel="Elimina"
                action={() => deleteCampaignAction(campaign.id)}
              />
            </div>
          )}
          {locked && (
            <form action={duplicateCampaignAction.bind(null, campaign.id)}>
              <Button type="submit" variant="outline">
                <CopyIcon /> Duplica per una nuova mail
              </Button>
            </form>
          )}
        </div>

        {!locked && (
          <div className="glass space-y-4 rounded-3xl p-5">
            <div>
              <h2 className="text-sm font-semibold">1. Manda una prova a te</h2>
              <p className="text-sm text-muted-foreground">Controlla come arriva sul telefono prima di inviarla a tutti.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Input type="email" value={testTo} onChange={(e) => setTestTo(e.target.value)} placeholder="tua@email.it" className="max-w-xs" aria-label="Email per la prova" />
              <Button
                type="button"
                variant="outline"
                disabled={!ready || testing || !testTo.trim()}
                onClick={() =>
                  startTest(async () => {
                    if (!(await save())) return;
                    localStorage.setItem(TEST_KEY, testTo.trim());
                    let res;
                    try {
                      res = await sendTestAction(campaign.id, testTo);
                    } catch {
                      toast.error("Prova non inviata: ricarica la pagina e riprova.");
                      return;
                    }
                    if (res.ok) toast.success(res.message);
                    else toast.error(res.error);
                  })
                }
              >
                {testing ? <Loader2Icon className="animate-spin" /> : <SendIcon />} Invia prova
              </Button>
            </div>
            <div>
              <h2 className="text-sm font-semibold">2. Invia a tutti gli iscritti</h2>
              <p className="text-sm text-muted-foreground">
                {audience === 0 ? "Nessun cliente è ancora iscritto alla newsletter." : `La riceveranno ${audience} clienti iscritti, ognuno con il proprio nome.`}
              </p>
            </div>
            {!ready && <p className="text-sm text-amber-700 dark:text-amber-400">L&apos;invio non è ancora attivo: vedi Impostazioni → Newsletter.</p>}
            <ConfirmAction
              trigger={
                <>
                  <SendIcon /> Invia a {audience} clienti
                </>
              }
              triggerVariant="default"
              variant="default"
              title={`Inviare "${f.subject || f.title}" a ${audience} clienti?`}
              description="Dopo l'invio la mail non si può più modificare né richiamare. Hai mandato una prova a te?"
              confirmLabel="Sì, invia"
              action={async () => {
                if (!ready || audience === 0) return { ok: false, error: !ready ? "L'invio non è ancora attivo." : "Nessun cliente iscritto." };
                if (!(await save())) return { ok: false, error: "Salvataggio non riuscito." };
                const res = await startCampaignAction(campaign.id);
                if (res.ok) {
                  setStatus("SENDING");
                  setProgress({ sent: 0, failed: 0, pending: audience });
                  setSendError(null);
                  setSending(true);
                }
                return res;
              }}
            />
          </div>
        )}
      </div>

      <div className="xl:sticky xl:top-4 xl:self-start">
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            Anteprima · <span className="font-medium text-foreground">{preview.subject || "Senza oggetto"}</span>
          </p>
          <div className="flex gap-1">
            <Button type="button" size="icon-sm" variant={view === "desktop" ? "default" : "outline"} onClick={() => setView("desktop")} aria-label="Anteprima computer">
              <MonitorIcon />
            </Button>
            <Button type="button" size="icon-sm" variant={view === "mobile" ? "default" : "outline"} onClick={() => setView("mobile")} aria-label="Anteprima telefono">
              <SmartphoneIcon />
            </Button>
          </div>
        </div>
        <div className="flex justify-center rounded-3xl bg-muted/50 p-3">
          <iframe
            title="Anteprima della mail"
            srcDoc={preview.html}
            sandbox="allow-same-origin"
            className={cn("h-[720px] rounded-2xl border bg-white transition-all", view === "mobile" ? "w-[375px]" : "w-full")}
          />
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Nell&apos;anteprima il cliente si chiama &quot;Giulia&quot;: nelle mail vere c&apos;è il nome di ognuno.</p>
      </div>
    </div>
  );
}

function Field({ label, hint, error, extra, children }: { label: string; hint?: string; error?: string; extra?: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="flex items-center justify-between gap-2 text-sm font-medium">
        {label}
        {extra}
      </span>
      {children}
      {error ? <span className="text-xs text-destructive">{error}</span> : hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
    </label>
  );
}
