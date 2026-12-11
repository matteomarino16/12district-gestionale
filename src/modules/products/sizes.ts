const LETTER_ORDER = ["XXXS", "XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL", "3XL", "4XL", "5XL"];

function sizeKey(size: string): [number, number, string] {
  const s = size.trim().toUpperCase();
  const letter = LETTER_ORDER.indexOf(s);
  if (letter >= 0) return [1, letter, s];
  if (s === "TU" || s === "UNICA") return [3, 0, s];
  const num = s.match(/^(\d+(?:[.,]\d+)?)/);
  if (num) return [0, Number(num[1].replace(",", ".")), s];
  return [2, 0, s];
}

/** Ordina le taglie: numeriche (anni/jeans/scarpe), poi XS…XXL, poi le altre, poi taglia unica. */
export function compareSizes(a: string, b: string): number {
  const ka = sizeKey(a);
  const kb = sizeKey(b);
  return ka[0] - kb[0] || ka[1] - kb[1] || ka[2].localeCompare(kb[2]);
}

export function sortSizes(sizes: Iterable<string>): string[] {
  return [...new Set(sizes)].sort(compareSizes);
}

/** "S, M ,L" → ["S","M","L"] (vuoti e duplicati rimossi, maiuscolo per le taglie). */
export function splitList(input: string, upper = false): string[] {
  const parts = input
    .split(/[,;\n]/)
    .map((p) => p.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .map((p) => (upper ? p.toUpperCase() : p));
  return [...new Set(parts)];
}

/** Taglie tipiche suggerite nel modulo articolo. */
export const SIZE_PRESETS: { label: string; sizes: string }[] = [
  { label: "XS–XXL", sizes: "XS, S, M, L, XL, XXL" },
  { label: "Junior (anni)", sizes: "4A, 6A, 8A, 10A, 12A, 14A, 16A" },
  { label: "Pantalone 28–38", sizes: "28, 29, 30, 31, 32, 33, 34, 36, 38" },
  { label: "Pantalone 44–56", sizes: "44, 46, 48, 50, 52, 54, 56" },
  { label: "Scarpe 36–46", sizes: "36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46" },
  { label: "Taglia unica", sizes: "TU" },
];
