"use client";

import { useState } from "react";
import { RisSummary } from "@/components/library/RisSummary";
import { primaryBtn, ghostBtn } from "@/components/ui/buttons";
import type { ClinicalCase, SimMode } from "@/types/rx";

export function BriefingDialog({
  clinical,
  onClose,
  onStart,
  readOnly = false,
}: {
  clinical: ClinicalCase;
  onClose: () => void;
  onStart?: (mode: SimMode) => void;
  readOnly?: boolean;
}) {
  const [mode, setMode] = useState<SimMode>("guided");

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#141a18]/40 p-3 backdrop-blur-sm">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="briefing-title"
        className="max-h-[calc(100dvh-24px)] w-full max-w-2xl overflow-y-auto rounded-[28px] bg-white shadow-2xl rx-scroll"
      >
        <header className="flex items-start justify-between gap-3 px-6 pt-6 pb-2">
          <div>
            <p className="text-[13px] text-slate-500">Accettazione RIS · {clinical.id}</p>
            <h2 id="briefing-title" className="mt-1 font-display text-[24px] leading-tight font-semibold tracking-[-0.01em]">
              Quesito di accesso alla stazione
            </h2>
          </div>
          <button type="button" onClick={onClose} className={ghostBtn}>
            Chiudi
          </button>
        </header>
        <div className="space-y-4 px-6 pt-3 pb-6 text-[14px] leading-relaxed">
          <RisSummary clinical={clinical} />
          <p>{clinical.history}</p>
          <div className="rounded-2xl bg-[#f5f7f6] p-4">
            <p className="text-[12px] font-medium text-slate-500">Quesito clinico</p>
            <p className="mt-1">{clinical.question}</p>
          </div>
          {readOnly ? null : (
            <>
              <p className="pt-2 text-[12px] font-medium text-slate-500">Scegli la modalità</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <ModeCard
                  on={mode === "guided"}
                  title="Modalità guidata"
                  text="Tirocinio 1° anno. Obiettivi in ogni stazione, fantoccio semitrasparente, cronometro libero."
                  onClick={() => setMode("guided")}
                />
                <ModeCard
                  on={mode === "exam"}
                  title="Esame a stazioni"
                  text="10:00, nessun aiuto, fantoccio opaco. Gli errori critici dell'Item A non si recuperano."
                  onClick={() => setMode("exam")}
                />
              </div>
              <button type="button" onClick={() => onStart?.(mode)} className={`${primaryBtn} w-full`}>
                Entra in accettazione →
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}

function ModeCard({
  on,
  title,
  text,
  onClick,
}: {
  on: boolean;
  title: string;
  text: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`rounded-[20px] p-4 text-left transition ${
        on ? "bg-[#141a18] text-white" : "bg-[#f3f5f4] text-[#141a18] hover:bg-[#eaeeec]"
      }`}
    >
      <span className="block font-display text-[15px] font-semibold">{title}</span>
      <span className={`mt-1 block text-[12px] leading-snug ${on ? "text-white/70" : "text-slate-500"}`}>{text}</span>
    </button>
  );
}
