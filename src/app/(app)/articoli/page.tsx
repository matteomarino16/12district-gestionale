import type { Metadata } from "next";
import Link from "next/link";
import { DownloadIcon, PlusIcon, ShirtIcon } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { ShopifySyncButton } from "@/components/shopify/shopify-buttons";
import { PageHeader } from "@/components/layout/page-header";
import { ProductsTable } from "@/components/products/products-table";
import { ListToolbar } from "@/components/tables/list-toolbar";
import { Pagination } from "@/components/tables/pagination";
import { buttonVariants } from "@/components/ui/button";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { requireUser } from "@/lib/auth/dal";
import { prisma } from "@/lib/db/client";
import { buildQuery, param, parseListParams, pickEnum } from "@/lib/list-params";
import { listProducts, PRODUCT_SORTS, productFacets, type ProductFilters } from "@/modules/products/service";
import { supplierOptions } from "@/modules/suppliers/service";

export const metadata: Metadata = { title: "Articoli" };

const YES_NO = ["si", "no"] as const;

export default async function ProductsPage({ searchParams }: PageProps<"/articoli">) {
  await requireUser();
  const sp = await searchParams;
  const params = parseListParams(sp, PRODUCT_SORTS, "createdAt", "desc");
  const filters: ProductFilters = {
    sector: param(sp, "settore"),
    season: param(sp, "stagione"),
    size: param(sp, "taglia"),
    color: param(sp, "colore"),
    sold: pickEnum(param(sp, "venduto"), YES_NO),
    online: pickEnum(param(sp, "online"), YES_NO),
    shopify: pickEnum(param(sp, "shopify"), YES_NO),
    supplierId: param(sp, "fornitore"),
    archived: param(sp, "archiviati") === "1",
  };
  const [result, facets, suppliers] = await Promise.all([listProducts(prisma, params, filters), productFacets(prisma), supplierOptions(prisma)]);
  const exportQuery = buildQuery(sp, { page: undefined, size: undefined });

  const actions = (
    <>
      <ShopifySyncButton ids={[]} label="Carica gli spuntati su Shopify" />
      <a href={`/api/shopify-export${exportQuery}`} className={buttonVariants({ variant: "outline" })}>
        <DownloadIcon /> CSV Shopify
      </a>
      <Link href="/articoli/nuovo" className={buttonVariants()}>
        <PlusIcon /> Nuovo articolo
      </Link>
    </>
  );

  const select = (name: string, label: string, values: string[], current?: string) => (
    <NativeSelect name={name} defaultValue={current ?? ""} aria-label={label}>
      <NativeSelectOption value="">{label}</NativeSelectOption>
      {values.map((v) => (
        <NativeSelectOption key={v} value={v}>
          {v}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
  const yesNo = (name: string, label: string, current?: string) => (
    <NativeSelect name={name} defaultValue={current ?? ""} aria-label={label}>
      <NativeSelectOption value="">{label}</NativeSelectOption>
      <NativeSelectOption value="si">{label}: sì</NativeSelectOption>
      <NativeSelectOption value="no">{label}: no</NativeSelectOption>
    </NativeSelect>
  );

  return (
    <>
      <PageHeader title="Articoli" description={`${result.total} articoli · codice interno, codice articolo, barcode o descrizione`} actions={actions} />
      <ListToolbar q={params.q} placeholder="Codice interno, codice articolo, barcode, descrizione…" resetHref="/articoli">
        {select("settore", "Settore", facets.sectors, filters.sector)}
        {select("stagione", "Stagione", facets.seasons, filters.season)}
        {select("taglia", "Taglia", facets.sizes, filters.size)}
        {select("colore", "Colore", facets.colors, filters.color)}
        {yesNo("venduto", "Venduto", filters.sold)}
        {yesNo("online", "Online", filters.online)}
        {yesNo("shopify", "Shopify", filters.shopify)}
        <NativeSelect name="fornitore" defaultValue={filters.supplierId ?? ""} aria-label="Fornitore">
          <NativeSelectOption value="">Fornitore</NativeSelectOption>
          {suppliers.map((s) => (
            <NativeSelectOption key={s.id} value={s.id}>
              {s.name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <NativeSelect name="archiviati" defaultValue={filters.archived ? "1" : ""} aria-label="Archiviati">
          <NativeSelectOption value="">Attivi</NativeSelectOption>
          <NativeSelectOption value="1">Archiviati</NativeSelectOption>
        </NativeSelect>
      </ListToolbar>
      {result.total === 0 ? (
        <EmptyState
          icon={ShirtIcon}
          title={params.q || Object.values(filters).some((v) => v) ? "Nessun articolo corrisponde ai filtri" : "Nessun articolo"}
          description="Crea un articolo con colori e taglie, oppure caricalo da una bolla/fattura."
          action={
            <Link href="/articoli/nuovo" className={buttonVariants()}>
              <PlusIcon /> Nuovo articolo
            </Link>
          }
        />
      ) : (
        <>
          <ProductsTable rows={result.items} header={null} />
          <Pagination page={result.page} pageCount={result.pageCount} total={result.total} pageSize={result.pageSize} searchParams={sp} />
        </>
      )}
    </>
  );
}
