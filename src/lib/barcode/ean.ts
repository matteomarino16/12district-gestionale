/** Cifra di controllo EAN-13 per le prime 12 cifre. */
export function ean13CheckDigit(first12: string): number {
  if (!/^\d{12}$/.test(first12)) throw new Error("Servono 12 cifre");
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 === 0 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

export function isValidEan13(code: string): boolean {
  return /^\d{13}$/.test(code) && ean13CheckDigit(code.slice(0, 12)) === Number(code[12]);
}

/**
 * Barcode interno del negozio: EAN-13 con prefisso "20" (riservato all'uso interno,
 * non collide con i codici dei brand) + progressivo a 10 cifre + cifra di controllo.
 */
export function internalEan13(sequence: number): string {
  if (!Number.isInteger(sequence) || sequence < 1 || sequence > 9_999_999_999) throw new Error("Progressivo non valido");
  const body = `20${String(sequence).padStart(10, "0")}`;
  return body + ean13CheckDigit(body);
}

/** Normalizza un codice letto da pistola/fotocamera o digitato (spazi rimossi). */
export function normalizeCode(raw: string): string {
  return raw.trim().replace(/\s+/g, "");
}
