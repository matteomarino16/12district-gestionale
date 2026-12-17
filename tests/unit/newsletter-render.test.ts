import { describe, expect, it } from "vitest";
import { bodyToHtml, renderEmail } from "@/modules/newsletter/render";

const ctx = { firstName: "Giulia", unsubscribeUrl: "https://x.test/disiscriviti/t", storeName: "12 District", logoUrl: "https://x.test/logo.png", storeAddress: null, siteUrl: null };

describe("grafica newsletter", () => {
  it("paragrafi, grassetto, link e niente HTML iniettato", () => {
    expect(bodyToHtml("Ciao **tutti**\nriga\n\n<script>x</script> https://a.it/b.")).toBe(
      '<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#222222">Ciao <strong>tutti</strong><br>riga</p>' +
        '<p style="margin:0 0 16px;font-size:16px;line-height:1.6;color:#222222">&lt;script&gt;x&lt;/script&gt; <a href="https://a.it/b" style="color:#111111;text-decoration:underline">https://a.it/b</a>.</p>',
    );
  });
  it("nome del cliente, pulsante solo con link https, disiscrizione sempre presente", () => {
    const m = renderEmail({ subject: "{{nome}}, auguri", preheader: null, body: "Ciao {{ nome }}", imageUrl: null, buttonText: "Vai", buttonUrl: "javascript:alert(1)" }, ctx);
    expect(m.subject).toBe("Giulia, auguri");
    expect(m.html).toContain("Ciao Giulia");
    expect(m.html).not.toContain("javascript:");
    expect(m.html).toContain(ctx.unsubscribeUrl);
    expect(m.text).toContain(ctx.unsubscribeUrl);
  });
});
