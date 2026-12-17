import { z } from "zod";
import { checkbox, money, optionalMoney, optionalText, optionalUuid, requiredText } from "@/lib/validation/common";

export const productInputSchema = z.object({
  internalCode: optionalText(40),
  articleCode: optionalText(80),
  description: requiredText("Descrizione", 200),
  brand: optionalText(80),
  sector: optionalText(60),
  season: optionalText(30),
  costPrice: optionalMoney({ label: "Costo" }),
  salePrice: money({ label: "Prezzo di vendita" }),
  online: checkbox,
  shopifySync: checkbox,
  shopifyTitle: optionalText(255),
  shopifyDescription: optionalText(5000),
  supplierId: optionalUuid,
  notes: optionalText(2000),
});
export type ProductInput = z.infer<typeof productInputSchema>;

export const variantDraftSchema = z.object({
  color: z.string().trim().min(1, "Colore obbligatorio").max(60),
  size: z.string().trim().min(1, "Taglia obbligatoria").max(20).transform((s) => s.toUpperCase()),
  quantity: z.coerce.number().int().min(0).max(100_000).default(0),
  barcode: z
    .string()
    .trim()
    .max(48)
    .optional()
    .nullable()
    .transform((v) => (v ? v.replace(/\s+/g, "") : null))
    .refine((v) => v === null || /^[\x20-\x7e]+$/.test(v), "Barcode non valido"),
});
export type VariantDraft = z.infer<typeof variantDraftSchema>;

/** Le varianti arrivano dal form come JSON (griglia colori × taglie). */
export const variantDraftsSchema = z
  .string()
  .optional()
  .transform((s, ctx) => {
    if (!s) return [];
    try {
      return JSON.parse(s) as unknown;
    } catch {
      ctx.addIssue({ code: "custom", message: "Varianti non valide" });
      return z.NEVER;
    }
  })
  .pipe(z.array(variantDraftSchema).max(500));

const colorName = z.string().trim().min(1, "Colore obbligatorio").max(60);
const sizeName = z
  .string()
  .trim()
  .min(1, "Taglia obbligatoria")
  .max(20)
  .transform((s) => s.toUpperCase());

/** Modifica della tabella incrociata: rinomina colori/taglie e imposta le quantità. */
export const gridEditSchema = z.object({
  colors: z.array(z.object({ from: z.string().nullable(), to: colorName })).max(100),
  sizes: z.array(z.object({ from: z.string().nullable(), to: sizeName })).max(100),
  cells: z
    .array(z.object({ color: colorName, size: sizeName, stock: z.number().int().min(0, "Quantità non valida").max(100_000) }))
    .max(5000),
});
export type GridEdit = z.infer<typeof gridEditSchema>;

export const variantRenameSchema = z.object({ color: colorName, size: sizeName });
