"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { districtLabel, flashcardById, formatLabel } from "@/data/flashcards";
import { referenceLine } from "@/lib/flashcardRecommendations";
import {
  AGAIN_DELAY,
  type FlashGrade,
  cardStateOf,
  forecastLabel,
  getFlashSnapshot,
  gradeFlashcard,
  subscribeFlash,
} from "@/lib/spacedRepetition";

const GRADES: { grade: FlashGrade; label: string }[] = [
  { grade: 1, label: "Ripeti" },
  { grade: 2, label: "Difficile" },
  { grade: 3, label: "Buona" },
  { grade: 4, label: "Facile" },
];

export function FlashcardStudySession({
  cardIds,
  onClose,
  closeLabel = "Torna allo studio",
  onCases,
}: {
  cardIds: string[];
  onClose: () => void;
  closeLabel?: string;
  onCases?: () => void;
}) {
  const raw = useSyncExternalStore(subscribeFlash, getFlashSnapshot, () => "");
  const [queue, setQueue] = useState(cardIds);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [grades, setGrades] = useState<Record<string, FlashGrade>>({});

  const cardId = queue[index];
  const card = cardId ? flashcardById(cardId) : undefined;
  const state = cardId ? cardStateOf(raw, cardId) : undefined;
  const done = index >= queue.length || !card;
  const lock = useRef(false);

  const commit = useCallback(
    (grade: FlashGrade) => {
      if (!cardId || lock.current) return;
      lock.current = true;
      gradeFlashcard(cardId, grade);
      setGrades((current) => ({ ...current, [cardId]: grade }));
      if (grade === 1) {
        setQueue((current) => {
          const next = current.slice();
          const at = Math.min(index + 1 + AGAIN_DELAY, next.length);
          next.splice(at, 0, cardId);
          return next;
        });
      }
      setFlipped(false);
      setIndex((value) => value + 1);
    },
    [cardId, index],
  );

  useEffect(() => {
    lock.current = false;
  }, [index, cardId]);

  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if ((event.key === " " || event.key === "Enter") && target?.tagName === "BUTTON") return;
      if (event.key === " " || event.key === "Enter") {
        event.preventDefault();
        if (!done) setFlipped(true);
        return;
      }
      if (!flipped || done) return;
      const grade = Number(event.key) as FlashGrade;
      if (grade >= 1 && grade <= 4) {
        event.preventDefault();
        commit(grade);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commit, done, flipped]);

  const fixed = Object.values(grades).filter((grade) => grade >= 3).length;
  const review = Object.values(grades).filter((grade) => grade <= 2).length;
  const progress = queue.length === 0 ? 0 : Math.min(100, Math.round((index / queue.length) * 100));

  return (
    <div data-flash-session className="fixed inset-0 z-[90] flex overflow-hidden bg-[#eef1ef] p-3 sm:p-5">
      <div className="mx-auto flex h-full min-h-0 w-full max-w-3xl flex-col">
        <div className="mb-3 flex items-center gap-3">
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-[#d7e0db]">
            <span className="block h-full rounded-full bg-[#1d5c4b]" style={{ width: `${done ? 100 : progress}%` }} />
          </span>
          <span className="text-[12px] tabular-nums text-slate-500">
            {done ? queue.length : index + 1} / {queue.length}
          </span>
          <button type="button" onClick={onClose} className="text-[13px] text-slate-500 hover:text-[#1d5c4b]">
            Chiudi
          </button>
        </div>

        {done || !card ? (
          <section className="flex flex-1 flex-col justify-center rounded-[28px] border border-[#e6eae8] bg-white px-6 py-8">
            <p className="text-[12px] font-medium tracking-wide text-[#1d5c4b] uppercase">Sessione completata</p>
            <h2 className="mt-1 font-display text-[28px] font-semibold">Riepilogo</h2>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <Summary k="Carte fissate" v={fixed} />
              <Summary k="Da rivedere" v={review} />
            </div>
            <div className="mt-6 flex flex-wrap gap-2">
              <button type="button" onClick={onClose} className="rounded-lg bg-[#1d5c4b] px-4 py-2.5 text-sm font-medium text-white">
                {closeLabel}
              </button>
              {onCases ? (
                <button type="button" onClick={onCases} className="rounded-lg border border-[#dfe6ef] bg-white px-4 py-2.5 text-sm font-medium">
                  Casi clinici
                </button>
              ) : null}
            </div>
          </section>
        ) : (
          <>
            <button
              type="button"
              data-card-id={card.id}
              data-flipped={flipped ? "1" : "0"}
              onClick={() => setFlipped(true)}
              className="relative min-h-0 flex-1 text-left [perspective:1200px]"
            >
              <span
                className={`relative block h-full transition-transform duration-500 [transform-style:preserve-3d] ${flipped ? "[transform:rotateY(180deg)]" : ""}`}
              >
                <span className="absolute inset-0 flex flex-col overflow-hidden rounded-[28px] border border-[#e6eae8] bg-white p-6 shadow-sm [backface-visibility:hidden] sm:p-8">
                  <FaceMeta card={card} boosted={(state?.priorityBoost ?? 0) > 0} />
                  <span className="mt-6 text-[22px] leading-snug font-semibold text-[#141a18] sm:text-[26px]">
                    <Cloze text={card.front} revealed={false} />
                  </span>
                  <span className="mt-auto pt-4 text-[12px] text-slate-400">Barra spaziatrice o Invio per visualizzare la risposta</span>
                </span>
                <span className="absolute inset-0 flex flex-col overflow-auto rounded-[28px] border border-[#e6eae8] bg-white p-6 shadow-sm [backface-visibility:hidden] [transform:rotateY(180deg)] sm:p-8">
                  <FaceMeta card={card} boosted={(state?.priorityBoost ?? 0) > 0} />
                  <span className="mt-5 text-[20px] leading-snug font-semibold text-[#141a18]">
                    <Cloze text={card.format === "cloze" ? card.front : card.back} revealed />
                  </span>
                  {card.format === "cloze" ? <span className="mt-3 text-[15px] leading-relaxed text-slate-600">{card.back}</span> : null}
                  <span className="mt-4 rounded-xl bg-[#e6f1ec] px-3 py-2.5 text-[14px] leading-snug text-[#1d5c4b]">
                    <span className="block text-[11px] font-semibold tracking-wide uppercase">Ancora mnemonica</span>
                    {card.memoryAnchor}
                  </span>
                  <span className="mt-3 text-[11px] leading-relaxed text-slate-400">{referenceLine(card.referenceTag)}</span>
                </span>
              </span>
            </button>

            <div className="mt-3 grid shrink-0 grid-cols-4 gap-2">
              {GRADES.map((item) => (
                <button
                  key={item.grade}
                  type="button"
                  data-grade={item.grade}
                  disabled={!flipped}
                  onClick={() => commit(item.grade)}
                  className="rounded-xl border border-[#dfe6ef] bg-white px-2 py-2 text-center hover:border-[#1d5c4b] disabled:opacity-40"
                >
                  <span className="block text-[13px] font-semibold text-[#141a18]">
                    {item.grade} · {item.label}
                  </span>
                  <span className="block text-[12px] tabular-nums text-[#1d5c4b]">{forecastLabel(state, item.grade)}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function FaceMeta({
  card,
  boosted,
}: {
  card: NonNullable<ReturnType<typeof flashcardById>>;
  boosted: boolean;
}) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <span className="rounded-full bg-[#eef1ef] px-2 py-0.5 text-[11px] font-medium text-slate-600">{formatLabel(card.format)}</span>
      <span className="rounded-full bg-[#eef1ef] px-2 py-0.5 text-[11px] font-medium text-slate-600">{districtLabel(card.district)}</span>
      {boosted ? (
        <span className="rounded-full bg-[#e6f1ec] px-2 py-0.5 text-[11px] text-[#1d5c4b]">Argomento con rilievi in simulazione</span>
      ) : null}
    </span>
  );
}

function Cloze({ text, revealed }: { text: string; revealed: boolean }) {
  const parts = text.split(/(\{\{[^}]+\}\})/g);
  return (
    <>
      {parts.map((part, index) => {
        const match = part.match(/^\{\{([^}]+)\}\}$/);
        if (!match) return <span key={index}>{part}</span>;
        if (!revealed) {
          return <span key={index} className="mx-1 inline-block min-w-14 border-b-2 border-[#1d5c4b] align-middle" />;
        }
        return (
          <span key={index} className="mx-0.5 rounded bg-[#e6f1ec] px-1 text-[#1d5c4b]">
            {match[1]}
          </span>
        );
      })}
    </>
  );
}

function Summary({ k, v }: { k: string; v: number }) {
  return (
    <div className="rounded-xl border border-[#e6eae8] bg-[#f7faf8] px-4 py-3">
      <p className="text-[12px] text-slate-500">{k}</p>
      <p className="font-display text-[28px] font-semibold tabular-nums">{v}</p>
    </div>
  );
}
