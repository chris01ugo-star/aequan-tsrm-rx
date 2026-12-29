/** Controlli dell'associazione tra lastre e casi, separati dalla riga di comando per poterli provare in locale. */
import type { BuiltInView, ClinicalCase } from "@/types/rx";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export type Tag = { id: string; projection: BuiltInView };

export type TagRow = {
  id: string;
  case_code: string | null;
  projection: string | null;
  district: string | null;
  modality: string | null;
  folder_path: string;
  original_filename: string;
  width: number | null;
  height: number | null;
  sha256: string;
  is_active: boolean;
};

export type PlannedTag = Tag & { row: TagRow; changed: boolean };

/** Legge il file di mappatura. Le proiezioni ammesse sono soltanto quelle previste dal caso in `builtInImages`. */
export function parseMapping(value: unknown, cases: ClinicalCase[]): { clinical: ClinicalCase; tags: Tag[] } {
  const body = (value ?? {}) as { caseId?: unknown; images?: unknown };
  const clinical = cases.find((item) => item.id === body.caseId);
  if (!clinical) throw new Error(`caseId non presente in src/data/cases.ts: ${String(body.caseId)}`);
  if (!Array.isArray(body.images) || body.images.length === 0) throw new Error("images deve contenere almeno una lastra");
  const allowed = Object.keys(clinical.builtInImages ?? {}) as BuiltInView[];
  const tags = body.images.map((item: { id?: unknown; projection?: unknown } | null): Tag => {
    const id = String(item?.id).toLowerCase();
    if (!UUID.test(id)) throw new Error(`id non valido: ${String(item?.id)}`);
    const projection = allowed.find((view) => view === item?.projection);
    if (!projection) {
      throw new Error(`${id}: proiezione ${String(item?.projection)} non prevista da ${clinical.id} (ammesse: ${allowed.join(", ") || "nessuna"})`);
    }
    return { id, projection };
  });
  for (const key of ["id", "projection"] as const) {
    if (new Set(tags.map((tag) => tag[key])).size !== tags.length) throw new Error(`${key} ripetuto nella mappatura`);
  }
  return { clinical, tags };
}

/** `rows` contiene le lastre della mappatura e quelle già associate al caso. Con un solo errore non si scrive nulla. */
export function planTags(clinical: ClinicalCase, tags: Tag[], rows: TagRow[]): { plan: PlannedTag[]; errors: string[] } {
  const plan: PlannedTag[] = [];
  const errors: string[] = [];
  const mapped = new Set(tags.map((tag) => tag.id));
  for (const tag of tags) {
    const row = rows.find((item) => item.id === tag.id);
    if (!row) {
      errors.push(`${tag.id}: non presente in rx_images`);
      continue;
    }
    if (!row.is_active) errors.push(`${tag.id}: lastra disattivata`);
    if (row.modality && row.modality !== "RX") errors.push(`${tag.id}: modalità ${row.modality}, attesa RX`);
    if (row.district && row.district !== (clinical.district ?? "torace")) {
      errors.push(`${tag.id}: distretto ${row.district}, atteso ${clinical.district ?? "torace"}`);
    }
    if (row.case_code && row.case_code !== clinical.pseudoId) errors.push(`${tag.id}: già associata a ${row.case_code}`);
    const rival = rows.find(
      (item) => item.is_active && !mapped.has(item.id) && item.case_code === clinical.pseudoId && item.projection === tag.projection,
    );
    if (rival) errors.push(`${tag.id}: ${clinical.id} ha già una lastra ${tag.projection} (${rival.id})`);
    plan.push({ ...tag, row, changed: row.case_code !== clinical.pseudoId || row.projection !== tag.projection });
  }
  return { plan, errors };
}
