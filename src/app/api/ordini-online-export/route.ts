import { requireApiSession } from "@/lib/auth/dal";
import { csvResponse, toCsv } from "@/lib/csv/csv";
import { prisma } from "@/lib/db/client";
import { formatDateTime } from "@/lib/format";
import { param, type SearchParams } from "@/lib/list-params";
import { parsePeriod } from "@/lib/period-params";
import { appToday } from "@/lib/today";
import { FINANCIAL_LABELS, FULFILLMENT_LABELS, listShopifyOrders } from "@/modules/shopify/history";

export const dynamic = "force-dynamic";

const num = (s: string) => s.replace(".", ",");

/** Ordini online in CSV (una riga per articolo), con gli stessi filtri della pagina. */
export async function GET(request: Request) {
  const session = await requireApiSession();
  if (session instanceof Response) return session;
  const sp: SearchParams = Object.fromEntries(new URL(request.url).searchParams.entries());
  const { rows } = await listShopifyOrders(prisma, { period: parsePeriod(sp, appToday(), "month"), q: param(sp, "q")?.trim().slice(0, 100) }, 20_000);
  const out: unknown[][] = [
    ["Data", "Ordine", "Cliente", "Email", "Pagamento", "Evasione", "Annullato", "Totale ordine", "Articolo", "Variante", "Barcode/SKU", "Codice interno", "Quantità", "Rientrati", "Prezzo unitario", "Scaricati dal magazzino"],
  ];
  for (const o of rows) {
    const head = [
      formatDateTime(o.orderedAt),
      o.name,
      o.customerName,
      o.email,
      o.financialStatus ? (FINANCIAL_LABELS[o.financialStatus] ?? o.financialStatus) : "",
      o.fulfillmentStatus ? (FULFILLMENT_LABELS[o.fulfillmentStatus] ?? o.fulfillmentStatus) : "",
      o.cancelledAt ? "Sì" : "",
      num(o.total.toFixed(2)),
    ];
    if (o.lines.length === 0) out.push(head);
    for (const l of o.lines) {
      out.push([...head, l.title, l.variantTitle, l.sku, l.variant?.product.internalCode ?? "", l.quantity, l.restocked, num(l.unitPrice.toFixed(2)), l.applied]);
    }
  }
  return csvResponse(toCsv(out, ";"), `ordini-online-${appToday()}.csv`);
}
