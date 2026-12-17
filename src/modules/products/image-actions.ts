"use server";

import { revalidatePath } from "next/cache";
import type { SimpleActionResult } from "@/components/common/confirm-action";
import { DomainError } from "@/lib/action-result";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { uuid } from "@/lib/validation/common";
import { addProductImage, deleteProductImage, makeCoverImage } from "./images";

function failure(err: unknown): SimpleActionResult {
  if (err instanceof DomainError) return { ok: false, error: err.message };
  throw err;
}

function dimension(v: FormDataEntryValue | null): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 && n < 20000 ? n : null;
}

/** Riceve una foto già ridimensionata dal browser. */
export async function uploadProductImageAction(formData: FormData): Promise<SimpleActionResult> {
  const user = await requireUser();
  const id = uuid.safeParse(formData.get("productId"));
  const file = formData.get("photo");
  if (!id.success) return { ok: false, error: "Articolo non valido." };
  if (!(file instanceof File)) return { ok: false, error: "Nessuna foto ricevuta." };
  try {
    await addProductImage(prisma, user.id, id.data, {
      bytes: Buffer.from(await file.arrayBuffer()),
      contentType: file.type,
      width: dimension(formData.get("width")),
      height: dimension(formData.get("height")),
    });
  } catch (err) {
    return failure(err);
  }
  revalidatePath(`/articoli/${id.data}`);
  return { ok: true, message: "Foto aggiunta" };
}

export async function deleteProductImageAction(imageId: string): Promise<SimpleActionResult> {
  const user = await requireUser();
  const id = uuid.safeParse(imageId);
  if (!id.success) return { ok: false, error: "Foto non valida." };
  try {
    const productId = await deleteProductImage(prisma, user.id, id.data);
    revalidatePath(`/articoli/${productId}`);
  } catch (err) {
    return failure(err);
  }
  return { ok: true, message: "Foto eliminata" };
}

export async function makeCoverImageAction(imageId: string): Promise<SimpleActionResult> {
  const user = await requireUser();
  const id = uuid.safeParse(imageId);
  if (!id.success) return { ok: false, error: "Foto non valida." };
  try {
    const productId = await makeCoverImage(prisma, user.id, id.data);
    revalidatePath(`/articoli/${productId}`);
  } catch (err) {
    return failure(err);
  }
  return { ok: true, message: "Copertina aggiornata" };
}
