"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ImagePlusIcon, Loader2Icon, StarIcon, Trash2Icon } from "lucide-react";
import { toast } from "sonner";
import { ConfirmAction } from "@/components/common/confirm-action";
import { Button } from "@/components/ui/button";
import { deleteProductImageAction, makeCoverImageAction, uploadProductImageAction } from "@/modules/products/image-actions";

export type PhotoItem = { id: string; url: string; shopifyMediaId: string | null };

/** Lato lungo massimo: abbastanza per lo zoom sul sito, leggero da caricare. */
const MAX_SIDE = 2048;
const MAX_PHOTOS = 10;

/** Ridimensiona e converte in JPEG nel browser (anche le foto HEIC dell'iPhone arrivano già convertite da Safari). */
export async function preparePhoto(file: Blob): Promise<{ blob: Blob; width: number; height: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.fillStyle = "#fff"; // i PNG trasparenti diventano su fondo bianco
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
  if (!blob) throw new Error("toBlob");
  return { blob, width, height };
}

export function ProductPhotos({ productId, photos }: { productId: string; photos: PhotoItem[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [pending, start] = useTransition();

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    const list = [...files].slice(0, Math.max(0, MAX_PHOTOS - photos.length));
    if (list.length < files.length) toast.warning(`Massimo ${MAX_PHOTOS} foto per articolo: alcune non sono state caricate.`);
    let added = 0;
    for (const [i, file] of list.entries()) {
      setUploading(`Carico la foto ${i + 1} di ${list.length}…`);
      try {
        const { blob, width, height } = await preparePhoto(file);
        const fd = new FormData();
        fd.set("productId", productId);
        fd.set("photo", new File([blob], "foto.jpg", { type: "image/jpeg" }));
        fd.set("width", String(width));
        fd.set("height", String(height));
        const res = await uploadProductImageAction(fd);
        if (!res.ok) toast.error(`${file.name}: ${res.error}`);
        else added++;
      } catch {
        toast.error(`${file.name}: non riesco a leggere questa immagine.`);
      }
    }
    setUploading(null);
    if (input.current) input.current.value = "";
    if (added > 0) toast.success(added === 1 ? "Foto aggiunta" : `${added} foto aggiunte`);
    router.refresh();
  }

  const cover = (id: string) =>
    start(async () => {
      const res = await makeCoverImageAction(id);
      if (!res.ok) toast.error(res.error);
      else router.refresh();
    });

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {photos.map((p, i) => (
          <figure key={p.id} className="group relative overflow-hidden rounded-2xl border bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element -- foto da Vercel Blob, già ridimensionate */}
            <img src={p.url} alt={`Foto ${i + 1}`} className="aspect-square w-full object-cover" loading="lazy" />
            {i === 0 && <span className="absolute top-2 left-2 rounded-full bg-background/90 px-2 py-0.5 text-xs font-medium">Copertina</span>}
            <div className="absolute inset-x-2 bottom-2 flex justify-end gap-1">
              {i > 0 && (
                <Button size="icon-sm" variant="secondary" disabled={pending} onClick={() => cover(p.id)} aria-label="Usa come copertina" title="Usa come copertina">
                  <StarIcon />
                </Button>
              )}
              <ConfirmAction
                trigger={<><Trash2Icon /><span className="sr-only">Elimina foto</span></>}
                triggerVariant="default"
                title="Eliminare questa foto?"
                description="La foto viene tolta dal gestionale. Su Shopify sparisce al prossimo «Carica su Shopify»."
                confirmLabel="Elimina foto"
                action={async () => {
                  const res = await deleteProductImageAction(p.id);
                  if (res.ok) router.refresh();
                  return res;
                }}
              />
            </div>
          </figure>
        ))}
        {photos.length < MAX_PHOTOS && (
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={uploading !== null}
            className="flex aspect-square flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed text-sm text-muted-foreground transition hover:border-foreground/40 hover:text-foreground disabled:opacity-60"
          >
            {uploading ? <Loader2Icon className="size-6 animate-spin" /> : <ImagePlusIcon className="size-6" />}
            {uploading ?? "Aggiungi foto"}
          </button>
        )}
      </div>
      <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => upload(e.target.files)} />
      <p className="text-xs text-muted-foreground">
        La prima foto è la copertina sul sito. Le foto vengono rimpicciolite automaticamente (lato lungo {MAX_SIDE} px) e partono verso Shopify con «Carica su Shopify».
      </p>
    </div>
  );
}
