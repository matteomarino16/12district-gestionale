"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { SimpleActionResult } from "@/components/common/confirm-action";
import { DomainError } from "@/lib/action-result";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { uuid } from "@/lib/validation/common";
import { campaignInputSchema, createCampaign, deleteCampaign, duplicateCampaign, processCampaign, sendTest, startCampaign, updateCampaign } from "./service";

async function run(fn: () => Promise<string | void>): Promise<SimpleActionResult> {
  try {
    const message = await fn();
    return { ok: true, message: message || undefined };
  } catch (err) {
    if (err instanceof DomainError) return { ok: false, error: err.message };
    throw err;
  }
}

function id(raw: unknown) {
  const p = uuid.safeParse(raw);
  if (!p.success) throw new DomainError("Mail non valida.");
  return p.data;
}

export async function createCampaignAction(templateId: string) {
  const user = await requireUser();
  const c = await createCampaign(prisma, user.id, String(templateId ?? ""));
  redirect(`/newsletter/${c.id}`);
}

export async function duplicateCampaignAction(campaignId: string) {
  const user = await requireUser();
  const c = await duplicateCampaign(prisma, user.id, id(campaignId));
  redirect(`/newsletter/${c.id}`);
}

export type SaveCampaignResult = { ok: true } | { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> };

export async function saveCampaignAction(campaignId: string, payload: unknown): Promise<SaveCampaignResult> {
  await requireUser();
  const parsed = campaignInputSchema.safeParse(payload);
  if (!parsed.success) return { ok: false, error: "Controlla i campi evidenziati.", fieldErrors: z.flattenError(parsed.error).fieldErrors };
  try {
    await updateCampaign(prisma, id(campaignId), parsed.data);
  } catch (err) {
    if (err instanceof DomainError) return { ok: false, error: err.message };
    throw err;
  }
  revalidatePath("/newsletter");
  return { ok: true };
}

export async function deleteCampaignAction(campaignId: string): Promise<SimpleActionResult> {
  const user = await requireUser();
  const res = await run(async () => {
    await deleteCampaign(prisma, user.id, id(campaignId));
  });
  if (res.ok) redirect("/newsletter");
  return res;
}

export async function sendTestAction(campaignId: string, to: string): Promise<SimpleActionResult> {
  await requireUser();
  const email = z.email().safeParse(String(to ?? "").trim().toLowerCase());
  if (!email.success) return { ok: false, error: "Indirizzo email non valido." };
  return run(async () => {
    await sendTest(prisma, id(campaignId), email.data);
    return `Mail di prova inviata a ${email.data}`;
  });
}

export type ProgressResult = { ok: true; sent: number; failed: number; pending: number; error: string | null } | { ok: false; error: string };

export async function startCampaignAction(campaignId: string): Promise<SimpleActionResult> {
  const user = await requireUser();
  return run(async () => {
    await startCampaign(prisma, user.id, id(campaignId));
  });
}

export async function processCampaignAction(campaignId: string): Promise<ProgressResult> {
  await requireUser();
  try {
    const p = await processCampaign(prisma, id(campaignId));
    revalidatePath("/newsletter");
    return { ok: true, ...p };
  } catch (err) {
    if (err instanceof DomainError) return { ok: false, error: err.message };
    throw err;
  }
}
