import { describe, expect, it } from "vitest";
import { CODE128_PATTERNS, code128Values, code128Widths } from "@/lib/barcode/code128";
import { ean13CheckDigit, internalEan13, isValidEan13 } from "@/lib/barcode/ean";

describe("Code 128", () => {
  it("ogni pattern è lungo 11 moduli (stop 13)", () => {
    CODE128_PATTERNS.forEach((p, i) => {
      const sum = p.split("").map(Number).reduce((a, b) => a + b, 0);
      expect(sum, `valore ${i}`).toBe(i === 106 ? 13 : 11);
    });
    expect(new Set(CODE128_PATTERNS).size).toBe(107);
  });

  it("codifica il set B con checksum corretto", () => {
    // 104 + 48·1 + 42·2 + 42·3 + 17·4 + 18·5 + 19·6 + 35·7 = 879 → 879 mod 103 = 55
    const v = code128Values("PJJ123C");
    expect(v[0]).toBe(104);
    expect(v.at(-2)).toBe(55);
    expect(v.at(-1)).toBe(106);
  });

  it("usa il set C per le cifre e passa al B per la cifra dispari finale", () => {
    expect(code128Values("123456").slice(0, 4)).toEqual([105, 12, 34, 56]);
    expect(code128Values("12345").slice(0, 5)).toEqual([105, 12, 34, 100, "5".charCodeAt(0) - 32]);
  });

  it("le larghezze iniziano e finiscono con una barra", () => {
    const w = code128Widths("2000000000017");
    expect(w.length % 2).toBe(1);
  });
});

describe("EAN-13", () => {
  it("calcola la cifra di controllo", () => {
    expect(ean13CheckDigit("400638133393")).toBe(1);
    expect(isValidEan13("4006381333931")).toBe(true);
    expect(isValidEan13("4006381333932")).toBe(false);
  });

  it("genera barcode interni validi con prefisso 20", () => {
    const code = internalEan13(1);
    expect(code).toMatch(/^20\d{11}$/);
    expect(isValidEan13(code)).toBe(true);
  });
});
