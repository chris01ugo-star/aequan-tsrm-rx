"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { FLASHCARDS, STUDY_AREAS, areaOf } from "@/data/flashcards";
import { buildQueue, flashStats, getFlashSnapshot, subscribeFlash } from "@/lib/spacedRepetition";

const LIMITS = [
  { id: "10", label: "10 carte" },
  { id: "20", label: "20 carte" },
  { id: "30", label: "30 carte" },
  { id: "due", label: "Tutte in scadenza" },
] as const;

export function FlashcardDeckHub({ onStart }: { onStart: (cardIds: string[]) => void }) {
  const raw = useSyncExternalStore(subscribeFlash, getFlashSnapshot, () => "");
  const [area, setArea] = useState("tutte");
  const [errorsOnly, setErrorsOnly] = useState(false);
  const [limit, setLimit] = useState<(typeof LIMITS)[number]["id"]>("10");

  const pool = useMemo(
    () => FLASHCARDS.filter((card) => area === "tutte" || areaOf(card).id === area),
    [area],
  );
  const stats = useMemo(() => flashStats(raw, FLASHCARDS, areaOf), [raw]);
  const queue = useMemo(
    () => buildQueue(raw, pool, { limit: limit === "due" ? "due" : Number(limit), errorsOnly }),
    [raw, pool, limit, errorsOnly],
  );

  return (
    <div data-flash-hub className="flex h-full min-h-0 flex-col gap-4 overflow-hidden">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[12px] font-medium tracking-wide text-[#1d5c4b] uppercase">Richiamo attivo · ripetizione dilazionata SM-2</p>
          <h2 className="font-display text-[26px] leading-tight font-semibold text-[#141a18]">Ripasso con flashcard</h2>
        </div>
        <p className="text-[13px] text-slate-500">
          Padronanza <strong className="text-[#1d5c4b] tabular-nums">{stats.mastery}%</strong>
          <span className="mx-1.5 text-slate-300">·</span>
          {stats.reviewCount} ripassi
        </p>
      </header>

      <div className="grid gap-2 sm:grid-cols-3">
        <Stat k="In scadenza" v={stats.due} />
        <Stat k="Con rilievi in simulazione" v={stats.boosted} />
        <Stat k="Nuove" v={stats.fresh} />
      </div>

      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,1fr)_220px]">
        <section className="flex h-full min-h-0 flex-col overflow-y-auto rounded-2xl border border-[#e6eae8] bg-white p-4">
          <div className="flex flex-wrap gap-1.5">
            {STUDY_AREAS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setArea(item.id)}
                className={`rounded-full border px-2.5 py-1 text-[12px] ${
                  area === item.id ? "border-[#1d5c4b] bg-[#e6f1ec] text-[#1d5c4b]" : "border-[#e3e7ed] text-slate-600 hover:border-[#1d5c4b]"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-pressed={errorsOnly}
            onClick={() => setErrorsOnly((value) => !value)}
            className={`mt-3 w-fit rounded-lg border px-3 py-1.5 text-[13px] ${
              errorsOnly ? "border-[#1d5c4b] bg-[#e6f1ec] text-[#1d5c4b]" : "border-[#e3e7ed] text-slate-600"
            }`}
          >
            Solo argomenti con rilievi in simulazione
          </button>

          <p className="mt-4 text-[12px] font-medium text-slate-500">Numero di flashcard</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Numero di flashcard">
            {LIMITS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={limit === item.id}
                onClick={() => setLimit(item.id)}
                className={`rounded-lg border px-3 py-1.5 text-[13px] ${
                  limit === item.id ? "border-[#1d5c4b] bg-[#1d5c4b] text-white" : "border-[#e3e7ed] bg-white text-slate-700"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="mt-auto flex items-center justify-between gap-3 pt-4">
            <p className="text-[13px] text-slate-500">
              {queue.length === 0 ? "Nessuna flashcard corrisponde ai filtri selezionati." : `${queue.length} flashcard disponibili`}
            </p>
            <button
              type="button"
              disabled={queue.length === 0}
              onClick={() => onStart(queue)}
              className="rounded-lg bg-[#1d5c4b] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#174a3c] disabled:opacity-40"
            >
              Avviare il ripasso
            </button>
          </div>
        </section>

        <aside className="h-full min-h-0 overflow-y-auto rounded-2xl border border-[#e6eae8] bg-white p-4">
          <p className="text-[12px] font-medium text-slate-500">Padronanza per area</p>
          <ul className="mt-2 space-y-2.5">
            {stats.areas.map((item) => (
              <li key={item.id}>
                <div className="flex items-baseline justify-between gap-2 text-[12px]">
                  <span className="truncate">{item.label}</span>
                  <span className="tabular-nums text-slate-500">{item.mastery}%</span>
                </div>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[#e6ecf3]">
                  <span className="block h-full rounded-full bg-[#1d5c4b]" style={{ width: `${item.mastery}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}

function Stat({ k, v }: { k: string; v: number }) {
  return (
    <div className="rounded-xl border border-[#e6eae8] bg-white px-3 py-2.5">
      <p className="text-[12px] text-slate-500">{k}</p>
      <p className="font-display text-[22px] leading-none font-semibold tabular-nums text-[#141a18]">{v}</p>
    </div>
  );
}
