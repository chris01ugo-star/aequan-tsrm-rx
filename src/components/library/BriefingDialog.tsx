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
              <div className="rounded-2xl bg-[#f4faf7] px-4 py-3">
                <p className="text-[12px] font-semibold tracking-[0.06em] text-[#1d5c4b] uppercase">Cosa farai, in ordine</p>
                <ol className="mt-2 space-y-1.5 text-[13px] leading-snug text-[#1f3b33]">
                  <li>1. In accettazione confermi identità, richiesta, metalli e consenso. Senza questo la lastra può finire sulla persona sbagliata.</li>
                  <li>2. In sala metti il paziente in piedi, in PA, con le spalle avanti. Distanza, campo e marker decidono se il cuore e il lato sono credibili.</li>
                  <li>3. Dalla consolle, a porta chiusa, dai l’apnea e scatti una volta. kV, camere e griglia si vedono sulla dose e sul contrasto.</li>
                  <li>4. Sul PACS giudichi la lastra: se non risponde al quesito, si ripete con un motivo, non per abitudine.</li>
                </ol>
              </div>
              <p className="pt-2 text-[12px] font-medium text-slate-500">Scegli la modalità</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <ModeCard
                  on={mode === "guided"}
                  title="Modalità guidata"
                  text="Ogni scelta ti dice cosa succede alla lastra e alla dose. È il modo per imparare il gesto, non per indovinare il pulsante."
                  onClick={() => setMode("guided")}
                />
                <ModeCard
                  on={mode === "exam"}
                  title="Esame a stazioni"
                  text="Dieci minuti, nessun suggerimento. Gli errori di persona, lato o gravidanza restano nel referto."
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
