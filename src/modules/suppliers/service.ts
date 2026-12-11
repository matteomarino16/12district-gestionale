import { z } from "zod";
import { DomainError } from "@/lib/action-result";
import { audit } from "@/lib/audit";
import type { Db, DbTx } from "@/lib/db/client";
import { isUniqueViolation } from "@/lib/db/errors";
import { optionalEmail, optionalText, requiredText } from "@/lib/validation/common";

export const supplierInputSchema = z.object({
  name: requiredText("Nome", 120),
  type: optionalText(60),
  vatNumber: optionalText(30),
  phone: optionalText(40),
  email: optionalEmail,
  notes: optionalText(2000),
});
export type SupplierInput = z.infer<typeof supplierInputSchema>;

export const SUPPLIER_TYPES = ["Brand", "Grossista", "Distributore", "Produttore", "Agente", "Outlet / stock"];

export async function createSupplier(db: DbTx, userId: string, input: SupplierInput) {
  try {
    const s = await db.supplier.create({ data: input });
    await audit(db, { userId, action: "supplier.create", entityType: "Supplier", entityId: s.id, summary: s.name });
    return s;
  } catch (err) {
    if (isUniqueViolation(err)) throw new DomainError("Esiste già un fornitore con questo nome.", { name: ["Nome già usato"] });
    throw err;
  }
}

export async function updateSupplier(db: Db, userId: string, id: string, input: SupplierInput) {
  try {
    await db.supplier.update({ where: { id }, data: input });
    await audit(db, { userId, action: "supplier.update", entityType: "Supplier", entityId: id });
  } catch (err) {
    if (isUniqueViolation(err)) throw new DomainError("Esiste già un fornitore con questo nome.", { name: ["Nome già usato"] });
    throw err;
  }
}

export async function listSuppliers(db: Db) {
  return db.supplier.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { products: true, documents: true } } },
  });
}

export async function supplierOptions(db: Db) {
  return db.supplier.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, type: true } });
}
