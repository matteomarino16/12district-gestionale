"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { SimpleActionResult } from "@/components/common/confirm-action";
import { DomainError, domainErrorState, zodFieldErrors, type FormState } from "@/lib/action-result";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { queueShopifyPush } from "@/modules/shopify/schedule";
import { formDataToObject, optionalUuid, uuid } from "@/lib/validation/common";
import { gridEditSchema, productInputSchema, variantDraftsSchema, variantRenameSchema } from "./schema";
import { addVariants, createProduct, deleteVariant, renameVariant, saveVariantGrid, setProductFlag, setVariantStock, updateProduct, updateVariantBarcode } from "./service";

export async function createProductAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const obj = formDataToObject(formData);
  const parsed = productInputSchema.safeParse(obj);
  const variants = variantDraftsSchema.safeParse(obj.variants);
  const doc = optionalUuid.safeParse(obj.documentId);
  if (!parsed.success) return zodFieldErrors(parsed.error);
  if (!variants.success) return { error: "Controlla colori e taglie.", fieldErrors: { variants: [variants.error.issues[0]?.message ?? "Varianti non valide"] } };
  if (!doc.success) return { error: "Documento di carico non valido." };
  let id: string;
  try {
    id = (await createProduct(prisma, user.id, parsed.data, variants.data, doc.data)).id;
  } catch (err) {
    return domainErrorState(err);
  }
  revalidatePath("/", "layout");
  redirect(doc.data ? `/carico/${doc.data}?creato=${id}` : `/articoli/${id}?creato=1`);
}

export async function updateProductAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { error: "Articolo non valido." };
  const parsed = productInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return zodFieldErrors(parsed.error);
  try {
    await updateProduct(prisma, user.id, id.data, parsed.data);
  } catch (err) {
    return domainErrorState(err);
  }
  revalidatePath("/", "layout");
  redirect(`/articoli/${id.data}`);
}

export async function addVariantsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const obj = formDataToObject(formData);
  const id = uuid.safeParse(obj.productId);
  const variants = variantDraftsSchema.safeParse(obj.variants);
  const doc = optionalUuid.safeParse(obj.documentId);
  if (!id.success || !doc.success) return { error: "Dati non validi." };
  if (!variants.success) return { error: variants.error.issues[0]?.message ?? "Varianti non valide" };
  try {
    const n = await addVariants(prisma, user.id, id.data, variants.data, doc.data);
    queueShopifyPush();
    revalidatePath("/", "layout");
    return { success: n > 0 ? `${n} nuove varianti create` : "Quantità caricate" };
  } catch (err) {
    return domainErrorState(err);
  }
}

async function run(fn: () => Promise<unknown>, message: string): Promise<SimpleActionResult> {
  try {
    await fn();
  } catch (err) {
    if (err instanceof DomainError) return { ok: false, error: err.message };
    throw err;
  }
  // Le giacenze possono essere cambiate: si inviano le variazioni a Shopify.
  queueShopifyPush();
  revalidatePath("/", "layout");
  return { ok: true, message };
}

export async function updateBarcodeAction(variantId: string, barcode: string): Promise<SimpleActionResult> {
  const user = await requireUser();
  const id = uuid.safeParse(variantId);
  if (!id.success) return { ok: false, error: "Variante non valida." };
  return run(() => updateVariantBarcode(prisma, user.id, id.data, String(barcode)), "Barcode aggiornato");
}

export async function setStockAction(variantId: string, counted: number, note: string): Promise<SimpleActionResult> {
  const user = await requireUser();
  const id = uuid.safeParse(variantId);
  if (!id.success) return { ok: false, error: "Variante non valida." };
  return run(() => setVariantStock(prisma, user.id, id.data, Number(counted), note?.trim() || null), "Giacenza aggiornata");
}

export async function deleteVariantAction(variantId: string): Promise<SimpleActionResult> {
  const user = await requireUser();
  const id = uuid.safeParse(variantId);
  if (!id.success) return { ok: false, error: "Variante non valida." };
  return run(() => deleteVariant(prisma, user.id, id.data), "Variante eliminata");
}

export async function setProductFlagAction(ids: string[], flag: "online" | "shopifySync" | "archived", value: boolean): Promise<SimpleActionResult> {
  const user = await requireUser();
  if (!["online", "shopifySync", "archived"].includes(flag)) return { ok: false, error: "Operazione non valida." };
  const valid = (Array.isArray(ids) ? ids : []).filter((i) => uuid.safeParse(i).success).slice(0, 500);
  if (valid.length === 0) return { ok: false, error: "Nessun articolo selezionato." };
  const labels = { online: value ? "Segnati online" : "Tolti dal sito", shopifySync: value ? "Spuntati per Shopify" : "Tolti da Shopify", archived: value ? "Archiviati" : "Ripristinati" };
  return run(() => setProductFlag(prisma, user.id, valid, flag, Boolean(value)), `${labels[flag]}: ${valid.length}`);
}

export async function renameVariantAction(variantId: string, color: string, size: string): Promise<SimpleActionResult> {
  const user = await requireUser();
  const id = uuid.safeParse(variantId);
  const parsed = variantRenameSchema.safeParse({ color, size });
  if (!id.success) return { ok: false, error: "Variante non valida." };
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dati non validi." };
  return run(() => renameVariant(prisma, user.id, id.data, parsed.data.color, parsed.data.size), "Variante aggiornata");
}

export async function saveVariantGridAction(productId: string, edit: unknown): Promise<SimpleActionResult> {
  const user = await requireUser();
  const id = uuid.safeParse(productId);
  const parsed = gridEditSchema.safeParse(edit);
  if (!id.success) return { ok: false, error: "Articolo non valido." };
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Dati non validi." };
  try {
    const { changed, created } = await saveVariantGrid(prisma, user.id, id.data, parsed.data);
    queueShopifyPush();
    revalidatePath("/", "layout");
    if (changed + created === 0) return { ok: true, message: "Nessuna modifica" };
    return { ok: true, message: [changed > 0 && (changed === 1 ? "1 modifica salvata" : `${changed} modifiche salvate`), created > 0 && (created === 1 ? "1 variante nuova" : `${created} varianti nuove`)].filter(Boolean).join(", ") };
  } catch (err) {
    if (err instanceof DomainError) return { ok: false, error: err.message };
    throw err;
  }
}
