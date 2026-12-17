import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangleIcon, ExternalLinkIcon, HistoryIcon, ReceiptIcon, StoreIcon } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { CountStat } from "@/components/common/stat-card";
import { StatusBadge, type Tone } from "@/components/common/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { ShopifyRetryButton, ShopifySyncButton, ShopifyUpdateAllButton } from "@/components/shopify/shopify-buttons";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { getEnv } from "@/lib/env";
import { formatDateTime, formatMoney } from "@/lib/format";
import { shopifyHistory, shopifyOverview, shopifyProducts } from "@/modules/shopify/history";
import { shopifyConfigured } from "@/modules/shopify/service";

export const metadata: Metadata = { title: "Shopify" };
// "Aggiorna tutto" può durare a lungo con tanti articoli.
export const maxDuration = 300;

const STATUS_TONE: Record<string, Tone> = { ok: "success", pending: "warning", error: "danger", info: "info" };
const KIND_LABEL: Record<string, string> = { stock: "Magazzino", order: "Ordine", product: "Articolo", update: "Aggiorna tutto" };

function when(iso: string | null): string {
  return iso ? formatDateTime(new Date(iso)) : "mai";
}

export default async function ShopifyPage() {
  await requireUser();
  if (!shopifyConfigured()) {
    return (
      <>
        <PageHeader title="Shopify" />
        <EmptyState icon={StoreIcon} title="Shopify non è collegato" description="Mancano le credenziali dell'app: vedi Impostazioni → Shopify." />
      </>
    );
  }
  const [o, products, history] = await Promise.all([shopifyOverview(prisma), shopifyProducts(prisma), shopifyHistory(prisma)]);
  const shopSlug = (getEnv().SHOPIFY_STORE_DOMAIN ?? "").replace(/^https?:\/\//, "").replace(/\.myshopify\.com.*$/, "");

  return (
    <>
      <PageHeader
        title="Shopify"
        description={`Sito e magazzino sempre allineati · ultimo "Aggiorna tutto": ${when(o.lastFullUpdate)}`}
        actions={
          <>
            <Link href="/ordini-online" className={buttonVariants({ variant: "outline" })}>
              <ReceiptIcon /> Ordini online
            </Link>
            <ShopifyUpdateAllButton />
          </>
        }
      />

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Come funziona</CardTitle>
          <CardDescription>
            Ogni vendita, reso, cambio, carico o rettifica fatta nel gestionale cambia subito le quantità sul sito. Ogni ordine fatto sul sito scarica i pezzi dal magazzino del
            gestionale (e li rimette se l&apos;ordine viene annullato o reso). <strong>Aggiorna tutto</strong> legge gli ordini online, ricarica sul sito testi, prezzi, taglie e foto
            degli articoli spuntati e porta le quantità del sito uguali a quelle del gestionale.
          </CardDescription>
        </CardHeader>
      </Card>

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <CountStat label="Articoli sul sito" value={o.onSite} hint={o.notUploaded ? `${o.notUploaded} spuntati non ancora caricati` : `${o.ticked} spuntati per Shopify`} />
        <CountStat label="Variazioni da inviare" value={o.pending} hint={o.pending ? "Partono da sole tra pochi secondi" : "Tutto inviato"} />
        <CountStat label="Ordini online" value={o.orders} hint={`Ultima lettura: ${when(o.ordersLastSync)}`} />
        <Card size="sm">
          <CardHeader>
            <CardDescription>Avvisi ordini dal sito</CardDescription>
            <CardTitle className="text-xl">{o.webhookActive ? "Attivi" : "Non attivi"}</CardTitle>
            <p className="text-xs text-muted-foreground">{o.webhookActive ? "Gli ordini arrivano da soli" : "Premi «Aggiorna tutto» per attivarli"}</p>
          </CardHeader>
        </Card>
      </div>

      {(o.failed > 0 || o.withError > 0) && (
        <Card className="mb-6 border-red-500/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangleIcon className="size-4 text-red-600" /> Da sistemare
            </CardTitle>
            <CardDescription>
              {o.failed > 0 && `${o.failed} variazioni di magazzino non sono arrivate a Shopify. `}
              {o.withError > 0 && `${o.withError} articoli hanno dato errore nel caricamento (vedi sotto). `}
              Se il problema è risolto, riprova o premi «Aggiorna tutto».
            </CardDescription>
          </CardHeader>
          {o.failed > 0 && (
            <CardContent>
              <ShopifyRetryButton />
            </CardContent>
          )}
        </Card>
      )}

      <h2 className="mb-3 text-lg font-semibold">Articoli sul sito</h2>
      {products.length === 0 ? (
        <div className="mb-8">
          <EmptyState icon={StoreIcon} title="Nessun articolo per il sito" description="Negli Articoli spunta «Shopify» su quelli da mettere online, poi premi «Aggiorna tutto»." />
        </div>
      ) : (
        <div className="glass mb-8 overflow-x-auto rounded-3xl">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Codice</TableHead>
                <TableHead>Articolo</TableHead>
                <TableHead>Stato</TableHead>
                <TableHead className="text-right">Prezzo</TableHead>
                <TableHead className="text-right">Pezzi</TableHead>
                <TableHead className="hidden md:table-cell">Ultimo caricamento</TableHead>
                <TableHead className="text-right">Azioni</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {products.map((p) => {
                const stock = p.variants.reduce((s, v) => s + v.stock, 0);
                const unlinked = p.shopifyProductId ? p.variants.filter((v) => !v.shopifyInventoryItemId).length : 0;
                return (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-xs">
                      <Link href={`/articoli/${p.id}`} className="hover:underline">
                        {p.internalCode}
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-64">
                      <div className="truncate">{p.shopifyTitle?.trim() || p.description}</div>
                      {p.shopifyError && <div className="truncate text-xs text-red-600">{p.shopifyError}</div>}
                      {!p.shopifyError && unlinked > 0 && <div className="text-xs text-amber-700 dark:text-amber-400">{unlinked} taglie non ancora sul sito: premi «Aggiorna tutto»</div>}
                      {p.images.length === 0 && <div className="text-xs text-muted-foreground">Senza foto</div>}
                    </TableCell>
                    <TableCell>
                      {!p.shopifyProductId ? (
                        <StatusBadge tone="warning">Da caricare</StatusBadge>
                      ) : p.online ? (
                        <StatusBadge tone="success">Sul sito</StatusBadge>
                      ) : (
                        <StatusBadge tone="muted">Bozza (non visibile)</StatusBadge>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(p.salePrice)}</TableCell>
                    <TableCell className="text-right tabular-nums">{stock}</TableCell>
                    <TableCell className="hidden whitespace-nowrap md:table-cell">{p.shopifySyncedAt ? formatDateTime(p.shopifySyncedAt) : "—"}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <ShopifySyncButton ids={[p.id]} label={p.shopifyProductId ? "Ricarica" : "Carica"} size="sm" variant="ghost" />
                        {p.shopifyProductId && shopSlug && (
                          <a
                            href={`https://admin.shopify.com/store/${shopSlug}/products/${p.shopifyProductId.split("/").pop()}`}
                            target="_blank"
                            rel="noreferrer"
                            className={buttonVariants({ variant: "ghost", size: "sm" })}
                            aria-label="Apri su Shopify"
                            title="Apri su Shopify"
                          >
                            <ExternalLinkIcon />
                          </a>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <h2 className="mb-3 text-lg font-semibold">Storico</h2>
      {history.length === 0 ? (
        <EmptyState icon={HistoryIcon} title="Ancora niente" description="Qui compariranno le variazioni inviate al sito, gli ordini online e i caricamenti." />
      ) : (
        <div className="glass overflow-x-auto rounded-3xl">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Quando</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Cosa</TableHead>
                <TableHead className="text-right">Pz</TableHead>
                <TableHead>Esito</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {history.map((e) => (
                <TableRow key={e.key}>
                  <TableCell className="whitespace-nowrap">{formatDateTime(e.at)}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{KIND_LABEL[e.kind]}</TableCell>
                  <TableCell className="max-w-96">
                    <div className="font-medium">{e.href ? <Link href={e.href} className="hover:underline">{e.title}</Link> : e.title}</div>
                    {e.detail && <div className="truncate text-xs text-muted-foreground">{e.detail}</div>}
                  </TableCell>
                  <TableCell className={`text-right tabular-nums ${e.quantity === undefined ? "" : e.quantity < 0 ? "text-red-600" : "text-emerald-700 dark:text-emerald-400"}`}>
                    {e.quantity === undefined ? "" : `${e.quantity > 0 ? "+" : ""}${e.quantity}`}
                  </TableCell>
                  <TableCell className="max-w-64">
                    <StatusBadge tone={STATUS_TONE[e.status]} className="max-w-full truncate">
                      {e.statusText}
                    </StatusBadge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
