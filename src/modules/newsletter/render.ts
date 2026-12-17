/**
 * Grafica della mail della newsletter. Funzione pura: usata dal server per l'invio
 * e dal browser per l'anteprima, così quello che si vede è quello che arriva.
 */
export type EmailContent = {
  subject: string;
  preheader: string | null;
  body: string;
  imageUrl: string | null;
  buttonText: string | null;
  buttonUrl: string | null;
};

export type EmailContext = {
  firstName: string;
  unsubscribeUrl: string;
  storeName: string;
  logoUrl: string;
  storeAddress: string | null;
  siteUrl: string | null;
};

export function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Sostituisce {{nome}} con il nome del cliente. */
export function personalize(text: string, firstName: string) {
  return text.replace(/\{\{\s*nome\s*\}\}/gi, firstName || "");
}

export function isSafeUrl(url: string | null | undefined): url is string {
  return !!url && /^https:\/\/[^\s"'<>]+$/i.test(url.trim());
}

/** Testo semplice → HTML: righe vuote = paragrafi, **grassetto**, link https cliccabili. */
export function bodyToHtml(body: string) {
  return body
    .trim()
    .split(/\n\s*\n/)
    .filter((p) => p.trim())
    .map((p) => {
      let h = escapeHtml(p.trim());
      h = h.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
      h = h.replace(/(https:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" style="color:#111111;text-decoration:underline">$1</a>');
      h = h.replace(/\n/g, "<br>");
      return `<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#222222">${h}</p>`;
    })
    .join("");
}

export function renderEmail(c: EmailContent, ctx: EmailContext): { subject: string; html: string; text: string } {
  const subject = personalize(c.subject, ctx.firstName).trim();
  const body = personalize(c.body, ctx.firstName);
  const pre = c.preheader ? personalize(c.preheader, ctx.firstName) : "";
  const button = c.buttonText?.trim() && isSafeUrl(c.buttonUrl) ? { text: c.buttonText.trim(), url: c.buttonUrl.trim() } : null;
  const image = isSafeUrl(c.imageUrl) ? c.imageUrl.trim() : null;
  const footer = [ctx.storeName, ctx.storeAddress].filter(Boolean).map((s) => escapeHtml(s!)).join(" · ");

  const html = `<!DOCTYPE html>
<html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f2f2f2;font-family:Helvetica,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(pre)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f2f2"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden">
<tr><td align="center" style="padding:28px 24px 12px">${
    ctx.siteUrl ? `<a href="${escapeHtml(ctx.siteUrl)}">` : ""
  }<img src="${escapeHtml(ctx.logoUrl)}" alt="${escapeHtml(ctx.storeName)}" width="96" style="display:block;width:96px;height:auto;border:0">${ctx.siteUrl ? "</a>" : ""}</td></tr>
${image ? `<tr><td style="padding:12px 0 0"><img src="${escapeHtml(image)}" alt="" width="600" style="display:block;width:100%;height:auto;border:0"></td></tr>` : ""}
<tr><td style="padding:24px 32px 8px">${bodyToHtml(body)}</td></tr>
${
  button
    ? `<tr><td align="center" style="padding:4px 32px 28px"><a href="${escapeHtml(button.url)}" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:14px 28px;border-radius:999px">${escapeHtml(button.text)}</a></td></tr>`
    : ""
}
<tr><td style="padding:20px 32px 28px;border-top:1px solid #eeeeee;font-size:12px;line-height:1.5;color:#888888;text-align:center">
${footer}<br>Ricevi questa mail perché ti sei iscritto alla newsletter in negozio.<br>
<a href="${escapeHtml(ctx.unsubscribeUrl)}" style="color:#888888;text-decoration:underline">Non voglio più ricevere queste mail</a>
</td></tr></table></td></tr></table></body></html>`;

  const text = [
    body.replace(/\*\*(.+?)\*\*/g, "$1").trim(),
    button ? `${button.text}: ${button.url}` : "",
    "—",
    [ctx.storeName, ctx.storeAddress].filter(Boolean).join(" · "),
    `Per non ricevere più queste mail: ${ctx.unsubscribeUrl}`,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { subject, html, text };
}
