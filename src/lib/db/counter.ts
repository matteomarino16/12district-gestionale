import type { DbTx } from "@/lib/db/client";

/** Incrementa atomicamente un contatore e restituisce il nuovo valore. */
export async function nextCounter(db: DbTx, name: string, by = 1): Promise<number> {
  const rows = await db.$queryRaw<{ value: number }[]>`
    INSERT INTO "Counter" ("name", "value") VALUES (${name}, ${by})
    ON CONFLICT ("name") DO UPDATE SET "value" = "Counter"."value" + ${by}
    RETURNING "value"`;
  return rows[0].value;
}
