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
  expectedDistrict,
  guidedGap,
  metalStillOn,
  pregnancyApplicable,
  removedMetalIds,
  withMetalsRemoved,
  withMetalRestored,
  type Acceptance,
} from "@/components/sim/examSession";
import {
  EMPTY_MILESTONES,
  MAX_MESSAGE_CHARS,
  fetchPatientReply,
  localPatientResponse,
  mentionsPriorStudies,
  patientProfileOf,
  type PatientMilestones,
  type PatientReplySource,
  type PatientTurn,
} from "@/lib/patientChat";
import { districtTeaching } from "@/data/districtTeaching";
import type { ClinicalCase, SimMode } from "@/types/rx";

const STEPS = [
  { title: "Metodica e distretto" },
  { title: "Colloquio" },
  { title: "Oggetti metallici" },
  { title: "Documentazione" },
  { title: "Radioprotezione" },
  { title: "Istruzioni" },
] as const;

const MODALITIES = [
  ["RX", "Radiologia convenzionale (RX)"],
  ["TC", "Tomografia computerizzata (TC)"],
  ["RM", "Risonanza magnetica (RM)"],
  ["MN", "Medicina nucleare (MN)"],
] as const;

const DISTRICTS = [
  ["TORACE", "Torace"],
  ["ADDOME", "Addome"],
  ["RACHIDE", "Rachide"],
  ["SPALLA", "Spalla"],
  ["POLSO", "Polso"],
  ["FEMORE", "Femore"],
  ["GINOCCHIO", "Ginocchio"],
  ["CAVIGLIA", "Caviglia"],
  ["PIEDE", "Piede"],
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
  const guided = mode === "guided";
  const expected = expectedDistrict(clinical);
  const teaching = districtTeaching(clinical);
  const wrong =
    acceptance.modality !== null &&
    acceptance.district !== null &&
    (acceptance.modality !== "RX" || acceptance.district !== expected);
  const metals = caseMetals(clinical);
  const removed = [...removedMetalIds(acceptance)];
  const gap = guided ? guidedGap(acceptance, expected, clinical) : examGap(acceptance);
  const dialogueDone =
    acceptance.identity &&
    acceptance.documents &&
    acceptance.tolerance &&
    (acceptance.pregnancy || !pregnancyApplicable(clinical));
  const checks = [
    Boolean(acceptance.modality && acceptance.district),
    dialogueDone,
    // In esame il segno indica l'azione svolta, non la sua correttezza.
    guided ? !metalStillOn(acceptance, clinical) : removed.length > 0,
    Boolean(acceptance.risMatch && acceptance.sideChecked && acceptance.consentObtained && acceptance.pregnancyStatus),
    acceptance.protection !== null,
    acceptance.instruction !== null,
  ];
  const done = checks.filter(Boolean).length;
  const pending = checks.findIndex((ok) => !ok);
  const [opened, setOpened] = useState<number | null>(null);
  // L'ultima verifica completa il colloquio: la scheda resta aperta finché la risposta non è stata letta.
  const [chatHeld, setChatHeld] = useState(false);
  const current = opened ?? (chatHeld ? 1 : pending < 0 ? STEPS.length - 1 : pending);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {guided ? <Teach {...acceptanceLesson(acceptance, clinical)} /> : null}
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
            <StationCard step={1} title="Metodica e distretto" subtitle="Coerenza tra richiesta, metodica e distretto anatomico" done={checks[0] && !(guided && wrong)}>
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
              {wrong && guided ? (
                <p className="mt-4 text-[14px] leading-snug text-[#7a4a0c]">
                  La selezione non è coerente con la richiesta: «{clinical.indication}». L&apos;indagine da eseguire è la radiografia {teaching.of}.
                </p>
              ) : null}
            </StationCard>
          ) : null}

          {current === 1 ? (
            <StationCard step={2} title="Colloquio con il paziente" subtitle="Identificazione attiva, esami precedenti, collaborazione" done={checks[1]}>
              <PatientChat clinical={clinical} mode={mode} acceptance={acceptance} onChange={onChange} onHold={setChatHeld} />
            </StationCard>
          ) : null}

          {current === 2 ? (
            <StationCard step={3} title="Ispezione degli oggetti metallici" subtitle={guided ? `Rimuovere gli oggetti compresi nel fascio ${teaching.on}` : "Verifica degli oggetti da rimuovere prima dell'esposizione"} done={checks[2]}>
              <MetalInspectionPanel
                mode={mode}
                clinical={clinical}
                metals={metals}
                removed={removed}
                onCommit={(ids) => onChange(withMetalsRemoved(acceptance, ids))}
                onRestore={(id) => onChange(withMetalRestored(acceptance, id))}
              />
            </StationCard>
          ) : null}

          {current === 3 ? <LegalRecord clinical={clinical} mode={mode} acceptance={acceptance} onChange={onChange} /> : null}

          {current === 4 ? (
            <StationCard step={5} title="Radioprotezione del paziente" subtitle="Misura di ottimizzazione della dose per l'esame richiesto" done={checks[4]}>
              <div className="grid gap-2">
                <Pick on={acceptance.protection === "collimation"} onClick={() => onChange({ protection: "collimation" })}>
                  Collimazione del fascio e parametri ottimizzati, senza schermatura di routine
                </Pick>
                <Pick on={acceptance.protection === "contact"} onClick={() => onChange({ protection: "contact" })}>
                  Schermatura a contatto nel campo di esposizione
                </Pick>
                <Pick on={acceptance.protection === "apron"} onClick={() => onChange({ protection: "apron" })}>
                  Camice piombato esterno al campo di esposizione
                </Pick>
              </div>
            </StationCard>
          ) : null}

          {current === 5 ? (
            <StationCard step={6} title="Istruzioni prima dell'ingresso in sala" done={checks[5]}>
              <div className="grid gap-2">
                <Pick on={acceptance.instruction === "posture"} onClick={() => onChange({ instruction: "posture" })}>
                  {guided ? teaching.instruction : "Illustrare postura, immobilità e comando respiratorio previsti per l'esame"}
                </Pick>
                <Pick on={acceptance.instruction === "none"} onClick={() => onChange({ instruction: "none" })}>
                  Nessuna istruzione preventiva
                </Pick>
              </div>
              <div className="mt-5 rounded-2xl bg-[#f6f8f7] p-4">
                <p className="text-[12px] text-slate-500">Richiesta clinica</p>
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
              Accompagnare in sala RX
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
    <StationCard step={4} title="Richiesta, consenso e lateralità" subtitle="Registrazione delle verifiche nella documentazione dell'esame" done={risDone}>
      <div className="space-y-4">
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[13px] font-medium">Richiesta RIS e lateralità</p>
            <StatusPill done={Boolean(acceptance.risMatch && acceptance.sideChecked)} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Pick on={acceptance.risMatch === "confirmed"} onClick={() => onChange({ risMatch: "confirmed" })}>
              Corrispondenza confermata
            </Pick>
            <Pick on={acceptance.risMatch === "mismatch"} onClick={() => onChange({ risMatch: "mismatch" })}>
              Richiesta discordante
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
            Informativa fornita e consenso acquisito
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
              <p className="text-[12px] text-slate-500">Screening non applicabile al profilo del paziente</p>
              <div className="mt-2">
                <Pick on={acceptance.pregnancyStatus === "na"} onClick={() => onChange({ pregnancyStatus: "na", pregnancy: true })}>
                  Registrare: screening non applicabile
                </Pick>
              </div>
            </div>
          )}
          {mode === "guided" && acceptance.pregnancyStatus === "possible" ? (
            <p className="mt-2 text-[12px] text-slate-500">Una gravidanza possibile richiede la rivalutazione di giustificazione e ottimizzazione con il medico radiologo prima dell&apos;esposizione.</p>
          ) : null}
        </div>
      </div>
    </StationCard>
  );
}

function StatusPill({ done }: { done: boolean }) {
  if (!done) return null;
  return <span className="shrink-0 text-[12px] font-medium text-[#1d5c4b]">Registrato</span>;
}

const DIALOGUE_PROMPTS = [
  { id: "identity", label: "Identificazione attiva", text: "Può confermarmi nome, cognome e data di nascita?" },
  { id: "documents", label: "Esami precedenti", text: "Ha con sé esami o referti precedenti?" },
  { id: "tolerance", label: "Dolore e collaborazione", text: "Riesce a collaborare durante l'esame? Avverte dolore?" },
  { id: "pregnancy", label: "Gravidanza e controindicazioni", text: "È possibile una gravidanza, o vi sono altre controindicazioni?" },
] as const;

/** In guidata la domanda anticipa la condizione richiesta dal caso; in esame resta neutra. */
function tolerancePrompt(clinical: ClinicalCase): string {
  if (clinical.breathTarget === "STILL") return "Riesce a mantenere immobile l'arto per qualche secondo? Avverte dolore?";
  if (clinical.district === "addome" || clinical.district === "rachide")
    return "Riesce a stare disteso e a trattenere il respiro per qualche secondo?";
  return "Riesce a stare in piedi e a trattenere il respiro per qualche secondo?";
}

/** Tempo di lettura dell'ultima risposta prima della chiusura automatica del colloquio. */
const READ_MS = 4000;

function PatientChat({
  clinical,
  mode,
  acceptance,
  onChange,
  onHold,
}: {
  clinical: ClinicalCase;
  mode: SimMode;
  acceptance: Acceptance;
  onChange: (patch: Partial<Acceptance>) => void;
  onHold: (held: boolean) => void;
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
  const [waiting, setWaiting] = useState(false);
  const [lastSource, setLastSource] = useState<PatientReplySource>();
  const [lastFallbackReason, setLastFallbackReason] = useState<string>();
  const requestRef = useRef<AbortController | null>(null);
  const closeTimerRef = useRef<number | undefined>(undefined);
  const threadRef = useRef<HTMLDivElement>(null);
  const historyRef = useRef<PatientTurn[]>([]);
  const milestonesRef = useRef(milestones);
  const scoresRef = useRef<number[]>([]);
  const notesRef = useRef<string[]>([]);
  const pregnancyNeeded = pregnancyApplicable(clinical);
  const topics = DIALOGUE_PROMPTS.filter((topic) => topic.id !== "pregnancy" || pregnancyNeeded).map((topic) => ({
    ...topic,
    text: topic.id === "tolerance" && mode === "guided" ? tolerancePrompt(clinical) : topic.text,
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
  }, [messages, waiting]);

  useEffect(
    () => () => {
      requestRef.current?.abort();
      requestRef.current = null;
      window.clearTimeout(closeTimerRef.current);
      onHold(false);
    },
    [onHold],
  );

  const releaseAfterReading = () => {
    window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => onHold(false), READ_MS);
  };

  const send = async (preset?: string) => {
    const userMessage = (preset ?? draft).trim();
    if (!userMessage || requestRef.current) return;
    const history = historyRef.current;
    // Verifiche, tono e chiarezza dipendono solo dal messaggio dello studente e si registrano
    // subito in locale: l'esito non cambia con la rete né con l'origine della risposta.
    const request = {
      caseId: clinical.id,
      patientProfile: patientProfileOf(clinical),
      history,
      userMessage,
      currentMilestones: milestonesRef.current,
    };
    const data = localPatientResponse(request);
    const asked: PatientTurn[] = [...history, { role: "user", text: userMessage }];
    const controller = new AbortController();
    requestRef.current = controller;
    window.clearTimeout(closeTimerRef.current);
    onHold(true);
    setWaiting(true);
    setMessages(asked);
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
        turns: asked.length + 1,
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

    const outcome = await fetchPatientReply(
      { caseId: request.caseId, history, userMessage, currentMilestones: request.currentMilestones },
      controller.signal,
    );
    if (controller.signal.aborted) return;
    const spoken: PatientTurn[] = [...asked, { role: "patient", text: outcome.reply ?? data.reply }];
    requestRef.current = null;
    historyRef.current = spoken;
    setMessages(spoken);
    setLastSource(outcome.source);
    setLastFallbackReason(outcome.fallbackReason);
    setWaiting(false);
    releaseAfterReading();
  };

  return (
    <div className="flex flex-col gap-3" data-chat-source={lastSource} data-fallback-reason={lastFallbackReason}>
      <div ref={threadRef} className="flex h-[200px] flex-col gap-2 overflow-y-auto rounded-2xl bg-[#f5f7f6] p-3 rx-scroll" aria-live="polite">
        {messages.length === 0 ? (
          <p className="m-auto max-w-sm text-center text-[13px] leading-relaxed text-slate-500">
            Condurre il colloquio con il paziente formulando le domande per iscritto o selezionando un argomento.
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
        {waiting ? <p className="mr-auto px-1 text-[13px] text-slate-500">Il paziente sta rispondendo…</p> : null}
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
              disabled={waiting}
              onClick={() => void send(topic.text)}
              className="disabled:opacity-60 rounded-full bg-[#f2f4f3] px-2.5 py-1 text-[11px] font-medium text-[#1f3b33] hover:bg-[#e6f1ec]"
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
          void send();
        }}
      >
        <label className="sr-only" htmlFor="patient-chat">
          Messaggio al paziente
        </label>
        <input
          id="patient-chat"
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            if (!waiting) releaseAfterReading();
          }}
          placeholder="Domanda o istruzione al paziente"
          maxLength={MAX_MESSAGE_CHARS}
          className="h-11 min-w-0 flex-1 rounded-full border border-[#e3e8e5] bg-white px-4 text-[14px] outline-none focus:border-[#1d5c4b]"
        />
        <button type="submit" className={primaryBtn} disabled={waiting || draft.trim().length === 0}>
          <Send size={15} />
          Invia
        </button>
      </form>
      <p className="text-[12px] leading-snug text-slate-500">
        {missing.length === 0
          ? "Colloquio completato e registrato."
          : mode === "guided"
            ? `Argomenti da completare: ${missing.join(", ")}.${note ? ` ${note}` : ""}`
            : "Il colloquio viene registrato e valutato alla consegna."}
      </p>
    </div>
  );
}
