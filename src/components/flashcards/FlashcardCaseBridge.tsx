"use client";

import { useEffect, useMemo, useState } from "react";
import type { Evaluation, PillarId } from "@/types/rx";
import type { BodyDistrict } from "@/types/rx";
import { flashcardById } from "@/data/flashcards";
import { boostFlashcardsOnce } from "@/lib/spacedRepetition";
import { selectFlashcardsForSession, sessionHasFaults } from "@/lib/flashcardRecommendations";
import { FlashcardStudySession } from "@/components/flashcards/FlashcardStudySession";

export function FlashcardCaseBridge({
  sessionId,
  district,
  evaluation,
}: {
  sessionId: string;
  district: BodyDistrict;
  evaluation: Evaluation;
}) {
  const codes = useMemo(() => {
    const set = new Set<string>();
    for (const code of evaluation.triggeredCodes ?? []) set.add(code);
    for (const event of evaluation.neverEvents ?? []) set.add(event.code);
    return [...set].sort();
  }, [evaluation]);
  const weakPillars = useMemo(
    () => (evaluation.pillars ?? []).filter((pillar) => pillar.status !== "ottimo").map((pillar) => pillar.id as PillarId),
    [evaluation],
  );
  const ids = useMemo(
    () => selectFlashcardsForSession({ district, codes, weakPillars }),
    [district, codes, weakPillars],
  );
  const [open, setOpen] = useState(false);

  useEffect(() => {
    boostFlashcardsOnce(sessionId, ids);
  }, [sessionId, ids]);

  const faults = sessionHasFaults(codes, weakPillars);
  const titles = ids.flatMap((id) => {
    const front = flashcardById(id)?.front;
    return front ? [{ id, front: front.replace(/\{\{[^}]+\}\}/g, "…") }] : [];
  });

  return (
    <>
      <section data-flash-bridge className="print-card mt-3 rounded-[24px] border border-[#e9edeb] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-[17px] font-semibold">Consolidamento dei concetti chiave del caso</h2>
            <p className="mt-1 text-[13px] text-slate-500">
              {ids.length} flashcard {faults ? "selezionate in base ai rilievi della valutazione" : "sul distretto di questo caso"}.
            </p>
          </div>
          <button
            type="button"
            className="no-print rounded-lg bg-[#1d5c4b] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#174a3c]"
            onClick={() => setOpen(true)}
          >
            Avviare il ripasso ({ids.length} flashcard)
          </button>
        </div>
        <ul className="mt-3 space-y-1 text-[13px] text-slate-600">
          {titles.map((item) => (
            <li key={item.id} className="truncate">
              {item.front}
            </li>
          ))}
        </ul>
      </section>
      {open ? (
        <FlashcardStudySession cardIds={ids} onClose={() => setOpen(false)} closeLabel="Tornare al referto" />
      ) : null}
    </>
  );
}
