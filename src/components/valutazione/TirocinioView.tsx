"use client";

import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { FlashcardDeckHub } from "@/components/flashcards/FlashcardDeckHub";
import { FlashcardStudySession } from "@/components/flashcards/FlashcardStudySession";
import { FLASHCARDS, areaOf } from "@/data/flashcards";
import { formatNum } from "@/lib/number";
import { flashStats, getFlashSnapshot, subscribeFlash } from "@/lib/spacedRepetition";

const COMPETENCES = [
  "Posizionamento del paziente",
  "Scelta dei parametri di esposizione",
  "Radioprotezione e principio ALARA",
  "Valutazione della qualità dell’immagine",
];

const STEPS = [
  { title: "Accesso", detail: "Codice tirocinio" },
  { title: "Valutazione pratica", detail: "Casi clinici" },
  { title: "Autovalutazione", detail: "Competenze e obiettivi" },
  { title: "Valutazione finale", detail: "Riepilogo e invio" },
];

type Saved = {
  step: number;
  self: number[];
  submitted: boolean;
};

const KEY = "aequan.tirocinio.v2";
const EMPTY: Saved = { step: 0, self: [0, 0, 0, 0], submitted: false };
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function readRaw() {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(KEY) ?? "";
}

function parse(raw: string): Saved {
  if (!raw) return EMPTY;
  try {
    const parsed = JSON.parse(raw) as Partial<Saved> & { step?: number };
    const legacy = parsed.step ?? 0;
    const step = legacy <= 1 ? 0 : Math.min(legacy - 1, STEPS.length - 1);
    return { step, self: parsed.self?.length === 4 ? parsed.self : EMPTY.self, submitted: Boolean(parsed.submitted) };
  } catch {
    return EMPTY;
  }
}

export function TirocinioView({
  practical,
  onStartPractical,
}: {
  practical: { score: number; max: number } | null;
  onStartPractical: () => void;
}) {
  const raw = useSyncExternalStore(subscribe, readRaw, () => "");
  const flashRaw = useSyncExternalStore(subscribeFlash, getFlashSnapshot, () => "");
  const state = parse(raw);
  const stats = flashStats(flashRaw, FLASHCARDS, areaOf);
  const [tab, setTab] = useState<"studio" | "libretto">("studio");
  const [queue, setQueue] = useState<string[] | null>(null);

  function patch(partial: Partial<Saved>) {
    const next = { ...state, ...partial };
    window.localStorage.setItem(KEY, JSON.stringify(next));
    listeners.forEach((listener) => listener());
  }

  const theoryReady = stats.reviewCount >= 10;
  const selfDone = state.self.every((value) => value > 0);

  return (
    <div className="mx-auto flex h-full min-h-0 max-w-[1180px] flex-col overflow-hidden px-4 py-4 sm:px-6">
      <div className="mb-3 flex w-fit gap-1 rounded-xl border border-[#e6eae8] bg-white p-1">
        <Tab on={tab === "studio"} onClick={() => setTab("studio")}>
          Studio
        </Tab>
        <Tab on={tab === "libretto"} onClick={() => setTab("libretto")}>
          Libretto
        </Tab>
      </div>

      {tab === "studio" ? (
        <div className="min-h-0 flex-1">
          <FlashcardDeckHub onStart={(ids) => setQueue(ids)} />
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Ledger
            step={state.step}
            self={state.self}
            submitted={state.submitted}
            practical={practical}
            mastery={stats.mastery}
            reviewCount={stats.reviewCount}
            theoryReady={theoryReady}
            selfDone={selfDone}
            onPatch={patch}
            onStartPractical={onStartPractical}
            onStudy={() => setTab("studio")}
          />
        </div>
      )}

      {queue ? (
        <FlashcardStudySession
          cardIds={queue}
          onClose={() => setQueue(null)}
          onCases={() => {
            setQueue(null);
            onStartPractical();
          }}
        />
      ) : null}
    </div>
  );
}

function Tab({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg px-3 py-1.5 text-[13px] font-medium ${on ? "bg-[#1d5c4b] text-white" : "text-slate-600 hover:bg-[#f4f7f6]"}`}
    >
      {children}
    </button>
  );
}

function Ledger({
  step,
  self,
  submitted,
  practical,
  mastery,
  reviewCount,
  theoryReady,
  selfDone,
  onPatch,
  onStartPractical,
  onStudy,
}: {
  step: number;
  self: number[];
  submitted: boolean;
  practical: { score: number; max: number } | null;
  mastery: number;
  reviewCount: number;
  theoryReady: boolean;
  selfDone: boolean;
  onPatch: (partial: Partial<Saved>) => void;
  onStartPractical: () => void;
  onStudy: () => void;
}) {
  const theory = Math.round((mastery / 100) * 20);
  const practicePoints = practical ? Math.round((practical.score / practical.max) * 20) : 0;
  const total = theory + practicePoints;
  const ready = theoryReady && Boolean(practical) && selfDone;

  return (
    <div className="grid gap-4 lg:grid-cols-[220px_minmax(0,1fr)]">
      <ol className="flex gap-2 overflow-x-auto lg:flex-col">
        {STEPS.map((item, index) => (
          <li key={item.title}>
            <button
              type="button"
              onClick={() => onPatch({ step: index })}
              className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left ${
                step === index ? "border-[#1d5c4b] bg-white" : "border-transparent"
              }`}
            >
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#1d5c4b] text-[12px] font-semibold text-white">
                {index < step ? <Check size={14} /> : index + 1}
              </span>
              <span>
                <span className="block text-[13px] font-semibold">{item.title}</span>
                <span className="block text-[11px] text-slate-500">{item.detail}</span>
              </span>
            </button>
          </li>
        ))}
      </ol>

      <section className="rounded-2xl border border-[#e6eae8] bg-white p-5">
        {step === 0 ? (
          <>
            <h2 className="font-display text-[22px] font-semibold">Accesso</h2>
            <p className="mt-1 text-sm text-slate-500">Codice RAD-TSRM-2026-014 · Polo didattico · Tutor Dott. D. Barbagallo</p>
            <Nav onNext={() => onPatch({ step: 1 })} />
          </>
        ) : null}
        {step === 1 ? (
          <>
            <h2 className="font-display text-[22px] font-semibold">Valutazione pratica</h2>
            <p className="mt-1 text-sm text-slate-500">Il punteggio entra dal debriefing del caso clinico.</p>
            <p className="mt-4 text-sm">
              {practical ? (
                <>
                  Ultimo esito: <strong className="text-[#1d5c4b]">{formatNum(practical.score, 1)} / {practical.max}</strong>
                </>
              ) : (
                <span className="text-slate-500">Non ancora svolto</span>
              )}
            </p>
            <button type="button" onClick={onStartPractical} className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#1d5c4b] px-4 py-2.5 text-sm font-medium text-white">
              {practical ? "Ripeti simulazione" : "Avvia simulazione"}
              <ArrowRight size={16} />
            </button>
            <Nav onBack={() => onPatch({ step: 0 })} onNext={() => onPatch({ step: 2 })} />
          </>
        ) : null}
        {step === 2 ? (
          <>
            <h2 className="font-display text-[22px] font-semibold">Autovalutazione</h2>
            <ul className="mt-4 divide-y divide-[#e6eae8] rounded-xl border border-[#e6eae8]">
              {COMPETENCES.map((label, index) => (
                <li key={label} className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <span className="text-sm">{label}</span>
                  <span className="flex gap-1" role="radiogroup" aria-label={label}>
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={self[index] === value}
                        onClick={() => onPatch({ self: self.map((item, i) => (i === index ? value : item)) })}
                        className={`h-8 w-8 rounded-lg border text-sm ${
                          self[index] === value ? "border-[#1d5c4b] bg-[#1d5c4b] text-white" : "border-[#dde2e9]"
                        }`}
                      >
                        {value}
                      </button>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
            <Nav onBack={() => onPatch({ step: 1 })} onNext={() => onPatch({ step: 3 })} />
          </>
        ) : null}
        {step === 3 ? (
          <>
            <h2 className="font-display text-[22px] font-semibold">Valutazione finale</h2>
            <p className="mt-1 text-sm text-slate-500">
              Padronanza flashcard {mastery}% · {reviewCount} ripassi. Servono almeno 10 carte ripassate nello Studio.
            </p>
            <p className="mt-4 font-display text-[40px] leading-none font-semibold tabular-nums">
              {total}
              <span className="text-[20px] text-slate-400"> / 40</span>
            </p>
            <p className="mt-2 text-sm text-slate-600">
              Teoria {theory}/20 · Pratica {practicePoints}/20 · {ready ? (total >= 24 ? "Positivo" : "Da consolidare") : "Sezioni incomplete"}
            </p>
            {!theoryReady ? (
              <button type="button" onClick={onStudy} className="mt-3 text-sm font-medium text-[#1d5c4b]">
                Vai allo studio flashcard
              </button>
            ) : null}
            {submitted ? <p className="mt-4 text-sm text-emerald-800">Valutazione inviata su questo dispositivo.</p> : null}
            <div className="mt-4 flex items-center justify-between">
              <button type="button" onClick={() => onPatch({ step: 2 })} className="inline-flex items-center gap-2 text-sm text-slate-600">
                <ArrowLeft size={16} />
                Indietro
              </button>
              <button
                type="button"
                disabled={!ready || submitted}
                onClick={() => onPatch({ submitted: true })}
                className="rounded-lg bg-[#1d5c4b] px-4 py-2.5 text-sm font-medium text-white disabled:opacity-40"
              >
                {submitted ? "Inviata" : "Invia valutazione"}
              </button>
            </div>
          </>
        ) : null}
      </section>
    </div>
  );
}

function Nav({ onBack, onNext }: { onBack?: () => void; onNext: () => void }) {
  return (
    <div className="mt-5 flex items-center justify-between">
      {onBack ? (
        <button type="button" onClick={onBack} className="inline-flex items-center gap-2 text-sm text-slate-600">
          <ArrowLeft size={16} />
          Indietro
        </button>
      ) : (
        <span />
      )}
      <button type="button" onClick={onNext} className="inline-flex items-center gap-2 rounded-lg bg-[#1d5c4b] px-4 py-2.5 text-sm font-medium text-white">
        Avanti
        <ArrowRight size={16} />
      </button>
    </div>
  );
}
