import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { SupplierForm, SupplierRowEdit } from "@/components/suppliers/supplier-form";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { listSuppliers, SUPPLIER_TYPES } from "@/modules/suppliers/service";

export const metadata: Metadata = { title: "Fornitori" };

export default async function SuppliersPage() {
  await requireUser();
  const suppliers = await listSuppliers(prisma);
  const types = [...new Set([...SUPPLIER_TYPES, ...suppliers.map((s) => s.type).filter((t): t is string => !!t)])];
  return (
    <>
      <PageHeader title="Fornitori" description="Brand, grossisti e distributori da cui arriva la merce" />
      <div className="glass mb-6 rounded-3xl p-5">
        <h2 className="mb-3 text-sm font-semibold">Nuovo fornitore</h2>
        <SupplierForm types={types} />
      </div>
      {suppliers.length > 0 && (
        <div className="glass overflow-x-auto rounded-3xl">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nome</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead className="hidden md:table-cell">Contatti</TableHead>
                <TableHead className="text-right">Articoli</TableHead>
                <TableHead className="text-right">Documenti</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {suppliers.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="font-medium">{s.name}</TableCell>
                  <TableCell>{s.type ?? "—"}</TableCell>
                  <TableCell className="hidden text-sm md:table-cell">{[s.vatNumber && `P.IVA ${s.vatNumber}`, s.phone, s.email].filter(Boolean).join(" · ") || "—"}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    <Link href={`/articoli?fornitore=${s.id}`} className="hover:underline">
                      {s._count.products}
                    </Link>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{s._count.documents}</TableCell>
                  <TableCell className="text-right">
                    <SupplierRowEdit supplier={s} types={types} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
