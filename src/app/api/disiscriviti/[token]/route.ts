import { prisma } from "@/lib/db/client";
import { uuid } from "@/lib/validation/common";
import { unsubscribe } from "@/modules/customers/service";

export const dynamic = "force-dynamic";

/** Disiscrizione con un clic dal pulsante dei programmi di posta (List-Unsubscribe-Post, RFC 8058). */
export async function POST(_request: Request, { params }: RouteContext<"/api/disiscriviti/[token]">) {
  const { token } = await params;
  if (uuid.safeParse(token).success) await unsubscribe(prisma, token);
  return new Response(null, { status: 204 });
}
