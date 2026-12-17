"use server";

import { revalidatePath } from "next/cache";
import type { SimpleActionResult } from "@/components/common/confirm-action";
import { DomainError } from "@/lib/action-result";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { appToday } from "@/lib/today";
import { uuid } from "@/lib/validation/common";
import { resolveCode, variantPurchaseHistory, type ScannedVariant } from "@/modules/products/service";
import { queueShopifyPush } from "@/modules/shopify/schedule";
import { createSale, saleRequestSchema, voidSale } from "./service";

export type ScanItem = {
  variantId: string;
  productId: string;
  barcode: string;
  internalCode: string;
  articleCode: string | null;
  description: string;
  color: string;
  size: string;
  stock: number;
  salePrice: string;
};

function toItem(v: ScannedVariant): ScanItem {
  return {
    variantId: v.id,
    productId: v.product.id,
    barcode: v.barcode,
    internalCode: v.product.internalCode,
    articleCode: v.product.articleCode,
    description: v.product.description,
    color: v.color,
    size: v.size,
    stock: v.stock,
    salePrice: v.product.salePrice.toFixed(2),
  };
}

export type ScanResult =
  | { type: "variant"; item: ScanItem }
  | { type: "product"; items: ScanItem[] }
  | { type: "none"; code: string };

/** Lettura di un codice in cassa (pistola, fotocamera o digitato). */
export async function lookupCodeAction(code: string): Promise<ScanResult> {
  await requireUser();
  const res = await resolveCode(prisma, String(code).slice(0, 64));
  if (res.type === "variant") return { type: "variant", item: toItem(res.variant) };
  if (res.type === "product") return { type: "product", items: res.variants.map(toItem) };
  return { type: "none", code: String(code).slice(0, 64) };
}

export type PurchaseHistoryItem = Awaited<ReturnType<typeof variantPurchaseHistory>>[number];

export async function purchaseHistoryAction(variantId: string): Promise<PurchaseHistoryItem[]> {
  await requireUser();
  const id = uuid.safeParse(variantId);
  if (!id.success) return [];
  return variantPurchaseHistory(prisma, id.data);
}

export type CreateSaleResult =
  | { ok: true; id: string; number: number; kind: string; total: string; warnings: string[] }
  | { ok: false; error: string };

export async function createSaleAction(payload: unknown): Promise<CreateSaleResult> {
  const user = await requireUser();
  const parsed = saleRequestSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, error: "Dati del carrello non validi: ricarica la pagina e riprova." };
  try {
    const sale = await createSale(prisma, user.id, parsed.data, appToday());
    queueShopifyPush();
    revalidatePath("/", "layout");
    return { ok: true, id: sale.id, number: sale.number, kind: sale.totals.kind, total: sale.totals.total, warnings: sale.warnings };
  } catch (err) {
    if (err instanceof DomainError) return { ok: false, error: err.message };
    throw err;
  }
}

export async function voidSaleAction(id: string, reason: string): Promise<SimpleActionResult> {
  const user = await requireUser();
  const parsed = uuid.safeParse(id);
  if (!parsed.success) return { ok: false, error: "Operazione non valida." };
  try {
    await voidSale(prisma, user.id, parsed.data, String(reason ?? ""));
    queueShopifyPush();
  } catch (err) {
    if (err instanceof DomainError) return { ok: false, error: err.message };
    throw err;
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Operazione annullata, giacenze ripristinate" };
}
