/** Funzioni pure per Shopify (usate anche dall'esportazione CSV). */

export function slug(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Handle (indirizzo) del prodotto su Shopify: uguale a quello del CSV, così i prodotti importati vengono aggiornati. */
export function shopifyHandle(description: string, internalCode: string): string {
  return `${slug(description)}-${slug(internalCode)}`;
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Descrizione in testo → HTML a paragrafi. */
export function descriptionToHtml(text: string | null | undefined): string {
  const t = text?.trim();
  if (!t) return "";
  return t
    .split(/\n{2,}/)
    .map((para) => `<p>${escapeHtml(para).replace(/\n/g, "<br>")}</p>`)
    .join("");
}
