import type { Metadata } from "next";
import { PrinterCheck, ScannerCheck } from "@/components/devices/device-check";
import { PageHeader } from "@/components/layout/page-header";
import { ShopifyTestButton } from "@/components/shopify/shopify-buttons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireSession } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { getEnv } from "@/lib/env";
import { formatDateTime } from "@/lib/format";
import { mailConfigured } from "@/lib/mail/resend";
import { shopifyConfigured } from "@/modules/shopify/service";
import { revokeOtherSessionsAction, revokeSessionAction } from "@/modules/auth/actions";
import { ChangePasswordForm } from "./change-password-form";

export const metadata: Metadata = { title: "Impostazioni" };

function describeAgent(ua: string | null): string {
  if (!ua) return "Dispositivo sconosciuto";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /Chrome\//.test(ua)
      ? "Chrome"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : "Browser";
  const os = /iPhone|iPad/.test(ua)
    ? "iOS"
    : /Android/.test(ua)
      ? "Android"
      : /Mac OS X/.test(ua)
        ? "macOS"
        : /Windows/.test(ua)
          ? "Windows"
          : /Linux/.test(ua)
            ? "Linux"
            : "";
  return os ? `${browser} su ${os}` : browser;
}

export default async function SettingsPage() {
  const session = await requireSession();
  const env = getEnv();
  const shopify = shopifyConfigured();
  const mail = mailConfigured();
  const [user, sessions] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: session.user.id },
      select: { name: true, email: true, createdAt: true, lastLoginAt: true },
    }),
    prisma.session.findMany({
      where: { userId: session.user.id, expiresAt: { gt: new Date() } },
      orderBy: { lastSeenAt: "desc" },
    }),
  ]);

  return (
    <>
      <PageHeader
        title="Impostazioni"
        description="Pistola, stampante, Shopify, account e sessioni"
      />
      <h2 className="mb-3 text-lg font-semibold">Dispositivi</h2>
      <div className="mb-8 grid gap-6 xl:grid-cols-2">
        <ScannerCheck />
        <PrinterCheck store={env.STORE_NAME} />
      </div>
      <h2 className="mb-3 text-lg font-semibold">Shopify</h2>
      <Card className="mb-8">
        <CardHeader>
          <CardTitle>{shopify ? "Collegamento a Shopify attivo" : "Shopify non ancora collegato"}</CardTitle>
          <CardDescription>
            {shopify
              ? `Negozio: ${env.SHOPIFY_STORE_DOMAIN}. Cassa, carichi e rettifiche aggiornano da soli le quantità sul sito; gli ordini online scaricano il magazzino. Tutto si gestisce dalla pagina Shopify.`
              : "Finché non è collegato puoi usare l'esportazione CSV dagli Articoli e importarla da Shopify → Prodotti → Importa."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {shopify ? (
            <ShopifyTestButton />
          ) : (
            <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
              <li>Su Shopify crea un&apos;app dal Dev Dashboard (dev.shopify.com) con i permessi: prodotti, file, magazzino, sedi e pubblicazioni (lettura e scrittura), ordini e clienti (lettura), e installala sul negozio.</li>
              <li>
                Su Vercel → Settings → Environment Variables aggiungi <code>SHOPIFY_STORE_DOMAIN</code> (es. nomenegozio.myshopify.com), <code>SHOPIFY_CLIENT_ID</code> e <code>SHOPIFY_CLIENT_SECRET</code> dell&apos;app.
              </li>
              <li>Fai Redeploy: qui comparirà &quot;Collegamento a Shopify attivo&quot; con il pulsante di prova.</li>
            </ol>
          )}
        </CardContent>
      </Card>
      <h2 id="newsletter" className="mb-3 scroll-mt-4 text-lg font-semibold">
        Newsletter
      </h2>
      <Card className="mb-8">
        <CardHeader>
          <CardTitle>{mail ? "Invio delle mail attivo" : "Invio delle mail non ancora attivo"}</CardTitle>
          <CardDescription>
            {mail
              ? `Mittente: ${env.NEWSLETTER_FROM}. Le mail partono dalla pagina Newsletter.`
              : "Le mail della newsletter si possono già preparare. Per inviarle serve un servizio email: usiamo Resend (gratis fino a 3.000 mail al mese)."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          {!mail && (
            <ol className="list-decimal space-y-1 pl-5 text-muted-foreground">
              <li>Su Vercel → progetto → Integrations cerca &quot;Resend&quot;, installalo e collegalo al progetto: aggiunge da solo RESEND_API_KEY.</li>
              <li>In Resend → Domains aggiungi 12district.com e copia i record DNS su Shopify → Impostazioni → Domini → 12district.com → Impostazioni DNS.</li>
              <li>
                Su Vercel aggiungi <code>NEWSLETTER_FROM</code> = <code>12 District &lt;news@12district.com&gt;</code>, poi fai Redeploy.
              </li>
            </ol>
          )}
          <p className="text-muted-foreground">
            In fondo alle mail compaiono {env.STORE_ADDRESS ? <>l&apos;indirizzo &quot;{env.STORE_ADDRESS}&quot;</> : <>il nome del negozio (aggiungi <code>STORE_ADDRESS</code> per mostrare anche l&apos;indirizzo)</>} e il link per disiscriversi.
          </p>
        </CardContent>
      </Card>
      <h2 className="mb-3 text-lg font-semibold">Account</h2>
      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              <dt className="text-muted-foreground">Nome</dt>
              <dd>{user.name}</dd>
              <dt className="text-muted-foreground">Email</dt>
              <dd className="break-all">{user.email}</dd>
              <dt className="text-muted-foreground">Creato il</dt>
              <dd>{formatDateTime(user.createdAt)}</dd>
              <dt className="text-muted-foreground">Ultimo accesso</dt>
              <dd>{formatDateTime(user.lastLoginAt)}</dd>
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Cambia password</CardTitle>
            <CardDescription>Le altre sessioni verranno chiuse automaticamente.</CardDescription>
          </CardHeader>
          <CardContent>
            <ChangePasswordForm />
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader>
            <CardTitle>Sessioni attive</CardTitle>
            <CardDescription>Dispositivi su cui hai effettuato l&apos;accesso.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <ul className="divide-y rounded-lg border">
              {sessions.map((s) => {
                const current = s.id === session.sessionId;
                return (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                    <div>
                      <div className="flex items-center gap-2 font-medium">
                        {describeAgent(s.userAgent)}
                        {current && <Badge variant="secondary">Questa sessione</Badge>}
                      </div>
                      <div className="text-muted-foreground">
                        Ultima attività {formatDateTime(s.lastSeenAt)} · scade {formatDateTime(s.expiresAt)}
                      </div>
                    </div>
                    <form action={revokeSessionAction}>
                      <input type="hidden" name="sessionId" value={s.id} />
                      <Button type="submit" variant="outline" size="sm">
                        {current ? "Esci" : "Revoca"}
                      </Button>
                    </form>
                  </li>
                );
              })}
            </ul>
            {sessions.length > 1 && (
              <form action={revokeOtherSessionsAction}>
                <Button type="submit" variant="destructive" size="sm">
                  Chiudi tutte le altre sessioni
                </Button>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
