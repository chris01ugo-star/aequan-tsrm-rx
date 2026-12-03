"use client";

import { ArrowRight, Send } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RisSummary } from "@/components/library/RisSummary";
import { primaryBtn } from "@/components/ui/buttons";
import { MetalInspectionPanel } from "@/components/sim/stations/MetalInspectionPanel";
import { ActionBar, Guide, Pick, StationCard } from "@/components/sim/stations/controls";
import {
  caseMetals,
  examGap,
  expectedDistrict,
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
  mentionsPriorStudies,
  type PatientChatResponse,
  type PatientMilestones,
  type PatientTurn,
} from "@/lib/patientChat";
import type { ClinicalCase, SimMode } from "@/types/rx";

const MODALITIES = [
  ["RX", "RX convenzionale"],
  ["TC", "TC"],
  ["RM", "RM"],
  ["MN", "Medicina nucleare"],
] as const;

const DISTRICTS = [
  ["TORACE", "Torace"],
  ["ADDOME", "Addome"],
  ["RACHIDE", "Rachide"],
  ["SPALLA", "Spalla"],
  ["POLSO", "Polso"],
  ["FEMORE", "Femore"],
  ["PIEDE", "Piede"],
  ["CAVIGLIA", "Caviglia"],
  ["GINOCCHIO", "Ginocchio"],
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
  const expected = expectedDistrict(clinical);
  const chest = expected === "TORACE";
  const wrong =
    acceptance.modality !== null &&
    acceptance.district !== null &&
    (acceptance.modality !== "RX" || acceptance.district !== expected);
  const metals = caseMetals(clinical);
  const removed = [...removedMetalIds(acceptance)];
  const gap = mode === "guided" ? guidedGap(acceptance, expected) : examGap(acceptance);
  const checks = [
    Boolean(acceptance.modality && acceptance.district),
    acceptance.identity && acceptance.documents && acceptance.pregnancy && acceptance.tolerance,
    !metalStillOn(acceptance, clinical),
    Boolean(acceptance.risMatch && acceptance.sideChecked && acceptance.consentObtained && acceptance.pregnancyStatus),
    acceptance.protection !== null,
    acceptance.instruction !== null,
  ];
  const done = checks.filter(Boolean).length;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {mode === "guided" ? (
        <Guide text="Verifica la richiesta, parla con il paziente, ispeziona i metalli e registra consenso e radioprotezione." />
      ) : null}
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,0.96fr)_minmax(0,1.04fr)]">
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto rx-scroll">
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

          <LegalRecord clinical={clinical} mode={mode} acceptance={acceptance} onChange={onChange} />

          <StationCard step={3} title="Ispezione oggetti metallici" subtitle="Ispeziona una zona, poi fai rimuovere ciò che è radiopaco" done={checks[2]}>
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
        </div>

        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto rx-scroll">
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
                {chest
                  ? "La richiesta descrive tosse, febbre e dolore toracico: serve la radiografia convenzionale del torace."
                  : `La richiesta descrive ${clinical.bodyPart}: serve la radiografia convenzionale di questo distretto.`}
              </p>
            ) : null}
          </StationCard>

          <StationCard step={2} title="Dialogo con il paziente" subtitle="Scrivi come faresti in accettazione" done={checks[1]}>
            <PatientChat clinical={clinical} mode={mode} acceptance={acceptance} onChange={onChange} />
          </StationCard>

          <StationCard step={5} title="Protezioni anti-X" subtitle="Registra la scelta per questo esame" done={checks[4]}>
            <div className="grid gap-2">
              <Pick on={acceptance.protection === "collimation"} onClick={() => onChange({ protection: "collimation" })}>
                Nessuna schermatura gonadica o a contatto di routine: ottimizzazione con collimazione e tecnica
              </Pick>
              <Pick on={acceptance.protection === "contact"} onClick={() => onChange({ protection: "contact" })}>
                Applica schermatura nel campo di esposizione
              </Pick>
              <Pick on={acceptance.protection === "apron"} onClick={() => onChange({ protection: "apron" })}>
                Camice piombato sul distretto extra-campo
              </Pick>
            </div>
            {mode === "guided" && acceptance.protection === "contact" ? (
              <p className="mt-3 text-[12px] leading-snug text-slate-500">
                {chest
                  ? "Sul torace la schermatura a contatto dentro il fascio non è più la pratica di routine."
                  : "La schermatura a contatto dentro il fascio non è la pratica di routine: si ottimizza con collimazione e tecnica."}
              </p>
            ) : null}
          </StationCard>

          <StationCard step={6} title="Istruzione prima del posizionamento" done={checks[5]}>
            <div className="grid gap-2">
              <Pick on={acceptance.instruction === "posture"} onClick={() => onChange({ instruction: "posture" })}>
                {clinical.requiresBreathHold === false
                  ? "Spiegare la posizione e chiedere di non muovere l'arto"
                  : clinical.breathTarget === "ESP"
                    ? "Spiegare la posizione e l'apnea espiratoria"
                    : "Spiegare postura, antiversione delle spalle e apnea inspiratoria"}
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
  return (
    <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${done ? "bg-[#e6f1ec] text-[#1d5c4b]" : "bg-[#f2f4f3] text-slate-500"}`}>
      {done ? "Confermato" : "Da verificare"}
    </span>
  );
}

const GUIDED_TOPICS: { key: keyof PatientMilestones | "documents"; label: string }[] = [
  { key: "identityVerified", label: "Identità" },
  { key: "documents", label: "Documentazione" },
  { key: "pregnancyScreened", label: "Controindicazioni" },
  { key: "mobilityAndPainChecked", label: "Collaborazione" },
  { key: "metalAsked", label: "Metalli" },
  { key: "examExplained", label: "Esame spiegato" },
  { key: "consentObtained", label: "Consenso" },
  { key: "instructionsGiven", label: "Istruzioni" },
];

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
  const [pending, setPending] = useState(false);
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

  useEffect(() => {
    const node = threadRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, pending]);

  const send = async () => {
    const userMessage = draft.trim();
    if (!userMessage || pending) return;
    const history = historyRef.current;
    const nextHistory: PatientTurn[] = [...history, { role: "user", text: userMessage }];
    historyRef.current = nextHistory;
    setMessages(nextHistory);
    setDraft("");
    setPending(true);
    try {
      const response = await fetch("/api/patient-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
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
        }),
      });
      const data = (await response.json()) as Partial<PatientChatResponse> & { error?: string };
      if (!response.ok || typeof data.reply !== "string" || !data.detectedMilestones) {
        throw new Error(data.error || "chat");
      }
      const spoken: PatientTurn[] = [...nextHistory, { role: "patient", text: data.reply }];
      historyRef.current = spoken;
      setMessages(spoken);
      setMilestones(data.detectedMilestones);
      milestonesRef.current = data.detectedMilestones;
      const foundDocuments = mentionsPriorStudies(userMessage) || mentionsPriorStudies(data.reply);
      if (foundDocuments) setDocuments(true);
      const feedback = data.communicationFeedback;
      if (mode === "guided" && feedback?.briefNote) setNote(feedback.briefNote);
      if (typeof feedback?.clarityScore === "number") scoresRef.current.push(feedback.clarityScore);
      if (feedback?.briefNote) notesRef.current = [...notesRef.current, feedback.briefNote].slice(-4);
      const clarity = scoresRef.current.length
        ? Math.round(scoresRef.current.reduce((sum, value) => sum + value, 0) / scoresRef.current.length)
        : null;
      const patch: Partial<Acceptance> = {
        chatSummary: {
          turns: spoken.length,
          milestones: { ...data.detectedMilestones },
          tone: feedback?.tone === "empatico" || feedback?.tone === "neutro" || feedback?.tone === "frettoloso" ? feedback.tone : null,
          clarityScore: clarity,
          notes: notesRef.current,
        },
      };
      if (data.detectedMilestones.identityVerified) patch.identity = true;
      if (foundDocuments) patch.documents = true;
      if (data.detectedMilestones.pregnancyScreened) patch.pregnancy = true;
      if (data.detectedMilestones.mobilityAndPainChecked) patch.tolerance = true;
      onChange(patch);
    } catch {
      const spoken: PatientTurn[] = [...nextHistory, { role: "patient", text: "Mi scusi, non ho sentito. Può ripetere?" }];
      historyRef.current = spoken;
      setMessages(spoken);
    } finally {
      setPending(false);
    }
  };

  const covered = (key: (typeof GUIDED_TOPICS)[number]["key"]) => (key === "documents" ? documents : milestones[key]);

  return (
    <div className="flex flex-col gap-3">
      <div ref={threadRef} className="flex h-[200px] flex-col gap-2 overflow-y-auto rounded-2xl bg-[#f5f7f6] p-3 rx-scroll" aria-live="polite">
        {messages.length === 0 ? (
          <p className="m-auto max-w-sm text-center text-[13px] leading-relaxed text-slate-500">
            {mode === "guided"
              ? "Il paziente è in accettazione. Una domanda alla volta: identità, esami precedenti, controindicazioni, collaborazione."
              : "Il paziente è in accettazione. Parlagli come faresti in reparto."}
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
        {pending ? <p className="mr-auto rounded-2xl bg-white px-3.5 py-2 text-[13px] text-slate-400">Il paziente sta rispondendo…</p> : null}
      </div>
      {mode === "guided" ? (
        <div className="flex flex-wrap gap-1.5">
          {GUIDED_TOPICS.map((topic) => {
            const on = covered(topic.key);
            return (
              <span
                key={topic.key}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${on ? "bg-[#e6f1ec] text-[#1d5c4b]" : "bg-[#f2f4f3] text-slate-400"}`}
              >
                {topic.label}
              </span>
            );
          })}
        </div>
      ) : null}
      <form
        className="flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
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
        <button type="submit" className={primaryBtn} disabled={pending || draft.trim().length === 0}>
          <Send size={15} />
          Invia
        </button>
      </form>
      {mode === "guided" && note ? <p className="text-[12px] leading-snug text-slate-500">{note}</p> : null}
    </div>
  );
}
