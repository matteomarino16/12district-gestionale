"use server";

import { revalidatePath } from "next/cache";
import type { SimpleActionResult } from "@/components/common/confirm-action";
import { DomainError, domainErrorState, zodFieldErrors, type FormState } from "@/lib/action-result";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { formDataToObject, uuid } from "@/lib/validation/common";
import { customerInputSchema } from "./schema";
import { createCustomer, deleteCustomer, searchCustomers, toOption, updateCustomer, type CustomerOption } from "./service";

export async function saveCustomerAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = customerInputSchema.safeParse(formDataToObject(formData));
  if (!parsed.success) return zodFieldErrors(parsed.error);
  const rawId = formData.get("id");
  try {
    if (rawId) {
      const id = uuid.safeParse(rawId);
      if (!id.success) return { error: "Cliente non valido." };
      await updateCustomer(prisma, user.id, id.data, parsed.data);
    } else {
      await createCustomer(prisma, user.id, parsed.data);
    }
  } catch (err) {
    return domainErrorState(err);
  }
  revalidatePath("/clienti", "layout");
  revalidatePath("/newsletter", "layout");
  return { success: rawId ? "Cliente aggiornato" : "Cliente registrato" };
}

export type QuickCustomerResult = { ok: true; customer: CustomerOption } | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> };

/** Registrazione al volo dalla cassa. */
export async function quickCreateCustomerAction(payload: Record<string, string>): Promise<QuickCustomerResult> {
  const user = await requireUser();
  const parsed = customerInputSchema.safeParse(payload);
  if (!parsed.success) {
    const s = zodFieldErrors(parsed.error)!;
    return { ok: false, error: s.error!, fieldErrors: s.fieldErrors };
  }
  try {
    const c = await createCustomer(prisma, user.id, parsed.data);
    revalidatePath("/clienti", "layout");
    return { ok: true, customer: toOption(c) };
  } catch (err) {
    if (err instanceof DomainError) return { ok: false, error: err.message, fieldErrors: err.fieldErrors };
    throw err;
  }
}

export async function searchCustomersAction(q: string): Promise<CustomerOption[]> {
  await requireUser();
  return searchCustomers(prisma, String(q ?? "").slice(0, 80));
}

export async function deleteCustomerAction(id: string): Promise<SimpleActionResult> {
  const user = await requireUser();
  const parsed = uuid.safeParse(id);
  if (!parsed.success) return { ok: false, error: "Cliente non valido." };
  try {
    await deleteCustomer(prisma, user.id, parsed.data);
  } catch (err) {
    if (err instanceof DomainError) return { ok: false, error: err.message };
    throw err;
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Scheda cliente cancellata" };
}
