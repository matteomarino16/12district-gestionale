import "server-only";
import { DomainError } from "@/lib/action-result";
import { audit } from "@/lib/audit";
import type { Db } from "@/lib/db/client";
import { deletePhoto, savePhoto } from "@/lib/storage/photos";

export const MAX_PHOTOS = 10;
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

export type PhotoUpload = { bytes: Buffer; contentType: string; width: number | null; height: number | null };

/** Aggiunge una foto in fondo alla galleria dell'articolo. */
export async function addProductImage(db: Db, userId: string, productId: string, photo: PhotoUpload): Promise<void> {
  if (!TYPES.includes(photo.contentType)) throw new DomainError("Formato non supportato: usa JPG, PNG o WebP.");
  if (photo.bytes.length === 0) throw new DomainError("La foto è vuota.");
  if (photo.bytes.length > MAX_PHOTO_BYTES) throw new DomainError("Foto troppo grande (massimo 4 MB).");
  const product = await db.product.findUnique({ where: { id: productId }, select: { internalCode: true, _count: { select: { images: true } } } });
  if (!product) throw new DomainError("Articolo non trovato.");
  if (product._count.images >= MAX_PHOTOS) throw new DomainError(`Puoi caricare al massimo ${MAX_PHOTOS} foto per articolo.`);
  const stored = await savePhoto(photo.bytes, photo.contentType, product.internalCode.replace(/[^\w-]/g, "_"));
  const last = await db.productImage.aggregate({ where: { productId }, _max: { position: true } });
  await db.productImage.create({
    data: { productId, url: stored.url, pathname: stored.pathname, position: (last._max.position ?? -1) + 1, width: photo.width, height: photo.height },
  });
  await audit(db, { userId, action: "product.photo.add", entityType: "Product", entityId: productId, summary: product.internalCode });
}

export async function deleteProductImage(db: Db, userId: string, imageId: string): Promise<string> {
  const img = await db.productImage.findUnique({ where: { id: imageId } });
  if (!img) throw new DomainError("Foto non trovata.");
  await db.productImage.delete({ where: { id: imageId } });
  await deletePhoto(img.pathname);
  await audit(db, { userId, action: "product.photo.delete", entityType: "Product", entityId: img.productId, summary: img.pathname });
  return img.productId;
}

/** Sposta la foto in prima posizione (copertina su Shopify). */
export async function makeCoverImage(db: Db, userId: string, imageId: string): Promise<string> {
  const img = await db.productImage.findUnique({ where: { id: imageId } });
  if (!img) throw new DomainError("Foto non trovata.");
  const all = await db.productImage.findMany({ where: { productId: img.productId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
  const ordered = [img, ...all.filter((i) => i.id !== img.id)];
  await db.$transaction(ordered.map((i, position) => db.productImage.update({ where: { id: i.id }, data: { position } })));
  await audit(db, { userId, action: "product.photo.cover", entityType: "Product", entityId: img.productId, summary: img.pathname });
  return img.productId;
}

export function listProductImages(db: Db, productId: string) {
  return db.productImage.findMany({ where: { productId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
}
