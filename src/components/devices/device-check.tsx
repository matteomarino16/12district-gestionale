"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { CheckCircle2Icon, CircleAlertIcon, CircleDashedIcon, PrinterIcon, ScanBarcodeIcon } from "lucide-react";
import { DEFAULTS, LabelPreview, PRINTER_MAX_WIDTH_MM, PrintArea, pageSize, useLabelSettings, type LabelItem } from "@/components/labels/label-sheet";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";
import { lookupCodeAction, type ScanResult } from "@/modules/sales/actions";

const SCANNER_KEY = "12d-scanner-last-ok";
const PRINTER_KEY = "12d-printer-last-test";
/** Una pistola "spara" i caratteri molto più velocemente di chi digita: sotto questa media è la pistola. */
const SCANNER_MAX_AVG_MS = 45;

type Status = "ok" | "warn" | "unknown";

function StatusLine({ status, children }: { status: Status; children: React.ReactNode }) {
  const Icon = status === "ok" ? CheckCircle2Icon : status === "warn" ? CircleAlertIcon : CircleDashedIcon;
  const color = status === "ok" ? "text-emerald-600 dark:text-emerald-400" : status === "warn" ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground";
  return (
    <p className={`flex items-start gap-2 text-sm font-medium ${color}`}>
      <Icon className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

function useStored(key: string): [string | null, (v: string) => void] {
  const [value, setValue] = useState<string | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setValue(localStorage.getItem(key));
  }, [key]);
  return [
    value,
    (v: string) => {
      localStorage.setItem(key, v);
      setValue(v);
    },
  ];
}

/** Prova della pistola barcode (Tera L5100Y-Z): funziona come una tastiera che scrive il codice e preme Invio. */
export function ScannerCheck() {
  const [lastOk, setLastOk] = useStored(SCANNER_KEY);
  const [value, setValue] = useState("");
  const [read, setRead] = useState<{ code: string; fast: boolean; avg: number; result: ScanResult | null } | null>(null);
  const [pending, start] = useTransition();
  const times = useRef<number[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = () => {
    const code = value.trim();
    const t = times.current;
    times.current = [];
    setValue("");
    if (!code) return;
    const gaps = t.slice(1).map((x, i) => x - t[i]);
    const avg = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 999;
    const fast = code.length >= 4 && avg < SCANNER_MAX_AVG_MS;
    setRead({ code, fast, avg, result: null });
    if (fast) setLastOk(new Date().toISOString());
    start(async () => {
      const result = await lookupCodeAction(code);
      setRead({ code, fast, avg, result });
    });
  };

  const found = read?.result && read.result.type !== "none" ? (read.result.type === "variant" ? read.result.item : read.result.items[0]) : null;
  const odd = read && /[^0-9A-Za-z\-_.]/.test(read.code);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ScanBarcodeIcon className="size-5" /> Pistola barcode
        </CardTitle>
        <CardDescription>Tera L5100Y-Z, collegata con il ricevitore USB (o via cavo). Funziona come una tastiera: scrive il codice e preme Invio.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {lastOk ? <StatusLine status="ok">Funzionante: ultima lettura dalla pistola il {formatDateTime(new Date(lastOk))}</StatusLine> : <StatusLine status="unknown">Mai provata su questo dispositivo</StatusLine>}
        <div className="space-y-1.5">
          <label htmlFor="scanner-test" className="text-sm font-medium">
            Clicca nel campo e spara un barcode (anche l&apos;etichetta di un capo)
          </label>
          <Input
            id="scanner-test"
            ref={inputRef}
            value={value}
            autoComplete="off"
            placeholder="In attesa della lettura…"
            onChange={(e) => {
              times.current.push(performance.now());
              setValue(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
            className="h-11 font-mono"
          />
        </div>
        {read && (
          <div className="space-y-2 rounded-2xl border p-3">
            <p className="text-sm">
              Letto: <span className="font-mono font-semibold">{read.code}</span>
            </p>
            {read.fast ? (
              <StatusLine status="ok">Lettura dalla pistola riuscita: è collegata e funziona.</StatusLine>
            ) : (
              <StatusLine status="warn">
                Sembra scritto a mano (o la pistola non ha mandato Invio). Se hai sparato con la pistola, controlla che il ricevitore USB sia inserito e che la pistola sia accesa e abbinata.
              </StatusLine>
            )}
            {pending && <p className="text-sm text-muted-foreground">Cerco il codice in magazzino…</p>}
            {found && (
              <p className="text-sm">
                Trovato: <span className="font-semibold">{found.internalCode}</span> {found.description} · {found.color} {found.size}
              </p>
            )}
            {read.result?.type === "none" && <p className="text-sm text-muted-foreground">Il codice non corrisponde a nessun articolo (va bene per la prova).</p>}
            {odd && (
              <StatusLine status="warn">
                Nel codice ci sono caratteri strani: di solito la pistola è impostata con la tastiera americana. Dal manuale Tera spara il codice di configurazione &quot;Keyboard language: Italian&quot; (o imposta il Mac sulla tastiera U.S.).
              </StatusLine>
            )}
          </div>
        )}
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
          <li>Se non succede niente: inserisci il ricevitore USB nel computer, accendi la pistola (tieni premuto il grilletto) e riprova.</li>
          <li>Se il codice compare ma non va a capo: la pistola non manda &quot;Invio&quot; dopo il codice, va attivato il suffisso CR/Enter dal manuale Tera.</li>
          <li>Sul telefono si può usare anche la fotocamera, dal pulsante Fotocamera in Cassa.</li>
        </ul>
      </CardContent>
    </Card>
  );
}

const TEST_ITEM: LabelItem & { key: string } = {
  key: "test",
  variantId: "test",
  internalCode: "000000",
  articleCode: "PROVA",
  description: "Etichetta di prova",
  color: "Nero",
  size: "M",
  barcode: "2000000000008",
  price: "49.90",
  quantity: 1,
};

/** Prova della stampante di etichette (TSC TA210): il browser non vede le stampanti, si verifica stampando. */
export function PrinterCheck({ store }: { store: string }) {
  const [s, update] = useLabelSettings();
  const [lastTest, setLastTest] = useStored(PRINTER_KEY);
  const [printed, setPrinted] = useState(false);
  const { pageW, pageH } = pageSize(s);
  const tooWide = s.layout === "roll" && pageW > PRINTER_MAX_WIDTH_MM;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <PrinterIcon className="size-5" /> Stampante etichette
        </CardTitle>
        <CardDescription>TSC TA210 (trasferimento termico, 203 dpi, larghezza di stampa fino a {PRINTER_MAX_WIDTH_MM} mm), collegata via USB.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {lastTest ? <StatusLine status="ok">Etichetta di prova stampata correttamente il {formatDateTime(new Date(lastTest))}</StatusLine> : <StatusLine status="unknown">Mai provata su questo dispositivo</StatusLine>}
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Etichetta</dt>
          <dd>
            {s.width} × {s.height} mm{s.width === DEFAULTS.width && s.height === DEFAULTS.height && " (standard)"}
          </dd>
          <dt className="text-muted-foreground">Foglio da impostare</dt>
          <dd className="font-medium">
            {pageW} × {pageH} mm
          </dd>
          <dt className="text-muted-foreground">Orientamento</dt>
          <dd>{s.orientation === "rotated" ? "entra dal lato corto" : "entra dal lato lungo"}</dd>
        </dl>
        {tooWide && (
          <StatusLine status="warn">
            Il foglio è largo {pageW} mm ma la TA210 stampa al massimo {PRINTER_MAX_WIDTH_MM} mm.{" "}
            <button type="button" className="underline" onClick={() => update({ orientation: "rotated" })}>
              Imposta &quot;entra dal lato corto&quot;
            </button>
          </StatusLine>
        )}
        <LabelPreview item={TEST_ITEM} s={s} store={store} maxPx={460} />
        <PrintArea items={[TEST_ITEM]} s={s} store={store} />
        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => {
              window.print();
              setPrinted(true);
            }}
          >
            <PrinterIcon /> Stampa etichetta di prova
          </Button>
          <Link href="/etichette" className="inline-flex items-center px-2 text-sm underline">
            Cambia misura e orientamento in Etichette
          </Link>
        </div>
        {printed && (
          <div className="space-y-2 rounded-2xl border p-3 text-sm">
            <p className="font-medium">L&apos;etichetta è uscita intera, dritta e leggibile?</p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => {
                  setLastTest(new Date().toISOString());
                  setPrinted(false);
                }}
              >
                Sì, funziona
              </Button>
              <Button size="sm" variant="outline" onClick={() => setPrinted(false)}>
                No
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Se non è uscita: controlla che la TA210 sia accesa, collegata via USB e che compaia in Impostazioni di Sistema → Stampanti e scanner. Se esce tagliata o storta, controlla formato carta {pageW} × {pageH} mm, margini &quot;Nessuno&quot;, scala 100%. Se avanza più etichette, fai la calibrazione della carta dal driver o tenendo premuto il tasto FEED.
            </p>
          </div>
        )}
        <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">
          <li>Il browser non può vedere direttamente le stampanti: la prova sicura è stampare un&apos;etichetta.</li>
          <li>Prima volta sul Mac: installa il driver della TA210 dal sito di TSC (sezione Supporto → Download), poi aggiungi la stampante in Impostazioni di Sistema → Stampanti e scanner.</li>
          <li>Nel driver crea il formato carta {pageW} × {pageH} mm e sceglilo nella finestra di stampa.</li>
        </ul>
      </CardContent>
    </Card>
  );
}
