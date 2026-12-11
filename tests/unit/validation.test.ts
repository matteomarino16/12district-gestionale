import { describe, expect, it } from "vitest";
import { money, parseItalianDecimal, percent } from "@/lib/validation/common";
import { productInputSchema, variantDraftsSchema } from "@/modules/products/schema";
import { compareSizes, splitList } from "@/modules/products/sizes";

describe("importi in formato italiano", () => {
  it.each([
    ["1.234,56", "1234.56"],
    ["1234,5", "1234.5"],
    ["1234.56", "1234.56"],
    ["1.234.567", "1234567"],
    ["1.250", "1250"],
    ["12.50", "12.5"],
    ["1.25", "1.25"],
    ["€ 12,00", "12"],
    ["0,1", "0.1"],
  ])("%s → %s", (input, expected) => {
    expect(parseItalianDecimal(input)).toBe(expected);
  });

  it.each(["abc", "1,2,3", "12a", "1.234,56,7"])("rifiuta %s", (input) => {
    expect(parseItalianDecimal(input)).toBeNull();
  });

  it("valida decimali, segno e massimo", () => {
    const m = money({ label: "Prezzo" });
    expect(m.parse("99,9")).toBe("99.90");
    expect(m.safeParse("1,234").success).toBe(false);
    expect(m.safeParse("-5").success).toBe(false);
    expect(m.safeParse("").success).toBe(false);
    expect(m.safeParse("99999999999").success).toBe(false);
    expect(percent().parse("22")).toBe("22.00");
    expect(percent().safeParse("101").success).toBe(false);
  });
});

describe("connessione al database", () => {
  it("rende esplicita la verifica SSL senza toccare il resto dell'URL", async () => {
    const { normalizeSslMode } = await import("@/lib/db/client");
    expect(normalizeSslMode("postgresql://u:p@h/db?sslmode=require&channel_binding=require")).toBe(
      "postgresql://u:p@h/db?sslmode=verify-full&channel_binding=require",
    );
    expect(normalizeSslMode("postgresql://u:p@h/db?channel_binding=require&sslmode=prefer")).toBe(
      "postgresql://u:p@h/db?channel_binding=require&sslmode=verify-full",
    );
    expect(normalizeSslMode("postgresql://u:p@localhost:5432/db?schema=public")).toBe("postgresql://u:p@localhost:5432/db?schema=public");
  });
});

describe("articolo", () => {
  it("valida prezzi e campi facoltativi", () => {
    const p = productInputSchema.parse({ description: " Felpa ", salePrice: "59,90", costPrice: "", online: "on" });
    expect(p).toMatchObject({ description: "Felpa", salePrice: "59.90", costPrice: null, online: true, shopifySync: false, internalCode: null });
    expect(productInputSchema.safeParse({ description: "", salePrice: "10" }).success).toBe(false);
  });

  it("legge le varianti dalla griglia", () => {
    const v = variantDraftsSchema.parse(JSON.stringify([{ color: "Nero", size: "m", quantity: 3 }]));
    expect(v).toEqual([{ color: "Nero", size: "M", quantity: 3, barcode: null }]);
    expect(variantDraftsSchema.safeParse("non json").success).toBe(false);
  });
});

describe("taglie", () => {
  it("ordina numeriche, lettere, altre e taglia unica", () => {
    expect(["XL", "S", "42", "TU", "M", "4A", "XS", "L"].sort(compareSizes)).toEqual(["4A", "42", "XS", "S", "M", "L", "XL", "TU"]);
  });
  it("divide gli elenchi", () => {
    expect(splitList("s, m ,, L, S", true)).toEqual(["S", "M", "L"]);
  });
});
