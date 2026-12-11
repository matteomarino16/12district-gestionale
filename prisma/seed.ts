/**
 * Dati dimostrativi FACOLTATIVI per provare il gestionale: `npm run db:seed`.
 * Non eseguire sul database di produzione con dati reali (inserisce articoli di prova).
 */
import "dotenv/config";
import { createPrismaClient } from "@/lib/db/client";
import { seedDemo } from "./demo";

const db = createPrismaClient();

seedDemo(db)
  .then((r) => console.log(r))
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
