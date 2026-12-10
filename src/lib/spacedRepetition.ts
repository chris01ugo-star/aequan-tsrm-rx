/**
 * SM-2 deterministico, pronto per una futura tabella Postgres
 * (`card_id`, ease, interval, repetitions, due_at, lapses, last_grade, priority_boost).
 * L'ease segue la formula SM-2; gli intervalli della prima risposta sono quelli
 * mostrati sui bottoni (Ripeti < 10 min, Difficile 1 g, Buona 4 g, Facile 7 g).
 */

export type FlashGrade = 1 | 2 | 3 | 4;

export type CardState = {
  cardId: string;
  easeFactor: number;
  intervalDays: number;
  repetitions: number;
  dueAt: string;
  lapses: number;
  lastGrade: FlashGrade | null;
  /** Contatore: la carta è stata sbloccata da un errore in simulazione. */
  priorityBoost: number;
};

export type FlashStore = {
  version: 1;
  cards: Record<string, CardState>;
  reviewCount: number;
  boostedSessions: Record<string, string[]>;
};

export const FLASH_STORAGE_KEY = "aequan.tsrm.flashcards.v1";
export const AGAIN_DELAY = 3;
const TEN_MINUTES = 10 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

function wallClock(explicit?: number): number {
  if (typeof explicit === "number") return explicit;
  if (typeof window === "undefined") return 0;
  return Date.now();
}

const listeners = new Set<() => void>();

export function freshCard(cardId: string): CardState {
  return {
    cardId,
    easeFactor: 2.5,
    intervalDays: 0,
    repetitions: 0,
    dueAt: new Date(0).toISOString(),
    lapses: 0,
    lastGrade: null,
    priorityBoost: 0,
  };
}

function emptyStore(): FlashStore {
  return { version: 1, cards: {}, reviewCount: 0, boostedSessions: {} };
}

function easeAfter(ease: number, grade: FlashGrade): number {
  const quality = grade === 1 ? 1 : grade === 2 ? 3 : grade === 3 ? 4 : 5;
  const delta = 0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02);
  return Math.max(1.3, Math.round((ease + delta) * 100) / 100);
}

export function applySm2(state: CardState, grade: FlashGrade, now: number): CardState {
  const easeFactor = easeAfter(state.easeFactor, grade);
  if (grade === 1) {
    return {
      ...state,
      easeFactor,
      intervalDays: 0,
      repetitions: 0,
      lapses: state.lapses + 1,
      lastGrade: 1,
      dueAt: new Date(now + TEN_MINUTES).toISOString(),
    };
  }
  const intervalDays =
    grade === 2
      ? state.repetitions === 0
        ? 1
        : Math.max(1, Math.round(state.intervalDays * 1.2))
      : grade === 3
        ? state.repetitions === 0
          ? 4
          : Math.max(1, Math.round((state.intervalDays || 1) * easeFactor))
        : state.repetitions === 0
          ? 7
          : Math.max(1, Math.round((state.intervalDays || 1) * easeFactor * 1.3));
  return {
    ...state,
    easeFactor,
    intervalDays,
    repetitions: grade >= 3 ? state.repetitions + 1 : state.repetitions,
    lastGrade: grade,
    dueAt: new Date(now + intervalDays * DAY).toISOString(),
  };
}

export function forecastLabel(state: CardState | undefined, grade: FlashGrade): string {
  const next = applySm2(state ?? freshCard("preview"), grade, 0);
  if (grade === 1 || next.intervalDays <= 0) return "< 10 min";
  return `${next.intervalDays} g`;
}

export function subscribeFlash(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getFlashSnapshot(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(FLASH_STORAGE_KEY) ?? "";
}

export function readFlashStore(raw = getFlashSnapshot()): FlashStore {
  if (!raw) return emptyStore();
  try {
    const parsed = JSON.parse(raw) as Partial<FlashStore>;
    if (parsed.version !== 1 || !parsed.cards || typeof parsed.cards !== "object") return emptyStore();
    return {
      version: 1,
      cards: parsed.cards,
      reviewCount: parsed.reviewCount ?? 0,
      boostedSessions: parsed.boostedSessions ?? {},
    };
  } catch {
    return emptyStore();
  }
}

function writeStore(store: FlashStore) {
  window.localStorage.setItem(FLASH_STORAGE_KEY, JSON.stringify(store));
  listeners.forEach((listener) => listener());
}

export function gradeFlashcard(cardId: string, grade: FlashGrade, now = Date.now()): CardState {
  const store = readFlashStore();
  const current = store.cards[cardId] ?? freshCard(cardId);
  const next = applySm2(current, grade, now);
  if (grade >= 3) next.priorityBoost = 0;
  store.cards[cardId] = next;
  store.reviewCount += 1;
  writeStore(store);
  return next;
}

export function boostFlashcardsOnce(sessionId: string, cardIds: string[], now = Date.now()) {
  if (!sessionId || cardIds.length === 0) return;
  const store = readFlashStore();
  if (store.boostedSessions[sessionId]) return;
  const due = new Date(now).toISOString();
  for (const cardId of cardIds) {
    const current = store.cards[cardId] ?? freshCard(cardId);
    const future = Date.parse(current.dueAt) > now;
    store.cards[cardId] = {
      ...current,
      priorityBoost: current.priorityBoost + 1,
      dueAt: future || current.lastGrade == null ? due : current.dueAt,
    };
  }
  store.boostedSessions[sessionId] = cardIds;
  writeStore(store);
}

export type QueueCard = { id: string; district: string; topic: string };

export function buildQueue(
  raw: string,
  cards: QueueCard[],
  options: { limit: number | "due"; errorsOnly: boolean; now?: number },
): string[] {
  const store = readFlashStore(raw);
  const now = wallClock(options.now);
  const boosted: { id: string; boost: number; due: number }[] = [];
  const due: { id: string; due: number }[] = [];
  const fresh: string[] = [];

  for (const card of cards) {
    const state = store.cards[card.id];
    const boost = state?.priorityBoost ?? 0;
    if (options.errorsOnly && boost <= 0) continue;
    if (boost > 0) {
      boosted.push({ id: card.id, boost, due: state ? Date.parse(state.dueAt) : 0 });
      continue;
    }
    const unseen = !state || (state.repetitions === 0 && state.lastGrade == null);
    if (unseen) {
      if (options.limit !== "due") fresh.push(card.id);
      continue;
    }
    if (state && Date.parse(state.dueAt) <= now) due.push({ id: card.id, due: Date.parse(state.dueAt) });
  }

  boosted.sort((a, b) => b.boost - a.boost || a.due - b.due || a.id.localeCompare(b.id));
  due.sort((a, b) => a.due - b.due || a.id.localeCompare(b.id));

  const ordered = [...boosted.map((item) => item.id), ...due.map((item) => item.id), ...fresh];
  if (options.limit === "due") return ordered;
  return ordered.slice(0, options.limit);
}

export type AreaStat = { id: string; label: string; mastery: number; total: number; known: number };

export function flashStats<T extends { id: string; district: string; topic: string }>(
  raw: string,
  cards: T[],
  areaOf: (card: T) => { id: string; label: string },
  now?: number,
): { due: number; boosted: number; fresh: number; mastery: number; reviewCount: number; areas: AreaStat[] } {
  const store = readFlashStore(raw);
  const clock = wallClock(now);
  let due = 0;
  let boosted = 0;
  let fresh = 0;
  let known = 0;
  const areas = new Map<string, AreaStat>();

  for (const card of cards) {
    const state = store.cards[card.id];
    const area = areaOf(card);
    const bucket = areas.get(area.id) ?? { id: area.id, label: area.label, mastery: 0, total: 0, known: 0 };
    bucket.total += 1;
    const isKnown = Boolean(state && state.lastGrade != null && state.lastGrade >= 3 && state.repetitions > 0);
    if (isKnown) {
      known += 1;
      bucket.known += 1;
    }
    if ((state?.priorityBoost ?? 0) > 0) boosted += 1;
    else if (!state || (state.repetitions === 0 && state.lastGrade == null)) fresh += 1;
    else if (Date.parse(state.dueAt) <= clock) due += 1;
    areas.set(area.id, bucket);
  }

  for (const bucket of areas.values()) {
    bucket.mastery = bucket.total === 0 ? 0 : Math.round((bucket.known / bucket.total) * 100);
  }

  return {
    due,
    boosted,
    fresh,
    mastery: cards.length === 0 ? 0 : Math.round((known / cards.length) * 100),
    reviewCount: store.reviewCount,
    areas: [...areas.values()],
  };
}

export function cardStateOf(raw: string, cardId: string): CardState | undefined {
  return readFlashStore(raw).cards[cardId];
}
