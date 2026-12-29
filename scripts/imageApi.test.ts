/** Prove locali delle route delle lastre con database e bucket simulati: `npm run images:test`. */
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { S3Client } from "@aws-sdk/client-s3";
import { GET as readFileRoute } from "../app/api/images/[id]/file/route";
import { GET as list } from "../app/api/images/route";

const ID = "00000000-0000-4000-8000-000000000001";
const ROW = {
  id: ID,
  case_code: "PT-AEQ-05",
  folder_path: "IMG 1 ANNO/1 appello/RX/Frattura",
  year: 1,
  session: "1 appello",
  modality: "RX",
  district: "addome",
  projection: "AP",
  mime_type: "image/webp",
  width: 60,
  height: 20,
};
const ENV = {
  DATABASE_URL: "postgresql://utente:prova@ep-prova.neon.test/aequan",
  AWS_ENDPOINT_URL_S3: "https://s3.prova.test",
  AWS_REGION: "prova",
  AWS_ACCESS_KEY_ID: "prova",
  AWS_SECRET_ACCESS_KEY: "prova",
  S3_BUCKET: "prova",
};
const saved = { ...process.env };
let rows: Record<string, unknown>[] = [];
let params: unknown[] = [];
let queries = 0;

beforeEach(() => {
  Object.assign(process.env, ENV);
  delete process.env.IMAGES_GUIDED_CATALOG;
  rows = [ROW];
  params = [];
  queries = 0;
  // Il driver Neon usa fetch: la risposta simulata restituisce sempre le stesse righe.
  mock.method(globalThis, "fetch", async (_url: unknown, init?: RequestInit) => {
    queries += 1;
    params = (JSON.parse(String(init?.body)) as { params: unknown[] }).params;
    const columns = Object.keys(rows[0] ?? {});
    return Response.json({
      command: "SELECT",
      rowCount: rows.length,
      rows: rows.map((row) => Object.values(row).map((value) => (value === null ? null : String(value)))),
      fields: columns.map((name) => ({ name, dataTypeID: ["year", "width", "height"].includes(name) ? 23 : 25 })),
    });
  });
  mock.method(console, "error", () => {});
});

afterEach(() => {
  mock.restoreAll();
  for (const name of Object.keys(process.env)) if (!(name in saved)) delete process.env[name];
  Object.assign(process.env, saved);
});

function setNodeEnv(value: string) {
  (process.env as Record<string, string>).NODE_ENV = value;
}

const HINTS = "folder=IMG%201%20ANNO&year=1&session=1%20Appello&modality=rx";
const search = (query: string, headers?: HeadersInit) => list(new Request(`http://localhost/api/images?${query}`, { headers }));
const firstImage = async (response: Response) => ((await response.json()) as { images: Record<string, unknown>[] }).images[0];

test("fuori dalla guidata restituisce solo i dati minimi del caso richiesto", async () => {
  for (const mode of ["mode=exam", "", "mode=altro"]) {
    const response = await search(`${mode}&caseCode=PT-AEQ-05&${HINTS}`);
    assert.equal(response.status, 200);
    assert.deepEqual(await firstImage(response), { id: ID, projection: "AP", width: 60, height: 20, mimeType: "image/webp" });
    assert.ok(params.includes("PT-AEQ-05"));
    for (const hint of ["IMG 1 ANNO", "1", "1 appello", "RX"]) assert.ok(!params.includes(hint));
  }
});

test("fuori dalla guidata il catalogo senza caso è rifiutato", async () => {
  assert.equal((await search("mode=exam")).status, 400);
  assert.equal((await search("caseCode=%20")).status, 400);
  assert.equal(queries, 0);
});

test("la guidata mostra il catalogo solo fuori produzione o con la variabile dedicata", async () => {
  const guided = await firstImage(await search(`mode=guided&${HINTS}`));
  assert.deepEqual([guided.year, guided.session, guided.modality, guided.district], [1, "1 appello", "RX", "addome"]);
  assert.ok(!("original_filename" in guided) && !("metadata" in guided));
  for (const hint of ["IMG 1 ANNO", "1", "1 appello", "RX"]) assert.ok(params.includes(hint));
  assert.equal((await search("mode=guided&year=x")).status, 400);

  setNodeEnv("production");
  assert.equal((await search("mode=guided")).status, 400);
  assert.ok(!("folder" in (await firstImage(await search("mode=guided&caseCode=PT-AEQ-05")))));
  process.env.IMAGES_GUIDED_CATALOG = "1";
  assert.equal((await firstImage(await search("mode=guided"))).folder, ROW.folder_path);
});

const file = (id: string, headers?: HeadersInit) =>
  readFileRoute(new Request(`http://localhost/api/images/${id}/file`, { headers }), { params: Promise.resolve({ id }) });

test("il file arriva dal bucket con tipo e cache corretti", async () => {
  rows = [{ storage_key: `images/${ID}.webp` }];
  const send = mock.method(S3Client.prototype, "send", async () => ({
    Body: { transformToWebStream: () => new Blob(["webp"]).stream() },
    ContentLength: 4,
  }));
  const response = await file(ID);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/webp");
  assert.equal(response.headers.get("cache-control"), "private, max-age=300");
  assert.equal(await response.text(), "webp");
  assert.deepEqual((send.mock.calls[0].arguments[0] as { input: unknown }).input, { Bucket: "prova", Key: `images/${ID}.webp` });
});

test("il file rifiuta id non validi, altre origini, lastre assenti e bucket in errore", async () => {
  assert.equal((await file("x")).status, 400);
  assert.equal((await file(ID, { "sec-fetch-site": "cross-site" })).status, 403);
  rows = [];
  assert.equal((await file(ID)).status, 404);
  rows = [{ storage_key: `images/${ID}.webp` }];
  mock.method(S3Client.prototype, "send", async () => Promise.reject(new Error("NoSuchKey")));
  const failed = await file(ID);
  assert.deepEqual([failed.status, failed.headers.get("cache-control")], [503, "no-store"]);
  delete process.env.DATABASE_URL;
  assert.equal((await file(ID)).status, 503);
});
