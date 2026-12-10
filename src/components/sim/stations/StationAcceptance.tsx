"use client";

import { ArrowRight, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RisSummary } from "@/components/library/RisSummary";
import { primaryBtn } from "@/components/ui/buttons";
import { MetalInspectionPanel } from "@/components/sim/stations/MetalInspectionPanel";
import { ActionBar, Pick, StationCard } from "@/components/sim/stations/controls";
import { Teach, acceptanceLesson } from "@/components/sim/stations/lesson";
import {
  caseMetals,
  examGap,
  guidedGap,
  metalStillOn,
  pregnancyApplicable,
  removedMetalIds,
  withMetalRemoved,
  withMetalRestored,
  type Acceptance,
} from "@/components/sim/examSession";
import {
  EMPTY_MILESTONES,
  localPatientResponse,
  mentionsPriorStudies,
  type PatientMilestones,
  type PatientTurn,
} from "@/lib/patientChat";
import type { ClinicalCase, SimMode } from "@/types/rx";

const STEPS = [
  { title: "Metodica" },
  { title: "Dialogo" },
  { title: "Metalli" },
  { title: "Fascicolo" },
  { title: "Protezione" },
  { title: "Istruzione" },
] as const;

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
  const metals = caseMetals(clinical);
  const removed = [...removedMetalIds(acceptance)];
  const gap = mode === "guided" ? guidedGap(acceptance) : examGap(acceptance);
  const dialogueDone =
    acceptance.identity &&
    acceptance.documents &&
    acceptance.tolerance &&
    (acceptance.pregnancy || !pregnancyApplicable(clinical));
  const checks = [
    Boolean(acceptance.modality && acceptance.district),
    dialogueDone,
    !metalStillOn(acceptance, clinical),
    Boolean(acceptance.risMatch && acceptance.sideChecked && acceptance.consentObtained && acceptance.pregnancyStatus),
    acceptance.protection !== null,
    acceptance.instruction !== null,
  ];
  const done = checks.filter(Boolean).length;
  const pending = checks.findIndex((ok) => !ok);
  const [opened, setOpened] = useState<number | null>(null);
  const current = opened ?? (pending < 0 ? STEPS.length - 1 : pending);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {mode === "guided" ? <Teach {...acceptanceLesson(acceptance, clinical)} /> : null}
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav aria-label="Verifiche di accettazione" className="grid grid-cols-2 gap-1 sm:grid-cols-3 lg:flex lg:flex-col">
          {STEPS.map((step, index) => {
            const on = index === current;
            return (
              <button
                key={step.title}
                type="button"
                aria-current={on ? "step" : undefined}
                onClick={() => setOpened(index)}
                className={`flex shrink-0 items-center gap-3 rounded-2xl px-3 py-2.5 text-left lg:w-full ${
                  on ? "bg-white shadow-[0_0_0_1px_#e6eae8]" : "text-slate-500 hover:bg-white/70"
                }`}
              >
                <span
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[12px] font-semibold ${
                    checks[index] ? "bg-[#1d5c4b] text-white" : on ? "bg-[#e6f1ec] text-[#1d5c4b]" : "bg-[#e7eeea] text-slate-500"
                  }`}
                >
                  {index + 1}
                </span>
                <span className={`text-[14px] ${on ? "font-medium text-[#141a18]" : ""}`}>{step.title}</span>
              </button>
            );
          })}
        </nav>

        <div className="min-h-0 overflow-y-auto rx-scroll">
          {current === 0 ? (
            <StationCard step={1} title="Metodica e distretto" subtitle="Quale esame descrive la richiesta" done={checks[0] && !wrong}>
              <p className="mb-2 text-[13px] text-slate-500">Metodica</p>
              <div className="flex flex-wrap gap-2">
                {MODALITIES.map(([id, label]) => (
                  <Pick key={id} on={acceptance.modality === id} onClick={() => onChange({ modality: id })}>
                    {label}
                  </Pick>
                ))}
              </div>
              <p className="mt-4 mb-2 text-[13px] text-slate-500">Distretto</p>
              <div className="flex flex-wrap gap-2">
                {DISTRICTS.map(([id, label]) => (
                  <Pick key={id} on={acceptance.district === id} onClick={() => onChange({ district: id })}>
                    {label}
                  </Pick>
                ))}
              </div>
              {wrong && mode === "guided" ? (
                <p className="mt-4 text-[14px] leading-snug text-[#7a4a0c]">
                  La richiesta parla di tosse e dolore toracico: è una radiografia del torace.
                </p>
              ) : null}
            </StationCard>
          ) : null}

          {current === 1 ? (
            <StationCard step={2} title="Dialogo con il paziente" subtitle="Identità, esami precedenti, collaborazione" done={checks[1]}>
              <PatientChat clinical={clinical} mode={mode} acceptance={acceptance} onChange={onChange} />
            </StationCard>
          ) : null}

          {current === 2 ? (
            <StationCard step={3} title="Oggetti metallici" subtitle="Controlla una zona e fai togliere ciò che è radiopaco" done={checks[2]}>
              <MetalInspectionPanel
                mode={mode}
                metals={metals}
                inspected={acceptance.inspectedZones}
                removed={removed}
                onInspect={(zone) =>
                  onChange({
                    inspectedZones: acceptance.inspectedZones.includes(zone) ? acceptance.inspectedZones : [...acceptance.inspectedZones, zone],
                  })
                }
                onRemove={(id) => onChange(withMetalRemoved(acceptance, id))}
                onRestore={(id) => onChange(withMetalRestored(acceptance, id))}
              />
            </StationCard>
          ) : null}

          {current === 3 ? <LegalRecord clinical={clinical} mode={mode} acceptance={acceptance} onChange={onChange} /> : null}

          {current === 4 ? (
            <StationCard step={5} title="Protezione" subtitle="Come ottimizzi la dose su questo torace" done={checks[4]}>
              <div className="grid gap-2">
                <Pick on={acceptance.protection === "collimation"} onClick={() => onChange({ protection: "collimation" })}>
                  Nessuna schermatura di routine: collimazione e tecnica
                </Pick>
                <Pick on={acceptance.protection === "contact"} onClick={() => onChange({ protection: "contact" })}>
                  Schermatura dentro il campo
                </Pick>
                <Pick on={acceptance.protection === "apron"} onClick={() => onChange({ protection: "apron" })}>
                  Camice piombato sul distretto
                </Pick>
              </div>
            </StationCard>
          ) : null}

          {current === 5 ? (
            <StationCard step={6} title="Prima di entrare in sala" done={checks[5]}>
              <div className="grid gap-2">
                <Pick on={acceptance.instruction === "posture"} onClick={() => onChange({ instruction: "posture" })}>
                  Spiega postura, spalle in avanti e apnea inspiratoria
                </Pick>
                <Pick on={acceptance.instruction === "none"} onClick={() => onChange({ instruction: "none" })}>
                  Nessuna istruzione
                </Pick>
              </div>
              <div className="mt-5 rounded-2xl bg-[#f6f8f7] p-4">
                <p className="text-[12px] text-slate-500">Richiesta</p>
                <p className="mt-1 text-[15px] font-medium">{clinical.title}</p>
                <p className="mt-2 text-[14px] leading-relaxed text-slate-600">{clinical.question}</p>
                <div className="mt-3">
                  <RisSummary clinical={clinical} />
                </div>
              </div>
            </StationCard>
          ) : null}
        </div>
      </div>

      <ActionBar>
        <span className="text-[13px] text-slate-600">
          {done} di {checks.length} verifiche completate
        </span>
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

function LegalRecord({
  clinical,
  mode,
  acceptance,
  onChange,
}: {
  clinical: ClinicalCase;
  mode: SimMode;
  acceptance: Acceptance;
  onChange: (patch: Partial<Acceptance>) => void;
}) {
  const applicable = pregnancyApplicable(clinical);
  const risDone = Boolean(acceptance.risMatch && acceptance.sideChecked && acceptance.consentObtained && acceptance.pregnancyStatus);
  return (
    <StationCard step={4} title="Tutela, consenso e lato" subtitle="Registra ciò che hai verificato. La scelta resta nel fascicolo." done={risDone}>
      <div className="space-y-4">
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[13px] font-medium">Richiesta RIS e lato</p>
            <StatusPill done={Boolean(acceptance.risMatch && acceptance.sideChecked)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Pick on={acceptance.risMatch === "confirmed"} onClick={() => onChange({ risMatch: "confirmed" })}>
              Corrispondenza confermata
            </Pick>
            <Pick on={acceptance.risMatch === "mismatch"} onClick={() => onChange({ risMatch: "mismatch" })}>
              Richiesta non coerente
            </Pick>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            {(
              [
                ["bilaterale", "Bilaterale"],
                ["dx", "Destra"],
                ["sx", "Sinistra"],
              ] as const
            ).map(([id, label]) => (
              <Pick key={id} on={acceptance.sideChecked === id} onClick={() => onChange({ sideChecked: id })}>
                {label}
              </Pick>
            ))}
          </div>
        </div>
        <div className="border-t border-[#eef1ef] pt-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[13px] font-medium">Informativa, consenso e gravidanza</p>
            <StatusPill done={acceptance.consentObtained && Boolean(acceptance.pregnancyStatus)} />
          </div>
          <Pick on={acceptance.consentObtained} onClick={() => onChange({ consentObtained: true })}>
            Informativa compresa e consenso acquisito
          </Pick>
          {applicable ? (
            <div className="mt-2 flex flex-wrap gap-2">
              {(
                [
                  ["excluded", "Gravidanza esclusa"],
                  ["possible", "Gravidanza possibile"],
                  ["unknown", "Non valutabile"],
                ] as const
              ).map(([id, label]) => (
                <Pick key={id} on={acceptance.pregnancyStatus === id} onClick={() => onChange({ pregnancyStatus: id, pregnancy: true })}>
                  {label}
                </Pick>
              ))}
            </div>
          ) : (
            <div className="mt-2">
              <p className="text-[12px] text-slate-500">Non applicabile per profilo paziente</p>
              <div className="mt-2">
                <Pick on={acceptance.pregnancyStatus === "na"} onClick={() => onChange({ pregnancyStatus: "na", pregnancy: true })}>
                  Registro: screening non applicabile
                </Pick>
              </div>
            </div>
          )}
          {mode === "guided" && acceptance.pregnancyStatus === "possible" ? (
            <p className="mt-2 text-[12px] text-slate-500">Una gravidanza possibile va discussa prima di esporre.</p>
          ) : null}
        </div>
      </div>
    </StationCard>
  );
}

function StatusPill({ done }: { done: boolean }) {
  if (!done) return null;
  return <span className="shrink-0 text-[12px] font-medium text-[#1d5c4b]">Confermato</span>;
}

const DIALOGUE_PROMPTS = [
  { id: "identity", label: "Identità", text: "Può confermarmi nome, cognome e data di nascita?" },
  { id: "documents", label: "Documentazione", text: "Ha con sé lastre o esami precedenti?" },
  { id: "tolerance", label: "Collaborazione", text: "Riesce a stare in piedi e a trattenere il respiro?" },
  { id: "pregnancy", label: "Controindicazioni", text: "Devo escludere una gravidanza o altre controindicazioni?" },
] as const;

function PatientChat({
  clinical,
  mode,
  acceptance,
  onChange,
}: {
  clinical: ClinicalCase;
  mode: SimMode;
  acceptance: Acceptance;
  onChange: (patch: Partial<Acceptance>) => void;
}) {
  const [messages, setMessages] = useState<PatientTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [milestones, setMilestones] = useState<PatientMilestones>({
    ...EMPTY_MILESTONES,
    identityVerified: acceptance.identity,
    pregnancyScreened: acceptance.pregnancy,
    mobilityAndPainChecked: acceptance.tolerance,
  });
  const [documents, setDocuments] = useState(acceptance.documents);
  const [note, setNote] = useState("");
  const threadRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<PatientTurn[]>([]);
  const milestonesRef = useRef(milestones);
  const scoresRef = useRef<number[]>([]);
  const notesRef = useRef<string[]>([]);
  const pregnancyNeeded = pregnancyApplicable(clinical);
  const topics = DIALOGUE_PROMPTS.filter((topic) => topic.id !== "pregnancy" || pregnancyNeeded).map((topic) => ({
    ...topic,
    done:
      topic.id === "identity"
        ? acceptance.identity
        : topic.id === "documents"
          ? documents || acceptance.documents
          : topic.id === "tolerance"
            ? acceptance.tolerance
            : acceptance.pregnancy,
  }));
  const missing = topics.filter((topic) => !topic.done).map((topic) => topic.label.toLowerCase());

  useEffect(() => {
    const node = threadRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages]);

  const send = (preset?: string) => {
    const userMessage = (preset ?? draft).trim();
    if (!userMessage) return;
    const history = historyRef.current;
    const data = localPatientResponse({
      caseId: clinical.id,
      patientProfile: {
        pseudoId: clinical.pseudoId,
        ageYears: clinical.ageYears,
        sex: clinical.sex,
        weightKg: clinical.weightKg,
        heightCm: clinical.heightCm,
        mobility: clinical.mobility,
        history: clinical.history,
        question: clinical.question,
        indication: clinical.indication,
        hiddenMetals: caseMetals(clinical).map((metal) => metal.label),
      },
      history,
      userMessage,
      currentMilestones: milestonesRef.current,
    });
    const spoken: PatientTurn[] = [
      ...history,
      { role: "user", text: userMessage },
      { role: "patient", text: data.reply },
    ];
    historyRef.current = spoken;
    setMessages(spoken);
    setDraft("");
    setMilestones(data.detectedMilestones);
    milestonesRef.current = data.detectedMilestones;
    const foundDocuments = mentionsPriorStudies(userMessage);
    if (foundDocuments) setDocuments(true);
    const feedback = data.communicationFeedback;
    if (mode === "guided" && feedback.briefNote) setNote(feedback.briefNote);
    scoresRef.current.push(feedback.clarityScore);
    notesRef.current = [...notesRef.current, feedback.briefNote].slice(-4);
    const clarity = Math.round(scoresRef.current.reduce((sum, value) => sum + value, 0) / scoresRef.current.length);
    const patch: Partial<Acceptance> = {
      chatSummary: {
        turns: spoken.length,
        milestones: { ...data.detectedMilestones },
        tone: feedback.tone,
        clarityScore: clarity,
        notes: notesRef.current,
      },
    };
    if (data.detectedMilestones.identityVerified) patch.identity = true;
    if (foundDocuments) patch.documents = true;
    if (data.detectedMilestones.pregnancyScreened) patch.pregnancy = true;
    if (data.detectedMilestones.mobilityAndPainChecked) patch.tolerance = true;
    onChange(patch);
  };

  return (
    <div className="flex flex-col gap-3">
      <div ref={threadRef} className="flex h-[200px] flex-col gap-2 overflow-y-auto rounded-2xl bg-[#f5f7f6] p-3 rx-scroll" aria-live="polite">
        {messages.length === 0 ? (
          <p className="m-auto max-w-sm text-center text-[13px] leading-relaxed text-slate-500">
            Chiedi identità, esami precedenti e collaborazione. Puoi scriverlo o toccare i temi qui sotto.
          </p>
        ) : (
          messages.map((turn, index) => (
            <p
              key={`${turn.role}-${index}`}
              className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[14px] leading-snug ${
                turn.role === "user"
                  ? "ml-auto rounded-br-md bg-[#1d5c4b] text-white"
                  : "mr-auto rounded-bl-md bg-white text-[#1f3b33] shadow-[0_1px_2px_rgba(20,26,24,0.04)]"
              }`}
            >
              {turn.text}
            </p>
          ))
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {topics.map((topic) =>
          topic.done ? (
            <span key={topic.id} className="rounded-full bg-[#e6f1ec] px-2.5 py-1 text-[11px] font-medium text-[#1d5c4b]">
              {topic.label}
            </span>
          ) : (
            <button
              key={topic.id}
              type="button"
              onClick={() => send(topic.text)}
              className="rounded-full bg-[#f2f4f3] px-2.5 py-1 text-[11px] font-medium text-[#1f3b33] hover:bg-[#e6f1ec]"
            >
              {topic.label}
            </button>
          ),
        )}
      </div>
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <label className="sr-only" htmlFor="patient-chat">
          Messaggio al paziente
        </label>
        <input
          id="patient-chat"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Scrivi al paziente"
          maxLength={600}
          className="h-11 min-w-0 flex-1 rounded-full border border-[#e3e8e5] bg-white px-4 text-[14px] outline-none focus:border-[#1d5c4b]"
        />
        <button type="submit" className={primaryBtn} disabled={draft.trim().length === 0}>
          <Send size={15} />
          Invia
        </button>
      </form>
      <p className="text-[12px] leading-snug text-slate-500">
        {missing.length === 0
          ? "Dialogo registrato."
          : `Per chiudere il dialogo manca: ${missing.join(", ")}.${mode === "guided" && note ? ` ${note}` : ""}`}
      </p>
    </div>
  );
}
