"use server";

import { revalidatePath } from "next/cache";
import { domainErrorState, zodFieldErrors, type FormState } from "@/lib/action-result";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { formDataToObject, uuid } from "@/lib/validation/common";
import { createSupplier, supplierInputSchema, updateSupplier } from "./service";

export async function saveSupplierAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = supplierInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return zodFieldErrors(parsed.error);
  const rawId = formData.get("id");
  try {
    if (rawId) {
      const id = uuid.safeParse(rawId);
      if (!id.success) return { error: "Fornitore non valido." };
      await updateSupplier(prisma, user.id, id.data, parsed.data);
    } else {
      await createSupplier(prisma, user.id, parsed.data);
    }
  } catch (err) {
    return domainErrorState(err);
  }
  revalidatePath("/fornitori");
  revalidatePath("/carico");
  return { success: rawId ? "Fornitore aggiornato" : "Fornitore creato" };
}
