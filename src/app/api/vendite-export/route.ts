import { requireApiSession } from "@/lib/auth/dal";
import { csvResponse, toCsv } from "@/lib/csv/csv";
import { prisma } from "@/lib/db/client";
import { formatCivilDate } from "@/lib/format";
import { param, pickEnum, type SearchParams } from "@/lib/list-params";
import { parsePeriod } from "@/lib/period-params";
import { appToday } from "@/lib/today";
import { salesLines } from "@/modules/reports/service";
import { KIND_LABELS } from "@/modules/sales/service";

export const dynamic = "force-dynamic";

const num = (s: string) => s.replace(".", ",");

export async function GET(request: Request) {
  const session = await requireApiSession();
  if (session instanceof Response) return session;
  const sp: SearchParams = Object.fromEntries(new URL(request.url).searchParams.entries());
  const { rows } = await salesLines(
    prisma,
    {
      period: parsePeriod(sp, appToday(), "month"),
      q: param(sp, "q")?.trim().slice(0, 100),
      kind: pickEnum(param(sp, "tipo"), ["SALE", "EXCHANGE", "RETURN"] as const),
      sector: param(sp, "settore"),
      season: param(sp, "stagione"),
      size: param(sp, "taglia"),
      color: param(sp, "colore"),
    },
    50_000,
  );
  const out: unknown[][] = [
    ["Data", "Operazione", "Tipo", "Movimento", "Codice interno", "Codice articolo", "Descrizione", "Settore", "Stagione", "Taglia", "Colore", "Quantità", "Prezzo", "Sconto", "Venduto", "Costo unitario", "Guadagno", "Cliente"],
    ...rows.map((r) => [
      formatCivilDate(r.saleDate), r.number, KIND_LABELS[r.kind], r.direction === "OUT" ? "Uscita" : "Rientro",
      r.internalCode, r.articleCode, r.description, r.sector, r.season, r.size, r.color,
      r.direction === "OUT" ? r.quantity : -r.quantity, num(r.unitPrice), num(r.discount),
      num(r.direction === "OUT" ? r.lineTotal : `-${r.lineTotal}`), num(r.unitCost), num(r.profit), r.customerName,
    ]),
  ];
  return csvResponse(toCsv(out, ";"), `vendite-${appToday()}.csv`);
}
