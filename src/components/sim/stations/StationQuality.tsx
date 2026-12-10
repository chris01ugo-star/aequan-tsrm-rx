"use client";

import { useState } from "react";
import { ArrowLeft, Check, Send } from "lucide-react";
import { ParameterImpactLab } from "@/components/atlas/ParameterImpactLab";
import { ViewerPanel, type ViewerTool } from "@/components/console/ViewerPanel";
import { ActionBar, Pick, Segmented, StationCard } from "@/components/sim/stations/controls";
import { Teach } from "@/components/sim/stations/lesson";
import { primaryBtn, secondaryBtn } from "@/components/ui/buttons";
import { REJECT_OPTIONS } from "@/lib/rejectAnalysis";
import type { QualityReview } from "@/components/sim/examSession";
import type { Analysis, ClinicalCase, ExposureShot, GrayWindow, QualityGrade, RejectReason, SimMode, Technique } from "@/types/rx";

const GRADES: [QualityGrade, string][] = [
  ["adeguato", "Adeguato"],
  ["subottimale", "Subottimale"],
  ["inadeguato", "Inadeguato"],
];

const AXES: { key: "density" | "contrast" | "sharpness" | "artifacts"; label: string; look: string }[] = [
  { key: "sharpness", label: "Inclusione anatomica", look: "Apici, seni costofrenici e pareti laterali devono stare nel campo. Se ne manca uno, non puoi dire dove finisce l’addensamento." },
  { key: "density", label: "Simmetria, rotazione e penetrazione", look: "Le estremità mediali delle clavicole equidistanti dalle spinose. Se un lato è più vicino, il paziente era ruotato e l’opacità sembra falsa." },
  { key: "contrast", label: "Inspirazione e contrasto", look: "Conta le coste posteriori sopra il diaframma: sotto le nove o dieci l’inspirazione è scarsa e la base destra resta nascosta." },
  { key: "artifacts", label: "Assenza di artefatti", look: "Cerca catenina, bottoni, orologio e doppi contorni da movimento. Un metallo nel campo può coprire proprio la polmonite." },
];

const ANATOMY: { key: "bone" | "visceral" | "landmarks" | "vascular"; label: string }[] = [
  { key: "bone", label: "Osso: coste, clavicole, scapole" },
  { key: "visceral", label: "Polmone e diaframma" },
  { key: "landmarks", label: "Reperi: trachea, ili, seni" },
  { key: "vascular", label: "Ilo e ombra cardiaca" },
];

const QUIZ_WHY: Record<string, string> = {
  rule15: "Alzare il kV del 15% mantiene l’annerimento dimezzando circa i mAs: stessa lettura, meno dose. È il senso di ALARA su questo esame.",
  dff: "Avvicinare il tubo non dimezza la dose in modo innocuo: ingrandisce il cuore e peggiora la penombra. La DFF del torace PA resta 180 cm.",
  grid: "Togliere la griglia sul PA vela il polmone di radiazione diffusa. La griglia sta su entrambe le proiezioni dell’adulto.",
  test: "Questo paziente non richiede un test di gravidanza. Lo screening si registra quando è applicabile, non si prescrive per chiudere la scheda.",
};

export function StationQuality({
  mode,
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
  mode: SimMode;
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
  const [studyOpen, setStudyOpen] = useState(false);
  const axes = clinical.qualityAxes
    ? (Object.entries(clinical.qualityAxes) as [keyof typeof clinical.qualityAxes, string][]).map(([key, label]) => ({ key, label }))
    : AXES;
  const anatomy = clinical.anatomyLabels
    ? (Object.entries(clinical.anatomyLabels) as [keyof typeof clinical.anatomyLabels, string][]).map(([key, label]) => ({ key, label }))
    : ANATOMY;
  const findings =
    clinical.findings ??
    ([
      ["addensamento", "Addensamento parenchimale lobare inferiore/medio destro"],
      ["nei_limiti", "Quadro polmonare nei limiti"],
      ["pneumotorace", "Pneumotorace"],
      ["versamento", "Versamento pleurico massivo"],
    ] as const);
  const quizChoices =
    clinical.quizChoices ??
    ([
      ["rule15", "Dimezzare circa i mAs"],
      ["dff", "Dimezzare la DFF senza effetto sulla dose"],
      ["grid", "Togliere la griglia sul PA e lasciarla solo sulla LL"],
      ["test", "Prescrivere un test di gravidanza a questo paziente"],
    ] as const);
  const quizPrompt =
    clinical.quizPrompt ?? "Sul torace PA dell’adulto, aumentare il kVp del 15% a parità di annerimento permette di:";
  const gradesReady = AXES.every((axis) => quality[axis.key] !== null);
  const rejectsReady = shots.every((item, index) => index === selectedIndex || Boolean(item.rejectReason));
  const anatomyDone = quality.bone && quality.visceral && quality.landmarks && quality.vascular && quality.pathology !== null;
  const ready =
    gradesReady && quality.acceptable !== null && quality.pathology !== null && quality.quiz !== null && (shots.length < 2 || rejectsReady);
  const sections = [gradesReady && quality.acceptable !== null, anatomyDone, quality.quiz !== null, ...(shots.length > 1 ? [rejectsReady] : [])];

  const guided = mode === "guided";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {guided ? (
        <Teach text="Non spuntare per chiudere. Ogni voce è un giudizio sulla lastra: se non sai indicarla sull’immagine, non è ancora riconosciuta." />
      ) : null}
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <section className="flex min-h-0 flex-1 flex-col overflow-hidden">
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

        <aside className="flex min-h-0 flex-col gap-2 lg:overflow-y-auto rx-scroll">
          <StationCard className="p-3 [&_header]:mb-2" step={1} title="Criteri di qualità diagnostica" subtitle="EUR 16260" done={sections[0]}>
            <div className="space-y-3">
              {clinical.eurCriteria?.length ? (
                <ul className="space-y-1 text-[12px] leading-snug text-slate-600">
                  {clinical.eurCriteria.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : null}
              {clinical.teachingNote ? <p className="text-[12px] leading-snug text-[#1d5c4b]">{clinical.teachingNote}</p> : null}
              {axes.map((axis) => (
                <div key={axis.key}>
                  <p className="mb-1 text-[13px] text-slate-600">{axis.label}</p>
                  {guided && "look" in axis && typeof axis.look === "string" ? (
                    <p className="mb-1.5 text-[12px] leading-snug text-slate-500">{axis.look}</p>
                  ) : null}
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

          <StationCard
            className="p-3 [&_header]:mb-2"
            step="R"
            title="Reject analysis"
            subtitle={shots.length > 1 ? "Obbligatoria: motiva gli scatti non consegnati" : "Un solo scatto: nota opzionale"}
            done={shots.length < 2 || rejectsReady}
          >
            {shots.length > 1 ? (
              <ul className="space-y-2">
                {shots.map((item, index) =>
                  index === selectedIndex ? null : (
                    <li key={item.index}>
                      <label className="block text-[12px] text-slate-600">
                        Scatto {item.index}
                        <select
                          value={item.rejectReason ?? ""}
                          onChange={(event) => onReject(index, event.target.value as RejectReason)}
                          className="mt-1 h-9 w-full rounded-full border border-[#e3e8e5] bg-white px-3 text-[12px] text-[#141a18] outline-none focus:border-[#1d5c4b]"
                        >
                          <option value="">Motivo: posizionamento, esposizione, collimazione, artefatto, movimento</option>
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
            ) : (
              <p className="text-[12px] text-slate-500">Nessuno scarto da motivare. Puoi annotare l’azione correttiva se ripeterai l’esame.</p>
            )}
            <label className="mt-2 block text-[12px] text-slate-600">
              Azione correttiva
              <textarea
                value={quality.correctiveAction ?? ""}
                onChange={(event) => onQuality({ correctiveAction: event.target.value })}
                rows={2}
                className="mt-1 w-full resize-none rounded-xl border border-[#e3e8e5] px-3 py-2 text-[12px] text-[#141a18] outline-none focus:border-[#1d5c4b]"
              />
            </label>
          </StationCard>

          <StationCard className="p-3 [&_header]:mb-2" step="F" title="Riconoscimento anatomico" subtitle="Item F" done={anatomyDone}>
            <p className="mb-2 text-[12px] leading-snug text-slate-500">
              {guided
                ? "Segna solo le strutture che sai indicare sulla lastra. I nomi vaghi non contano: costa, diaframma, ilo, cuore."
                : "Strutture riconosciute"}
            </p>
            <div className="flex flex-wrap gap-2">
              {anatomy.map((item) => {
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
            {guided ? (
              <p className="mb-2 text-[12px] leading-snug text-slate-500">
                Il quesito chiede un addensamento a destra. Scegli ciò che vedi, non la diagnosi che ti aspetti dal titolo del caso.
              </p>
            ) : null}
            <div className="grid gap-2">
              {findings.map((item) => {
                const id = "id" in item ? item.id : item[0];
                const label = "label" in item ? item.label : item[1];
                return (
                <Pick key={id} on={quality.pathology === id} onClick={() => onQuality({ pathology: id })}>
                  {label}
                </Pick>
              );
              })}
            </div>
          </StationCard>

          <StationCard className="p-3 [&_header]:mb-2" step="G" title="Radioprotezione e ALARA" subtitle="Item G" done={quality.quiz !== null}>
            <p className="mb-3 text-[14px] leading-relaxed">{quizPrompt}</p>
            {guided ? (
              <p className="mb-3 text-[12px] leading-snug text-slate-500">
                È la stessa scelta che hai fatto in consolle: qui dici se ne hai capito l’effetto sulla dose.
              </p>
            ) : null}
            <div className="grid gap-2">
              {quizChoices.map((item) => {
                const id = "id" in item ? item.id : item[0];
                const label = "label" in item ? item.label : item[1];
                return (
                  <Pick key={id} on={quality.quiz === id} onClick={() => onQuality({ quiz: id })}>
                    {label}
                  </Pick>
                );
              })}
            </div>
            {guided && quality.quiz && QUIZ_WHY[quality.quiz] ? (
              <p className={`mt-3 text-[12px] leading-snug ${quality.quiz === "rule15" ? "text-[#1d5c4b]" : "text-[#7a4a0c]"}`}>
                {QUIZ_WHY[quality.quiz]}
              </p>
            ) : null}
          </StationCard>
        </aside>
      </div>

      <ActionBar>
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={onBack} className={secondaryBtn}>
            <ArrowLeft size={16} />
            Sala comandi
          </button>
          {mode === "guided" ? (
            <button type="button" onClick={() => setStudyOpen(true)} className={secondaryBtn}>
              Studia anatomia & parametri
            </button>
          ) : (
            <span
              title="Studio anatomia e parametri disponibile nel report finale"
              className="inline-flex min-h-11 max-w-[280px] items-center rounded-full bg-[#f2f4f3] px-3 text-[12px] leading-tight text-slate-600"
            >
              Studio anatomia e parametri disponibile nel report finale
            </span>
          )}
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
          Archivia su PACS e Genera Referto
        </button>
      </ActionBar>
      {mode === "guided" && studyOpen ? (
        <ParameterImpactLab
          clinical={clinical}
          technique={shot?.technique ?? technique}
          shot={shot}
          onClose={() => setStudyOpen(false)}
        />
      ) : null}
    </div>
  );
}
