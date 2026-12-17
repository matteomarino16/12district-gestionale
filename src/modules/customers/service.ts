import { Prisma } from "@/generated/prisma/client";
import { DomainError } from "@/lib/action-result";
import { audit } from "@/lib/audit";
import type { Db } from "@/lib/db/client";
import { isUniqueViolation } from "@/lib/db/errors";
import { civilToDb } from "@/lib/timezone/civil-date";
import type { CustomerInput } from "./schema";

export function fullName(c: { firstName: string; lastName: string }) {
  return `${c.firstName} ${c.lastName}`.trim();
}

function normalizePhone(p: string | null) {
  return p ? p.replace(/[\s./-]/g, "") : null;
}

function data(input: CustomerInput) {
  return {
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    phone: normalizePhone(input.phone),
    birthDate: input.birthDate ? civilToDb(input.birthDate) : null,
    city: input.city,
    notes: input.notes,
  };
}

async function emailClash(db: Db, email: string | null, exceptId?: string): Promise<never | void> {
  if (!email) return;
  const other = await db.customer.findUnique({ where: { email }, select: { id: true, firstName: true, lastName: true } });
  if (other && other.id !== exceptId) {
    throw new DomainError(`Questa email è già registrata per ${fullName(other)}.`, { email: ["Email già registrata"] });
  }
}

export async function createCustomer(db: Db, userId: string, input: CustomerInput) {
  await emailClash(db, input.email);
  if (input.newsletter && !input.email) throw new DomainError("Per la newsletter serve l'email.", { email: ["Inserisci l'email"] });
  try {
    const c = await db.customer.create({
      data: { ...data(input), newsletter: input.newsletter, newsletterConsentAt: input.newsletter ? new Date() : null },
    });
    await audit(db, { userId, action: "customer.create", entityType: "Customer", entityId: c.id, summary: fullName(c) });
    return c;
  } catch (err) {
    if (isUniqueViolation(err)) throw new DomainError("Questa email è già registrata.", { email: ["Email già registrata"] });
    throw err;
  }
}

export async function updateCustomer(db: Db, userId: string, id: string, input: CustomerInput) {
  const current = await db.customer.findUnique({ where: { id } });
  if (!current) throw new DomainError("Cliente non trovato.");
  await emailClash(db, input.email, id);
  if (input.newsletter && !input.email) throw new DomainError("Per la newsletter serve l'email.", { email: ["Inserisci l'email"] });
  const consentChanged = input.newsletter !== current.newsletter;
  try {
    await db.customer.update({
      where: { id },
      data: {
        ...data(input),
        newsletter: input.newsletter,
        ...(consentChanged && input.newsletter ? { newsletterConsentAt: new Date(), unsubscribedAt: null } : {}),
        ...(consentChanged && !input.newsletter ? { unsubscribedAt: new Date() } : {}),
      },
    });
  } catch (err) {
    if (isUniqueViolation(err)) throw new DomainError("Questa email è già registrata.", { email: ["Email già registrata"] });
    throw err;
  }
  await audit(db, { userId, action: "customer.update", entityType: "Customer", entityId: id, summary: consentChanged ? `newsletter: ${input.newsletter ? "sì" : "no"}` : undefined });
}

/**
 * Cancella la scheda cliente (diritto all'oblio): le vendite restano nello storico ma senza il nome.
 */
export async function deleteCustomer(db: Db, userId: string, id: string) {
  await db.$transaction(async (tx) => {
    const c = await tx.customer.findUnique({ where: { id } });
    if (!c) throw new DomainError("Cliente non trovato.");
    await tx.sale.updateMany({ where: { customerId: id }, data: { customerName: null, customerId: null } });
    await tx.campaignSend.updateMany({ where: { customerId: id }, data: { email: `cancellato-${c.number}`, firstName: "" } });
    await tx.customer.delete({ where: { id } });
    await audit(tx, { userId, action: "customer.delete", entityType: "Customer", entityId: id, summary: `cliente n. ${c.number}` });
  });
}

/** Disiscrizione dal link nella mail. Restituisce il nome se il token è valido. */
export async function unsubscribe(db: Db, token: string): Promise<{ firstName: string } | null> {
  const c = await db.customer.findUnique({ where: { unsubscribeToken: token }, select: { id: true, firstName: true, newsletter: true } });
  if (!c) return null;
  if (c.newsletter) await db.customer.update({ where: { id: c.id }, data: { newsletter: false, unsubscribedAt: new Date() } });
  return { firstName: c.firstName };
}

export type CustomerFilter = { q?: string; newsletter?: "si" | "no" };

function where(f: CustomerFilter): Prisma.CustomerWhereInput {
  const and: Prisma.CustomerWhereInput[] = [];
  const q = f.q?.trim();
  if (q) {
    const words = q.split(/\s+/).slice(0, 4);
    const digits = q.replace(/[\s./+-]/g, "");
    and.push({
      OR: [
        { AND: words.map((w) => ({ OR: [{ firstName: { contains: w, mode: "insensitive" as const } }, { lastName: { contains: w, mode: "insensitive" as const } }] })) },
        { email: { contains: q.toLowerCase() } },
        ...(digits.length >= 3 && /^\d+$/.test(digits) ? [{ phone: { contains: digits } }] : []),
        ...(/^\d{1,7}$/.test(q) ? [{ number: Number(q) }] : []),
      ],
    });
  }
  if (f.newsletter === "si") and.push({ newsletter: true, email: { not: null } });
  if (f.newsletter === "no") and.push({ newsletter: false });
  return { AND: and };
}

export type CustomerRow = {
  id: string;
  number: number;
  firstName: string;
  lastName: string;
  email: string | null;
  phone: string | null;
  newsletter: boolean;
  createdAt: Date;
  purchases: number;
  spent: string;
  lastPurchase: Date | null;
};

/** Clienti con numero di acquisti, spesa totale (incasso netto, operazioni non annullate) e ultimo acquisto. */
export async function listCustomers(db: Db, f: CustomerFilter, limit = 500): Promise<CustomerRow[]> {
  const customers = await db.customer.findMany({ where: where(f), orderBy: [{ lastName: "asc" }, { firstName: "asc" }], take: limit });
  if (customers.length === 0) return [];
  const stats = await db.sale.groupBy({
    by: ["customerId"],
    where: { customerId: { in: customers.map((c) => c.id) }, voidedAt: null },
    _count: { _all: true },
    _sum: { total: true },
    _max: { saleDate: true },
  });
  const byId = new Map(stats.map((s) => [s.customerId, s]));
  return customers.map((c) => {
    const s = byId.get(c.id);
    return {
      id: c.id,
      number: c.number,
      firstName: c.firstName,
      lastName: c.lastName,
      email: c.email,
      phone: c.phone,
      newsletter: c.newsletter,
      createdAt: c.createdAt,
      purchases: s?._count._all ?? 0,
      spent: (s?._sum.total ?? new Prisma.Decimal(0)).toFixed(2),
      lastPurchase: s?._max.saleDate ?? null,
    };
  });
}

export async function customerCounts(db: Db) {
  const [total, newsletter] = await Promise.all([db.customer.count(), db.customer.count({ where: { newsletter: true, email: { not: null } } })]);
  return { total, newsletter };
}

export async function getCustomer(db: Db, id: string) {
  const c = await db.customer.findUnique({
    where: { id },
    include: {
      sales: { orderBy: { createdAt: "desc" }, take: 100, include: { lines: { include: { variant: { include: { product: { select: { id: true, internalCode: true, description: true } } } } } } } },
    },
  });
  if (!c) return null;
  const active = c.sales.filter((s) => !s.voidedAt);
  const spent = active.reduce((a, s) => a.plus(s.total), new Prisma.Decimal(0));
  const pieces = active.reduce((a, s) => a + s.lines.filter((l) => l.direction === "OUT").reduce((b, l) => b + l.quantity, 0), 0);
  return { ...c, stats: { purchases: active.length, spent: spent.toFixed(2), pieces } };
}

export type CustomerOption = { id: string; number: number; name: string; email: string | null; phone: string | null; newsletter: boolean };

export function toOption(c: { id: string; number: number; firstName: string; lastName: string; email: string | null; phone: string | null; newsletter: boolean }): CustomerOption {
  return { id: c.id, number: c.number, name: fullName(c), email: c.email, phone: c.phone, newsletter: c.newsletter };
}

/** Ricerca veloce per la cassa. */
export async function searchCustomers(db: Db, q: string): Promise<CustomerOption[]> {
  if (q.trim().length < 2) return [];
  const rows = await db.customer.findMany({ where: where({ q }), orderBy: [{ lastName: "asc" }, { firstName: "asc" }], take: 8 });
  return rows.map(toOption);
}
