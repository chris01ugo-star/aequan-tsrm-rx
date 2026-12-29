/** Prove locali dell'associazione lastre-casi, senza database: `npm run images:test`. */
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { test } from "node:test";
import { CASES, getCase } from "@/data/cases";
import { REPO_ROOT } from "./scriptEnv";
import { parseMapping, planTags, type Tag, type TagRow } from "./tagCore";

const A = "00000000-0000-4000-8000-00000000000a";
const B = "00000000-0000-4000-8000-00000000000b";
const addome = getCase("RX-05");
const tags: Tag[] = [{ id: A, projection: "AP" }];

function row(extra: Partial<TagRow> = {}): TagRow {
  return {
    id: A,
    case_code: null,
    projection: null,
    district: "addome",
    modality: "RX",
    folder_path: "rx addome",
    original_filename: "a.jpg",
    width: 10,
    height: 10,
    sha256: "x",
    is_active: true,
    ...extra,
  };
}

test("ogni file di mappatura copre tutte le proiezioni del proprio caso, senza lastre ripetute", async () => {
  const folder = path.join(REPO_ROOT, "scripts");
  const files = (await readdir(folder)).filter((name) => /^case-images-.+\.json$/.test(name));
  assert.ok(files.length > 0);
  const ids: string[] = [];
  for (const name of files) {
    const { clinical, tags: found } = parseMapping(JSON.parse(await readFile(path.join(folder, name), "utf8")), CASES);
    assert.equal(name, `case-images-${clinical.id.toLowerCase()}.json`);
    assert.deepEqual(found.map((tag) => tag.projection).sort(), Object.keys(clinical.builtInImages ?? {}).sort(), name);
    ids.push(...found.map((tag) => tag.id));
  }
  assert.equal(new Set(ids).size, ids.length);
});

test("rifiuta casi, id e proiezioni non validi o ripetuti", () => {
  const parse = (images: unknown, caseId = "RX-05") => () => parseMapping({ caseId, images }, CASES);
  assert.throws(parse(tags, "RX-99"), /caseId/);
  assert.throws(parse([]), /almeno una/);
  assert.throws(parse([{ id: "x", projection: "AP" }]), /id non valido/);
  assert.throws(parse([{ id: A, projection: "SUPINO" }]), /ammesse: AP, LL/);
  assert.throws(parse([...tags, { id: B, projection: "AP" }]), /projection ripetuto/);
  assert.throws(parse([...tags, { id: A, projection: "LL" }]), /id ripetuto/);
});

test("pianifica solo le modifiche necessarie", () => {
  const first = planTags(addome, tags, [row()]);
  assert.deepEqual([first.errors, first.plan[0].changed], [[], true]);
  const again = planTags(addome, tags, [row({ case_code: "PT-AEQ-05", projection: "AP" })]);
  assert.deepEqual([again.errors, again.plan[0].changed], [[], false]);
  assert.deepEqual(planTags(addome, tags, [row({ modality: null, district: null })]).errors, []);
});

test("segnala lastre assenti, incoerenti o già assegnate", () => {
  const errors = (rows: TagRow[]) => planTags(addome, tags, rows).errors.join();
  assert.match(errors([]), /non presente/);
  assert.match(errors([row({ is_active: false })]), /disattivata/);
  assert.match(errors([row({ modality: "TC" })]), /modalità TC/);
  assert.match(errors([row({ district: "polso" })]), /distretto polso/);
  assert.match(errors([row({ case_code: "PT-AEQ-06" })]), /già associata/);
  assert.match(errors([row(), row({ id: B, case_code: "PT-AEQ-05", projection: "AP" })]), /ha già una lastra AP/);
});
