import { requireApiSession } from "@/lib/auth/dal";
import { readLocalPhoto } from "@/lib/storage/photos";

/** Foto degli articoli salvate in locale (quando Vercel Blob non è configurato). */
export async function GET(_req: Request, ctx: RouteContext<"/api/foto/[file]">) {
  const session = await requireApiSession();
  if (session instanceof Response) return session;
  const { file } = await ctx.params;
  const photo = await readLocalPhoto(file);
  if (!photo) return new Response("Foto non trovata", { status: 404 });
  return new Response(new Uint8Array(photo.bytes), { headers: { "Content-Type": photo.contentType, "Cache-Control": "private, max-age=86400" } });
}
