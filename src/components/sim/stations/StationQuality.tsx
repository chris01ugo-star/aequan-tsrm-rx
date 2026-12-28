"use client";

import { useState } from "react";
import { ArrowLeft, Check, Send } from "lucide-react";
import { ParameterImpactLab } from "@/components/atlas/ParameterImpactLab";
import { ViewerPanel, type ViewerTool } from "@/components/console/ViewerPanel";
import { ActionBar, Pick, Segmented, StationCard } from "@/components/sim/stations/controls";
import { Teach } from "@/components/sim/stations/lesson";
import { primaryBtn, secondaryBtn } from "@/components/ui/buttons";
import { districtTeaching } from "@/data/districtTeaching";
import { REJECT_OPTIONS } from "@/lib/rejectAnalysis";
import type { QualityReview } from "@/components/sim/examSession";
import type { Analysis, ClinicalCase, ExposureShot, GrayWindow, QualityGrade, RejectReason, SimMode, Technique } from "@/types/rx";

const GRADES: [QualityGrade, string][] = [
  ["adeguato", "Adeguato"],
  ["subottimale", "Subottimale"],
  ["inadeguato", "Inadeguato"],
];

type AxisKey = "density" | "contrast" | "sharpness" | "artifacts";
type Axis = { key: AxisKey; label: string; look?: string };

const CHEST_AXES: Axis[] = [
  {
    key: "sharpness",
    label: "Inclusione anatomica",
    look: "Apici, seni costofrenici e profili laterali devono essere compresi nel campo: un taglio anatomico impedisce di definire sede ed estensione del reperto.",
  },
  {
    key: "density",
    label: "Simmetria, rotazione e penetrazione",
    look: "Le estremità mediali delle clavicole devono risultare equidistanti dai processi spinosi. La rotazione altera la trasparenza relativa dei due emitoraci e può simulare un’opacità.",
  },
  {
    key: "contrast",
    label: "Inspirazione e contrasto",
    look: "Contare gli archi costali posteriori sopra il diaframma: un numero inferiore a nove o dieci indica inspirazione insufficiente, con affollamento vascolare alle basi.",
  },
  {
    key: "artifacts",
    label: "Assenza di artefatti",
    look: "Ricercare artefatti radiopachi da oggetti metallici e doppi contorni da movimento: entrambi possono mascherare o simulare un reperto.",
  },
];

/** In esame le voci restano indipendenti dal distretto: i criteri del caso anticiperebbero la tecnica attesa. */
const EXAM_AXES: Axis[] = [
  { key: "sharpness", label: "Inclusione anatomica" },
  { key: "density", label: "Esposizione e penetrazione" },
  { key: "contrast", label: "Contrasto e nitidezza" },
  { key: "artifacts", label: "Assenza di artefatti" },
];

function guidedAxes(clinical: ClinicalCase): Axis[] {
  if (!clinical.qualityAxes) return CHEST_AXES;
  const teaching = districtTeaching(clinical);
  const look: Record<AxisKey, string> = {
    sharpness: `Verificare l’inclusione di ${teaching.include}. Un taglio anatomico impone la ripetizione dell’esposizione.`,
    density: `Se la tensione è insufficiente, ${teaching.lowKvp}.`,
    contrast: `Se la tensione è eccessiva, ${teaching.highKvp}.`,
    artifacts: `In presenza di movimento, ${teaching.motion}. Un metallo nel campo si sovrappone a ${teaching.overlap}.`,
  };
  return (Object.entries(clinical.qualityAxes) as [AxisKey, string][]).map(([key, label]) => ({ key, label, look: look[key] }));
}

const ANATOMY: { key: "bone" | "visceral" | "landmarks" | "vascular"; label: string }[] = [
  { key: "bone", label: "Strutture ossee: coste, clavicole, scapole" },
  { key: "visceral", label: "Parenchima polmonare e diaframma" },
  { key: "landmarks", label: "Reperi: trachea, ili, seni costofrenici" },
  { key: "vascular", label: "Vasi ilari e silhouette cardiaca" },
];

const CHEST_RATIONALE =
  "Un incremento della tensione del 15% raddoppia circa la fluenza al detettore: a parità di EI i mAs si dimezzano e la dose cutanea si riduce, con una lieve perdita di contrasto. Ridurre la DFF aumenta ingrandimento e dose; rimuovere la griglia aumenta la radiazione diffusa.";

type Choice = { id: string; label: string };

/** Ordine stabile ma indipendente dalla risposta attesa, che nei dati occupa sempre la prima posizione. */
function shuffled<T extends Choice>(items: readonly T[], seed: string): T[] {
  const rank = (item: T) => {
    let hash = 2166136261;
    for (const char of `${seed}:${item.id}`) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
    return hash;
  };
  return [...items].sort((a, b) => rank(a) - rank(b));
}

const CHEST_FINDINGS: Choice[] = [
  { id: "addensamento", label: "Addensamento parenchimale lobare inferiore/medio destro" },
  { id: "nei_limiti", label: "Quadro polmonare nei limiti" },
  { id: "pneumotorace", label: "Pneumotorace" },
  { id: "versamento", label: "Versamento pleurico massivo" },
];

const CHEST_QUIZ: { id: NonNullable<QualityReview["quiz"]>; label: string }[] = [
  { id: "rule15", label: "Dimezzare circa i mAs" },
  { id: "dff", label: "Dimezzare la DFF senza effetti sulla dose" },
  { id: "grid", label: "Rimuovere la griglia sulla proiezione frontale e mantenerla solo sulla laterale" },
  { id: "test", label: "Omettere la verifica dello stato di gravidanza" },
];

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
  const guided = mode === "guided";
  const axes = guided ? guidedAxes(clinical) : EXAM_AXES;
  const anatomy = clinical.anatomyLabels
    ? (Object.entries(clinical.anatomyLabels) as [keyof typeof clinical.anatomyLabels, string][]).map(([key, label]) => ({ key, label }))
    : ANATOMY;
  const findings = shuffled<Choice>(clinical.findings ?? CHEST_FINDINGS, clinical.id);
  const quizChoices = shuffled(clinical.quizChoices ?? CHEST_QUIZ, `${clinical.id}-quiz`);
  const quizPrompt =
    clinical.quizPrompt ?? "Nella radiografia del torace dell’adulto, un incremento del kVp del 15% a parità di EI consente di:";
  const quizCorrect = clinical.quizCorrect ?? "rule15";
  const quizRationale = clinical.quizRationale ?? CHEST_RATIONALE;
  const chest = !clinical.district || clinical.district === "torace";
  const rejectOptions = chest ? REJECT_OPTIONS : REJECT_OPTIONS.filter((option) => option.id !== "scapole");
  const gradesReady = EXAM_AXES.every((axis) => quality[axis.key] !== null);
  const rejectsReady = shots.every((item, index) => index === selectedIndex || Boolean(item.rejectReason));
  const anatomyDone = quality.bone && quality.visceral && quality.landmarks && quality.vascular && quality.pathology !== null;
  const ready =
    gradesReady && quality.acceptable !== null && quality.pathology !== null && quality.quiz !== null && (shots.length < 2 || rejectsReady);
  const sections = [gradesReady && quality.acceptable !== null, anatomyDone, quality.quiz !== null, ...(shots.length > 1 ? [rejectsReady] : [])];

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {guided ? (
        <Teach text="Ogni voce esprime un giudizio tecnico sull’immagine acquisita. Assegnare il grado soltanto dopo aver individuato sull’immagine il criterio corrispondente: un’immagine che non soddisfa i criteri non risponde al quesito, una ripetizione non motivata incrementa la dose." />
      ) : null}
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <section className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <ViewerPanel
            mode={mode}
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
          <StationCard className="p-3 [&_header]:mb-2" step={1} title="Criteri di correttezza anatomo-radiografica" subtitle="EUR 16260" done={sections[0]}>
            <div className="space-y-3">
              {guided && clinical.eurCriteria?.length ? (
                <ul className="space-y-1 text-[12px] leading-snug text-slate-600">
                  {clinical.eurCriteria.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : null}
              {guided && clinical.teachingNote ? <p className="text-[12px] leading-snug text-[#1d5c4b]">{clinical.teachingNote}</p> : null}
              {axes.map((axis) => (
                <div key={axis.key}>
                  <p className="mb-1 text-[13px] text-slate-600">{axis.label}</p>
                  {axis.look ? (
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
            title="Analisi degli scarti (reject analysis)"
            subtitle={shots.length > 1 ? "Obbligatoria: motivare le esposizioni non consegnate" : "Esposizione singola: compilazione facoltativa"}
            done={shots.length < 2 || rejectsReady}
          >
            {shots.length > 1 ? (
              <ul className="space-y-2">
                {shots.map((item, index) =>
                  index === selectedIndex ? null : (
                    <li key={item.index}>
                      <label className="block text-[12px] text-slate-600">
                        Esposizione {item.index}
                        <select
                          value={item.rejectReason ?? ""}
                          onChange={(event) => onReject(index, event.target.value as RejectReason)}
                          className="mt-1 h-9 w-full rounded-full border border-[#e3e8e5] bg-white px-3 text-[12px] text-[#141a18] outline-none focus:border-[#1d5c4b]"
                        >
                          <option value="">Selezionare il motivo dello scarto</option>
                          {rejectOptions.map((option) => (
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
              <p className="text-[12px] text-slate-500">Nessuna esposizione scartata. È possibile annotare l’azione correttiva prevista in caso di ripetizione.</p>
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
                ? "Selezionare soltanto le strutture effettivamente individuabili sull’immagine: il riconoscimento dei reperi è il presupposto del giudizio di inclusione e simmetria."
                : "Strutture individuate sull’immagine"}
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
                Quesito clinico: «{clinical.indication}». Selezionare il quadro documentato dall’immagine, non quello atteso in base alla richiesta.
              </p>
            ) : null}
            <div className="grid gap-2">
              {findings.map((item) => (
                <Pick key={item.id} on={quality.pathology === item.id} onClick={() => onQuality({ pathology: item.id })}>
                  {item.label}
                </Pick>
              ))}
            </div>
          </StationCard>

          <StationCard className="p-3 [&_header]:mb-2" step="G" title="Radioprotezione e ALARA" subtitle="Item G" done={quality.quiz !== null}>
            <p className="mb-3 text-[14px] leading-relaxed">{quizPrompt}</p>
            {guided ? (
              <p className="mb-3 text-[12px] leading-snug text-slate-500">
                Il quesito verifica il nesso tra la scelta tecnica operata in consolle, la qualità dell’immagine e la dose al paziente.
              </p>
            ) : null}
            <div className="grid gap-2">
              {quizChoices.map((item) => (
                <Pick key={item.id} on={quality.quiz === item.id} onClick={() => onQuality({ quiz: item.id })}>
                  {item.label}
                </Pick>
              ))}
            </div>
            {guided && quality.quiz ? (
              <p className={`mt-3 text-[12px] leading-snug ${quality.quiz === quizCorrect ? "text-[#1d5c4b]" : "text-[#7a4a0c]"}`}>
                {quality.quiz === quizCorrect ? "Risposta corretta. " : "Risposta non corretta. "}
                {quizRationale}
              </p>
            ) : null}
          </StationCard>
        </aside>
      </div>

      <ActionBar>
        <div className="flex flex-wrap items-center gap-4">
          <button type="button" onClick={onBack} className={secondaryBtn}>
            <ArrowLeft size={16} />
            Tornare in sala comandi
          </button>
          {mode === "guided" ? (
            <button type="button" onClick={() => setStudyOpen(true)} className={secondaryBtn}>
              Anatomia e parametri
            </button>
          ) : (
            <span
              title="Lo studio di anatomia e parametri è disponibile nel referto finale"
              className="inline-flex min-h-11 max-w-[280px] items-center rounded-full bg-[#f2f4f3] px-3 text-[12px] leading-tight text-slate-600"
            >
              Lo studio di anatomia e parametri è disponibile nel referto finale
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
          Archiviare nel PACS e generare il referto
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
