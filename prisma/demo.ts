import type { Db } from "@/lib/db/client";
import { addDays, todayIn } from "@/lib/timezone/civil-date";
import { productInputSchema } from "@/modules/products/schema";
import { createProduct } from "@/modules/products/service";
import { createDocument } from "@/modules/purchases/service";
import { createSale } from "@/modules/sales/service";

/** Articoli, carico e qualche vendita di prova (solo se il database non ha articoli). */
export async function seedDemo(db: Db): Promise<string> {
  if ((await db.product.count()) > 0) return "Ci sono già articoli: dati di prova non inseriti.";
  const user = await db.user.findFirst();
  if (!user) return "Crea prima l'amministratore (npm run admin:create).";
  const today = todayIn("Europe/Rome");
  const doc = await createDocument(db, user.id, {
    type: "DDT", number: "DEMO-1", date: addDays(today, -20), name: "Carico iniziale (prova)",
    supplierId: null, newSupplierName: "Fornitore di prova", newSupplierType: "Grossista", notes: null,
  });
  const items = [
    { description: "Felpa cappuccio logo", sector: "Ragazzo", season: "AI26", brand: "12 District", articleCode: "FW-1001", costPrice: "22", salePrice: "59,90", colors: ["Nero", "Grigio melange"], sizes: ["S", "M", "L", "XL"] },
    { description: "Jeans slim stretch", sector: "Pantalone", season: "AI26", brand: "Denim Lab", articleCode: "DL-501", costPrice: "28", salePrice: "79,00", colors: ["Blu scuro"], sizes: ["29", "30", "31", "32", "33", "34"] },
    { description: "T-shirt basic", sector: "Junior", season: "PE26", brand: "12 District", articleCode: "TS-01", costPrice: "6", salePrice: "19,90", colors: ["Bianco", "Nero", "Rosso"], sizes: ["8A", "10A", "12A", "14A"] },
  ];
  const ids: string[] = [];
  for (const it of items) {
    const input = productInputSchema.parse({ ...it, supplierId: doc.supplierId, shopifySync: it.sector !== "Junior" ? "on" : "", online: it.sector === "Ragazzo" ? "on" : "" });
    const variants = it.colors.flatMap((color) => it.sizes.map((size) => ({ color, size, quantity: 3, barcode: null })));
    ids.push((await createProduct(db, user.id, input, variants, doc.id)).id);
  }
  const variants = await db.productVariant.findMany({ where: { productId: { in: ids } }, orderBy: { barcode: "asc" } });
  const sale1 = await createSale(db, user.id, { out: [{ variantId: variants[0].id, quantity: 1 }, { variantId: variants[9].id, quantity: 1 }], in: [], paymentMethod: "CARD" }, addDays(today, -10));
  await createSale(db, user.id, { out: [{ variantId: variants[20].id, quantity: 2 }], in: [], discount: { type: "percent", value: "10" }, paymentMethod: "CASH" }, addDays(today, -3));
  await createSale(db, user.id, { out: [{ variantId: variants[3].id, quantity: 1 }], in: [], paymentMethod: "CASH", customerName: "Cliente di prova" }, today);
  void sale1;
  return `Inseriti ${ids.length} articoli, 1 documento di carico e 3 vendite di prova.`;
}
