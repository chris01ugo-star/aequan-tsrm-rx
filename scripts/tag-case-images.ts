/**
 * Associa lastre già caricate a un caso: scrive soltanto case_code e projection in rx_images.
 * Senza --apply legge il database e mostra le modifiche. Uso: `npm run images:tag -- --map <file.json>`.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { CASES } from "@/data/cases";
import { getSql } from "@/lib/db";
import { loadEnv, REPO_ROOT, safeMessage } from "./scriptEnv";
import { parseMapping, planTags, type TagRow } from "./tagCore";

async function main() {
  const { values } = parseArgs({
    options: { map: { type: "string" }, "dry-run": { type: "boolean" }, apply: { type: "boolean" } },
  });
  if (!values.map) throw new Error("Uso: npm run images:tag -- --map <file.json> [--dry-run | --apply]");
  if (values.apply && values["dry-run"]) throw new Error("--apply e --dry-run si escludono a vicenda");

  const mapping = JSON.parse(await readFile(path.resolve(values.map), "utf8")) as unknown;
  const { clinical, tags } = parseMapping(mapping, CASES);
  loadEnv();
  const sql = getSql();
  if (!sql) throw new Error("DATABASE_URL assente in .env.local (vedere .env.example)");

  const ids = tags.map((tag) => tag.id);
  const rows = (await sql`
    SELECT id, case_code, projection, district, modality, folder_path, original_filename, width, height, sha256, is_active
    FROM rx_images
    WHERE id = ANY(${ids}::uuid[]) OR case_code = ${clinical.pseudoId}
  `) as TagRow[];
  const { plan, errors } = planTags(clinical, tags, rows);

  console.log(`${values.apply ? "SCRITTURA" : "PROVA senza scrittura"}: ${clinical.id} (${clinical.pseudoId}), ${clinical.title}`);
  for (const { id, projection, row, changed } of plan) {
    // L'impronta è quella del file originale: se coincide, la lastra è la stessa già usata dal caso per questa proiezione.
    const url = clinical.builtInImages?.[projection];
    const local = url ? await readFile(path.join(REPO_ROOT, "public", url)).catch(() => null) : null;
    const same = local !== null && createHash("sha256").update(local).digest("hex") === row.sha256;
    console.log(`
${id}
  file:        ${[row.folder_path, row.original_filename].filter(Boolean).join("/")} (${row.width}×${row.height})
  case_code:   ${row.case_code ?? "NULL"} -> ${clinical.pseudoId}
  projection:  ${row.projection ?? "NULL"} -> ${projection}${changed ? "" : "  (già corretta)"}
  confronto:   ${same ? "IDENTICA" : "DIVERSA"} rispetto a public${url}`);
  }
  if (errors.length > 0) throw new Error(`Nessuna modifica scritta.\n  - ${errors.join("\n  - ")}`);

  const changes = plan.filter((item) => item.changed);
  if (!values.apply) {
    console.log(`\nDa aggiornare: ${changes.length} su ${plan.length}. Per scrivere, ripetere il comando con --apply.`);
    return;
  }
  if (changes.length === 0) {
    console.log("\nNessuna modifica necessaria.");
    return;
  }
  // Un'unica istruzione: aggiorna tutte le lastre oppure nessuna.
  const updated = await sql`
    UPDATE rx_images AS image
    SET case_code = ${clinical.pseudoId}, projection = tag.projection
    FROM unnest(${changes.map((item) => item.id)}::uuid[], ${changes.map((item) => item.projection)}::text[]) AS tag(id, projection)
    WHERE image.id = tag.id AND image.is_active
      AND (image.case_code IS NULL OR image.case_code = ${clinical.pseudoId})
    RETURNING image.id
  `;
  console.log(`\nAggiornate: ${updated.length} su ${changes.length}.`);
  if (updated.length !== changes.length) throw new Error("Alcune lastre sono cambiate durante l'operazione: ripetere con --dry-run");
}

main().catch((error: unknown) => {
  console.error(safeMessage(error));
  process.exitCode = 1;
});
