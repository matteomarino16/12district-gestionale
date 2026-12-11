import { requireApiSession } from "@/lib/auth/dal";
import { csvResponse, toCsv } from "@/lib/csv/csv";
import { prisma } from "@/lib/db/client";
import { param, pickEnum, type SearchParams } from "@/lib/list-params";
import { appToday } from "@/lib/today";
import { inventory } from "@/modules/reports/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await requireApiSession();
  if (session instanceof Response) return session;
  const sp: SearchParams = Object.fromEntries(new URL(request.url).searchParams.entries());
  const { rows } = await inventory(prisma, {
    q: param(sp, "q")?.trim().slice(0, 100),
    sector: param(sp, "settore"),
    season: param(sp, "stagione"),
    size: param(sp, "taglia"),
    color: param(sp, "colore"),
    online: pickEnum(param(sp, "online"), ["si", "no"] as const),
    stock: pickEnum(param(sp, "giacenza"), ["disponibili", "esauriti", "negativi"] as const),
  });
  const out: unknown[][] = [
    ["Codice interno", "Codice articolo", "Descrizione", "Settore", "Stagione", "Online", "Colore", "Taglia", "Barcode", "Quantità", "Costo", "Prezzo"],
    ...rows.map((r) => [r.internalCode, r.articleCode, r.description, r.sector, r.season, r.online ? "sì" : "no", r.color, r.size, r.barcode, r.stock, r.costPrice.replace(".", ","), r.salePrice.replace(".", ",")]),
  ];
  return csvResponse(toCsv(out, ";"), `inventario-${appToday()}.csv`);
}
