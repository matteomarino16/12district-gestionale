import { describe, expect, it } from "vitest";
import { descriptionToHtml, shopifyHandle } from "@/modules/shopify/format";

describe("shopify format", () => {
  it("handle stabile e senza accenti", () => {
    expect(shopifyHandle("Felpa Più Bella!", "000012")).toBe("felpa-piu-bella-000012");
  });
  it("descrizione in paragrafi con HTML neutralizzato", () => {
    expect(descriptionToHtml("Cotone 100%\nLavare a 30°\n\n<b>Nuovo</b>")).toBe("<p>Cotone 100%<br>Lavare a 30°</p><p>&lt;b&gt;Nuovo&lt;/b&gt;</p>");
    expect(descriptionToHtml("  ")).toBe("");
  });
});
