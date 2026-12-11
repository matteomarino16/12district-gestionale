import type { Db } from "@/lib/db/client";
import { productInputSchema, type VariantDraft } from "@/modules/products/schema";
import { createProduct } from "@/modules/products/service";

export async function makeProduct(
  db: Db,
  userId: string,
  over: Record<string, unknown> = {},
  variants: VariantDraft[] = [
    { color: "Nero", size: "M", quantity: 5, barcode: null },
    { color: "Nero", size: "L", quantity: 2, barcode: null },
  ],
) {
  const input = productInputSchema.parse({ description: "Felpa logo", salePrice: "50,00", costPrice: "20,00", ...over });
  return createProduct(db, userId, input, variants, null);
}
