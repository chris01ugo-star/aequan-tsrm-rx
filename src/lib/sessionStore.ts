import { formatClock } from "@/lib/number";
import { clampTechnique } from "@/lib/rxGeometry";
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
    snapshot = window.localStorage.getItem(KEY) ?? "[]";
    hydrated = true;
  }
  return snapshot;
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
      };
      if (record.technique) session.technique = clampTechnique(record.technique);
      return [session];
    });
  } catch {
    return [];
  }
}

export function saveSessions(sessions: SavedSession[]): void {
  snapshot = JSON.stringify(sessions.slice(0, 40));
  hydrated = true;
  window.localStorage.setItem(KEY, snapshot);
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
