"use server";

import { revalidatePath } from "next/cache";
import { DomainError, zodFieldErrors } from "@/lib/action-result";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { queueShopifyPush } from "@/modules/shopify/schedule";
import { importInputSchema, importProducts, matchProducts, matchQuerySchema, type ImportResult, type ProductMatch } from "./service";

export async function matchImportAction(items: unknown): Promise<ProductMatch[]> {
  await requireUser();
  const parsed = matchQuerySchema.safeParse(items);
  if (!parsed.success) return [];
  return matchProducts(prisma, parsed.data);
}

export type ConfirmImportResult =
  | ({ ok: true } & ImportResult)
  | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> };

export async function confirmImportAction(input: unknown): Promise<ConfirmImportResult> {
  const user = await requireUser();
  const parsed = importInputSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    // "products.3.salePrice" → "Riga 4: …" per far capire dove correggere.
    const where = issue.path[0] === "products" && typeof issue.path[1] === "number" ? `Riga ${issue.path[1] + 1}: ` : "";
    const state = zodFieldErrors(parsed.error);
    return { ok: false, error: `${where}${issue.message}`, fieldErrors: state?.fieldErrors };
  }
  let result: ImportResult;
  try {
    result = await importProducts(prisma, user.id, parsed.data);
  } catch (err) {
    if (err instanceof DomainError) return { ok: false, error: err.message, fieldErrors: err.fieldErrors };
    throw err;
  }
  // Le giacenze sono cambiate: si inviano le variazioni a Shopify.
  queueShopifyPush();
  revalidatePath("/", "layout");
  return { ok: true, ...result };
}
