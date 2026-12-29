/**
 * Lastre caricate dall'utente. IndexedDB nativo, con copia in memoria
 * se il database è bloccato. Il motore 2D legge i pixel già decodificati.
 */

import { presetById, presetForDistrict, referenceGridMode } from "@/data/anatomyPresets";
import type { BodyDistrict, ClinicalCase, GridMode, Projection } from "@/types/rx";

export type ArtifactPreset = "none" | "metal_foreign_body" | "grid_lines_moire" | "double_exposure";

export type PlateSlot = "PA" | "AP" | "LL" | "OBLIQUA";

const PLATE_SLOTS: PlateSlot[] = ["PA", "AP", "LL", "OBLIQUA"];

export type PlatePixels = {
  width: number;
  height: number;
  /** Luminanza del file, 0–255, senza inversione di polarità. */
  raw: Uint8Array;
};

export type StoredPlate = {
  mime: string;
  bytes: ArrayBuffer;
};

export type UploadedRadiographSet = {
  id: string;
  name: string;
  presetId: string;
  refKv: number;
  refMas: number;
  refSidCm: number;
  thicknessCm: number;
  /** true = il file è bone-black e va invertito prima della fisica. */
  invertSource: boolean;
  artifactPreset: ArtifactPreset;
  slots: Partial<Record<PlateSlot, StoredPlate>>;
  /** DRL in Gy·cm² per questo set. Se assente si usa il preset anatomico. */
  drlDapGyCm2?: number;
  /** Griglia di riferimento per la fluenza. Se assente si usa il preset. */
  referenceGrid?: GridMode;
};

export type EngineMode = "drr" | "plate";

type Memory = {
  mode: EngineMode;
  active: UploadedRadiographSet | null;
  pixels: Partial<Record<PlateSlot, PlatePixels>>;
  previews: Partial<Record<PlateSlot, string>>;
  catalog: { id: string; name: string; presetId: string }[];
  memoryOnly: boolean;
};

const DB_NAME = "aequan-rx-plates";
const STORE = "sets";
const MODE_KEY = "aequan.rx.engine.v1";

const listeners = new Set<() => void>();
let revision = 0;
const memory: Memory = {
  mode: "drr",
  active: null,
  pixels: {},
  previews: {},
  catalog: [],
  memoryOnly: false,
};

const memorySets = new Map<string, UploadedRadiographSet>();

export function subscribeImageStudio(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getImageStudioSnapshot(): string {
  return String(revision);
}

function emit(): void {
  revision += 1;
  listeners.forEach((listener) => listener());
}

export function getEngineMode(): EngineMode {
  return memory.mode;
}

export function getActiveSet(): UploadedRadiographSet | null {
  return memory.active;
}

export function getStudioCatalog(): Memory["catalog"] {
  return memory.catalog;
}

export function getPlatePreview(slot: PlateSlot): string | null {
  return memory.previews[slot] ?? null;
}

export function sourceLabel(): string {
  return "MOD: DX · SALA RX 01";
}

export type PlateResolve = {
  plate: PlatePixels;
  slot: PlateSlot;
  /** false se la vista richiesta non è stata caricata e si usa un'altra lastra del set. */
  matched: boolean;
};

function wantedSlot(projection: Projection, oblique: boolean): PlateSlot {
  if (oblique) return "OBLIQUA";
  if (projection === "AP") return "AP";
  if (projection === "LL") return "LL";
  return "PA";
}

/** Lastra della proiezione richiesta. Se manca, la prima disponibile, con `matched: false`. */
export function resolvePlate(projection: Projection, oblique = false): PlateResolve | null {
  if (memory.mode !== "plate") return null;
  const want = wantedSlot(projection, oblique);
  const exact = memory.pixels[want];
  if (exact) return { plate: exact, slot: want, matched: true };
  for (const slot of PLATE_SLOTS) {
    const plate = memory.pixels[slot];
    if (plate) return { plate, slot, matched: false };
  }
  return null;
}

/** Lastra della proiezione richiesta, oppure la primaria se quella vista non c'è. */
export function plateForProjection(projection: Projection): PlatePixels | null {
  return resolvePlate(projection)?.plate ?? null;
}

export function plateEngineReady(projection: Projection): boolean {
  return plateForProjection(projection) !== null;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB non disponibile"));
  });
}

async function idbGetAll(): Promise<UploadedRadiographSet[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readonly");
    const request = tx.objectStore(STORE).getAll();
    request.onsuccess = () => resolve((request.result as UploadedRadiographSet[]) ?? []);
    request.onerror = () => reject(request.error);
  });
}

async function idbPut(set: UploadedRadiographSet): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(set);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function hydrateImageStore(): Promise<void> {
  if (typeof window === "undefined") return;
  const savedMode = window.localStorage.getItem(MODE_KEY);
  if (savedMode === "plate" || savedMode === "drr") memory.mode = savedMode;
  try {
    const sets = await idbGetAll();
    memory.memoryOnly = false;
    memory.catalog = sets.map((item) => ({ id: item.id, name: item.name, presetId: item.presetId }));
    const activeId = window.localStorage.getItem(`${MODE_KEY}.active`);
    const active = sets.find((item) => item.id === activeId) ?? null;
    if (active) await adoptSet(active, false);
    else emit();
  } catch {
    memory.memoryOnly = true;
    memory.catalog = [...memorySets.values()].map((item) => ({
      id: item.id,
      name: item.name,
      presetId: item.presetId,
    }));
    emit();
  }
}

async function decodePlate(plate: StoredPlate, builtIn: boolean, invertSource: boolean): Promise<PlatePixels> {
  const blob = new Blob([plate.bytes], { type: plate.mime });
  const bitmap = await createImageBitmap(blob);
  const maxEdge = 512;
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas 2D non disponibile");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const image = ctx.getImageData(0, 0, width, height);
  const raw = new Uint8Array(width * height);
  for (let i = 0; i < raw.length; i += 1) {
    const o = i * 4;
    raw[i] = (image.data[o] * 0.2126 + image.data[o + 1] * 0.7152 + image.data[o + 2] * 0.0722 + 0.5) | 0;
  }
  if (builtIn) clearBurnedExposure(raw, width, height, scale);
  // La pulizia cerca il chiaro fuori dal campo: su una sorgente bone-black va eseguita a polarità corretta.
  if (invertSource) for (let i = 0; i < raw.length; i += 1) raw[i] = 255 - raw[i];
  clearWhiteFrame(raw, width, height);
  if (invertSource) for (let i = 0; i < raw.length; i += 1) raw[i] = 255 - raw[i];
  return { width, height, raw };
}

/**
 * I radiogrammi dei casi riportano, impressi in basso a sinistra, i kVp e i mA reali
 * dell'esame: in modalità esame rivelerebbero i valori di riferimento. L'area (in pixel del
 * file originale, uguale per tutti) si ricostruisce dai pixel adiacenti sopra e a destra.
 * I file caricati dal docente non vengono modificati.
 */
function clearBurnedExposure(raw: Uint8Array, width: number, height: number, scale: number): void {
  const right = Math.min(width - 4, Math.ceil(84 * scale));
  const top = Math.max(3, Math.floor(height - 136 * scale));
  const bottom = Math.min(height - 1, Math.ceil(height - 86 * scale));
  for (let y = top; y <= bottom; y += 1) {
    const side = (raw[y * width + right + 1] + raw[y * width + right + 2] + raw[y * width + right + 3]) / 3;
    for (let x = 0; x <= right; x += 1) {
      const above = (raw[(top - 1) * width + x] + raw[(top - 2) * width + x] + raw[(top - 3) * width + x]) / 3;
      const nearTop = 1 / (y - top + 1);
      const nearSide = 1 / (right - x + 1);
      raw[y * width + x] = Math.round((above * nearTop + side * nearSide) / (nearTop + nearSide));
    }
  }
}

/** Lato, in pixel, dell'area d'angolo da cui parte la ricerca del chiaro fuori dal campo. */
const CORNER_PX = 12;
/** Larghezza massima, in pixel, della sfumatura tra collare chiaro e campo irradiato. */
const FEATHER_PX = 6;

/**
 * Collare chiaro del file e area bianca esterna al campo irradiato: diventano nero radiografico.
 * L'area esterna occupa sempre un angolo del fotogramma ed è uniforme. Una protesi o un chiodo che
 * escono da un solo lato sono altrettanto chiari, ma non partono da un angolo: restano intatti.
 */
export function clearWhiteFrame(raw: Uint8Array, width: number, height: number): void {
  const source = raw.slice();
  const depth = 10;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < depth; x += 1) {
      const here = raw[y * width + x];
      const inner = raw[y * width + Math.min(width - 1, x + 12)];
      if (here >= 200 && here > inner + 30) raw[y * width + x] = 0;
      const xx = width - 1 - x;
      const there = raw[y * width + xx];
      const inward = raw[y * width + Math.max(0, xx - 12)];
      if (there >= 200 && there > inward + 30) raw[y * width + xx] = 0;
    }
  }
  for (let x = 0; x < width; x += 1) {
    for (let y = 0; y < depth; y += 1) {
      const here = raw[y * width + x];
      const inner = raw[Math.min(height - 1, y + 12) * width + x];
      if (here >= 200 && here > inner + 30) raw[y * width + x] = 0;
      const yy = height - 1 - y;
      const there = raw[yy * width + x];
      const inward = raw[Math.max(0, yy - 12) * width + x];
      if (there >= 200 && there > inward + 30) raw[yy * width + x] = 0;
    }
  }
  const isFlat = (x: number, y: number) => {
    const here = source[y * width + x];
    return [[-3, 0], [3, 0], [0, -3], [0, 3]].every(([dx, dy]) => {
      const xx = Math.min(width - 1, Math.max(0, x + dx));
      const yy = Math.min(height - 1, Math.max(0, y + dy));
      return Math.abs(here - source[yy * width + xx]) < 18;
    });
  };
  const seen = new Uint8Array(raw.length);
  const stack: number[] = [];
  const consider = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = y * width + x;
    if (seen[i] || !(raw[i] >= 246 || (raw[i] >= 200 && isFlat(x, y)))) return;
    seen[i] = 1;
    stack.push(i);
  };
  for (let y = 0; y < CORNER_PX; y += 1) {
    for (let x = 0; x < CORNER_PX; x += 1) {
      consider(x, y);
      consider(width - 1 - x, y);
      consider(x, height - 1 - y);
      consider(width - 1 - x, height - 1 - y);
    }
  }
  while (stack.length > 0) {
    const i = stack.pop() as number;
    raw[i] = 0;
    const x = i % width;
    const y = (i / width) | 0;
    consider(x + 1, y);
    consider(x - 1, y);
    consider(x, y + 1);
    consider(x, y - 1);
  }
  // Il test di uniformità si ferma prima del margine: si completa l'area chiara adiacente.
  const cleared: number[] = [];
  for (let i = 0; i < seen.length; i += 1) if (seen[i]) cleared.push(i);
  for (const i of cleared) {
    const x = i % width;
    const y = (i / width) | 0;
    for (let yy = Math.max(0, y - 4); yy <= Math.min(height - 1, y + 4); yy += 1) {
      for (let xx = Math.max(0, x - 4); xx <= Math.min(width - 1, x + 4); xx += 1) {
        if (source[yy * width + xx] >= 200) raw[yy * width + xx] = 0;
      }
    }
  }
  // Sfumatura del bordo: si segue solo la discesa ripida di luminanza, poi si trova il campo irradiato.
  let front: number[] = [];
  for (let i = 0; i < raw.length; i += 1) if (raw[i] === 0 && source[i] >= 200) front.push(i);
  for (let step = 0; step < FEATHER_PX && front.length > 0; step += 1) {
    const next: number[] = [];
    for (const i of front) {
      const x = i % width;
      const near = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width];
      for (const j of near) {
        if (j < 0 || j >= raw.length || raw[j] === 0 || source[j] > source[i] - 8) continue;
        raw[j] = 0;
        next.push(j);
      }
    }
    front = next;
  }
}

function revokePreviews(): void {
  for (const url of Object.values(memory.previews)) {
    if (url) URL.revokeObjectURL(url);
  }
  memory.previews = {};
}

/** `isCurrent` false dopo la decodifica: nel frattempo è stato richiesto un altro caso, quindi non si tocca nulla. */
async function adoptSet(
  set: UploadedRadiographSet,
  persistActive: boolean,
  isCurrent: () => boolean = () => true,
): Promise<boolean> {
  const pixels: Memory["pixels"] = {};
  const previews: Memory["previews"] = {};
  for (const slot of PLATE_SLOTS) {
    const plate = set.slots[slot];
    if (!plate) continue;
    pixels[slot] = await decodePlate(plate, set.id.startsWith("builtin:"), set.invertSource);
  }
  if (!isCurrent()) return false;
  revokePreviews();
  for (const slot of PLATE_SLOTS) {
    const plate = set.slots[slot];
    if (plate) previews[slot] = URL.createObjectURL(new Blob([plate.bytes], { type: plate.mime }));
  }
  memory.active = set;
  memory.pixels = pixels;
  memory.previews = previews;
  if (persistActive && typeof window !== "undefined") {
    window.localStorage.setItem(`${MODE_KEY}.active`, set.id);
  }
  emit();
  return true;
}

export async function saveRadiographSet(
  set: UploadedRadiographSet,
  mode: EngineMode,
): Promise<void> {
  memory.mode = mode;
  if (typeof window !== "undefined") window.localStorage.setItem(MODE_KEY, mode);
  if (memory.memoryOnly) memorySets.set(set.id, set);
  else {
    try {
      await idbPut(set);
    } catch {
      memory.memoryOnly = true;
      memorySets.set(set.id, set);
    }
  }
  const catalog = memory.catalog.filter((item) => item.id !== set.id);
  memory.catalog = [{ id: set.id, name: set.name, presetId: set.presetId }, ...catalog].slice(0, 12);
  await adoptSet(set, true);
}

export async function loadRadiographSet(id: string): Promise<void> {
  const local = memorySets.get(id);
  if (local) {
    memory.mode = "plate";
    await adoptSet(local, true);
    return;
  }
  const sets = await idbGetAll();
  const found = sets.find((item) => item.id === id);
  if (!found) return;
  memory.mode = "plate";
  if (typeof window !== "undefined") window.localStorage.setItem(MODE_KEY, "plate");
  await adoptSet(found, true);
}

export function setEngineMode(mode: EngineMode): void {
  memory.mode = mode;
  if (typeof window !== "undefined") window.localStorage.setItem(MODE_KEY, mode);
  emit();
}

export async function fileToStoredPlate(file: File): Promise<StoredPlate> {
  const bytes = await file.arrayBuffer();
  return { mime: file.type || "image/png", bytes };
}

let armToken = 0;
let transientArmed = false;

function savedEngineMode(): EngineMode {
  if (typeof window === "undefined") return "drr";
  return window.localStorage.getItem(MODE_KEY) === "plate" ? "plate" : "drr";
}

function presetIdFor(district: BodyDistrict | undefined): string {
  return presetForDistrict(district).id;
}

function thicknessOf(district: BodyDistrict | undefined): number {
  return presetForDistrict(district).thicknessCm;
}

function mid(range: [number, number] | undefined, fallback: number): number {
  return range ? (range[0] + range[1]) / 2 : fallback;
}

function isTeacherOverride(set: UploadedRadiographSet, caseId: string): boolean {
  return !set.id.startsWith("builtin:") && (set.id === caseId || set.presetId === caseId || set.name.includes(caseId));
}

async function findTeacherOverride(caseId: string): Promise<UploadedRadiographSet | null> {
  const match = (set: UploadedRadiographSet) => isTeacherOverride(set, caseId);
  for (const set of memorySets.values()) {
    if (match(set) && Object.values(set.slots).some(Boolean)) return set;
  }
  try {
    const sets = await idbGetAll();
    return sets.find((set) => match(set) && Object.values(set.slots).some(Boolean)) ?? null;
  } catch {
    return null;
  }
}

async function restoreSavedEngine(): Promise<void> {
  const saved = savedEngineMode();
  memory.mode = saved;
  if (saved !== "plate") {
    memory.active = null;
    memory.pixels = {};
    revokePreviews();
    emit();
    return;
  }
  const activeId = typeof window === "undefined" ? null : window.localStorage.getItem(`${MODE_KEY}.active`);
  if (!activeId || activeId.startsWith("builtin:")) {
    emit();
    return;
  }
  await loadRadiographSet(activeId);
}

/** Oltre questi tempi si usa il JPEG locale: l'archivio remoto non deve bloccare la simulazione. */
const LOOKUP_TIMEOUT_MS = 8_000;
const FILE_TIMEOUT_MS = 15_000;

type CatalogImage = { id: string; projection: string | null };

/** Id delle lastre associate al caso su Neon, per proiezione. Vuoto se il caso non ne ha o il catalogo non risponde. */
async function findCatalogPlates(caseCode: string): Promise<Partial<Record<PlateSlot, string>>> {
  const found: Partial<Record<PlateSlot, string>> = {};
  try {
    const response = await fetch(`/api/images?caseCode=${encodeURIComponent(caseCode)}`, {
      signal: AbortSignal.timeout(LOOKUP_TIMEOUT_MS),
    });
    if (!response.ok) return found;
    const { images } = (await response.json()) as { images: CatalogImage[] };
    for (const image of images) {
      const slot = PLATE_SLOTS.find((item) => item === image.projection);
      if (slot) found[slot] ??= `/api/images/${encodeURIComponent(image.id)}/file`;
    }
    return found;
  } catch {
    return {};
  }
}

/** null se il file non arriva o non è un'immagine leggibile. Non rilancia. */
async function fetchPlate(url: string): Promise<StoredPlate | null> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(FILE_TIMEOUT_MS) });
    if (!response.ok) return null;
    const bytes = await response.arrayBuffer();
    const mime = response.headers.get("content-type") || "image/jpeg";
    (await createImageBitmap(new Blob([bytes], { type: mime }))).close();
    return { mime, bytes };
  } catch {
    return null;
  }
}

/** Set già scaricati nella vita della pagina: il laboratorio dei parametri riarma il caso a ogni modifica. */
const caseSets = new Map<string, Promise<UploadedRadiographSet | null>>();

/** Per ogni proiezione del caso: lastra su Neon, se associata e raggiungibile, altrimenti JPEG locale. */
async function loadCaseSet(clinical: ClinicalCase, entries: [PlateSlot, string][]): Promise<UploadedRadiographSet | null> {
  const catalog = await findCatalogPlates(clinical.pseudoId);
  const slots: UploadedRadiographSet["slots"] = {};
  await Promise.all(
    entries.map(async ([slot, localUrl]) => {
      const remoteUrl = catalog[slot];
      const plate = (remoteUrl ? await fetchPlate(remoteUrl) : null) ?? (await fetchPlate(localUrl));
      if (plate) slots[slot] = plate;
    }),
  );
  if (Object.keys(slots).length === 0) return null;
  const preset = presetById(presetIdFor(clinical.district));
  return {
    id: `builtin:${clinical.id}`,
    name: clinical.title,
    presetId: preset.id,
    refKv: mid(clinical.targetKvpRange, preset.refKv),
    refMas: mid(clinical.targetMasRange, preset.refMas),
    refSidCm: mid(clinical.targetSidCm, preset.refSidCm),
    thicknessCm: thicknessOf(clinical.district),
    invertSource: false,
    artifactPreset: "none",
    drlDapGyCm2: clinical.drlDap ? clinical.drlDap / 10 : preset.drlDapGyCm2,
    referenceGrid: referenceGridMode(clinical),
    slots,
  };
}

/** true se lo scatto userebbe le lastre di questo caso. I casi senza lastre usano il motore volumetrico. */
export function casePlatesReady(clinical: ClinicalCase): boolean {
  if (Object.keys(clinical.builtInImages ?? {}).length === 0) return true;
  const active = memory.active;
  return memory.mode === "plate" && active !== null && (active.id === `builtin:${clinical.id}` || isTeacherOverride(active, clinical.id));
}

/**
 * Priorità: override del docente in IndexedDB per questo caso, altrimenti
 * le radiografie reali del caso. Non scrive la modalità salvata in localStorage.
 * Se nessuna lastra è disponibile non arma nulla: verificare con `casePlatesReady`.
 */
export async function armCasePlates(clinical: ClinicalCase): Promise<void> {
  const token = ++armToken;
  const isCurrent = () => token === armToken;
  const override = await findTeacherOverride(clinical.id);
  if (!isCurrent()) return;
  if (override) {
    transientArmed = false;
    memory.mode = "plate";
    await adoptSet(override, false, isCurrent);
    return;
  }
  const entries = Object.entries(clinical.builtInImages ?? {}).filter((entry): entry is [PlateSlot, string] => {
    const [slot, url] = entry;
    return Boolean(url) && (PLATE_SLOTS as string[]).includes(slot);
  });
  if (entries.length === 0) {
    if (transientArmed) {
      transientArmed = false;
      await restoreSavedEngine();
    }
    return;
  }
  let pending = caseSets.get(clinical.id);
  if (!pending) {
    pending = loadCaseSet(clinical, entries);
    caseSets.set(clinical.id, pending);
  }
  const set = await pending;
  if (!set) caseSets.delete(clinical.id);
  if (!set || !isCurrent()) return;
  transientArmed = true;
  memory.mode = "plate";
  if (memory.active !== set) await adoptSet(set, false, isCurrent);
}
