import { z } from "zod";
import { checkbox, optionalCivilDate, optionalEmail, optionalText, requiredText } from "@/lib/validation/common";

const phone = optionalText(40).refine((v) => v === null || /^\+?[0-9 ./-]{6,}$/.test(v), "Numero di telefono non valido");

export const customerInputSchema = z.object({
  firstName: requiredText("Nome", 80),
  lastName: requiredText("Cognome", 80),
  email: optionalEmail,
  phone,
  birthDate: optionalCivilDate("Data di nascita"),
  city: optionalText(80),
  notes: optionalText(2000),
  newsletter: checkbox,
});
export type CustomerInput = z.infer<typeof customerInputSchema>;

/** Testo del consenso mostrato quando si spunta la newsletter. */
export const NEWSLETTER_CONSENT_TEXT = "Il cliente accetta di ricevere via email novità e offerte del negozio. Può disiscriversi in ogni momento dal link in fondo a ogni mail.";
