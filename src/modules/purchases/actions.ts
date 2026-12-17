"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { SimpleActionResult } from "@/components/common/confirm-action";
import { DomainError, domainErrorState, zodFieldErrors, type FormState } from "@/lib/action-result";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { queueShopifyPush } from "@/modules/shopify/schedule";
import { formDataToObject, optionalMoney, uuid } from "@/lib/validation/common";
import { addDocumentLine, createDocument, deleteDocument, documentInputSchema, removeDocumentLine, updateDocument, updateDocumentLineQuantity } from "./service";

export async function createDocumentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = documentInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return zodFieldErrors(parsed.error);
  let id: string;
  try {
    id = (await createDocument(prisma, user.id, parsed.data)).id;
  } catch (err) {
    return domainErrorState(err);
  }
  revalidatePath("/carico");
  redirect(`/carico/${id}`);
}

export async function updateDocumentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const id = uuid.safeParse(formData.get("id"));
  if (!id.success) return { error: "Documento non valido." };
  const parsed = documentInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return zodFieldErrors(parsed.error);
  try {
    await updateDocument(prisma, user.id, id.data, parsed.data);
  } catch (err) {
    return domainErrorState(err);
  }
  revalidatePath("/carico");
  redirect(`/carico/${id.data}`);
}

async function run(fn: () => Promise<void>, message: string): Promise<SimpleActionResult> {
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

export async function addDocumentLineAction(documentId: string, variantId: string, quantity: number, unitCost: string): Promise<SimpleActionResult> {
  const user = await requireUser();
  const d = uuid.safeParse(documentId);
  const v = uuid.safeParse(variantId);
  const cost = optionalMoney({ label: "Costo" }).safeParse(unitCost);
  if (!d.success || !v.success) return { ok: false, error: "Dati non validi." };
  if (!cost.success) return { ok: false, error: "Costo non valido." };
  return run(() => addDocumentLine(prisma, user.id, d.data, v.data, Number(quantity), cost.data), `Caricati ${quantity} pz`);
}

export async function updateDocumentLineQuantityAction(lineId: string, quantity: number): Promise<SimpleActionResult> {
  const user = await requireUser();
  const id = uuid.safeParse(lineId);
  if (!id.success) return { ok: false, error: "Riga non valida." };
  return run(() => updateDocumentLineQuantity(prisma, user.id, id.data, Number(quantity)), "Quantità aggiornata");
}

export async function removeDocumentLineAction(lineId: string): Promise<SimpleActionResult> {
  const user = await requireUser();
  const id = uuid.safeParse(lineId);
  if (!id.success) return { ok: false, error: "Riga non valida." };
  return run(() => removeDocumentLine(prisma, user.id, id.data), "Riga rimossa, giacenza scalata");
}

export async function deleteDocumentAction(id: string): Promise<SimpleActionResult> {
  const user = await requireUser();
  const parsed = uuid.safeParse(id);
  if (!parsed.success) return { ok: false, error: "Documento non valido." };
  const res = await run(() => deleteDocument(prisma, user.id, parsed.data), "Documento eliminato");
  if (res.ok) redirect("/carico");
  return res;
}
