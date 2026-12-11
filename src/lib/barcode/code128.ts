/**
 * Codifica Code 128 (set B per il testo, set C per le cifre) senza dipendenze.
 * Restituisce la sequenza di larghezze barra/spazio in moduli, a partire da una barra.
 * È il formato letto da qualsiasi pistola barcode e dalla fotocamera del telefono.
 */

// Pattern ufficiali dei valori 0–106 (larghezze alternate barra/spazio).
export const CODE128_PATTERNS = [
  "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212", "221213",
  "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221", "223211", "221132",
  "221231", "213212", "223112", "312131", "311222", "321122", "321221", "312212", "322112", "322211",
  "212123", "212321", "232121", "111323", "131123", "131321", "112313", "132113", "132311", "211313",
  "231113", "231311", "112133", "112331", "132131", "113123", "113321", "133121", "313121", "211331",
  "231131", "213113", "213311", "213131", "311123", "311321", "331121", "312113", "312311", "332111",
  "314111", "221411", "431111", "111224", "111422", "121124", "121421", "141122", "141221", "112214",
  "112412", "122114", "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111",
  "111242", "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
  "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311", "113141",
  "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
] as const;

const START_B = 104;
const START_C = 105;
const CODE_B = 100;
const CODE_C = 99;
const STOP = 106;

/** Valori dei simboli (start + dati + checksum + stop). */
export function code128Values(text: string): number[] {
  if (text.length === 0) throw new Error("Testo del barcode vuoto");
  for (const ch of text) {
    const c = ch.charCodeAt(0);
    if (c < 32 || c > 126) throw new Error(`Carattere non supportato nel barcode: ${JSON.stringify(ch)}`);
  }
  const values: number[] = [];
  const isDigits = (s: string) => /^\d+$/.test(s);
  if (isDigits(text) && text.length >= 2) {
    // Set C (coppie di cifre): barcode lungo la metà, ideale per etichette piccole.
    values.push(START_C);
    const even = text.length - (text.length % 2);
    for (let i = 0; i < even; i += 2) values.push(Number(text.slice(i, i + 2)));
    if (even < text.length) {
      values.push(CODE_B);
      values.push(text.charCodeAt(even) - 32);
    }
  } else {
    values.push(START_B);
    for (const ch of text) values.push(ch.charCodeAt(0) - 32);
  }
  let sum = values[0];
  for (let i = 1; i < values.length; i++) sum += values[i] * i;
  values.push(sum % 103);
  values.push(STOP);
  return values;
}

/** Larghezze in moduli (barra, spazio, barra, …), zone di rispetto escluse. */
export function code128Widths(text: string): number[] {
  return code128Values(text).flatMap((v) => CODE128_PATTERNS[v].split("").map(Number));
}

/** Rettangoli delle barre (x e larghezza in moduli) e larghezza totale con zone di rispetto. */
export function code128Bars(text: string, quietZone = 10): { bars: { x: number; w: number }[]; width: number } {
  const widths = code128Widths(text);
  const bars: { x: number; w: number }[] = [];
  let x = quietZone;
  widths.forEach((w, i) => {
    if (i % 2 === 0) bars.push({ x, w });
    x += w;
  });
  return { bars, width: x + quietZone };
}

export { CODE_B, CODE_C };
