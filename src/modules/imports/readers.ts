/**
 * Lettura dei file del fornitore nel browser: Excel (.xlsx), CSV, Word (.docx) e PDF.
 * Ogni lettore restituisce le tabelle trovate (righe → celle), le immagini e il testo
 * (per cercare numero e data del documento). Il file non viene inviato al server.
 */
import type { Cell, SourceRow, SourceTable } from "./extract";

export type ReadResult = { tables: SourceTable[]; images: Blob[]; text: string };

export const ACCEPTED_FILES = ".xlsx,.xlsm,.csv,.pdf,.docx";
export const MAX_FILE_BYTES = 40 * 1024 * 1024;

export type FileKind = "excel" | "csv" | "pdf" | "word";

export function fileKind(name: string): FileKind | "old-excel" | "old-word" | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "xlsx" || ext === "xlsm") return "excel";
  if (ext === "csv" || ext === "txt") return "csv";
  if (ext === "pdf") return "pdf";
  if (ext === "docx") return "word";
  if (ext === "xls") return "old-excel";
  if (ext === "doc") return "old-word";
  return null;
}

export async function readFile(file: File): Promise<ReadResult> {
  const kind = fileKind(file.name);
  if (kind === "old-excel") throw new Error("I file .xls (Excel vecchio) non si leggono: aprilo con Excel e salvalo come .xlsx.");
  if (kind === "old-word") throw new Error("I file .doc (Word vecchio) non si leggono: aprilo con Word e salvalo come .docx.");
  if (!kind) throw new Error("Formato non supportato: usa Excel (.xlsx), CSV, PDF o Word (.docx).");
  if (file.size > MAX_FILE_BYTES) throw new Error("File troppo grande (massimo 40 MB).");
  const data = await file.arrayBuffer();
  if (kind === "excel") return readExcel(data);
  if (kind === "csv") return readCsv(new TextDecoder().decode(data));
  if (kind === "word") return readWord(data);
  return readPdf(data);
}

const trimRow = (cells: Cell[]): Cell[] => {
  let end = cells.length;
  while (end > 0 && !cells[end - 1].text.trim()) end--;
  return cells.slice(0, end);
};

// ───────────────────────────── Excel ─────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");

function excelText(cell: { value: unknown; text?: string }): string {
  const v = cell.value;
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return `${pad(v.getUTCDate())}/${pad(v.getUTCMonth() + 1)}/${v.getUTCFullYear()}`;
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(Math.round(v * 10000) / 10000).replace(".", ",");
  if (typeof v === "object") {
    const o = v as { result?: unknown; richText?: { text: string }[]; text?: string; error?: string };
    if (o.richText) return o.richText.map((r) => r.text).join("");
    if ("result" in o) return excelText({ value: o.result });
    if (typeof o.text === "string") return o.text;
    if (o.error) return "";
  }
  return String(v);
}

export async function readExcel(data: ArrayBuffer): Promise<ReadResult> {
  const mod = await import("exceljs");
  const ExcelJS = (mod as unknown as { default?: typeof mod }).default ?? mod;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data);
  const tables: SourceTable[] = [];
  const images: Blob[] = [];
  const text: string[] = [];
  wb.eachSheet((ws) => {
    if (ws.state && ws.state !== "visible") return;
    const rows: SourceRow[] = [];
    const width = ws.columnCount;
    for (let r = 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const cells: Cell[] = [];
      for (let c = 1; c <= width; c++) cells.push({ text: excelText(row.getCell(c)).trim() });
      const trimmed = trimRow(cells);
      rows.push({ cells: trimmed, images: [] });
      if (trimmed.length) text.push(trimmed.map((c) => c.text).join(" "));
    }
    for (const img of ws.getImages()) {
      const media = wb.getImage(Number(img.imageId));
      if (!media?.buffer) continue;
      const ext = (media.extension ?? "png").toLowerCase();
      const type = ext === "jpg" || ext === "jpeg" ? "image/jpeg" : ext === "gif" ? "image/gif" : "image/png";
      const idx = images.push(new Blob([Uint8Array.from(media.buffer as unknown as ArrayLike<number>)], { type })) - 1;
      const tl = img.range.tl as { nativeRow?: number; row?: number };
      const br = img.range.br as { nativeRow?: number; row?: number } | undefined;
      const top = Math.floor(tl.nativeRow ?? tl.row ?? 0);
      const bottom = Math.floor(br?.nativeRow ?? br?.row ?? top);
      // La riga del prodotto: la prima riga con testo coperta dall'immagine.
      let target = top;
      for (let r = top; r <= Math.min(bottom, top + 6); r++) {
        if (rows[r]?.cells.length) {
          target = r;
          break;
        }
      }
      while (rows.length <= target) rows.push({ cells: [], images: [] });
      rows[target].images.push(idx);
    }
    tables.push({ name: `Foglio «${ws.name}»`, rows });
  });
  return { tables, images, text: text.join("\n") };
}

// ───────────────────────────── CSV ─────────────────────────────

export function readCsv(content: string): ReadResult {
  const lines = content.replace(/^﻿/, "").split(/\r?\n/);
  const sample = lines.slice(0, 20).join("\n");
  const delimiter = [";", "\t", ","].map((d) => [d, sample.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: SourceRow[] = [];
  let cur: string[] = [];
  let field = "";
  let quoted = false;
  const text = content;
  const pushRow = () => {
    cur.push(field);
    rows.push({ cells: trimRow(cur.map((t) => ({ text: t.trim() }))), images: [] });
    cur = [];
    field = "";
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) {
      cur.push(field);
      field = "";
    } else if (ch === "\n") pushRow();
    else if (ch !== "\r") field += ch;
  }
  if (field || cur.length) pushRow();
  return { tables: [{ name: "File CSV", rows }], images: [], text: content };
}

// ───────────────────────────── Word ─────────────────────────────

function dataUrlToBlob(src: string): Blob | null {
  const m = src.match(/^data:([^;]+);base64,(.*)$/);
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: m[1] });
}

export async function readWord(data: ArrayBuffer): Promise<ReadResult> {
  const mod = await import("mammoth");
  const mammoth = (mod as unknown as { default?: typeof mod }).default ?? mod;
  const { value: html } = await mammoth.convertToHtml({ arrayBuffer: data });
  const doc = new DOMParser().parseFromString(html, "text/html");
  const images: Blob[] = [];
  const imagesIn = (el: Element): number[] => {
    const out: number[] = [];
    el.querySelectorAll("img").forEach((img) => {
      const blob = dataUrlToBlob(img.getAttribute("src") ?? "");
      if (blob) out.push(images.push(blob) - 1);
    });
    return out;
  };
  const tables: SourceTable[] = [];
  doc.querySelectorAll("table").forEach((table, t) => {
    const rows: SourceRow[] = [];
    table.querySelectorAll("tr").forEach((tr) => {
      const cells: Cell[] = [];
      tr.querySelectorAll("td,th").forEach((td) => {
        const span = Math.max(1, Math.min(20, Number(td.getAttribute("colspan")) || 1));
        cells.push({ text: (td.textContent ?? "").replace(/\s+/g, " ").trim() });
        for (let i = 1; i < span; i++) cells.push({ text: "" });
      });
      rows.push({ cells: trimRow(cells), images: imagesIn(tr) });
    });
    tables.push({ name: `Tabella ${t + 1}`, rows });
  });
  // Documento senza tabelle: ogni paragrafo è una riga, colonne separate da tabulazioni o spazi multipli.
  if (tables.length === 0) {
    const rows: SourceRow[] = [];
    doc.body.querySelectorAll("p,li").forEach((p) => {
      const cells = (p.textContent ?? "").split(/\t| {2,}/).map((s) => ({ text: s.trim() }));
      rows.push({ cells: trimRow(cells), images: imagesIn(p) });
    });
    tables.push({ name: "Testo del documento", rows });
  }
  const text = [...doc.body.querySelectorAll("h1,h2,h3,h4,p,li,td,th")].map((el) => el.textContent ?? "").join("\n");
  return { tables, images, text };
}

// ───────────────────────────── PDF ─────────────────────────────

type TextItem = { str: string; x: number; y: number; w: number; h: number };
type Line = { y: number; items: TextItem[] };
type Matrix = [number, number, number, number, number, number];

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

/** Raggruppa i pezzi di testo in righe (stessa altezza) e le righe in celle (spazi larghi). */
export function linesToRows(items: TextItem[]): { y: number; cells: Cell[] }[] {
  const sorted = [...items].filter((i) => i.str.trim()).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines: Line[] = [];
  for (const it of sorted) {
    const tol = Math.max(2, it.h * 0.45);
    const line = lines.find((l) => Math.abs(l.y - it.y) <= tol);
    if (line) line.items.push(it);
    else lines.push({ y: it.y, items: [it] });
  }
  lines.sort((a, b) => b.y - a.y);
  return lines.map((l) => {
    const its = l.items.sort((a, b) => a.x - b.x);
    const cells: (Cell & { end: number })[] = [];
    for (const it of its) {
      const prev = cells[cells.length - 1];
      const gap = prev ? it.x - prev.end : Infinity;
      if (prev && gap < Math.max(3, it.h * 0.9)) {
        prev.text += gap > it.h * 0.15 ? ` ${it.str}` : it.str;
        prev.end = it.x + it.w;
        prev.w = prev.end - prev.x!;
      } else cells.push({ text: it.str, x: it.x, w: it.w, end: it.x + it.w });
    }
    return { y: l.y, cells: cells.map(({ text, x, w }) => ({ text: text.trim(), x, w })) };
  });
}

async function imageToBlob(img: { width: number; height: number; bitmap?: ImageBitmap; data?: Uint8ClampedArray | Uint8Array; kind?: number }): Promise<Blob | null> {
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, img.width, img.height);
  if (img.bitmap) ctx.drawImage(img.bitmap, 0, 0);
  else if (img.data) {
    const rgba = new Uint8ClampedArray(img.width * img.height * 4);
    const src = img.data;
    if (img.kind === 3 || src.length === rgba.length) rgba.set(src.subarray(0, rgba.length));
    else if (img.kind === 2 || src.length === img.width * img.height * 3) {
      for (let i = 0, j = 0; j < rgba.length; i += 3, j += 4) {
        rgba[j] = src[i];
        rgba[j + 1] = src[i + 1];
        rgba[j + 2] = src[i + 2];
        rgba[j + 3] = 255;
      }
    } else return null;
    ctx.putImageData(new ImageData(rgba, img.width, img.height), 0, 0);
  } else return null;
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
}

export async function readPdf(data: ArrayBuffer): Promise<ReadResult> {
  const pdfjs = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerPort) {
    pdfjs.GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
  }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  const rows: SourceRow[] = [];
  const images: Blob[] = [];
  const text: string[] = [];
  const OPS = pdfjs.OPS;
  for (let p = 1; p <= Math.min(doc.numPages, 60); p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items: TextItem[] = [];
    for (const it of content.items) {
      if (!("str" in it)) continue;
      items.push({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, h: Math.abs(it.transform[3]) || it.height || 8 });
    }
    const pageRows = linesToRows(items);
    const base = rows.length;
    for (const r of pageRows) {
      rows.push({ cells: r.cells, images: [] });
      text.push(r.cells.map((c) => c.text).join(" "));
    }

    // Immagini: posizione dalla matrice di trasformazione al momento del disegno.
    const ops = await page.getOperatorList();
    let ctm: Matrix = [1, 0, 0, 1, 0, 0];
    const stack: Matrix[] = [];
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i];
      const args = ops.argsArray[i] as unknown[];
      if (fn === OPS.save) stack.push(ctm);
      else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
      else if (fn === OPS.transform) ctm = multiply(ctm, args as Matrix);
      else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) {
        const drawnW = Math.hypot(ctm[0], ctm[1]);
        const drawnH = Math.hypot(ctm[2], ctm[3]);
        // Icone, loghi minuscoli e sfondi a tutta pagina non sono foto prodotto.
        if (drawnW < 24 || drawnH < 24 || drawnW > viewport.width * 0.8) continue;
        let obj: Parameters<typeof imageToBlob>[0] | null = null;
        if (fn === OPS.paintInlineImageXObject) obj = args[0] as typeof obj;
        else {
          const name = String(args[0]);
          const store = name.startsWith("g_") ? page.commonObjs : page.objs;
          obj = await new Promise((resolve) => {
            try {
              store.get(name, resolve);
            } catch {
              resolve(null);
            }
            setTimeout(() => resolve(null), 3000);
          });
        }
        if (!obj || obj.width < 40 || obj.height < 40) continue;
        const blob = await imageToBlob(obj);
        if (!blob) continue;
        const idx = images.push(blob) - 1;
        const bottom = ctm[5] + Math.min(0, ctm[3]);
        const top = bottom + drawnH;
        const center = (top + bottom) / 2;
        // Riga di testo più vicina al centro dell'immagine, preferendo quelle all'altezza dell'immagine.
        let best = -1;
        let bestD = Infinity;
        pageRows.forEach((r, k) => {
          const inside = r.y >= bottom - 2 && r.y <= top + 2;
          const d = Math.abs(r.y - center) - (inside ? 1000 : 0);
          if (d < bestD) {
            bestD = d;
            best = k;
          }
        });
        if (best >= 0) rows[base + best].images.push(idx);
      }
    }
    page.cleanup();
  }
  await doc.loadingTask.destroy();
  return { tables: [{ name: "PDF", rows }], images, text: text.join("\n") };
}
