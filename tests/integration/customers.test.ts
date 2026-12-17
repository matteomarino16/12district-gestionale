import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
process.env.APP_URL = "https://gestionale.test";

import type { CivilDate } from "@/lib/timezone/civil-date";
import { customerInputSchema } from "@/modules/customers/schema";
import { createCustomer, deleteCustomer, getCustomer, listCustomers, searchCustomers, unsubscribe, updateCustomer } from "@/modules/customers/service";
import { createCampaign, processCampaign, startCampaign } from "@/modules/newsletter/service";
import { createSale } from "@/modules/sales/service";
import { createTestDb, createTestUser, resetDb } from "./helpers/db";
import { makeProduct } from "./helpers/factories";

const db = createTestDb();
let userId: string;
const day = "2026-12-10" as CivilDate;
const input = (o: Record<string, string>) => customerInputSchema.parse({ firstName: "Giulia", lastName: "Rossi", ...o });

beforeEach(async () => {
  await resetDb(db);
  userId = (await createTestUser(db)).id;
});
afterAll(() => db.$disconnect());

describe("clienti", () => {
  it("registra il cliente con consenso, lo trova e rifiuta l'email doppia", async () => {
    const c = await createCustomer(db, userId, input({ email: "Giulia@Example.it", phone: "333 123 4567", newsletter: "on" }));
    expect(c).toMatchObject({ number: 1, email: "giulia@example.it", phone: "3331234567", newsletter: true });
    expect(c.newsletterConsentAt).not.toBeNull();
    expect((await searchCustomers(db, "rossi giu")).map((x) => x.id)).toEqual([c.id]);
    expect((await searchCustomers(db, "333 123")).map((x) => x.id)).toEqual([c.id]);
    await expect(createCustomer(db, userId, input({ firstName: "Altra", email: "giulia@example.it" }))).rejects.toThrow("già registrata per Giulia Rossi");
    await expect(createCustomer(db, userId, input({ firstName: "Senza", newsletter: "on" }))).rejects.toThrow("serve l'email");
  });

  it("collega le vendite al cliente e calcola la spesa", async () => {
    const c = await createCustomer(db, userId, input({}));
    const p = await makeProduct(db, userId);
    const v = await db.productVariant.findFirstOrThrow({ where: { productId: p.id } });
    const sale = await createSale(db, userId, { out: [{ variantId: v.id, quantity: 2 }], in: [], customerId: c.id }, day);
    const saved = await db.sale.findUniqueOrThrow({ where: { id: sale.id } });
    expect(saved).toMatchObject({ customerId: c.id, customerName: "Giulia Rossi" });
    const [row] = await listCustomers(db, {});
    expect(row).toMatchObject({ purchases: 1, spent: "100.00" });
    expect((await getCustomer(db, c.id))!.stats).toEqual({ purchases: 1, spent: "100.00", pieces: 2 });

    await deleteCustomer(db, userId, c.id);
    expect(await db.sale.findUniqueOrThrow({ where: { id: sale.id } })).toMatchObject({ customerId: null, customerName: null });
  });

  it("disiscrizione dal link e nuova iscrizione dalla scheda", async () => {
    const c = await createCustomer(db, userId, input({ email: "g@example.it", newsletter: "on" }));
    expect(await unsubscribe(db, c.unsubscribeToken)).toEqual({ firstName: "Giulia" });
    expect(await db.customer.findUniqueOrThrow({ where: { id: c.id } })).toMatchObject({ newsletter: false });
    expect(await unsubscribe(db, "00000000-0000-4000-8000-000000000000")).toBeNull();
    await updateCustomer(db, userId, c.id, input({ email: "g@example.it", newsletter: "on" }));
    expect(await db.customer.findUniqueOrThrow({ where: { id: c.id } })).toMatchObject({ newsletter: true, unsubscribedAt: null });
  });
});

describe("newsletter", () => {
  it("invia solo agli iscritti, personalizza e non rimanda a chi l'ha già ricevuta", async () => {
    await createCustomer(db, userId, input({ email: "a@example.it", newsletter: "on" }));
    const b = await createCustomer(db, userId, input({ firstName: "Marco", email: "b@example.it", newsletter: "on" }));
    await createCustomer(db, userId, input({ firstName: "Nonvuole", email: "c@example.it" }));
    const camp = await createCampaign(db, userId, "natale");
    await startCampaign(db, userId, camp.id);
    // Marco si disiscrive dopo l'avvio: non deve riceverla.
    await unsubscribe(db, b.unsubscribeToken);

    const sent: { to: string; subject: string; html: string; unsubscribeUrl?: string }[] = [];
    const send = vi.fn(async (m: typeof sent) => {
      sent.push(...m);
      return m.map((_, i) => `id-${i}`);
    });
    const res = await processCampaign(db, camp.id, 10_000, send);
    expect(res).toMatchObject({ sent: 1, failed: 1, pending: 0, error: null });
    expect(sent.map((m) => m.to)).toEqual(["a@example.it"]);
    expect(sent[0].subject).toContain("Giulia");
    expect(sent[0].html).toContain("https://gestionale.test/disiscriviti/");
    expect((await db.campaign.findUniqueOrThrow({ where: { id: camp.id } })).status).toBe("SENT");

    // Richiamare l'invio non rimanda nulla.
    await processCampaign(db, camp.id, 10_000, send);
    expect(send).toHaveBeenCalledTimes(1);
    await expect(startCampaign(db, userId, camp.id)).rejects.toThrow("già stata inviata");
  });
});
