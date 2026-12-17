import { requireApiSession } from "@/lib/auth/dal";
import { csvResponse, toCsv } from "@/lib/csv/csv";
import { prisma } from "@/lib/db/client";
import { formatCivilDate } from "@/lib/format";
import { param, pickEnum, type SearchParams } from "@/lib/list-params";
import { listCustomers } from "@/modules/customers/service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const session = await requireApiSession();
  if (session instanceof Response) return session;
  const sp: SearchParams = Object.fromEntries(new URL(request.url).searchParams.entries());
  const rows = await listCustomers(prisma, { q: param(sp, "q")?.trim().slice(0, 100), newsletter: pickEnum(param(sp, "newsletter"), ["si", "no"] as const) }, 100_000);
  const out: unknown[][] = [
    ["N. cliente", "Nome", "Cognome", "Email", "Telefono", "Newsletter", "Acquisti", "Speso", "Ultimo acquisto", "Registrato il"],
    ...rows.map((c) => [
      c.number, c.firstName, c.lastName, c.email, c.phone, c.newsletter ? "Sì" : "No", c.purchases, c.spent.replace(".", ","),
      c.lastPurchase ? formatCivilDate(c.lastPurchase) : "", formatCivilDate(c.createdAt),
    ]),
  ];
  return csvResponse(toCsv(out, ";"), "clienti.csv");
}
