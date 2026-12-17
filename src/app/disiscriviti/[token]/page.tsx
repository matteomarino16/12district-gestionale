import type { Metadata } from "next";
import Image from "next/image";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db/client";
import { getEnv } from "@/lib/env";
import { uuid } from "@/lib/validation/common";
import { unsubscribe } from "@/modules/customers/service";

export const metadata: Metadata = { title: "Disiscrizione newsletter", robots: { index: false } };

/**
 * Pagina pubblica del link "non voglio più ricevere queste mail".
 * La disiscrizione avviene solo premendo il pulsante (POST): i programmi antispam che aprono i link non disiscrivono nessuno.
 */
export default async function UnsubscribePage({ params, searchParams }: PageProps<"/disiscriviti/[token]">) {
  const { token } = await params;
  const done = (await searchParams).fatto === "1";
  const store = getEnv().STORE_NAME;
  const valid = uuid.safeParse(token).success && (await prisma.customer.count({ where: { unsubscribeToken: token } })) > 0;

  async function confirm() {
    "use server";
    if (uuid.safeParse(token).success) await unsubscribe(prisma, token);
    redirect(`/disiscriviti/${token}?fatto=1`);
  }

  return (
    <main className="flex min-h-svh items-center justify-center p-4">
      <div className="glass w-full max-w-md rounded-3xl p-8 text-center">
        <Image src="/brand/logo-12district.png" alt={store} width={640} height={644} className="mx-auto mb-6 h-auto w-24 dark:invert" />
        {!valid ? (
          <>
            <h1 className="mb-2 text-xl font-semibold">Link non valido</h1>
            <p className="text-sm text-muted-foreground">Il link è scaduto o è quello di una mail di prova. Per non ricevere più le nostre mail, rispondi a una di esse o chiedici in negozio.</p>
          </>
        ) : done ? (
          <>
            <h1 className="mb-2 text-xl font-semibold">Fatto</h1>
            <p className="text-sm text-muted-foreground">Non riceverai più la newsletter di {store}. Se cambi idea, chiedici in negozio di iscriverti di nuovo.</p>
          </>
        ) : (
          <>
            <h1 className="mb-2 text-xl font-semibold">Non vuoi più ricevere le nostre mail?</h1>
            <p className="mb-6 text-sm text-muted-foreground">Premi il pulsante e verrai tolto dalla newsletter di {store}.</p>
            <form action={confirm}>
              <button type="submit" className="h-11 w-full rounded-full bg-primary px-6 font-medium text-primary-foreground">
                Disiscrivimi
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
