/** Prove locali dell'ingestione con S3 e database simulati: `npm run images:test`. */
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import sharp from "sharp";
import { GET } from "../app/api/images/route";
import { parseFolder, runIngest, type ImageRecord, type ImageSource, type IngestOptions, type IngestStore } from "./ingestCore";

const SECRET = "ROSSI-SEGRETO";
let input = "";

async function put(relative: string, content: Buffer | string) {
  const target = path.join(input, relative);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
}

function picture(shade: number) {
  return sharp({ create: { width: 60, height: 20, channels: 3, background: { r: shade, g: shade, b: shade } } });
}

/** TIFF minimo in scala di grigi, 4×4. Costruito a mano: sharp scrive soltanto TIFF a 8 bit e a pagina singola. */
function tiff(pages: number, bits: 8 | 16 = 8): Buffer {
  const pixelBytes = 2 * bits;
  const tags = [[256, 4], [257, 4], [258, bits], [259, 1], [262, 1], [273, 0], [277, 1], [278, 4], [279, pixelBytes]];
  const ifdBytes = 2 + tags.length * 12 + 4;
  const buffer = Buffer.alloc(8 + pages * (ifdBytes + pixelBytes), 16);
  buffer.write("II*\0", 0, "latin1");
  buffer.writeUInt32LE(8, 4);
  for (let page = 0; page < pages; page += 1) {
    const start = 8 + page * (ifdBytes + pixelBytes);
    buffer.writeUInt16LE(tags.length, start);
    tags.forEach(([tag, value], index) => {
      const at = start + 2 + index * 12;
      buffer.writeUInt16LE(tag, at);
      buffer.writeUInt16LE(4, at + 2);
      buffer.writeUInt32LE(1, at + 4);
      buffer.writeUInt32LE(tag === 273 ? start + ifdBytes : value, at + 8);
    });
    buffer.writeUInt32LE(page + 1 < pages ? start + ifdBytes + pixelBytes : 0, start + ifdBytes - 4);
  }
  return buffer;
}

function options(extra: Partial<IngestOptions> = {}): IngestOptions {
  return {
    input,
    limit: null,
    quality: 85,
    maxDim: null,
    sampleOut: null,
    concurrency: 4,
    excludeDirs: ["DATABASE TEST"],
    modality: null,
    ext: null,
    ...extra,
  };
}

function fakeStore() {
  const objects = new Map<string, Uint8Array>();
  const rows = new Map<string, ImageRecord & { duplicates: ImageSource[] }>();
  const store: IngestStore = {
    known: new Map(),
    async upload(key, body) {
      objects.set(key, body);
    },
    async remove(key) {
      objects.delete(key);
    },
    async insert(record) {
      if (rows.has(record.sha256)) return false;
      rows.set(record.sha256, { ...record, duplicates: [] });
      return true;
    },
    async exists(id) {
      return [...rows.values()].some((row) => row.id === id);
    },
    async addDuplicateSource(sha256, source) {
      const row = rows.get(sha256);
      assert.ok(row, "il duplicato va registrato dopo la prima occorrenza");
      if (!row.duplicates.some((item) => item.folder_path === source.folder_path && item.original_filename === source.original_filename)) {
        row.duplicates.push(source);
      }
    },
  };
  return { store, objects, rows, reload: () => (store.known = new Map(rows)) };
}

/** Errore definitivo del database: non viene ripetuto. */
function databaseError() {
  return Object.assign(new Error("inserimento rifiutato"), { name: "NeonDbError", code: "23514" });
}

before(async () => {
  input = await mkdtemp(path.join(tmpdir(), "aequan-ingest-"));
  const jpeg = await picture(90)
    .withExif({ IFD0: { Artist: SECRET } })
    .withMetadata({ orientation: 6 })
    .jpeg()
    .toBuffer();
  assert.ok(jpeg.includes(SECRET));
  const deep = new Uint16Array(60 * 20).fill(4000);
  const raw = { raw: { width: 60, height: 20, channels: 1 as const } };

  await put("IMG 1 ANNO/1 appello/RX/1/Frattura.JPG", jpeg);
  await put("IMG 2 ANNO/2 appello/RX/9/copia.jpg", jpeg);
  await put("IMG 1 ANNO/2 appello/RX/b.jpeg", await picture(120).jpeg().toBuffer());
  await put("IMG 2 ANNO/1 appello/RM/27/c.png", await picture(150).png().toBuffer());
  await put("IMG 2 ANNO/1 appello/TC/d.png", await sharp(deep, raw).toColourspace("grey16").png().toBuffer());
  await put("IMG 3 ANNO/1 appello/RM-TC/e.tif", tiff(1));
  await put("IMG 3 ANNO/1 appello/MN/f.tiff", tiff(3));
  await put("IMG 3 ANNO/2 appello/RT/g.tif", tiff(1, 16));
  await put("IMG 3 ANNO/2 appello/RT/corrotto.tif", "non un TIFF");
  // Da ignorare
  await put("IMG 3 ANNO/2 appello/MN/vuoto.jpg", "");
  await put("IMG 3 ANNO/2 appello/MN/h.jpg-XzqY", jpeg);
  await put("IMG 3 ANNO/2 appello/MN/.3D_FLAIR_8000.0001.jpg-XzqY", jpeg);
  await put("IMG 3 ANNO/2 appello/MN/.nascosto.jpg", jpeg);
  await put("IMG 3 ANNO/Thumbs.db", "x");
  await put("DATABASE TEST/RX/i.jpg", await picture(10).jpeg().toBuffer());
  await put("IMG 1 ANNO/database test/l.png", await picture(20).png().toBuffer());
});

after(() => rm(input, { recursive: true, force: true }));

test("ricava anno, appello e modalità dal percorso", () => {
  assert.deepEqual(parseFolder("IMG 2 ANNO/1 appello/RM/27"), { year: 2, session: "1 appello", modality: "RM" });
  assert.deepEqual(parseFolder("img 3 anno/2 Appello/rm-tc"), { year: 3, session: "2 appello", modality: "RM-TC" });
  assert.deepEqual(parseFolder("IMG 1 ANNO/1 appello/27"), { year: 1, session: "1 appello", modality: null });
  assert.deepEqual(parseFolder(""), { year: null, session: null, modality: null });
});

test("la prova conta, classifica e non si ferma sui file corrotti", async () => {
  const report = await runIngest(options(), null);
  assert.deepEqual(report.ignored, { excluded_dir: 2, dotfile: 2, empty: 1, unsupported_ext: 2, duplicate_sha256: 1 });
  assert.equal(report.summary.filesFound, 9);
  assert.equal(report.summary.converted, 7);
  assert.deepEqual(report.failed.map((item) => item.file), ["IMG 3 ANNO/2 appello/RT/corrotto.tif"]);
  assert.deepEqual(report.multipage_tiffs, [{ file: "IMG 3 ANNO/1 appello/MN/f.tiff", pages: 3 }]);
  assert.deepEqual(
    report.bit_depth_16.map((item) => [item.file, item.bitDepth]),
    [["IMG 2 ANNO/1 appello/TC/d.png", "16-bit"], ["IMG 3 ANNO/2 appello/RT/g.tif", "16-bit"]],
  );
  assert.ok(report.bit_depth_16.every((item) => item.warning));
  assert.deepEqual(
    Object.fromEntries(Object.entries(report.by_extension).map(([ext, group]) => [ext, group.files])),
    { ".jpg": 2, ".jpeg": 1, ".png": 2, ".tif": 3, ".tiff": 1 },
  );
  assert.deepEqual(Object.keys(report.by_modality).sort(), ["MN", "RM", "RM-TC", "RT", "RX", "TC"]);
});

test("--modality, --ext, --limit e --exclude-dir selezionano i file", async () => {
  assert.equal((await runIngest(options({ modality: "RT" }), null)).summary.filesProcessed, 2);
  assert.equal((await runIngest(options({ ext: ".tif" }), null)).summary.filesProcessed, 3);
  assert.equal((await runIngest(options({ modality: "RX", limit: 1 }), null)).summary.filesProcessed, 1);
  assert.equal((await runIngest(options({ excludeDirs: ["database test", "IMG 3 ANNO"] }), null)).summary.filesFound, 5);
});

test("il caricamento usa chiavi opache, elimina i metadati ed è ripetibile", async () => {
  const { store, objects, rows, reload } = fakeStore();
  const first = await runIngest(options(), store);
  assert.equal(first.summary.uploaded, 7);
  assert.equal(objects.size, 7);
  for (const row of rows.values()) {
    assert.equal(row.storageKey, `images/${row.id}.webp`);
    const body = Buffer.from(objects.get(row.storageKey) ?? []);
    const metadata = await sharp(body).metadata();
    assert.equal(metadata.format, "webp");
    assert.ok(!metadata.exif && !metadata.xmp && !metadata.iptc && !body.includes(SECRET));
  }

  const plate = [...rows.values()].find((row) => row.modality === "RX" && row.duplicates.length > 0);
  assert.ok(plate);
  assert.deepEqual([plate.width, plate.height], [20, 60], "rotazione EXIF applicata");
  const duplicates = structuredClone(plate.duplicates);
  assert.equal(duplicates.length, 1);
  assert.deepEqual([plate.year, duplicates[0].year].sort(), [1, 2]);

  reload();
  const second = await runIngest(options(), store);
  assert.equal(second.summary.uploaded, 0);
  assert.equal(second.summary.alreadyPresent, 7);
  assert.equal(second.ignored.duplicate_sha256, 1);
  assert.equal(objects.size, 7);
  assert.deepEqual(plate.duplicates, duplicates);
});

test("se l'inserimento fallisce l'oggetto viene eliminato o segnalato", async () => {
  const cleaned = fakeStore();
  cleaned.store.insert = async () => Promise.reject(databaseError());
  const report = await runIngest(options({ modality: "RM" }), cleaned.store);
  assert.equal(report.failed.length, 1);
  assert.equal(cleaned.objects.size, 0);
  assert.deepEqual(report.orphan_keys, []);

  const orphaned = fakeStore();
  orphaned.store.insert = async () => Promise.reject(databaseError());
  orphaned.store.exists = async () => Promise.reject(databaseError());
  const { orphan_keys } = await runIngest(options({ modality: "RM" }), orphaned.store);
  assert.deepEqual(orphan_keys, [...orphaned.objects.keys()]);
  assert.equal(orphan_keys.length, 1);
});

test("--sample-out affianca originale e WebP", async () => {
  const sampleOut = await mkdtemp(path.join(tmpdir(), "aequan-campioni-"));
  try {
    await runIngest(options({ modality: "RM", sampleOut }), null);
    const target = path.join(sampleOut, "IMG 2 ANNO/1 appello/RM/27/c.png");
    assert.equal((await sharp(await readFile(`${target}.webp`)).metadata()).format, "webp");
    assert.ok((await readFile(target)).length > 0);
  } finally {
    await rm(sampleOut, { recursive: true, force: true });
  }
});

test("in esame /api/images ignora i filtri e non espone indizi", async (t) => {
  const row = {
    id: "00000000-0000-4000-8000-000000000001",
    case_code: null,
    folder_path: "IMG 1 ANNO/1 appello/RX/Frattura",
    year: 1,
    session: "1 appello",
    modality: "RX",
    district: "polso",
    projection: "PA",
    mime_type: "image/webp",
    width: 60,
    height: 20,
  };
  const columns = Object.keys(row);
  let params: unknown[] = [];
  // Il driver Neon usa fetch: la risposta simulata restituisce sempre la stessa riga.
  t.mock.method(globalThis, "fetch", async (_url: unknown, init?: RequestInit) => {
    params = (JSON.parse(String(init?.body)) as { params: unknown[] }).params;
    return Response.json({
      command: "SELECT",
      rowCount: 1,
      rows: [Object.values(row).map((value) => (value === null ? null : String(value)))],
      fields: columns.map((name) => ({ name, dataTypeID: ["year", "width", "height"].includes(name) ? 23 : 25 })),
    });
  });
  const previous = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgresql://utente:prova@ep-prova.neon.test/aequan";
  try {
    const query = "folder=IMG%201%20ANNO&year=1&session=1%20Appello&modality=rx";
    const read = async (mode: string) => {
      const response = await GET(new Request(`http://localhost/api/images?${mode}&${query}`));
      assert.equal(response.status, 200);
      return ((await response.json()) as { images: Record<string, unknown>[] }).images[0];
    };
    const allowed = ["caseCode", "height", "id", "mimeType", "width"];
    for (const mode of ["mode=exam", "", "mode=altro"]) {
      assert.deepEqual(Object.keys(await read(mode)).sort(), allowed);
      for (const hint of ["IMG 1 ANNO", "1", "1 appello", "RX"]) assert.ok(!params.includes(hint));
    }
    const guided = await read("mode=guided");
    assert.deepEqual([guided.year, guided.session, guided.modality], [1, "1 appello", "RX"]);
    assert.ok(!("original_filename" in guided) && !("metadata" in guided));
    for (const hint of ["IMG 1 ANNO", "1", "1 appello", "RX"]) assert.ok(params.includes(hint));
    assert.equal((await GET(new Request("http://localhost/api/images?mode=guided&year=x"))).status, 400);
  } finally {
    if (previous === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previous;
  }
});
