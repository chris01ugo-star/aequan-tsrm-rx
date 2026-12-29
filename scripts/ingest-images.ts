/**
 * Converte in WebP le immagini del docente (JPEG, PNG, TIFF) e, soltanto con --apply, le carica
 * nel bucket privato e le registra in rx_images. Uso: `npm run images:ingest -- --help`.
 */
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { getSql } from "@/lib/db";
import { checkBucket, deleteObject, isStorageConfigured, uploadBuffer } from "@/lib/storage";
import {
  DEFAULT_EXCLUDED_DIRS,
  EXTENSIONS,
  MODALITIES,
  runIngest,
  toSlashes,
  withRetry,
  type IngestOptions,
  type IngestReport,
  type IngestStore,
} from "./ingestCore";
import { loadEnv, REPO_ROOT, safeMessage } from "./scriptEnv";

const HELP = `Uso: npm run images:ingest -- --input "<cartella>" [opzioni]

  --input "<cartella>"       Cartella delle immagini, sottocartelle incluse (obbligatoria)
  --dry-run                  Converte in memoria senza caricare (comportamento predefinito)
  --apply                    Carica su S3 e registra su Postgres
  --exclude-dir "<nome>"     Cartella da escludere, a ogni livello; ripetibile o separata da virgole
                             (predefinita "${DEFAULT_EXCLUDED_DIRS.join(", ")}", sostituita se si usa l'opzione)
  --modality <MOD>           Solo una modalità: ${MODALITIES.join(", ")}
  --ext <.est>               Solo un'estensione: ${EXTENSIONS.join(", ")}
  --limit <N>                Elabora soltanto i primi N file, dopo i filtri
  --quality <1-100>          Qualità WebP (predefinita 85)
  --max-dim <px>             Lato massimo; se assente, nessun ridimensionamento
  --sample-out "<cartella>"  Salva originale e WebP affiancati per il confronto visivo
  --concurrency <N>          File elaborati in parallelo (predefinito 4)

Un file già registrato viene saltato anche se cambiano qualità o dimensioni:
scegliere questi valori con una prova prima di usare --apply.`;

const REPORT_PATH = path.join(REPO_ROOT, "ingest-report.json");
const GB = 1e9;

function integer(name: string, value: string | undefined, min: number, max: number): number | null {
  if (value === undefined) return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`--${name} richiede un numero intero tra ${min} e ${max}`);
  }
  return parsed;
}

function oneOf(name: string, value: string | undefined, allowed: string[]): string | null {
  if (value === undefined) return null;
  const found = allowed.find((item) => item.toLowerCase() === value.trim().toLowerCase());
  if (!found) throw new Error(`--${name} accetta: ${allowed.join(", ")}`);
  return found;
}

function isInside(child: string, parent: string): boolean {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function readOptions(): (IngestOptions & { apply: boolean }) | null {
  const { values } = parseArgs({
    options: {
      input: { type: "string" },
      "dry-run": { type: "boolean" },
      apply: { type: "boolean" },
      "exclude-dir": { type: "string", multiple: true },
      modality: { type: "string" },
      ext: { type: "string" },
      limit: { type: "string" },
      quality: { type: "string" },
      "max-dim": { type: "string" },
      "sample-out": { type: "string" },
      concurrency: { type: "string" },
      help: { type: "boolean" },
    },
  });
  if (values.help) return null;
  if (!values.input) throw new Error('--input "<cartella>" è obbligatorio');
  if (values.apply && values["dry-run"]) throw new Error("--apply e --dry-run si escludono a vicenda");
  const input = path.resolve(toSlashes(values.input));
  const sampleOut = values["sample-out"] ? path.resolve(toSlashes(values["sample-out"])) : null;
  if (sampleOut && isInside(sampleOut, input)) {
    throw new Error("--sample-out non può trovarsi dentro --input: i campioni verrebbero acquisiti alla prova successiva");
  }
  for (const folder of [input, sampleOut]) {
    if (folder && isInside(folder, REPO_ROOT)) {
      console.warn(`Attenzione: ${toSlashes(folder)} si trova dentro il repository. Tenere le immagini fuori da Git.`);
    }
  }
  return {
    input,
    apply: values.apply ?? false,
    limit: integer("limit", values.limit, 1, 1_000_000),
    quality: integer("quality", values.quality, 1, 100) ?? 85,
    maxDim: integer("max-dim", values["max-dim"], 1, 16_383),
    sampleOut,
    concurrency: integer("concurrency", values.concurrency, 1, 32) ?? 4,
    excludeDirs:
      values["exclude-dir"]?.flatMap((value) => value.split(",")).map((name) => name.trim()).filter(Boolean) ??
      DEFAULT_EXCLUDED_DIRS,
    modality: oneOf("modality", values.modality, MODALITIES),
    ext: oneOf("ext", values.ext, EXTENSIONS),
  };
}

/** Verifica database e bucket prima di iniziare e restituisce le operazioni reali. */
async function openStore(): Promise<IngestStore> {
  const sql = getSql();
  if (!sql || !isStorageConfigured()) {
    throw new Error("Variabili di database o storage assenti in .env.local (vedere .env.example)");
  }
  // Legge anche le colonne recenti: se manca la migrazione, si ferma prima di caricare.
  const rows = (await withRetry(
    () => sql`SELECT sha256, folder_path, original_filename, year, session, modality FROM rx_images`,
  ).catch((error: unknown) => {
    throw new Error(`Catalogo rx_images non leggibile: verificare DATABASE_URL ed eseguire npm run db:migrate. ${safeMessage(error)}`);
  })) as { sha256: string; folder_path: string; original_filename: string }[];
  await withRetry(checkBucket).catch((error: unknown) => {
    throw new Error(`Bucket non accessibile: verificare S3_BUCKET, endpoint, regione e credenziali. ${safeMessage(error)}`);
  });

  return {
    known: new Map(rows.map((row) => [row.sha256, row])),
    upload: (storageKey, body) => uploadBuffer(storageKey, body, "image/webp"),
    remove: deleteObject,
    async insert(record) {
      const inserted = await sql`
        INSERT INTO rx_images (
          id, storage_key, folder_path, original_filename, year, session, modality, district, projection,
          mime_type, width, height, bit_depth, original_bytes, compressed_bytes, sha256, metadata
        ) VALUES (
          ${record.id}::uuid, ${record.storageKey}, ${record.folder_path}, ${record.original_filename},
          ${record.year}, ${record.session}, ${record.modality}, ${record.district}, ${record.projection},
          'image/webp', ${record.width}, ${record.height}, ${record.bitDepth}, ${record.originalBytes},
          ${record.compressedBytes}, ${record.sha256}, ${JSON.stringify(record.metadata)}::jsonb
        )
        ON CONFLICT (sha256) DO NOTHING
        RETURNING id
      `;
      return inserted.length > 0;
    },
    async exists(id) {
      return (await sql`SELECT 1 FROM rx_images WHERE id = ${id}::uuid`).length > 0;
    },
    async addDuplicateSource(sha256, source) {
      const { folder_path, original_filename } = source;
      const occurrence = JSON.stringify([{ folder_path, original_filename }]);
      await sql`
        UPDATE rx_images
        SET metadata = jsonb_set(
          metadata, '{duplicate_sources}',
          COALESCE(metadata->'duplicate_sources', '[]'::jsonb) || ${JSON.stringify([source])}::jsonb
        )
        WHERE sha256 = ${sha256}
          AND NOT (folder_path = ${folder_path} AND original_filename = ${original_filename})
          AND NOT COALESCE(metadata->'duplicate_sources', '[]'::jsonb) @> ${occurrence}::jsonb
      `;
    },
  };
}

function megabytes(bytes: number): string {
  return `${(bytes / 1e6).toFixed(1)} MB`;
}

function signed(percent: number | null): string {
  return percent === null ? "-" : `${percent > 0 ? "+" : ""}${percent}%`;
}

function printTable(title: string, groups: IngestReport["by_extension"]) {
  console.log(`\n${title.padEnd(18)}${"File".padStart(7)}${"Originale".padStart(13)}${"WebP".padStart(13)}${"Variazione".padStart(12)}`);
  for (const [name, group] of Object.entries(groups).sort(([a], [b]) => (a < b ? -1 : 1))) {
    console.log(
      name.padEnd(18) +
        String(group.files).padStart(7) +
        megabytes(group.originalBytes).padStart(13) +
        megabytes(group.webpBytes).padStart(13) +
        signed(group.changePercent).padStart(12),
    );
  }
}

function printList(title: string, lines: string[]) {
  if (lines.length === 0) return;
  console.log(`\n${title}: ${lines.length}`);
  for (const line of lines.slice(0, 20)) console.log(`  - ${line}`);
  if (lines.length > 20) console.log(`  - e altri ${lines.length - 20}, elencati nel riepilogo`);
}

function printReport(report: IngestReport) {
  const { summary, ignored } = report;
  printTable("Estensione", report.by_extension);
  printTable("Modalità", report.by_modality);
  console.log(`
File elaborati:           ${summary.filesProcessed} su ${summary.filesFound} immagini trovate
Convertiti:               ${summary.converted}
Caricati:                 ${summary.uploaded}
Già presenti:             ${summary.alreadyPresent}
Errori:                   ${summary.failed}
Peso originale:           ${megabytes(summary.originalBytes)}
Peso WebP:                ${megabytes(summary.webpBytes)} (${signed(summary.changePercent)})
JPEG più grandi in WebP:  ${summary.jpegLargerAsWebp}
Senza anno / modalità:    ${summary.withoutYear} / ${summary.withoutModality}

Ignorati
  excluded_dir:           ${ignored.excluded_dir} (${summary.excludeDirs.join(", ") || "nessuna cartella esclusa"})
  dotfile:                ${ignored.dotfile}
  empty:                  ${ignored.empty}
  unsupported_ext:        ${ignored.unsupported_ext}
  duplicate_sha256:       ${ignored.duplicate_sha256}`);
  printList("TIFF multipagina (convertita solo la prima pagina)", report.multipage_tiffs.map((item) => `${item.file}: ${item.pages} pagine`));
  printList(
    "Immagini a 16 bit o più (il WebP è a 8 bit)",
    report.bit_depth_16.map((item) => `${item.file}: ${item.warning ?? item.bitDepth}`),
  );
  printList("File non riusciti", report.failed.map((item) => `${item.file}: ${item.error}`));
  printList("Oggetti forse orfani nel bucket (orphan_keys)", report.orphan_keys);

  if (summary.filesProcessed < summary.filesMatching) {
    console.log(`\nStima su tutti i ${summary.filesMatching} file selezionati: circa ${megabytes(summary.projectedWebpBytes)} WebP`);
  }
  if (summary.projectedWebpBytes > GB) console.warn("\nATTENZIONE: il totale WebP stimato supera 1 GB");
  else if (summary.projectedWebpBytes > 0.9 * GB) {
    console.warn("\nATTENZIONE: il totale WebP stimato supera 0,9 GB, vicino alla soglia di 1 GB");
  }
  console.log(`\nRiepilogo: ${toSlashes(REPORT_PATH)}`);
}

async function main() {
  const options = readOptions();
  if (!options) {
    console.log(HELP);
    return;
  }
  loadEnv();
  const store = options.apply ? await openStore() : null;

  let stopping = false;
  process.once("SIGINT", () => {
    stopping = true;
    console.log("\nInterruzione richiesta: completo i file in corso e salvo il riepilogo.");
  });

  const report = await runIngest(options, store, () => stopping);
  await writeFile(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`);
  printReport(report);
  if (!store) console.log("Nessun file caricato. Per caricare, ripetere il comando con --apply.");
  // In prova un file illeggibile è un risultato atteso, non un errore del comando.
  if (report.summary.interrupted || (store && report.summary.failed > 0)) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(safeMessage(error));
  process.exitCode = 1;
});
