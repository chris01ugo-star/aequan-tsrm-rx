import { formatClock } from "@/lib/number";
import { clampTechnique } from "@/lib/rxGeometry";
import { pruneSessionImages, putSessionImage } from "@/lib/sessionImageStore";
import type { Evaluation, PracticeRecord, Technique } from "@/types/rx";

export type SavedSession = {
  id: string;
  caseId: string;
  caseTitle: string;
  score: number;
  max: number;
  shots: number;
  cumulativeDap: number;
  savedAt: string;
  rejects?: { shot: number; reason: string }[];
  /** Accettazione e chat. Assente sulle sessioni già salvate. */
  practice?: PracticeRecord;
  /** Tecnica allegata da sessioni precedenti. In lettura viene completata con i default. */
  technique?: Technique;
  durationSec?: number;
  /** Valutazione completa. Le sessioni vecchie non ce l'hanno. */
  evaluation?: Evaluation;
  /** Id della miniatura JPEG in IndexedDB. Assente se la sessione non ha una lastra. */
  thumbnailId?: string;
};

const KEY = "aequan.tsrm.sessions.v1";
const PROGRESS_KEY = "aequan.tsrm.progress.v1";
const listeners = new Set<() => void>();
let snapshot = "[]";
let hydrated = false;

export function subscribeSessions(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getSessionSnapshot(): string {
  if (!hydrated && typeof window !== "undefined") {
    const raw = window.localStorage.getItem(KEY) ?? "[]";
    hydrated = true;
    snapshot = raw.includes("data:image") ? migrateInlineSnapshots(raw) : raw;
    if (snapshot !== raw) {
      try {
        window.localStorage.setItem(KEY, snapshot);
      } catch {
        // La copia in memoria è già senza JPEG. Un avvio successivo riprova la scrittura.
      }
    }
  }
  return snapshot;
}

function dataUrlOf(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const url = (value as { finalSnapshotDataUrl?: unknown }).finalSnapshotDataUrl;
  return typeof url === "string" && url.startsWith("data:image/") ? url : null;
}

function stripDataUrl(value: unknown): void {
  if (!value || typeof value !== "object") return;
  delete (value as { finalSnapshotDataUrl?: string }).finalSnapshotDataUrl;
}

function practiceOfEvaluation(record: Record<string, unknown>): unknown {
  const evaluation = record.evaluation;
  if (!evaluation || typeof evaluation !== "object") return null;
  return (evaluation as { practice?: unknown }).practice;
}

/** Prima lettura: sposta i JPEG già salvati dentro il JSON di localStorage. Non notifica React. */
function migrateInlineSnapshots(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return raw;
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const record = item as Record<string, unknown>;
      const dataUrl = dataUrlOf(record.practice) ?? dataUrlOf(practiceOfEvaluation(record));
      stripDataUrl(record.practice);
      stripDataUrl(practiceOfEvaluation(record));
      if (!dataUrl) continue;
      const id = typeof record.id === "string" && record.id ? record.id : crypto.randomUUID();
      if (typeof record.id !== "string" || !record.id) record.id = id;
      if (typeof record.thumbnailId !== "string" || !record.thumbnailId) record.thumbnailId = id;
      void putSessionImage(String(record.thumbnailId), dataUrl);
    }
    return JSON.stringify(parsed);
  } catch {
    return raw;
  }
}

function withoutSnapshot(practice: PracticeRecord | undefined): PracticeRecord | undefined {
  if (!practice?.finalSnapshotDataUrl) return practice;
  const next = { ...practice };
  delete next.finalSnapshotDataUrl;
  return next;
}

function detachSessionImage(session: SavedSession): SavedSession {
  const dataUrl = session.practice?.finalSnapshotDataUrl ?? session.evaluation?.practice?.finalSnapshotDataUrl;
  const thumbnailId =
    dataUrl && dataUrl.startsWith("data:image/") ? session.thumbnailId || session.id : session.thumbnailId;
  if (dataUrl && thumbnailId && dataUrl.startsWith("data:image/")) void putSessionImage(thumbnailId, dataUrl);
  return {
    ...session,
    thumbnailId,
    practice: withoutSnapshot(session.practice),
    evaluation: session.evaluation
      ? { ...session.evaluation, practice: withoutSnapshot(session.evaluation.practice) }
      : session.evaluation,
  };
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

/** Sessioni vecchie possono omettere campi o portare una tecnica con nomi precedenti. */
export function readSessions(raw: string): SavedSession[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const record = item as Partial<SavedSession> & { technique?: Partial<Technique> };
      const session: SavedSession = {
        id: typeof record.id === "string" ? record.id : "",
        caseId: typeof record.caseId === "string" ? record.caseId : "",
        caseTitle: typeof record.caseTitle === "string" ? record.caseTitle : "Sessione",
        score: finiteOr(record.score, 0),
        max: finiteOr(record.max, 0),
        shots: finiteOr(record.shots, 0),
        cumulativeDap: finiteOr(record.cumulativeDap, 0),
        savedAt: typeof record.savedAt === "string" ? record.savedAt : "",
        rejects: Array.isArray(record.rejects) ? record.rejects : undefined,
        practice: record.practice,
        durationSec: typeof record.durationSec === "number" ? record.durationSec : undefined,
        evaluation: record.evaluation && typeof record.evaluation === "object" ? record.evaluation : undefined,
        thumbnailId: typeof record.thumbnailId === "string" ? record.thumbnailId : undefined,
      };
      if (record.technique) session.technique = clampTechnique(record.technique);
      return [session];
    });
  } catch {
    return [];
  }
}

export function saveSessions(sessions: SavedSession[]): void {
  const light = sessions.slice(0, 40).map(detachSessionImage);
  snapshot = JSON.stringify(light);
  hydrated = true;
  window.localStorage.setItem(KEY, snapshot);
  const keep = new Set(light.map((item) => item.thumbnailId).filter((id): id is string => Boolean(id)));
  void pruneSessionImages(keep);
  listeners.forEach((listener) => listener());
}

export function stampNow(): string {
  return formatClock(new Date());
}

const progressListeners = new Set<() => void>();
let progressSnapshot = "";
let progressHydrated = false;

export function subscribeProgress(listener: () => void): () => void {
  progressListeners.add(listener);
  return () => progressListeners.delete(listener);
}

export function getProgressSnapshot(): string {
  if (!progressHydrated && typeof window !== "undefined") {
    progressSnapshot = window.localStorage.getItem(PROGRESS_KEY) ?? "";
    progressHydrated = true;
  }
  return progressSnapshot;
}

export function setProgressCase(caseId: string): void {
  progressSnapshot = caseId;
  progressHydrated = true;
  if (caseId) window.localStorage.setItem(PROGRESS_KEY, caseId);
  else window.localStorage.removeItem(PROGRESS_KEY);
  progressListeners.forEach((listener) => listener());
}
