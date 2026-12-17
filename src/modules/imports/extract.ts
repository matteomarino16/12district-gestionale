/**
 * Riconoscimento dei prodotti in una tabella letta da un file del fornitore (Excel, PDF, Word).
 * Nessuna IA: si cercano le intestazioni di colonna (descrizione, taglia, quantità, …),
 * le colonne-taglia (S, M, L… / 40, 42…) e si raggruppano le righe per articolo.
 * Modulo puro: gira sia nel browser sia nei test.
 */

export type Cell = { text: string; /** Posizione orizzontale e larghezza (solo PDF). */ x?: number; w?: number };
export type SourceRow = { cells: Cell[]; /** Indici delle immagini agganciate alla riga. */ images: number[] };
export type SourceTable = { name: string; rows: SourceRow[] };

export type Role = "code" | "description" | "color" | "size" | "quantity" | "unitCost" | "total" | "ean";

export type ExtractedVariant = { color: string; size: string; quantity: number; barcode: string | null; sizeGuessed: boolean };
export type ExtractedProduct = {
  key: string;
  articleCode: string | null;
  description: string;
  unitCost: string | null;
  variants: ExtractedVariant[];
  images: number[];
};
export type Extraction = {
  table: string;
  /** Colonne riconosciute, per mostrarle all'utente. */
  columns: { label: string; role: Role | "size-grid" }[];
  products: ExtractedProduct[];
  warnings: string[];
};

export const DEFAULT_COLOR = "Unico";
export const DEFAULT_SIZE = "TU";

// ───────────────────────────── Testo ─────────────────────────────

export function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

/** "1.234,50" / "12.50" / "€ 9,9" → "1234.50"; null se non è un numero. */
export function parseNumber(input: string): number | null {
  let s = input.trim().replace(/[€$£\s]|eur/gi, "");
  if (!s) return null;
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if ((s.match(/\./g) ?? []).length > 1 || /^-?\d{1,3}\.\d{3}$/.test(s)) s = s.replace(/\./g, "");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

/** Quantità intera positiva ("2", "2,00", "2 pz"); null altrimenti. */
export function parseQuantity(input: string): number | null {
  const n = parseNumber(input.replace(/\s*(pz|pezzi|pcs|nr|n\.?)$/i, ""));
  if (n === null || n <= 0 || !Number.isInteger(n) || n > 100_000) return null;
  return n;
}

function money(input: string): string | null {
  const n = parseNumber(input);
  return n === null || n < 0 ? null : n.toFixed(2);
}

// ───────────────────────────── Taglie ─────────────────────────────

const LETTER_SIZE = /^(xxxs|xxs|xs|s|m|l|xl|xxl|xxxl|[2-6]xl|tu|unica|os|one size)$/;
const NUMBER_SIZE = /^(\d{1,2}(\s?(a|y|m|anni))?|\d{2}\s?\/\s?\d{2}|\d{1,2}[.,]5)$/;

/** L'intestazione di colonna sembra una taglia (per le fatture con le taglie in colonna). */
export function isSizeLabel(text: string): boolean {
  const n = norm(text);
  if (!n) return false;
  if (LETTER_SIZE.test(n)) return true;
  if (NUMBER_SIZE.test(text.trim().toLowerCase())) {
    const num = parseInt(n, 10);
    return num >= 0 && num <= 60;
  }
  return false;
}

export function normalizeSize(text: string): string {
  const t = clean(text).toUpperCase();
  if (/^(UNICA|OS|ONE SIZE|TAGLIA UNICA)$/.test(t)) return DEFAULT_SIZE;
  return t.replace(/\s?ANNI$/, "A").replace(/\s+/g, "").slice(0, 20);
}

const SIZE_IN_TEXT = /\b(?:tg|tgl|tag|taglia|size|sz|mis|misura)\.?\s*[:\-]?\s*([a-z0-9]{1,4}(?:\/[a-z0-9]{1,3})?)\b/i;

/** "FELPA NERA TG. XL" → { size: "XL", rest: "FELPA NERA" } */
export function sizeFromText(text: string): { size: string; rest: string } | null {
  const m = text.match(SIZE_IN_TEXT);
  if (!m || !isSizeLabel(m[1])) return null;
  return { size: normalizeSize(m[1]), rest: clean(text.replace(m[0], " ").replace(/[-–,]\s*$/, "")) };
}

// ───────────────────────────── Intestazioni ─────────────────────────────

const ROLE_WORDS: [Role, string[]][] = [
  ["ean", ["ean", "barcode", "bar code", "codice a barre", "cod a barre", "gtin", "upc", "ean13"]],
  ["description", ["descrizione", "desc", "descr", "descrizione articolo", "description", "prodotto", "product", "denominazione", "nome", "item description"]],
  ["code", ["codice", "cod", "codice articolo", "cod art", "cod articolo", "art", "articolo", "modello", "model", "style", "sku", "ref", "rif", "riferimento", "item", "code", "article", "codice prodotto"]],
  ["color", ["colore", "col", "color", "colour", "variante", "col descr", "descrizione colore"]],
  ["size", ["taglia", "tg", "tgl", "tagl", "size", "misura", "mis", "taglie"]],
  ["quantity", ["quantita", "qta", "q ta", "qty", "q", "quantity", "pezzi", "pz", "n pezzi", "nr pezzi", "num", "nr", "qt", "colli", "q tà", "quant"]],
  ["unitCost", ["prezzo", "prezzo unitario", "prezzo unit", "prz", "prz unit", "costo", "costo unitario", "unitario", "p unit", "pr unit", "price", "unit price", "imp unit", "valore unitario", "prezzo netto", "netto"]],
  ["total", ["importo", "totale", "total", "amount", "imponibile", "valore", "tot", "importo totale", "totale riga"]],
];

/** Ruolo di un'intestazione di colonna, o null. */
export function headerRole(text: string): Role | null {
  const n = norm(text);
  if (!n || n.length > 40) return null;
  for (const [role, words] of ROLE_WORDS) if (words.includes(n)) return role;
  // Intestazioni composte: "Codice Articolo Fornitore", "Q.tà ordinata", "Prezzo €".
  for (const [role, words] of ROLE_WORDS) {
    if (words.some((w) => w.length >= 4 && (n.startsWith(`${w} `) || n.endsWith(` ${w}`)))) return role;
  }
  return null;
}

type ColumnMap = { roles: Map<number, Role>; sizeCols: Map<number, string> };

function mapHeader(texts: string[]): ColumnMap & { score: number } {
  const roles = new Map<number, Role>();
  const sizeCols = new Map<number, string>();
  const used = new Set<Role>();
  const extraCodes: number[] = [];
  texts.forEach((t, i) => {
    const r = headerRole(t);
    if (r && !used.has(r)) {
      roles.set(i, r);
      used.add(r);
    } else if (r === "code") extraCodes.push(i);
  });
  // Due colonne "codice/articolo" e nessuna descrizione: la seconda è la descrizione.
  if (!used.has("description") && extraCodes.length) {
    roles.set(extraCodes[0], "description");
    used.add("description");
  }
  texts.forEach((t, i) => {
    if (!roles.has(i) && isSizeLabel(t)) sizeCols.set(i, normalizeSize(t));
  });
  // Le taglie in colonna valgono solo se sono almeno 2 (un "S" isolato è rumore).
  if (sizeCols.size < 2) sizeCols.clear();
  let score = roles.size + (sizeCols.size >= 2 ? 2 : 0);
  if (!used.has("description") && !used.has("code")) score = Math.min(score, 1);
  if (!used.has("quantity") && sizeCols.size === 0) score -= 1;
  return { roles, sizeCols, score };
}

// ───────────────────────────── Allineamento colonne (PDF) ─────────────────────────────

/** Nei PDF le celle sono pezzi di testo con una posizione: si mettono sotto l'intestazione giusta. */
function alignToHeader(row: SourceRow, header: Cell[]): string[] {
  const out = header.map(() => "");
  const centers = header.map((h) => h.x! + (h.w ?? 0) / 2);
  for (const c of row.cells) {
    if (c.x === undefined) continue;
    let col = 0;
    if (parseNumber(c.text) !== null) {
      // Numeri (spesso allineati a destra): intestazione con il centro più vicino.
      const mid = c.x + (c.w ?? 0) / 2;
      let best = Infinity;
      centers.forEach((cx, i) => {
        const d = Math.abs(cx - mid);
        if (d < best) {
          best = d;
          col = i;
        }
      });
    } else {
      // Testo (allineato a sinistra): ultima intestazione che inizia prima della cella.
      for (let i = 0; i < header.length; i++) if (header[i].x! <= c.x + 4) col = i;
    }
    out[col] = out[col] ? `${out[col]} ${c.text}` : c.text;
  }
  return out.map(clean);
}

const TOTAL_ROW = /^(totale|tot|subtotale|sub totale|imponibile|iva|sconto|trasporto|spese|contributo|arrotondamento|total|subtotal|netto a pagare|da pagare|riepilogo|segue|riporto)\b/;

// ───────────────────────────── Estrazione ─────────────────────────────

type RowData = { index: number; get: (r: Role) => string; texts: string[]; images: number[] };

function findHeader(rows: SourceRow[]): { index: number; map: ColumnMap; texts: string[] } | null {
  let best: { index: number; map: ColumnMap; texts: string[]; score: number } | null = null;
  for (let i = 0; i < rows.length; i++) {
    const texts = rows[i].cells.map((c) => clean(c.text));
    if (texts.filter(Boolean).length < 2) continue;
    const m = mapHeader(texts);
    if (m.score >= 2 && (!best || m.score > best.score)) best = { index: i, map: m, texts, score: m.score };
  }
  return best;
}

/** Senza intestazioni: la colonna con più lettere è la descrizione, quella con interi piccoli la quantità. */
function guessColumns(rows: SourceRow[]): ColumnMap | null {
  const width = Math.max(0, ...rows.map((r) => r.cells.length));
  if (width < 2) return null;
  const stats = Array.from({ length: width }, () => ({ letters: 0, ints: 0, filled: 0, money: 0 }));
  for (const r of rows) {
    r.cells.forEach((c, i) => {
      const t = clean(c.text);
      if (!t) return;
      stats[i].filled++;
      stats[i].letters += (t.match(/[a-zA-Zà-ú]/g) ?? []).length;
      if (/^\d{1,4}$/.test(t) && parseQuantity(t) !== null) stats[i].ints++;
      if (/^\d+[.,]\d{2}$/.test(t)) stats[i].money++;
    });
  }
  const desc = stats.map((s, i) => [s.letters, i] as const).sort((a, b) => b[0] - a[0])[0];
  const qty = stats.map((s, i) => [s.filled ? s.ints / s.filled : 0, i] as const).filter(([, i]) => i !== desc[1]).sort((a, b) => b[0] - a[0])[0];
  if (!desc || desc[0] === 0 || !qty || qty[0] < 0.5) return null;
  const roles = new Map<number, Role>([
    [desc[1], "description"],
    [qty[1], "quantity"],
  ]);
  const price = stats.map((s, i) => [s.filled ? s.money / s.filled : 0, i] as const).filter(([, i]) => !roles.has(i)).sort((a, b) => b[0] - a[0])[0];
  if (price && price[0] >= 0.5) roles.set(price[1], "unitCost");
  return { roles, sizeCols: new Map() };
}

const ROLE_LABELS: Record<Role, string> = {
  code: "Codice",
  description: "Descrizione",
  color: "Colore",
  size: "Taglia",
  quantity: "Quantità",
  unitCost: "Prezzo",
  total: "Importo",
  ean: "Barcode",
};

export function extractProducts(table: SourceTable): Extraction {
  const warnings: string[] = [];
  const header = findHeader(table.rows);
  let map: ColumnMap | null = header?.map ?? null;
  let start = header ? header.index + 1 : 0;
  if (!map) {
    map = guessColumns(table.rows);
    start = 0;
    if (map) warnings.push("Non ho trovato le intestazioni delle colonne: ho indovinato descrizione e quantità, controlla bene.");
  }
  if (!map) return { table: table.name, columns: [], products: [], warnings: ["In questo file non ho trovato una tabella di prodotti."] };

  const headerCells = header && table.rows[header.index].cells.every((c) => c.x !== undefined) ? table.rows[header.index].cells : null;
  const headerNorm = header ? header.texts.map(norm).join("|") : null;
  const columns: Extraction["columns"] = [...map.roles.entries()].sort((a, b) => a[0] - b[0]).map(([i, r]) => ({ label: header?.texts[i] || ROLE_LABELS[r], role: r }));
  if (map.sizeCols.size) columns.push({ label: [...map.sizeCols.values()].join(" · "), role: "size-grid" });

  const roleCol = new Map<Role, number>([...map.roles.entries()].map(([i, r]) => [r, i]));
  const rows: RowData[] = [];
  for (let i = start; i < table.rows.length; i++) {
    const row = table.rows[i];
    const texts = headerCells ? alignToHeader(row, headerCells) : row.cells.map((c) => clean(c.text));
    if (headerNorm && texts.map(norm).join("|") === headerNorm) continue; // intestazione ripetuta a ogni pagina
    rows.push({ index: i, texts, images: row.images, get: (r) => (roleCol.has(r) ? (texts[roleCol.get(r)!] ?? "") : "") });
  }

  const products = new Map<string, ExtractedProduct>();
  let last: ExtractedProduct | null = null;
  let lastRowIndex = -1;
  const orphanImages: { row: number; images: number[] }[] = [];
  const productRows: { row: number; product: ExtractedProduct }[] = [];

  for (const r of rows) {
    const first = norm(r.texts.find((t) => t) ?? "");
    let description = r.get("description");
    const code = r.get("code");
    if (!r.texts.some(Boolean)) {
      if (r.images.length) orphanImages.push({ row: r.index, images: r.images });
      continue;
    }
    if (TOTAL_ROW.test(first) || TOTAL_ROW.test(norm(description))) {
      // Fine della tabella prodotti (i totali stanno in fondo).
      if (products.size > 0 && /^(totale|imponibile|total|netto a pagare|riepilogo)/.test(first || norm(description))) break;
      continue;
    }

    // Quantità: dalle colonne-taglia o dalla colonna quantità.
    const sizeQty: [string, number][] = [];
    for (const [col, size] of map.sizeCols) {
      const q = parseQuantity(r.texts[col] ?? "");
      if (q) sizeQty.push([size, q]);
    }
    const qtyText = r.get("quantity");
    const qty = parseQuantity(qtyText);

    if (!sizeQty.length && qty === null) {
      // Riga senza quantità: continuazione della descrizione precedente (PDF su due righe).
      const extra = clean([code, description].filter(Boolean).join(" "));
      if (last && extra && r.index - lastRowIndex <= 2 && extra.length <= 120 && !/^\d+([.,]\d+)?$/.test(extra)) {
        last.description = clean(`${last.description} ${extra}`).slice(0, 200);
        lastRowIndex = r.index;
        if (r.images.length) last.images.push(...r.images);
      } else if (r.images.length) {
        orphanImages.push({ row: r.index, images: r.images });
      }
      continue;
    }

    if (!description && !code) continue;
    let size = r.get("size");
    let sizeGuessed = false;
    if (!size && !sizeQty.length) {
      const fromText = sizeFromText(description);
      if (fromText) {
        size = fromText.size;
        description = fromText.rest;
      } else {
        size = DEFAULT_SIZE;
        sizeGuessed = true;
      }
    }
    const color = clean(r.get("color")) || DEFAULT_COLOR;
    const ean = r.get("ean").replace(/\s/g, "");
    const barcode = /^\d{8,14}$/.test(ean) ? ean : null;
    let unitCost = money(r.get("unitCost"));
    if (!unitCost) {
      const total = parseNumber(r.get("total"));
      const pieces = sizeQty.reduce((a, [, q]) => a + q, 0) || qty || 0;
      if (total !== null && pieces > 0) unitCost = (total / pieces).toFixed(2);
    }

    const articleCode = clean(code) || null;
    const desc = clean(description) || articleCode || "Senza descrizione";
    const key = norm(articleCode ?? desc) || `riga-${r.index}`;
    let p = products.get(key);
    if (!p) {
      p = { key, articleCode, description: desc.slice(0, 200), unitCost, variants: [], images: [] };
      products.set(key, p);
    } else if (!p.unitCost && unitCost) p.unitCost = unitCost;
    const add = (sz: string, q: number, bc: string | null, guessed: boolean) => {
      const v = p!.variants.find((x) => x.color.toLowerCase() === color.toLowerCase() && x.size === sz && (!bc || !x.barcode || x.barcode === bc));
      if (v) {
        v.quantity += q;
        v.barcode ??= bc;
      } else p!.variants.push({ color, size: sz, quantity: q, barcode: bc, sizeGuessed: guessed });
    };
    if (sizeQty.length) for (const [sz, q] of sizeQty) add(sz, q, null, false);
    else add(normalizeSize(size), qty!, barcode, sizeGuessed);
    for (const img of r.images) if (!p.images.includes(img)) p.images.push(img);
    productRows.push({ row: r.index, product: p });
    last = p;
    lastRowIndex = r.index;
  }

  // Foto su righe vuote (immagine "appoggiata" accanto alla riga): alla riga prodotto più vicina.
  for (const o of orphanImages) {
    let best: { d: number; product: ExtractedProduct } | null = null;
    for (const pr of productRows) {
      const d = Math.abs(pr.row - o.row);
      if (d <= 3 && (!best || d < best.d)) best = { d, product: pr.product };
    }
    if (best) for (const img of o.images) if (!best.product.images.includes(img)) best.product.images.push(img);
  }

  const list = [...products.values()];
  if (list.some((p) => p.variants.some((v) => v.sizeGuessed))) warnings.push(`Alcune righe non hanno la taglia: ho messo «${DEFAULT_SIZE}», correggila prima di confermare.`);
  if (list.length === 0) warnings.push("Ho trovato la tabella ma nessuna riga con una quantità.");
  return { table: table.name, columns, products: list, warnings };
}

/** Prova tutte le tabelle del file (fogli Excel, tabelle Word) e tiene quella con più pezzi. */
export function extractBest(tables: SourceTable[]): { best: Extraction | null; all: Extraction[] } {
  const all = tables.map(extractProducts);
  const pieces = (e: Extraction) => e.products.reduce((a, p) => a + p.variants.reduce((b, v) => b + v.quantity, 0), 0);
  const best = [...all].sort((a, b) => pieces(b) - pieces(a))[0] ?? null;
  return { best: best && best.products.length ? best : null, all };
}

// ───────────────────────────── Dati del documento ─────────────────────────────

/** Numero e data del documento cercati nel testo (solo per precompilare il modulo). */
export function guessDocument(text: string): { number: string | null; date: string | null; type: "INVOICE" | "DDT" | null } {
  const t = text.replace(/\s+/g, " ");
  const type = /\b(d\.?d\.?t\.?|documento di trasporto|bolla)\b/i.test(t) ? "DDT" : /\bfattura\b|\binvoice\b/i.test(t) ? "INVOICE" : null;
  const num = t.match(/\b(?:fattura|d\.d\.t\.|ddt|documento|doc\.?|invoice|bolla)(?![a-z])[^0-9\n]{0,25}?(?:numero|num\.?|nr\.?|no\.?|n\.?|#)\s*[:°º.]?\s*([A-Z0-9/\-_.]{0,19}\d[A-Z0-9/\-_.]{0,19})/i);
  const dateMatch =
    t.match(/\b(?:del|data|date|emessa il|data documento)\b\s*[:.]?\s*(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4}|\d{2})(?!\d)/i) ?? t.match(/\b(\d{1,2})[/.\-](\d{1,2})[/.\-](20\d{2})(?!\d)/);
  let date: string | null = null;
  if (dateMatch) {
    const [, d, m, y] = dateMatch;
    const year = y.length === 2 ? `20${y}` : y;
    const dd = Number(d);
    const mm = Number(m);
    if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) date = `${year}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
  }
  return { number: num ? num[1].replace(/[.\-/]+$/, "") : null, date, type };
}

/** Prezzo di vendita suggerito: costo × ricarico, arrotondato a ,90. */
export function suggestedPrice(cost: string | null, markup: number): string | null {
  const c = cost === null ? NaN : Number(cost);
  if (!Number.isFinite(c) || c <= 0 || !Number.isFinite(markup) || markup <= 0) return null;
  const raw = c * markup;
  const rounded = Math.max(Math.ceil(raw) - 0.1, 0.9);
  return rounded.toFixed(2);
}
