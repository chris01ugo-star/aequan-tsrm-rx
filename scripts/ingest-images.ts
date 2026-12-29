/**
 * Converte in WebP i PNG del docente e, soltanto con --apply, li carica nel bucket privato
 * e li registra in rx_images. Uso: `npm run images:ingest -- --help`.
 */
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import sharp from "sharp";
import { getSql, type Sql } from "@/lib/db";
import { checkBucket, deleteObject, imageStorageKey, isStorageConfigured, uploadBuffer } from "@/lib/storage";
import type { BodyDistrict } from "@/types/rx";
import { loadEnv, REPO_ROOT, safeMessage } from "./scriptEnv";

const HELP = `Uso: npm run images:ingest -- --input "<cartella>" [opzioni]

  --input "<cartella>"     Cartella dei PNG, sottocartelle incluse (obbligatoria)
  --dry-run                Converte in memoria senza caricare (comportamento predefinito)
  --apply                  Carica su S3 e registra su Postgres
  --limit <N>              Elabora soltanto i primi N file
  --quality <1-100>        Qualità WebP (predefinita 90)
  --max-dim <px>           Lato massimo; se assente, nessun ridimensionamento
  --sample-out "<cartella>" Salva PNG originale e WebP affiancati per il confronto visivo
  --concurrency <N>        File elaborati in parallelo (predefinito 4)

Un PNG già registrato viene saltato anche se cambiano qualità o dimensioni:
scegliere questi valori con una prova prima di usare --apply.`;

const REPORT_PATH = path.join(REPO_ROOT, "ingest-report.json");
const GB = 1e9;
const DISTRICTS: BodyDistrict[] = ["torace", "addome", "rachide", "spalla", "polso", "femore", "piede", "caviglia"];
const PROJECTIONS = ["pa", "ap", "ll", "obliqua"];

type Options = {
  input: string;
  apply: boolean;
  limit: number | null;
  quality: number;
  maxDim: number | null;
  sampleOut: string | null;
  concurrency: number;
};

type SourceFile = { absolute: string; relative: string; folder: string; name: string; bytes: number };

type FileReport = {
  file: string;
  status: "converted" | "uploaded" | "already-present" | "duplicate" | "failed";
  storageKey?: string;
  /** Oggetto forse rimasto nel bucket senza riga in rx_images: da eliminare a mano. */
  orphanKey?: string;
  originalBytes: number;
  webpBytes?: number;
  bitDepth?: string;
  warning?: string;
  error?: string;
};

function integer(name: string, value: string | undefined, min: number, max: number): number | null {
  if (value === undefined) return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`--${name} richiede un numero intero tra ${min} e ${max}`);
  }
  return parsed;
}

/** Su Windows accetta sia `\` sia `/`. Altrove `\` è un carattere ammesso nei nomi, ma qui è sempre un separatore. */
function toSlashes(value: string): string {
  return value.replace(/\\/g, "/");
}

function isInside(child: string, parent: string): boolean {
  const relative = path.relative(parent, child);
  return relative === "" || (!relative.startsWith("..") && !path.isAbsolute(relative));
}

function readOptions(): Options | null {
  const { values } = parseArgs({
    options: {
      input: { type: "string" },
      "dry-run": { type: "boolean" },
      apply: { type: "boolean" },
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
    quality: integer("quality", values.quality, 1, 100) ?? 90,
    maxDim: integer("max-dim", values["max-dim"], 1, 16_383),
    sampleOut,
    concurrency: integer("concurrency", values.concurrency, 1, 32) ?? 4,
  };
}

/** PNG in ordine stabile, così --limit seleziona sempre gli stessi file. */
async function listPngs(root: string): Promise<{ files: SourceFile[]; ignored: number }> {
  const files: SourceFile[] = [];
  let ignored = 0;
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    // `._nome.png` è un file di servizio di macOS, non un'immagine.
    if (!entry.isFile() || !/\.png$/i.test(entry.name) || entry.name.startsWith("._")) {
      ignored += 1;
      continue;
    }
    const absolute = path.join(entry.parentPath, entry.name);
    const relative = toSlashes(path.relative(root, absolute)).normalize("NFC");
    const cut = relative.lastIndexOf("/");
    files.push({
      absolute,
      relative,
      folder: cut < 0 ? "" : relative.slice(0, cut),
      name: relative.slice(cut + 1),
      bytes: (await stat(absolute)).size,
    });
  }
  files.sort((a, b) => (a.relative < b.relative ? -1 : a.relative > b.relative ? 1 : 0));
  return { files, ignored };
}

/** Parole minuscole e senza accenti contenute nel percorso. */
function pathWords(value: string): Set<string> {
  const ascii = value.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  return new Set(ascii.split(/[^a-z0-9]+/));
}

/** Valore ricavato dai nomi delle cartelle soltanto se univoco; altrimenti null, da compilare in seguito. */
function fromFolder<T extends string>(folder: string, allowed: readonly T[]): T | null {
  const words = pathWords(folder);
  const found = allowed.filter((value) => words.has(value));
  return found.length === 1 ? found[0] : null;
}

async function convert(source: Buffer, options: Options) {
  const image = sharp(source);
  const { depth } = await image.metadata();
  const is16Bit = depth === "ushort";
  let warning: string | undefined;
  if (is16Bit) {
    // Dati a 12 bit in un contenitore a 16 bit occupano 1/16 della scala: a 8 bit risultano quasi neri.
    const { channels } = await image.stats();
    const max = Math.max(...channels.slice(0, 3).map((channel) => channel.max));
    if (max < 32_768) warning = `16 bit con valore massimo ${max} su 65535: il WebP risulterà molto scuro`;
  }
  let pipeline = sharp(source).autoOrient();
  if (options.maxDim) {
    pipeline = pipeline.resize({ width: options.maxDim, height: options.maxDim, fit: "inside", withoutEnlargement: true });
  }
  // sharp non copia EXIF, XMP, IPTC e testi del PNG se non richiesto: non aggiungere withMetadata() o keepMetadata().
  const { data, info } = await pipeline.webp({ quality: options.quality, effort: 5 }).toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, bitDepth: is16Bit ? "16-bit" : "8-bit", warning };
}

/** Gli errori 4xx (credenziali, bucket, richiesta) non si risolvono ripetendo. */
function isTransient(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  if (error.name === "NeonDbError" && "code" in error && typeof error.code === "string") {
    // Codice SQLSTATE: si ripetono soltanto problemi di connessione, risorse o arresto del server.
    return /^(08|53|57)/.test(error.code);
  }
  const metadata = "$metadata" in error ? (error.$metadata as { httpStatusCode?: number } | undefined) : undefined;
  const status = metadata?.httpStatusCode;
  return status === undefined || status >= 500 || status === 408 || status === 429;
}

async function withRetry<T>(action: () => Promise<T>, attempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await action();
    } catch (error) {
      if (attempt >= attempts || !isTransient(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** (attempt - 1)));
    }
  }
}

async function prepareUpload(): Promise<{ sql: Sql; storedHashes: Set<string> }> {
  const sql = getSql();
  if (!sql || !isStorageConfigured()) {
    throw new Error("Variabili di database o storage assenti in .env.local (vedere .env.example)");
  }
  const existing = (await withRetry(() => sql`SELECT sha256 FROM rx_images`).catch((error: unknown) => {
    throw new Error(`Catalogo rx_images non leggibile: verificare DATABASE_URL ed eseguire npm run db:migrate. ${safeMessage(error)}`);
  })) as { sha256: string }[];
  await withRetry(checkBucket).catch((error: unknown) => {
    throw new Error(`Bucket non accessibile: verificare S3_BUCKET, endpoint, regione e credenziali. ${safeMessage(error)}`);
  });
  return { sql, storedHashes: new Set(existing.map((row) => row.sha256)) };
}

/**
 * Dopo un errore elimina l'oggetto, ma solo se il database conferma che la riga non esiste:
 * la risposta di un inserimento riuscito può andare persa, e la riga resterebbe senza immagine.
 */
async function cleanUp(sql: Sql, id: string, storageKey: string): Promise<"registered" | "deleted" | "orphan"> {
  try {
    const rows = await withRetry(() => sql`SELECT 1 FROM rx_images WHERE id = ${id}::uuid`);
    if (rows.length > 0) return "registered";
    await withRetry(() => deleteObject(storageKey));
    return "deleted";
  } catch {
    return "orphan";
  }
}

function megabytes(bytes: number): string {
  return `${(bytes / 1e6).toFixed(1)} MB`;
}

function sizeWarning(bytes: number): string | null {
  if (bytes > GB) return "ATTENZIONE: superato 1 GB";
  if (bytes > 0.9 * GB) return "ATTENZIONE: superati 0,9 GB, vicino alla soglia di 1 GB";
  return null;
}

async function main() {
  const parsed = readOptions();
  if (!parsed) {
    console.log(HELP);
    return;
  }
  const options: Options = parsed;
  loadEnv();

  const { files, ignored } = await listPngs(options.input);
  if (files.length === 0) throw new Error("Nessun PNG trovato in --input");
  const selected = options.limit ? files.slice(0, options.limit) : files;
  const upload = options.apply ? await prepareUpload() : null;
  const seenHashes = new Map<string, string>();
  const reports: FileReport[] = [];

  console.log(`${options.apply ? "CARICAMENTO" : "PROVA senza caricamento"}: ${selected.length} PNG su ${files.length}, qualità ${options.quality}.`);

  async function processFile(file: SourceFile): Promise<FileReport> {
    const report: FileReport = { file: file.relative, status: "converted", originalBytes: file.bytes };
    try {
      const source = await readFile(file.absolute);
      const sha256 = createHash("sha256").update(source).digest("hex");
      if (upload?.storedHashes.has(sha256)) return { ...report, status: "already-present" };
      const twin = seenHashes.get(sha256);
      if (twin) return { ...report, status: "duplicate", warning: `Contenuto identico a ${twin}` };
      seenHashes.set(sha256, file.relative);

      const webp = await convert(source, options);
      report.webpBytes = webp.data.byteLength;
      report.bitDepth = webp.bitDepth;
      report.warning = webp.warning;

      if (options.sampleOut) {
        const target = path.join(options.sampleOut, file.relative);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, source);
        await writeFile(`${target}.webp`, webp.data);
      }

      if (upload) {
        const { sql } = upload;
        const id = randomUUID();
        const storageKey = imageStorageKey(id);
        const metadata = JSON.stringify({ quality: options.quality, maxDim: options.maxDim });
        let failure: unknown = null;
        try {
          await withRetry(() => uploadBuffer(storageKey, webp.data, "image/webp"));
          await withRetry(
            () => sql`
              INSERT INTO rx_images (
                id, storage_key, folder_path, original_filename, district, projection, mime_type,
                width, height, bit_depth, original_bytes, compressed_bytes, sha256, metadata
              ) VALUES (
                ${id}::uuid, ${storageKey}, ${file.folder}, ${file.name}, ${fromFolder(file.folder, DISTRICTS)},
                ${fromFolder(file.folder, PROJECTIONS)?.toUpperCase() ?? null}, 'image/webp',
                ${webp.width}, ${webp.height}, ${webp.bitDepth}, ${source.byteLength}, ${webp.data.byteLength},
                ${sha256}, ${metadata}::jsonb
              )
              ON CONFLICT (sha256) DO NOTHING
              RETURNING id
            `,
          ).then((rows) => {
            if (rows.length === 0) throw new Error("Impronta già registrata da un'altra esecuzione");
          });
        } catch (error) {
          failure = error;
        }
        if (failure) {
          const outcome = await cleanUp(sql, id, storageKey);
          if (outcome === "orphan") report.orphanKey = storageKey;
          if (outcome !== "registered") throw failure;
        }
        report.storageKey = storageKey;
        report.status = "uploaded";
      }
      return report;
    } catch (error) {
      return { ...report, status: "failed", error: safeMessage(error) };
    }
  }

  let stopping = false;
  process.once("SIGINT", () => {
    stopping = true;
    console.log("\nInterruzione richiesta: completo i file in corso e salvo il riepilogo.");
  });

  let next = 0;
  async function worker() {
    while (!stopping && next < selected.length) {
      const report = await processFile(selected[next++]);
      reports.push(report);
      if (report.status === "failed") console.error(`Errore su ${report.file}: ${report.error}`);
      if (reports.length % 25 === 0) console.log(`  ${reports.length}/${selected.length}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(options.concurrency, selected.length) }, worker));

  reports.sort((a, b) => (a.file < b.file ? -1 : 1));
  const count = (status: FileReport["status"]) => reports.filter((report) => report.status === status).length;
  const converted = reports.filter((report) => report.webpBytes !== undefined);
  const originalBytes = converted.reduce((sum, report) => sum + report.originalBytes, 0);
  const webpBytes = converted.reduce((sum, report) => sum + (report.webpBytes ?? 0), 0);
  const allOriginalBytes = files.reduce((sum, file) => sum + file.bytes, 0);
  const ratio = originalBytes > 0 ? webpBytes / originalBytes : null;
  const sixteenBit = reports.filter((report) => report.bitDepth === "16-bit");
  const orphanKeys = reports.flatMap((report) => report.orphanKey ?? []);
  const partial = reports.length < files.length;
  const projectedBytes = ratio === null ? null : Math.round(allOriginalBytes * ratio);
  const summary = {
    generatedAt: new Date().toISOString(),
    mode: options.apply ? "apply" : "dry-run",
    interrupted: stopping,
    quality: options.quality,
    maxDim: options.maxDim,
    filesFound: files.length,
    filesProcessed: reports.length,
    nonPngIgnored: ignored,
    uploaded: count("uploaded"),
    alreadyPresent: count("already-present"),
    duplicates: count("duplicate"),
    failed: count("failed"),
    orphanKeys,
    originalBytes,
    webpBytes,
    savedPercent: ratio === null ? null : Number(((1 - ratio) * 100).toFixed(1)),
    allOriginalBytes,
    projectedWebpBytes: projectedBytes,
    sixteenBitFiles: sixteenBit.length,
  };
  await writeFile(REPORT_PATH, `${JSON.stringify({ summary, files: reports }, null, 2)}\n`);

  console.log(`
File elaborati:     ${reports.length} (altri file non PNG ignorati: ${ignored})
Convertiti:         ${converted.length}
Caricati:           ${summary.uploaded}
Già presenti:       ${summary.alreadyPresent}
Duplicati:          ${summary.duplicates}
Errori:             ${summary.failed}
Peso PNG originale: ${megabytes(originalBytes)}
Peso WebP:          ${megabytes(webpBytes)}${ratio === null ? "" : ` (risparmio ${summary.savedPercent}%)`}
PNG a 16 bit:       ${sixteenBit.length}${sixteenBit.length ? " (il WebP è a 8 bit: controllarne la resa)" : ""}`);
  for (const report of sixteenBit.slice(0, 20)) console.log(`  - ${report.file}${report.warning ? `: ${report.warning}` : ""}`);
  if (sixteenBit.length > 20) console.log(`  - e altri ${sixteenBit.length - 20}, elencati nel riepilogo`);
  if (orphanKeys.length) {
    console.warn(`Oggetti forse orfani nel bucket: ${orphanKeys.length}, elencati in orphanKeys nel riepilogo`);
  }
  if (partial && projectedBytes !== null) {
    console.log(`Stima sull'intera cartella: ${megabytes(allOriginalBytes)} PNG, circa ${megabytes(projectedBytes)} WebP`);
  }
  const warning = sizeWarning(Math.max(webpBytes, partial ? (projectedBytes ?? 0) : 0));
  if (warning) console.warn(warning);
  console.log(`Riepilogo: ${toSlashes(REPORT_PATH)}`);
  if (!options.apply) console.log("Nessun file caricato. Per caricare, ripetere il comando con --apply.");
  if (summary.failed > 0 || stopping) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(safeMessage(error));
  process.exitCode = 1;
});
