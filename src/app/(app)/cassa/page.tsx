import type { Metadata } from "next";
import { Pos } from "@/components/cassa/pos";
import { PageHeader } from "@/components/layout/page-header";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { param } from "@/lib/list-params";
import { uuid } from "@/lib/validation/common";
import { toOption } from "@/modules/customers/service";

export const metadata: Metadata = { title: "Cassa" };

export default async function CassaPage({ searchParams }: PageProps<"/cassa">) {
  await requireUser();
  const id = uuid.safeParse(param(await searchParams, "cliente"));
  const c = id.success ? await prisma.customer.findUnique({ where: { id: id.data } }) : null;
  return (
    <>
      <PageHeader title="Cassa" description="Vendita, cambio e reso: spara i barcode con la pistola o usa la fotocamera" />
      <Pos initialCustomer={c ? toOption(c) : null} key={c?.id ?? "none"} />
    </>
  );
}
