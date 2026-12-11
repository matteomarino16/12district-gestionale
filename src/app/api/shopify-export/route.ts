import { prisma } from "@/lib/db/client";
import { requireApiSession } from "@/lib/auth/dal";
import { csvResponse, toCsv } from "@/lib/csv/csv";
import { param, pickEnum, type SearchParams } from "@/lib/list-params";
import { uuid } from "@/lib/validation/common";
import { productWhere, type ProductFilters } from "@/modules/products/service";
import { compareSizes } from "@/modules/products/sizes";

export const dynamic = "force-dynamic";

function slug(s: string) {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * CSV nel formato di importazione prodotti di Shopify (Prodotti → Importa).
 * Esporta gli articoli selezionati (?ids=) oppure quelli filtrati; se nessun filtro, quelli spuntati per Shopify.
 */
export async function GET(request: Request) {
  const session = await requireApiSession();
  if (session instanceof Response) return session;
  const url = new URL(request.url);
  const sp: SearchParams = Object.fromEntries(url.searchParams.entries());
  const ids = (param(sp, "ids") ?? "").split(",").filter((i) => uuid.safeParse(i).success);
  const yn = ["si", "no"] as const;
  const filters: ProductFilters = {
    sector: param(sp, "settore"),
    season: param(sp, "stagione"),
    size: param(sp, "taglia"),
    color: param(sp, "colore"),
    sold: pickEnum(param(sp, "venduto"), yn),
    online: pickEnum(param(sp, "online"), yn),
    shopify: pickEnum(param(sp, "shopify"), yn) ?? "si",
    supplierId: param(sp, "fornitore"),
  };
  const where = ids.length > 0 ? { id: { in: ids } } : productWhere(param(sp, "q"), filters);
  const products = await prisma.product.findMany({ where, include: { variants: true }, orderBy: { internalCode: "asc" }, take: 5000 });

  const header = [
    "Handle", "Title", "Body (HTML)", "Vendor", "Product Category", "Type", "Tags", "Published",
    "Option1 Name", "Option1 Value", "Option2 Name", "Option2 Value",
    "Variant SKU", "Variant Inventory Tracker", "Variant Inventory Qty", "Variant Inventory Policy", "Variant Fulfillment Service",
    "Variant Price", "Variant Requires Shipping", "Variant Taxable", "Variant Barcode", "Cost per item", "Status",
  ];
  const rows: unknown[][] = [header];
  for (const p of products) {
    const handle = `${slug(p.description)}-${slug(p.internalCode)}`;
    const variants = [...p.variants].sort((a, b) => a.color.localeCompare(b.color) || compareSizes(a.size, b.size));
    variants.forEach((v, i) => {
      const first = i === 0;
      rows.push([
        handle,
        first ? p.description : "",
        first ? (p.notes ?? "") : "",
        first ? (p.brand ?? "12 District") : "",
        "",
        first ? (p.sector ?? "") : "",
        first ? [p.sector, p.season, p.brand].filter(Boolean).join(", ") : "",
        first ? (p.online ? "TRUE" : "FALSE") : "",
        first ? "Taglia" : "", v.size, first ? "Colore" : "", v.color,
        `${p.internalCode}-${v.color}-${v.size}`.replace(/\s+/g, ""),
        "shopify", Math.max(v.stock, 0), "deny", "manual",
        p.salePrice.toFixed(2), "TRUE", "TRUE", v.barcode, p.costPrice.toFixed(2),
        first ? (p.online ? "active" : "draft") : "",
      ]);
    });
  }
  return csvResponse(toCsv(rows), `shopify-prodotti-${new Date().toISOString().slice(0, 10)}.csv`);
}
