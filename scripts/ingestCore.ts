/** Logica dell'ingestione, separata dalla riga di comando e dai servizi reali per poterla provare in locale. */
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { imageStorageKey } from "@/lib/storage";
import type { BodyDistrict } from "@/types/rx";
import { safeMessage } from "./scriptEnv";

export const EXTENSIONS = [".jpg", ".jpeg", ".png", ".tif", ".tiff"];
export const MODALITIES = ["RX", "RM", "TC", "RM-TC", "RT", "MN"];
export const DEFAULT_EXCLUDED_DIRS = ["DATABASE TEST"];

const DISTRICTS: BodyDistrict[] = ["torace", "addome", "rachide", "spalla", "polso", "femore", "piede", "caviglia"];
const PROJECTIONS = ["pa", "ap", "ll", "obliqua"];

export type IngestOptions = {
  input: string;
  limit: number | null;
  quality: number;
  maxDim: number | null;
  sampleOut: string | null;
  concurrency: number;
  excludeDirs: string[];
  modality: string | null;
  ext: string | null;
};

/** Provenienza di una lastra nell'archivio del docente. Resta soltanto in Postgres. */
export type ImageSource = {
  folder_path: string;
  original_filename: string;
  year: number | null;
  session: string | null;
  modality: string | null;
};

export type ImageRecord = ImageSource & {
  id: string;
  storageKey: string;
  district: string | null;
  projection: string | null;
  width: number;
  height: number;
  bitDepth: string;
  originalBytes: number;
  compressedBytes: number;
  sha256: string;
  metadata: Record<string, unknown>;
};

export type IngestStore = {
  /** Impronte già registrate, con la provenienza principale. */
  known: Map<string, { folder_path: string; original_filename: string }>;
  upload(storageKey: string, body: Uint8Array): Promise<void>;
  remove(storageKey: string): Promise<void>;
  /** false se l'impronta è già stata registrata da un'altra esecuzione. */
  insert(record: ImageRecord): Promise<boolean>;
  exists(id: string): Promise<boolean>;
  /** Aggiunge la provenienza a metadata.duplicate_sources, una sola volta. */
  addDuplicateSource(sha256: string, source: ImageSource): Promise<void>;
};

type SourceFile = ImageSource & { absolute: string; relative: string; ext: string; bytes: number };

type FileReport = {
  file: string;
  ext: string;
  modality: string | null;
  status: "converted" | "uploaded" | "already-present" | "duplicate" | "failed";
  originalBytes: number;
  webpBytes?: number;
  bitDepth?: string;
  pages?: number;
  duplicateOf?: string;
  storageKey?: string;
  /** Oggetto forse rimasto nel bucket senza riga in rx_images: da eliminare a mano. */
  orphanKey?: string;
  warning?: string;
  error?: string;
};

type GroupStats = { files: number; converted: number; originalBytes: number; webpBytes: number; changePercent: number | null };

type IgnoredReason = "excluded_dir" | "dotfile" | "empty" | "unsupported_ext";

/** Su Windows accetta sia `\` sia `/`. Altrove `\` è un carattere ammesso nei nomi, ma qui è sempre un separatore. */
export function toSlashes(value: string): string {
  return value.replace(/\\/g, "/");
}

/** Anno, appello e modalità da un percorso come `IMG 2 ANNO/1 appello/RM/27`. null dove il nome non è riconosciuto. */
export function parseFolder(folder: string): Pick<ImageSource, "year" | "session" | "modality"> {
  const parts = folder.split("/").map((part) => part.trim());
  const year = parts.map((part) => /^IMG\s+([1-3])\s+ANNO$/i.exec(part)?.[1]).find(Boolean);
  const sessionIndex = parts.findIndex((part) => /^\d+\s+appello$/i.test(part));
  const candidate = sessionIndex < 0 ? "" : (parts[sessionIndex + 1] ?? "").toUpperCase().replace(/\s*-\s*/g, "-");
  return {
    year: year ? Number(year) : null,
    session: sessionIndex < 0 ? null : parts[sessionIndex].toLowerCase().replace(/\s+/g, " "),
    modality: MODALITIES.includes(candidate) ? candidate : null,
  };
}

/** File supportati in ordine stabile, così --limit seleziona sempre gli stessi, e conteggio degli altri per motivo. */
export async function listImages(root: string, excludeDirs: string[]) {
  const files: SourceFile[] = [];
  const ignored: Record<IgnoredReason, number> = { excluded_dir: 0, dotfile: 0, empty: 0, unsupported_ext: 0 };
  const excluded = new Set(excludeDirs.map((name) => name.normalize("NFC").toLowerCase()));

  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    if (entry.isDirectory()) continue;
    const absolute = path.join(entry.parentPath, entry.name);
    const relative = toSlashes(path.relative(root, absolute)).normalize("NFC");
    const cut = relative.lastIndexOf("/");
    const folder = cut < 0 ? "" : relative.slice(0, cut);
    const ext = path.extname(entry.name).toLowerCase();
    if (folder.split("/").some((part) => excluded.has(part.toLowerCase()))) {
      ignored.excluded_dir += 1;
    } else if (entry.name.startsWith(".")) {
      ignored.dotfile += 1;
    } else if (!entry.isFile() || !EXTENSIONS.includes(ext)) {
      ignored.unsupported_ext += 1;
    } else {
      const bytes = (await stat(absolute)).size;
      if (bytes === 0) ignored.empty += 1;
      else {
        files.push({
          absolute,
          relative,
          ext,
          bytes,
          folder_path: folder,
          original_filename: relative.slice(cut + 1),
          ...parseFolder(folder),
        });
      }
    }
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

const BITS: Record<string, number> = { ushort: 16, short: 16, uint: 32, int: 32, float: 32, complex: 64, double: 64, dpcomplex: 128 };

async function convert(source: Buffer, options: IngestOptions) {
  const { depth, format, pages = 1 } = await sharp(source).metadata();
  // Soltanto la prima pagina: nei TIFF le successive sono spesso miniature o altre immagini della serie.
  const input = format === "tiff" ? { page: 0, pages: 1 } : {};
  const bits = BITS[depth ?? ""] ?? 8;
  let warning: string | undefined;
  if (bits === 16) {
    // Dati a 12 bit in un contenitore a 16 bit occupano 1/16 della scala: a 8 bit risultano quasi neri.
    const { channels } = await sharp(source, input).stats();
    const max = Math.max(...channels.slice(0, 3).map((channel) => channel.max));
    if (max < 32_768) warning = `16 bit con valore massimo ${max} su 65535: il WebP risulterà molto scuro`;
  } else if (bits > 16) {
    warning = `${bits} bit per canale: verificare la resa del WebP`;
  }
  let pipeline = sharp(source, input).autoOrient();
  if (options.maxDim) {
    pipeline = pipeline.resize({ width: options.maxDim, height: options.maxDim, fit: "inside", withoutEnlargement: true });
  }
  // sharp non copia EXIF, XMP, IPTC e testi se non richiesto: non aggiungere withMetadata() o keepMetadata().
  const { data, info } = await pipeline.webp({ quality: options.quality, effort: 5 }).toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, bitDepth: `${bits}-bit`, pages, warning };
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

export async function withRetry<T>(action: () => Promise<T>, attempts = 3): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await action();
    } catch (error) {
      if (attempt >= attempts || !isTransient(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1000 * 2 ** (attempt - 1)));
    }
  }
}

/**
 * Dopo un errore elimina l'oggetto, ma solo se il database conferma che la riga non esiste:
 * la risposta di un inserimento riuscito può andare persa, e la riga resterebbe senza immagine.
 */
async function cleanUp(store: IngestStore, id: string, storageKey: string): Promise<"registered" | "deleted" | "orphan"> {
  try {
    if (await withRetry(() => store.exists(id))) return "registered";
    await withRetry(() => store.remove(storageKey));
    return "deleted";
  } catch {
    return "orphan";
  }
}

function percentChange(originalBytes: number, webpBytes: number): number | null {
  return originalBytes > 0 ? Number(((webpBytes / originalBytes - 1) * 100).toFixed(1)) : null;
}

function groupStats(reports: FileReport[], key: (report: FileReport) => string): Record<string, GroupStats> {
  const groups: Record<string, GroupStats> = {};
  for (const report of reports) {
    const group = (groups[key(report)] ??= { files: 0, converted: 0, originalBytes: 0, webpBytes: 0, changePercent: null });
    group.files += 1;
    if (report.webpBytes === undefined) continue;
    group.converted += 1;
    group.originalBytes += report.originalBytes;
    group.webpBytes += report.webpBytes;
  }
  for (const group of Object.values(groups)) group.changePercent = percentChange(group.originalBytes, group.webpBytes);
  return groups;
}

export type IngestReport = Awaited<ReturnType<typeof runIngest>>;

/** Senza `store` converte soltanto in memoria. `shouldStop` interrompe tra un file e l'altro. */
export async function runIngest(options: IngestOptions, store: IngestStore | null, shouldStop: () => boolean = () => false) {
  const { files, ignored } = await listImages(options.input, options.excludeDirs);
  const matching = files.filter(
    (file) => (!options.modality || file.modality === options.modality) && (!options.ext || file.ext === options.ext),
  );
  const selected = options.limit ? matching.slice(0, options.limit) : matching;
  /** Prima occorrenza di ogni impronta in questa esecuzione; i duplicati ne attendono l'esito. */
  const seen = new Map<string, { file: SourceFile; done: Promise<FileReport> }>();
  const reports: FileReport[] = [];

  console.log(
    `${store ? "CARICAMENTO" : "PROVA senza caricamento"}: ${selected.length} immagini su ${files.length}, qualità ${options.quality}.`,
  );

  async function convertAndStore(file: SourceFile, source: Buffer, sha256: string, base: FileReport): Promise<FileReport> {
    const report = { ...base };
    try {
      const webp = await convert(source, options);
      report.webpBytes = webp.data.byteLength;
      report.bitDepth = webp.bitDepth;
      report.pages = webp.pages;
      report.warning = webp.warning;

      if (options.sampleOut) {
        const target = path.join(options.sampleOut, file.relative);
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, source);
        await writeFile(`${target}.webp`, webp.data);
      }
      if (!store) return report;

      const id = randomUUID();
      const storageKey = imageStorageKey(id);
      const record: ImageRecord = {
        id,
        storageKey,
        folder_path: file.folder_path,
        original_filename: file.original_filename,
        year: file.year,
        session: file.session,
        modality: file.modality,
        district: fromFolder(file.folder_path, DISTRICTS),
        projection: fromFolder(file.folder_path, PROJECTIONS)?.toUpperCase() ?? null,
        width: webp.width,
        height: webp.height,
        bitDepth: webp.bitDepth,
        originalBytes: source.byteLength,
        compressedBytes: webp.data.byteLength,
        sha256,
        metadata: { quality: options.quality, maxDim: options.maxDim, pages: webp.pages },
      };
      try {
        await withRetry(() => store.upload(storageKey, webp.data));
        if (!(await withRetry(() => store.insert(record)))) throw new Error("Impronta già registrata da un'altra esecuzione");
      } catch (error) {
        const outcome = await cleanUp(store, id, storageKey);
        if (outcome === "orphan") report.orphanKey = storageKey;
        if (outcome !== "registered") throw error;
      }
      return { ...report, storageKey, status: "uploaded" };
    } catch (error) {
      return { ...report, status: "failed", error: safeMessage(error) };
    }
  }

  async function processFile(file: SourceFile): Promise<FileReport> {
    const base: FileReport = {
      file: file.relative,
      ext: file.ext,
      modality: file.modality,
      status: "converted",
      originalBytes: file.bytes,
    };
    try {
      const source = await readFile(file.absolute);
      const sha256 = createHash("sha256").update(source).digest("hex");

      const stored = store?.known.get(sha256);
      if (stored && stored.folder_path === file.folder_path && stored.original_filename === file.original_filename) {
        return { ...base, status: "already-present" };
      }
      const twin = seen.get(sha256);
      if (!stored && !twin) {
        const done = convertAndStore(file, source, sha256, base);
        seen.set(sha256, { file, done });
        return await done;
      }

      const duplicateOf = stored
        ? [stored.folder_path, stored.original_filename].filter(Boolean).join("/")
        : (twin?.file.relative ?? "");
      if (twin && (await twin.done).status === "failed") {
        return { ...base, status: "failed", duplicateOf, error: `Contenuto identico a ${duplicateOf}, non elaborato` };
      }
      if (store) {
        const { folder_path, original_filename, year, session, modality } = file;
        await withRetry(() => store.addDuplicateSource(sha256, { folder_path, original_filename, year, session, modality }));
      }
      return { ...base, status: "duplicate", duplicateOf };
    } catch (error) {
      return { ...base, status: "failed", error: safeMessage(error) };
    }
  }

  let next = 0;
  async function worker() {
    while (!shouldStop() && next < selected.length) {
      const report = await processFile(selected[next++]);
      reports.push(report);
      if (report.status === "failed") console.error(`Errore su ${report.file}: ${report.error}`);
      if (reports.length % 100 === 0) console.log(`  ${reports.length}/${selected.length}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(options.concurrency, selected.length) }, worker));

  reports.sort((a, b) => (a.file < b.file ? -1 : 1));
  const count = (status: FileReport["status"]) => reports.filter((report) => report.status === status).length;
  const converted = reports.filter((report) => report.webpBytes !== undefined);
  const originalBytes = converted.reduce((sum, report) => sum + report.originalBytes, 0);
  const webpBytes = converted.reduce((sum, report) => sum + (report.webpBytes ?? 0), 0);
  const matchingBytes = matching.reduce((sum, file) => sum + file.bytes, 0);

  return {
    summary: {
      generatedAt: new Date().toISOString(),
      mode: store ? "apply" : "dry-run",
      interrupted: reports.length < selected.length,
      quality: options.quality,
      maxDim: options.maxDim,
      excludeDirs: options.excludeDirs,
      modality: options.modality,
      ext: options.ext,
      filesFound: files.length,
      filesMatching: matching.length,
      filesProcessed: reports.length,
      converted: converted.length,
      uploaded: count("uploaded"),
      alreadyPresent: count("already-present"),
      failed: count("failed"),
      originalBytes,
      webpBytes,
      changePercent: percentChange(originalBytes, webpBytes),
      matchingBytes,
      /** Stima sui file selezionati dai filtri quando --limit o un'interruzione ne lascia fuori una parte. */
      projectedWebpBytes:
        reports.length < matching.length && originalBytes > 0 ? Math.round((matchingBytes * webpBytes) / originalBytes) : webpBytes,
      jpegLargerAsWebp: converted.filter(
        (report) => /^\.jpe?g$/.test(report.ext) && (report.webpBytes ?? 0) > report.originalBytes,
      ).length,
      withoutYear: matching.filter((file) => file.year === null).length,
      withoutModality: matching.filter((file) => file.modality === null).length,
    },
    ignored: { ...ignored, duplicate_sha256: count("duplicate") },
    by_extension: groupStats(reports, (report) => report.ext),
    by_modality: groupStats(reports, (report) => report.modality ?? "non riconosciuta"),
    multipage_tiffs: reports.flatMap(({ file, pages = 1 }) => (pages > 1 ? [{ file, pages }] : [])),
    bit_depth_16: reports.flatMap(({ file, bitDepth, warning }) =>
      bitDepth && bitDepth !== "8-bit" ? [{ file, bitDepth, warning }] : [],
    ),
    failed: reports.flatMap(({ file, status, error }) => (status === "failed" ? [{ file, error }] : [])),
    orphan_keys: reports.flatMap((report) => report.orphanKey ?? []),
    files: reports,
  };
}
