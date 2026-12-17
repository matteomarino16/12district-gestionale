import "server-only";
import { DomainError } from "@/lib/action-result";
import { audit } from "@/lib/audit";
import type { Db } from "@/lib/db/client";
import { getEnv } from "@/lib/env";
import { shopifyConfig, shopifyGraphql, type ShopifyConfig } from "@/lib/shopify/client";
import { compareSizes } from "@/modules/products/sizes";
import { descriptionToHtml, shopifyHandle } from "./format";
import { locationId } from "./location";
import { setAbsoluteStock } from "./stock";

const OPT_SIZE = "Taglia";
const OPT_COLOR = "Colore";

type ExistingVariant = { id: string; sku: string | null; selectedOptions: { name: string; value: string }[] };

let cachedPublication: string | null | undefined;

/** Canale "Negozio online": serve per rendere visibile il prodotto sul sito. Null se non accessibile. */
async function onlineStorePublication(cfg: ShopifyConfig): Promise<string | null> {
  if (cachedPublication !== undefined) return cachedPublication;
  try {
    const data = await shopifyGraphql<{ publications: { nodes: { id: string; name: string }[] } }>(cfg, `{ publications(first: 20) { nodes { id name } } }`);
    const pub = data.publications.nodes.find((p) => /online store|negozio online/i.test(p.name));
    cachedPublication = pub?.id ?? null;
  } catch {
    cachedPublication = null;
  }
  return cachedPublication;
}

async function existingVariants(cfg: ShopifyConfig, productId: string): Promise<ExistingVariant[] | null> {
  const data = await shopifyGraphql<{ product: { variants: { nodes: ExistingVariant[] } } | null }>(
    cfg,
    `query($id: ID!) { product(id: $id) { variants(first: 250) { nodes { id sku selectedOptions { name value } } } } }`,
    { id: productId },
  );
  return data.product ? data.product.variants.nodes : null;
}

const PRODUCT_SET = `
mutation SyncProduct($input: ProductSetInput!, $identifier: ProductSetIdentifiers) {
  productSet(input: $input, identifier: $identifier, synchronous: true) {
    product { id handle media(first: 50) { nodes { id } } variants(first: 250) { nodes { id sku inventoryItem { id } } } }
    userErrors { field message }
  }
}`;

const PUBLISH = `
mutation Publish($id: ID!, $publicationId: ID!) {
  publishablePublish(id: $id, input: [{ publicationId: $publicationId }]) { userErrors { message } }
}`;

export function shopifyConfigured(): boolean {
  return shopifyConfig() !== null;
}

export type SyncResult = { ok: true; handle: string; warning?: string } | { ok: false; error: string };

type ShopVariant = { id: string; sku: string | null; inventoryItem: { id: string } | null };

/** Carica (o aggiorna) un articolo su Shopify con taglie, colori, prezzi, barcode e quantità. */
export async function syncProductToShopify(db: Db, userId: string, productId: string): Promise<SyncResult> {
  const cfg = shopifyConfig();
  if (!cfg) return { ok: false, error: "Shopify non è ancora collegato: mancano le credenziali (vedi Impostazioni → Shopify)." };
  const p = await db.product.findUnique({
    where: { id: productId },
    include: { variants: true, images: { orderBy: [{ position: "asc" }, { createdAt: "asc" }] } },
  });
  if (!p) return { ok: false, error: "Articolo non trovato." };
  try {
    if (p.variants.length === 0) throw new DomainError("L'articolo non ha taglie/colori.");
    const variants = [...p.variants].sort((a, b) => a.color.localeCompare(b.color, "it") || compareSizes(a.size, b.size));
    const sizes = [...new Set(variants.map((v) => v.size))].sort(compareSizes);
    const colors = [...new Set(variants.map((v) => v.color))];
    const location = await locationId(cfg);

    // Varianti già su Shopify: si riusano (stesso id) così non si perdono storico e foto collegate.
    let shopId = p.shopifyProductId;
    let existing: ExistingVariant[] = [];
    if (shopId) {
      const found = await existingVariants(cfg, shopId);
      if (found) existing = found;
      else shopId = null; // cancellato su Shopify: si ricrea
    }
    const legacySku = (v: { color: string; size: string }) => `${p.internalCode}-${v.color}-${v.size}`.replace(/\s+/g, "");
    const match = (v: (typeof variants)[number]) =>
      existing.find((e) => e.id === v.shopifyVariantId) ??
      existing.find((e) => e.sku === v.barcode) ??
      existing.find((e) => e.sku === legacySku(v)) ??
      existing.find((e) => {
        const o = Object.fromEntries(e.selectedOptions.map((x) => [x.name, x.value]));
        return o[OPT_SIZE] === v.size && o[OPT_COLOR]?.toLowerCase() === v.color.toLowerCase();
      });

    const env = getEnv();
    const input: Record<string, unknown> = {
      title: p.shopifyTitle?.trim() || p.description,
      vendor: p.brand ?? env.STORE_NAME,
      productType: p.sector ?? "",
      tags: [p.sector, p.season, p.brand].filter((t): t is string => Boolean(t)),
      status: p.online ? "ACTIVE" : "DRAFT",
      productOptions: [
        { name: OPT_SIZE, position: 1, values: sizes.map((name) => ({ name })) },
        { name: OPT_COLOR, position: 2, values: colors.map((name) => ({ name })) },
      ],
      variants: variants.map((v) => {
        const prev = match(v);
        return {
          ...(prev ? { id: prev.id } : {}),
          optionValues: [
            { optionName: OPT_SIZE, name: v.size },
            { optionName: OPT_COLOR, name: v.color },
          ],
          price: p.salePrice.toFixed(2),
          sku: v.barcode,
          barcodes: [{ value: v.barcode }],
          inventoryPolicy: "DENY",
          inventoryItem: { cost: p.costPrice.toFixed(2), tracked: true },
          // Le quantità si scrivono solo per le varianti nuove: per quelle già su Shopify viaggiano
          // come variazioni (vendite, carichi…) o con "Aggiorna tutto", così non si sovrascrivono
          // gli ordini online arrivati nel frattempo.
          ...(prev ? {} : { inventoryQuantities: [{ locationId: location, name: "available", quantity: Math.max(v.stock, 0) }] }),
        };
      }),
    };
    // La descrizione si invia solo se compilata, per non cancellare quella scritta su Shopify.
    if (p.shopifyDescription?.trim()) input.descriptionHtml = descriptionToHtml(p.shopifyDescription);
    if (!shopId) input.handle = shopifyHandle(p.description, p.internalCode);

    // Foto: Shopify le scarica dall'indirizzo pubblico. Quelle già caricate si richiamano per id
    // (niente doppioni). Se nel gestionale non ci sono foto, non si tocca la galleria su Shopify.
    const images = p.images.filter((img) => img.shopifyMediaId || img.url.startsWith("https://"));
    const skippedPhotos = p.images.length - images.length;
    if (images.length > 0) {
      const title = (input.title as string) || p.description;
      input.files = images.map((img, i) =>
        img.shopifyMediaId
          ? { id: img.shopifyMediaId }
          : { originalSource: img.url, contentType: "IMAGE", alt: images.length > 1 ? `${title} – foto ${i + 1}` : title },
      );
    }

    const data = await shopifyGraphql<{ productSet: { product: { id: string; handle: string; media: { nodes: { id: string }[] }; variants?: { nodes: ShopVariant[] } } | null; userErrors: { field: string[] | null; message: string }[] } }>(
      cfg,
      PRODUCT_SET,
      { input, identifier: shopId ? { id: shopId } : { handle: input.handle } },
    );
    const errors = data.productSet.userErrors;
    if (errors.length > 0 || !data.productSet.product) {
      throw new DomainError(`Shopify: ${errors.map((e) => e.message).join("; ").slice(0, 300) || "caricamento non riuscito"}`);
    }
    const product = data.productSet.product;

    // Shopify restituisce le foto nello stesso ordine: si salva l'id per i prossimi caricamenti.
    if (images.length > 0 && product.media?.nodes.length === images.length) {
      await db.$transaction(images.map((img, i) => db.productImage.update({ where: { id: img.id }, data: { shopifyMediaId: product.media.nodes[i].id } })));
    }

    // Collegamento varianti gestionale ↔ Shopify (per inviare poi vendite e carichi come variazioni).
    const newlyLinked: string[] = [];
    for (const sv of product.variants?.nodes ?? []) {
      const own = variants.find((v) => v.barcode === sv.sku);
      if (!own || !sv.inventoryItem) continue;
      if (own.shopifyInventoryItemId !== sv.inventoryItem.id || own.shopifyVariantId !== sv.id) {
        await db.productVariant.update({ where: { id: own.id }, data: { shopifyVariantId: sv.id, shopifyInventoryItemId: sv.inventoryItem.id } });
      }
      if (!own.shopifyLinkedAt || own.shopifyInventoryItemId !== sv.inventoryItem.id) newlyLinked.push(own.id);
    }
    let warning: string | undefined;
    // Varianti appena collegate: si allinea la quantità alla giacenza del gestionale.
    if (newlyLinked.length) {
      try {
        await setAbsoluteStock(db, newlyLinked);
      } catch (err) {
        warning = `Caricato, ma le quantità non sono state allineate (${err instanceof DomainError ? err.message : "errore"}): premi "Aggiorna tutto" nella pagina Shopify.`;
      }
    }
    if (skippedPhotos > 0) warning ??= `${skippedPhotos} foto salvate solo su questo computer non sono state inviate (serve il gestionale online).`;
    if (p.online) {
      const pub = await onlineStorePublication(cfg);
      if (!pub) warning = "Caricato, ma non ho potuto pubblicarlo sul Negozio online (manca il permesso pubblicazioni): pubblicalo da Shopify.";
      else {
        const res = await shopifyGraphql<{ publishablePublish: { userErrors: { message: string }[] } }>(cfg, PUBLISH, { id: product.id, publicationId: pub });
        if (res.publishablePublish.userErrors.length) warning = `Caricato, ma non pubblicato sul Negozio online: ${res.publishablePublish.userErrors[0].message}`;
      }
    }

    await db.product.update({
      where: { id: p.id },
      data: { shopifyProductId: product.id, shopifySyncedAt: new Date(), shopifyError: warning ?? null, shopifySync: true },
    });
    await audit(db, { userId, action: "shopify.sync", entityType: "Product", entityId: p.id, summary: product.handle });
    return { ok: true, handle: product.handle, warning };
  } catch (err) {
    const message = err instanceof DomainError ? err.message : "Errore imprevisto durante il caricamento su Shopify.";
    if (!(err instanceof DomainError)) console.error("Shopify sync", err);
    await db.product.update({ where: { id: p.id }, data: { shopifyError: message } });
    return { ok: false, error: message };
  }
}

/** Prova di collegamento: nome del negozio e sede di magazzino. */
export async function testShopifyConnection(): Promise<{ ok: true; shop: string; location: string } | { ok: false; error: string }> {
  const cfg = shopifyConfig();
  if (!cfg) return { ok: false, error: "Credenziali Shopify non impostate." };
  try {
    const data = await shopifyGraphql<{ shop: { name: string }; locations: { nodes: { name: string }[] } }>(
      cfg,
      `{ shop { name } locations(first: 1, query: "active:true") { nodes { name } } }`,
    );
    return { ok: true, shop: data.shop.name, location: data.locations.nodes[0]?.name ?? "—" };
  } catch (err) {
    return { ok: false, error: err instanceof DomainError ? err.message : "Errore imprevisto." };
  }
}
