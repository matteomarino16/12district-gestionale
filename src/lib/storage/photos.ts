import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { del, put } from "@vercel/blob";
import { getEnv } from "@/lib/env";

/** Cartella usata in locale quando Vercel Blob non è configurato. */
const LOCAL_DIR = path.resolve("./storage/foto");
const LOCAL_PREFIX = "local:";
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export type StoredPhoto = { url: string; pathname: string };

function blobEnabled(): boolean {
  return Boolean(getEnv().BLOB_READ_WRITE_TOKEN);
}

/** Salva una foto e restituisce l'indirizzo pubblico. */
export async function savePhoto(bytes: Buffer, contentType: string, folder: string): Promise<StoredPhoto> {
  const name = `${randomUUID()}.${EXT[contentType] ?? "jpg"}`;
  if (blobEnabled()) {
    const blob = await put(`articoli/${folder}/${name}`, bytes, { access: "public", contentType, addRandomSuffix: false, cacheControlMaxAge: 31536000 });
    return { url: blob.url, pathname: blob.pathname };
  }
  await mkdir(LOCAL_DIR, { recursive: true });
  await writeFile(path.join(LOCAL_DIR, name), bytes);
  return { url: `/api/foto/${name}`, pathname: `${LOCAL_PREFIX}${name}` };
}

export async function deletePhoto(pathname: string): Promise<void> {
  try {
    if (pathname.startsWith(LOCAL_PREFIX)) await unlink(path.join(LOCAL_DIR, path.basename(pathname.slice(LOCAL_PREFIX.length))));
    else if (blobEnabled()) await del(pathname);
  } catch (err) {
    // Una foto già sparita non deve bloccare la cancellazione dal gestionale.
    console.error("Cancellazione foto", err);
  }
}

/** Solo in locale: legge una foto salvata in storage/foto. */
export async function readLocalPhoto(file: string): Promise<{ bytes: Buffer; contentType: string } | null> {
  const safe = path.basename(file);
  if (!/^[\w-]+\.(jpg|png|webp)$/.test(safe)) return null;
  try {
    const bytes = await readFile(path.join(LOCAL_DIR, safe));
    const ext = safe.split(".").pop()!;
    return { bytes, contentType: ext === "jpg" ? "image/jpeg" : `image/${ext}` };
  } catch {
    return null;
  }
}
