"use client";

import { ArrowRight, Check, MessageCircle } from "lucide-react";
import { RisSummary } from "@/components/library/RisSummary";
import { primaryBtn } from "@/components/ui/buttons";
import { ActionBar, Guide, Pick, StationCard } from "@/components/sim/stations/controls";
import { guidedGap, metalStillOn, type Acceptance } from "@/components/sim/examSession";
import type { ClinicalCase, SimMode } from "@/types/rx";

const REPLIES = {
  identity:
    "Confermo: sono il paziente della richiesta PT-AEQ-01, 54 anni, maschio. I dati del braccialetto coincidono con il RIS.",
  documents:
    "Ho una radiografia del torace di due anni fa, già in archivio. Non ho referti cartacei con me.",
  pregnancy:
    "Non applicabile: paziente di sesso maschile. Non si prescrive un test di gravidanza.",
  tolerance:
    "Riesco a stare in piedi. Il dolore è lieve e trattengo il respiro per alcuni secondi.",
};

const MODALITIES = [
  ["RX", "RX convenzionale"],
  ["TC", "TC"],
  ["RM", "RM"],
  ["MN", "Medicina nucleare"],
] as const;

const DISTRICTS = [
  ["TORACE", "Torace"],
  ["GINOCCHIO", "Ginocchio"],
  ["ADDOME", "Addome"],
  ["RACHIDE", "Rachide"],
] as const;

export function StationAcceptance({
  clinical,
  mode,
  acceptance,
  onChange,
  onNext,
}: {
  clinical: ClinicalCase;
  mode: SimMode;
  acceptance: Acceptance;
  onChange: (patch: Partial<Acceptance>) => void;
  onNext: () => void;
}) {
  const wrong =
    acceptance.modality !== null &&
    acceptance.district !== null &&
    (acceptance.modality !== "RX" || acceptance.district !== "TORACE");
  const gap = mode === "guided" ? guidedGap(acceptance) : !acceptance.modality || !acceptance.district ? "Seleziona metodica e distretto" : null;
  const checks = [
    Boolean(acceptance.modality && acceptance.district),
    acceptance.identity && acceptance.documents && acceptance.pregnancy && acceptance.tolerance,
    acceptance.necklace && acceptance.buttons && acceptance.watch,
    acceptance.protection !== null,
    acceptance.instruction !== null,
  ];
  const done = checks.filter(Boolean).length;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {mode === "guided" ? (
        <Guide text="Riconosci l’esame sulla richiesta, identifica il paziente, togli i metalli dal torace e spiegagli cosa farà." />
      ) : null}
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="flex min-h-0 flex-col gap-4 lg:overflow-y-auto rx-scroll">
          <section className="rounded-[24px] border border-[#e9edeb] bg-white p-5 sm:p-6">
            <p className="text-[13px] text-slate-500">Richiesta RIS · {clinical.id}</p>
            <h2 className="mt-1 font-display text-[22px] leading-tight font-semibold tracking-[-0.01em]">{clinical.title}</h2>
            <div className="mt-4">
              <RisSummary clinical={clinical} />
            </div>
            <div className="mt-5 space-y-3 border-t border-[#eef1ef] pt-5">
              <div>
                <p className="text-[12px] font-medium text-slate-500">Anamnesi</p>
                <p className="mt-1 text-[14px] leading-relaxed">{clinical.history}</p>
              </div>
              <div className="rounded-2xl bg-[#f5f7f6] p-4">
                <p className="text-[12px] font-medium text-slate-500">Quesito clinico</p>
                <p className="mt-1 text-[14px] leading-relaxed">{clinical.question}</p>
              </div>
            </div>
          </section>

          <StationCard
            step={3}
            title="Rimozione corpi estranei"
            subtitle="Tocca gli oggetti metallici per farli rimuovere"
            done={checks[2]}
          >
            <Silhouette acceptance={acceptance} onChange={onChange} />
          </StationCard>
        </div>

        <div className="flex min-h-0 flex-col gap-4 lg:overflow-y-auto rx-scroll">
          <StationCard step={1} title="Metodica e distretto" subtitle="Quale esame descrive la richiesta?" done={checks[0] && !wrong}>
            <p className="mb-2 text-[12px] font-medium text-slate-500">Metodica</p>
            <div className="flex flex-wrap gap-2">
              {MODALITIES.map(([id, label]) => (
                <Pick key={id} on={acceptance.modality === id} onClick={() => onChange({ modality: id })}>
                  {label}
                </Pick>
              ))}
            </div>
            <p className="mt-4 mb-2 text-[12px] font-medium text-slate-500">Distretto</p>
            <div className="flex flex-wrap gap-2">
              {DISTRICTS.map(([id, label]) => (
                <Pick key={id} on={acceptance.district === id} onClick={() => onChange({ district: id })}>
                  {label}
                </Pick>
              ))}
            </div>
            {wrong && mode === "guided" ? (
              <p className="mt-4 rounded-2xl bg-[#fdf3e3] px-4 py-3 text-[13px] leading-snug text-[#7a4a0c]">
                La richiesta descrive tosse, febbre e dolore toracico: serve la radiografia convenzionale del torace.
              </p>
            ) : null}
          </StationCard>

          <StationCard step={2} title="Dialogo con il paziente" subtitle="Fai le domande una alla volta" done={checks[1]}>
            <div className="space-y-2.5">
              <Ask asked={acceptance.identity} label="Può confermarmi nome, cognome e data di nascita?" reply={REPLIES.identity} onClick={() => onChange({ identity: true })} />
              <Ask asked={acceptance.documents} label="Ha con sé esami precedenti o documentazione clinica?" reply={REPLIES.documents} onClick={() => onChange({ documents: true })} />
              <Ask asked={acceptance.pregnancy} label="Verifica controindicazioni e stato di gravidanza" reply={REPLIES.pregnancy} onClick={() => onChange({ pregnancy: true })} />
              <Ask asked={acceptance.tolerance} label="Riesce a stare in piedi e trattenere il respiro?" reply={REPLIES.tolerance} onClick={() => onChange({ tolerance: true })} />
            </div>
          </StationCard>

          <StationCard step={4} title="Radioprotezione del paziente" done={checks[3]}>
            <div className="grid gap-2">
              <Pick on={acceptance.protection === "collimation"} onClick={() => onChange({ protection: "collimation" })}>
                Collimazione mirata, senza schermatura a contatto di routine
              </Pick>
              <Pick on={acceptance.protection === "contact"} onClick={() => onChange({ protection: "contact" })}>
                Schermatura a contatto sul campo
              </Pick>
            </div>
          </StationCard>

          <StationCard step={5} title="Istruzione prima del posizionamento" done={checks[4]}>
            <div className="grid gap-2">
              <Pick on={acceptance.instruction === "posture"} onClick={() => onChange({ instruction: "posture" })}>
                Spiegare postura, antiversione delle spalle e apnea inspiratoria
              </Pick>
              <Pick on={acceptance.instruction === "none"} onClick={() => onChange({ instruction: "none" })}>
                Nessuna istruzione: il paziente si sistema da solo
              </Pick>
            </div>
          </StationCard>
        </div>
      </div>

      <ActionBar>
        <div className="flex items-center gap-3">
          <div className="flex gap-1">
            {checks.map((ok, index) => (
              <span key={index} className={`h-2 w-6 rounded-full ${ok ? "bg-[#1d5c4b]" : "bg-[#e9edeb]"}`} />
            ))}
          </div>
          <span className="text-[13px] text-slate-600">
            {done} di {checks.length} verifiche completate
          </span>
        </div>
        <button type="button" disabled={gap !== null} onClick={onNext} className={primaryBtn}>
          {gap ?? (
            <>
              Accompagna in Sala RX
              <ArrowRight size={16} />
            </>
          )}
        </button>
      </ActionBar>
    </div>
  );
}

function Ask({ asked, label, reply, onClick }: { asked: boolean; label: string; reply: string; onClick: () => void }) {
  return (
    <div>
      <button
        type="button"
        onClick={onClick}
        className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left text-[14px] transition ${
          asked ? "bg-[#f5f7f6] text-[#141a18]" : "border border-[#e3e8e5] bg-white text-[#3b4743] hover:border-[#1d5c4b]"
        }`}
      >
        <span className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${asked ? "bg-[#1d5c4b] text-white" : "bg-[#f2f4f3] text-slate-500"}`}>
          {asked ? <Check size={14} strokeWidth={2.5} /> : <MessageCircle size={14} />}
        </span>
        {label}
      </button>
      {asked ? (
        <p className="mt-2 ml-10 rounded-2xl rounded-tl-md bg-[#e6f1ec] px-4 py-2.5 text-[13px] leading-snug text-[#1f3b33]">{reply}</p>
      ) : null}
    </div>
  );
}

function Silhouette({ acceptance, onChange }: { acceptance: Acceptance; onChange: (patch: Partial<Acceptance>) => void }) {
  const items: { key: "necklace" | "buttons" | "watch"; label: string; className: string }[] = [
    { key: "necklace", label: "Catenina al collo", className: "top-[52px] left-1/2 -translate-x-1/2" },
    { key: "buttons", label: "Bottoni metallici", className: "top-[120px] left-[56%]" },
    { key: "watch", label: "Orologio da polso", className: "top-[150px] left-[4%]" },
  ];
  const remaining = items.filter((item) => !acceptance[item.key]).length;
  return (
    <div className="grid items-center gap-4 sm:grid-cols-[220px_minmax(0,1fr)]">
      <div className="relative mx-auto h-[240px] w-[220px]">
        <svg viewBox="0 0 220 240" className="absolute inset-0 h-full w-full" aria-hidden="true">
          <circle cx="110" cy="34" r="22" fill="#eef1ef" />
          <path d="M60 240 V110 C60 80 80 66 110 66 C140 66 160 80 160 110 V240 Z" fill="#eef1ef" />
          <path d="M60 104 C40 120 30 150 26 176" stroke="#eef1ef" strokeWidth="18" strokeLinecap="round" fill="none" />
          <path d="M160 104 C180 120 190 150 194 176" stroke="#eef1ef" strokeWidth="18" strokeLinecap="round" fill="none" />
          <rect x="70" y="96" width="80" height="96" rx="14" fill="#e3ece8" stroke="#cfe3db" strokeDasharray="4 4" />
        </svg>
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => onChange({ [item.key]: true })}
            className={`absolute z-10 rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shadow-sm transition ${item.className} ${
              acceptance[item.key] ? "bg-white text-[#1d5c4b]" : "bg-[#e8a33d] text-white hover:bg-[#d48f27]"
            }`}
          >
            {acceptance[item.key] ? "✓ Rimosso" : item.label}
          </button>
        ))}
      </div>
      <div className="text-[13px] leading-relaxed text-slate-600">
        <p className="font-display text-[28px] leading-none font-semibold text-[#141a18] tabular-nums">
          {3 - remaining}
          <span className="text-[16px] font-normal text-slate-400"> / 3</span>
        </p>
        <p className="mt-1">oggetti rimossi</p>
        <p className={`mt-3 rounded-2xl px-3 py-2 ${metalStillOn(acceptance) ? "bg-[#fdf3e3] text-[#7a4a0c]" : "bg-[#e6f1ec] text-[#1d5c4b]"}`}>
          {metalStillOn(acceptance) ? "Ci sono ancora metalli nel campo del torace." : "Campo del torace libero da metalli."}
        </p>
      </div>
    </div>
  );
}
