import type { Metadata } from "next";
import { Pos } from "@/components/cassa/pos";
import { PageHeader } from "@/components/layout/page-header";
import { requireUser } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "Cassa" };

export default async function CassaPage() {
  await requireUser();
  return (
    <>
      <PageHeader title="Cassa" description="Vendita, cambio e reso: spara i barcode con la pistola o usa la fotocamera" />
      <Pos />
    </>
  );
}
