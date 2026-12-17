import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { extractBest, extractProducts, guessDocument, headerRole, isSizeLabel, parseQuantity, sizeFromText, suggestedPrice, type SourceRow } from "@/modules/imports/extract";
import { readCsv, readExcel, linesToRows } from "@/modules/imports/readers";

const row = (...cells: string[]): SourceRow => ({ cells: cells.map((text) => ({ text })), images: [] });

describe("riconoscimento colonne", () => {
  it("intestazioni italiane e inglesi", () => {
    expect(headerRole("Q.tà")).toBe("quantity");
    expect(headerRole("Qty")).toBe("quantity");
    expect(headerRole("Descrizione articolo")).toBe("description");
    expect(headerRole("Cod. Art.")).toBe("code");
    expect(headerRole("Prezzo €")).toBe("unitCost");
    expect(headerRole("Importo")).toBe("total");
    expect(headerRole("EAN")).toBe("ean");
    expect(headerRole("Tg")).toBe("size");
    expect(headerRole("Spedizione gratuita oltre 100 euro")).toBeNull();
  });

  it("taglie", () => {
    for (const s of ["S", "xl", "XXL", "3XL", "42", "10A", "TU", "28/30"]) expect(isSizeLabel(s)).toBe(true);
    for (const s of ["Totale", "120", "Nero", ""]) expect(isSizeLabel(s)).toBe(false);
    expect(sizeFromText("FELPA NERA TG. XL")).toEqual({ size: "XL", rest: "FELPA NERA" });
    expect(parseQuantity("2,00")).toBe(2);
    expect(parseQuantity("3 pz")).toBe(3);
    expect(parseQuantity("1,5")).toBeNull();
  });
});

describe("estrazione prodotti", () => {
  it("una riga per taglia, raggruppate per codice, totali ignorati", () => {
    const e = extractProducts({
      name: "t",
      rows: [
        row("FORNITORE SRL", "", "Fattura n. 123"),
        row(),
        row("Codice", "Descrizione", "Colore", "Taglia", "Q.tà", "Prezzo", "Importo"),
        row("FE100", "Felpa cappuccio", "Nero", "M", "2", "25,00", "50,00"),
        row("FE100", "Felpa cappuccio", "Nero", "L", "3", "25,00", "75,00"),
        row("FE100", "Felpa cappuccio", "Grigio", "M", "1", "25,00", "25,00"),
        row("TS20", "T-shirt logo", "Bianco", "S", "4", "9,50", "38,00"),
        row("Totale", "", "", "", "10", "", "188,00"),
        row("Note: merce resa entro 10 gg", "", "", "", "1"),
      ],
    });
    expect(e.products).toHaveLength(2);
    const felpa = e.products[0];
    expect(felpa).toMatchObject({ articleCode: "FE100", description: "Felpa cappuccio", unitCost: "25.00" });
    expect(felpa.variants).toEqual([
      { color: "Nero", size: "M", quantity: 2, barcode: null, sizeGuessed: false },
      { color: "Nero", size: "L", quantity: 3, barcode: null, sizeGuessed: false },
      { color: "Grigio", size: "M", quantity: 1, barcode: null, sizeGuessed: false },
    ]);
    expect(e.products[1].variants[0]).toMatchObject({ color: "Bianco", size: "S", quantity: 4 });
    expect(e.columns.map((c) => c.role)).toEqual(["code", "description", "color", "size", "quantity", "unitCost", "total"]);
  });

  it("taglie in colonna (griglia) e costo dal totale", () => {
    const e = extractProducts({
      name: "t",
      rows: [row("Articolo", "Descrizione", "Colore", "S", "M", "L", "XL", "Importo"), row("J01", "Jeans slim", "Blu", "", "2", "2", "1", "150,00"), row("J02", "Jeans wide", "Nero", "1", "", "", "", "35,00")],
    });
    expect(e.products[0].variants.map((v) => `${v.size}:${v.quantity}`)).toEqual(["M:2", "L:2", "XL:1"]);
    expect(e.products[0].unitCost).toBe("30.00");
    expect(e.products[1].variants).toEqual([{ color: "Nero", size: "S", quantity: 1, barcode: null, sizeGuessed: false }]);
  });

  it("taglia nella descrizione, barcode, taglia mancante segnalata", () => {
    const e = extractProducts({
      name: "t",
      rows: [row("Descrizione", "EAN", "Quantità"), row("Polo piquet tg. M", "8001234567890", "2"), row("Cappello", "", "1")],
    });
    expect(e.products[0]).toMatchObject({ description: "Polo piquet", variants: [{ size: "M", quantity: 2, barcode: "8001234567890" }] });
    expect(e.products[1].variants[0]).toMatchObject({ size: "TU", sizeGuessed: true });
    expect(e.warnings.join(" ")).toContain("taglia");
  });

  it("PDF: celle per posizione, descrizione su due righe, intestazione ripetuta", () => {
    const at = (...c: [string, number, number?][]): SourceRow => ({ cells: c.map(([text, x, w]) => ({ text, x, w: w ?? text.length * 5 })), images: [] });
    const header = at(["Codice", 40], ["Descrizione", 110], ["Tg", 300], ["Q.tà", 340], ["Prezzo", 390]);
    const e = extractProducts({
      name: "PDF",
      rows: [
        header,
        at(["A1", 40], ["Giubbotto imbottito", 110], ["L", 302], ["2", 352, 5], ["89,00", 395]),
        at(["con cappuccio staccabile", 110]),
        header,
        at(["A1", 40], ["Giubbotto imbottito", 110], ["XL", 302], ["12", 348, 10], ["89,00", 395]),
      ],
    });
    expect(e.products).toHaveLength(1);
    expect(e.products[0].description).toBe("Giubbotto imbottito con cappuccio staccabile");
    expect(e.products[0].variants.map((v) => `${v.size}:${v.quantity}`)).toEqual(["L:2", "XL:12"]);
  });

  it("senza intestazioni indovina descrizione e quantità", () => {
    const e = extractProducts({ name: "t", rows: [row("Maglia rigata marinara", "3", "12,00"), row("Pantalone cargo", "1", "30,00")] });
    expect(e.products.map((p) => [p.description, p.variants[0].quantity, p.unitCost])).toEqual([
      ["Maglia rigata marinara", 3, "12.00"],
      ["Pantalone cargo", 1, "30.00"],
    ]);
    expect(e.warnings[0]).toContain("indovinato");
  });

  it("sceglie la tabella con più pezzi e aggancia le foto", () => {
    const withImg = row("Felpa", "2");
    withImg.images = [0];
    const imgOnly: SourceRow = { cells: [], images: [1] };
    const { best } = extractBest([
      { name: "vuota", rows: [row("ciao")] },
      { name: "prodotti", rows: [row("Descrizione", "Qta"), withImg, imgOnly, row("Gonna", "1")] },
    ]);
    expect(best?.table).toBe("prodotti");
    expect(best?.products[0].images).toEqual([0, 1]);
  });
});

describe("documento e prezzi", () => {
  it("numero e data", () => {
    expect(guessDocument("FATTURA N. 2026/145 del 03/11/2026 Spett.le 12 District")).toEqual({ number: "2026/145", date: "2026-11-03", type: "INVOICE" });
    expect(guessDocument("D.D.T. nr: 88 data 5.12.26")).toEqual({ number: "88", date: "2026-12-05", type: "DDT" });
    expect(guessDocument("Stock Fashion - DDT nr 77 del 10/12/2026Foto")).toEqual({ number: "77", date: "2026-12-10", type: "DDT" });
  });
  it("prezzo suggerito arrotondato a ,90", () => {
    expect(suggestedPrice("12.00", 2.5)).toBe("29.90");
    expect(suggestedPrice(null, 2.5)).toBeNull();
  });
});

describe("lettori", () => {
  it("Excel con foto agganciata alla riga", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Ordine");
    ws.addRow(["Codice", "Descrizione", "Taglia", "Quantità", "Prezzo"]);
    ws.addRow(["X1", "Camicia oxford", "M", 2, 19.5]);
    ws.addRow(["X1", "Camicia oxford", "L", 1, 19.5]);
    const png = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0));
    const id = wb.addImage({ buffer: png as unknown as ExcelJS.Buffer, extension: "png" });
    ws.addImage(id, { tl: { col: 5, row: 1 }, ext: { width: 60, height: 60 } });
    const buf = await wb.xlsx.writeBuffer();
    const res = await readExcel(buf as ArrayBuffer);
    expect(res.images).toHaveLength(1);
    const e = extractProducts(res.tables[0]);
    expect(e.products[0]).toMatchObject({ articleCode: "X1", unitCost: "19.50", images: [0] });
    expect(e.products[0].variants.map((v) => `${v.size}:${v.quantity}`)).toEqual(["M:2", "L:1"]);
  });

  it("CSV con punto e virgola e virgolette", () => {
    const res = readCsv('Descrizione;Taglia;Qta\n"Felpa ""Logo""";M;2\n');
    expect(extractProducts(res.tables[0]).products[0]).toMatchObject({ description: 'Felpa "Logo"', variants: [{ size: "M", quantity: 2 }] });
  });

  it("PDF: testi alla stessa altezza diventano una riga con celle", () => {
    const rows = linesToRows([
      { str: "Felpa", x: 50, y: 700, w: 25, h: 10 },
      { str: "nera", x: 78, y: 700.5, w: 20, h: 10 },
      { str: "2", x: 300, y: 700, w: 5, h: 10 },
      { str: "Codice", x: 50, y: 720, w: 30, h: 10 },
    ]);
    expect(rows.map((r) => r.cells.map((c) => c.text))).toEqual([["Codice"], ["Felpa nera", "2"]]);
  });
});
