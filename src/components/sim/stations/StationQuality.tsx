"use client";

import { ArrowLeft, Check, Send } from "lucide-react";
import { ViewerPanel, type ViewerTool } from "@/components/console/ViewerPanel";
import { ActionBar, Pick, Segmented, StationCard } from "@/components/sim/stations/controls";
import { primaryBtn, secondaryBtn } from "@/components/ui/buttons";
import { REJECT_OPTIONS } from "@/lib/rejectAnalysis";
import type { QualityReview } from "@/components/sim/examSession";
import type { Analysis, ClinicalCase, ExposureShot, GrayWindow, QualityGrade, RejectReason, Technique } from "@/types/rx";

const GRADES: [QualityGrade, string][] = [
  ["adeguato", "Adeguato"],
  ["subottimale", "Subottimale"],
  ["inadeguato", "Inadeguato"],
];

const AXES: { key: "density" | "contrast" | "sharpness" | "artifacts"; label: string }[] = [
  { key: "density", label: "Densità e livello di grigio" },
  { key: "contrast", label: "Contrasto" },
  { key: "sharpness", label: "Nitidezza e distorsione" },
  { key: "artifacts", label: "Artefatti" },
];

const ANATOMY: { key: "bone" | "visceral" | "landmarks" | "vascular"; label: string }[] = [
  { key: "bone", label: "Ossea" },
  { key: "visceral", label: "Viscerale" },
  { key: "landmarks", label: "Reperi" },
  { key: "vascular", label: "Vascolare" },
];

export function StationQuality({
  clinical,
  technique,
  analysis,
  shots,
  selectedIndex,
  quality,
  gray,
  zoom,
  panX,
  panY,
  overlay,
  tool,
  onQuality,
  onSelectShot,
  onGray,
  onView,
  onResetView,
  onReject,
  onBack,
  onDeliver,
}: {
  clinical: ClinicalCase;
  technique: Technique;
  analysis: Analysis;
  shots: ExposureShot[];
  selectedIndex: number;
  quality: QualityReview;
  gray: GrayWindow;
  zoom: number;
  panX: number;
  panY: number;
  overlay: boolean;
  tool: ViewerTool;
  onQuality: (patch: Partial<QualityReview>) => void;
  onSelectShot: (index: number) => void;
  onGray: (patch: Partial<GrayWindow>) => void;
  onView: (patch: { zoom?: number; panX?: number; panY?: number; overlay?: boolean; tool?: ViewerTool }) => void;
  onResetView: () => void;
  onReject: (index: number, reason: RejectReason) => void;
  onBack: () => void;
  onDeliver: () => void;
}) {
  const shot = shots[selectedIndex] ?? null;
  const gradesReady = AXES.every((axis) => quality[axis.key] !== null);
  const rejectsReady = shots.every((item, index) => index === selectedIndex || Boolean(item.rejectReason));
  const anatomyDone = quality.bone && quality.visceral && quality.landmarks && quality.vascular && quality.pathology !== null;
  const ready =
    gradesReady && quality.acceptable !== null && quality.pathology !== null && quality.quiz !== null && (shots.length < 2 || rejectsReady);
  const sections = [gradesReady && quality.acceptable !== null, anatomyDone, quality.quiz !== null, ...(shots.length > 1 ? [rejectsReady] : [])];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <section className="flex h-[520px] min-h-0 flex-col overflow-hidden lg:h-auto">
          <ViewerPanel
            clinical={clinical}
            technique={shot?.technique ?? technique}
            analysis={analysis}
            shot={shot}
            dirty={false}
            acquiring={false}
            gray={gray}
            zoom={zoom}
            panX={panX}
            panY={panY}
            overlay={overlay}
            tool={tool}
            shots={shots}
            selectedIndex={selectedIndex}
            onSelectShot={onSelectShot}
            onGray={onGray}
            onView={onView}
            onReset={onResetView}
          />
        </section>

        <aside className="flex min-h-0 flex-col gap-4 lg:overflow-y-auto rx-scroll">
          <StationCard step={1} title="Qualità dell’immagine" subtitle={shot ? `Valuta lo scatto ${shot.index}` : "Seleziona uno scatto"} done={sections[0]}>
            <div className="space-y-3">
              {AXES.map((axis) => (
                <div key={axis.key}>
                  <p className="mb-1.5 text-[13px] text-slate-600">{axis.label}</p>
                  <Segmented label={axis.label} value={quality[axis.key]} options={GRADES} onChange={(grade) => onQuality({ [axis.key]: grade })} />
                </div>
              ))}
              <div className="rounded-2xl bg-[#f5f7f6] p-3">
                <p className="mb-1.5 text-[13px] font-medium">Accettabilità diagnostica</p>
                <Segmented
                  label="Accettabilità diagnostica"
                  value={quality.acceptable}
                  options={[
                    [true, "Accettabile"],
                    [false, "Non accettabile"],
                  ]}
                  onChange={(acceptable) => onQuality({ acceptable })}
                />
              </div>
            </div>
          </StationCard>

          {shots.length > 1 ? (
            <StationCard step="R" title="Reject analysis" subtitle="Motiva gli scatti che non consegni" done={rejectsReady}>
              <ul className="space-y-3">
                {shots.map((item, index) =>
                  index === selectedIndex ? null : (
                    <li key={item.index}>
                      <label className="block text-[13px] text-slate-600">
                        Scatto {item.index}
                        <select
                          value={item.rejectReason ?? ""}
                          onChange={(event) => onReject(index, event.target.value as RejectReason)}
                          className="mt-1.5 h-10 w-full rounded-full border border-[#e3e8e5] bg-white px-4 text-[13px] text-[#141a18] outline-none focus:border-[#1d5c4b]"
                        >
                          <option value="">Motivo del rifiuto</option>
                          {REJECT_OPTIONS.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    </li>
                  ),
                )}
              </ul>
            </StationCard>
          ) : null}

          <StationCard step={2} title="Anatomia radiologica" subtitle="Strutture verificate e quadro" done={anatomyDone}>
            <p className="mb-2 text-[12px] font-medium text-slate-500">Strutture riconosciute</p>
            <div className="flex flex-wrap gap-2">
              {ANATOMY.map((item) => {
                const on = quality[item.key];
                return (
                  <button
                    key={item.key}
                    type="button"
                    aria-pressed={on}
                    onClick={() => onQuality({ [item.key]: !on })}
                    className={`flex h-10 items-center gap-2 rounded-full px-4 text-[13px] transition ${
                      on ? "bg-[#e6f1ec] font-medium text-[#1d5c4b]" : "bg-[#f2f4f3] text-slate-600 hover:bg-[#e8ece9]"
                    }`}
                  >
                    <span className={`grid h-4 w-4 place-items-center rounded-full ${on ? "bg-[#1d5c4b] text-white" : "border border-slate-300"}`}>
                      {on ? <Check size={10} strokeWidth={3} /> : null}
                    </span>
                    {item.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-4 mb-2 text-[12px] font-medium text-slate-500">Quadro radiologico</p>
            <div className="grid gap-2">
              {(
                [
                  ["addensamento", "Addensamento parenchimale lobare inferiore/medio destro"],
                  ["nei_limiti", "Quadro polmonare nei limiti"],
                  ["pneumotorace", "Pneumotorace"],
                  ["versamento", "Versamento pleurico massivo"],
                ] as const
              ).map(([id, label]) => (
                <Pick key={id} on={quality.pathology === id} onClick={() => onQuality({ pathology: id })}>
                  {label}
                </Pick>
              ))}
            </div>
          </StationCard>

          <StationCard step={3} title="Radioprotezione" done={quality.quiz !== null}>
            <p className="mb-3 text-[14px] leading-relaxed">
              Sul torace PA dell’adulto, aumentare il kVp del 15% a parità di annerimento permette di:
            </p>
            <div className="grid gap-2">
              <Pick on={quality.quiz === "rule15"} onClick={() => onQuality({ quiz: "rule15" })}>
                Dimezzare circa i mAs
              </Pick>
              <Pick on={quality.quiz === "dff"} onClick={() => onQuality({ quiz: "dff" })}>
                Dimezzare la DFF senza effetto sulla dose
              </Pick>
              <Pick on={quality.quiz === "grid"} onClick={() => onQuality({ quiz: "grid" })}>
                Togliere la griglia sul PA e lasciarla solo sulla LL
              </Pick>
              <Pick on={quality.quiz === "test"} onClick={() => onQuality({ quiz: "test" })}>
                Prescrivere un test di gravidanza a questo paziente
              </Pick>
            </div>
          </StationCard>
        </aside>
      </div>

      <ActionBar>
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={onBack} className={secondaryBtn}>
            <ArrowLeft size={16} />
            Sala comandi
          </button>
          <span className="flex items-center gap-3 text-[13px] text-slate-600">
            <span className="flex gap-1">
              {sections.map((ok, index) => (
                <span key={index} className={`h-2 w-6 rounded-full ${ok ? "bg-[#1d5c4b]" : "bg-[#e9edeb]"}`} />
              ))}
            </span>
            {sections.filter(Boolean).length} di {sections.length} sezioni
          </span>
        </div>
        <button type="button" disabled={!ready || !shot} onClick={onDeliver} className={primaryBtn}>
          <Send size={16} />
          Archivia su PACS e genera il referto
        </button>
      </ActionBar>
    </div>
  );
}
