/** Applica db/schema.sql a Neon: `npm run db:migrate`. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { neon } from "@neondatabase/serverless";
import { loadEnv, REPO_ROOT, safeMessage } from "./scriptEnv";

async function main() {
  loadEnv();
  const name = process.env.DATABASE_URL_UNPOOLED?.trim() ? "DATABASE_URL_UNPOOLED" : "DATABASE_URL";
  const url = process.env[name]?.trim();
  if (!url) throw new Error("DATABASE_URL assente: inserirla in .env.local (vedere .env.example)");

  const schema = await readFile(path.join(REPO_ROOT, "db", "schema.sql"), "utf8");
  // Il driver HTTP accetta una sola istruzione per query.
  const statements = schema
    .replace(/--.*$/gm, "")
    .split(";")
    .map((statement) => statement.trim())
    .filter(Boolean);

  const sql = neon(url);
  console.log(`Migrazione tramite ${name}: ${statements.length} istruzioni in un'unica transazione.`);
  await sql.transaction(statements.map((statement) => sql.query(statement)));
  console.log("Schema aggiornato.");
}

main().catch((error: unknown) => {
  const message = safeMessage(error);
  console.error(`Migrazione annullata, nessuna modifica applicata. ${message}`);
  if (/extension|type "vector"/i.test(message)) {
    console.error("Attivare pgvector sul branch Neon (CREATE EXTENSION vector) e ripetere: vedere db/schema.sql.");
  }
  process.exitCode = 1;
});
