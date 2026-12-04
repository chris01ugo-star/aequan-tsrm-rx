"use client";

import { ArrowRight, Box, Crosshair, EyeOff, FileText, FlipHorizontal2, LocateFixed, Maximize2, MessageCircle, Mic, Minimize2, Send, User, X } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { AcceptanceRoom3D, type AcceptanceView } from "@/components/sim/AcceptanceRoom3D";
import { primaryBtn } from "@/components/ui/buttons";
import { ActionBar, Pick } from "@/components/sim/stations/controls";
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
import { dictationSupported, startItalianDictation } from "@/lib/patientDictation";
import {
  EMPTY_MILESTONES,
  mentionsPriorStudies,
  type PatientChatResponse,
  type PatientMilestones,
  type PatientTurn,
} from "@/lib/patientChat";
import type { ClinicalCase, SimMode } from "@/types/rx";

const MODALITIES = [
  ["RX", "RX"],
  ["TC", "TC"],
  ["RM", "RM"],
  ["MN", "MN"],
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

type Coach = "base" | "intermediate" | "advanced";
type DockTab = "exam" | "shield" | "prep";

const TOOL_BTN =
  "flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-medium text-[#141a18] shadow-[0_1px_2px_rgba(20,26,24,0.05)]";
const FLOAT_BAR = "rounded-2xl bg-white/92 p-1 shadow-[0_4px_18px_rgba(20,26,24,0.1)] backdrop-blur";
const FLOAT_PANEL =
  "rounded-[22px] border border-[#e1e7e4] bg-white/95 shadow-[0_12px_40px_rgba(20,26,24,0.12)] backdrop-blur";

const CAMERA_VIEWS: { id: AcceptanceView; label: string; icon: ReactNode }[] = [
  { id: "interview", label: "Colloquio / Frontale", icon: <User size={14} /> },
  { id: "profile", label: "Profilo", icon: <FlipHorizontal2 size={14} /> },
  { id: "metals", label: "Dettaglio metalli", icon: <Crosshair size={14} /> },
  { id: "room", label: "Sala intera", icon: <Box size={14} /> },
  { id: "center", label: "Centra vista", icon: <LocateFixed size={14} /> },
];

const PROMPTS: { id: string; label: string; text: string; fertile?: boolean }[] = [
  { id: "id", label: "Identità", text: "Buongiorno, mi conferma nome e data di nascita?" },
  { id: "docs", label: "Documenti", text: "Ha esami o radiografie precedenti in archivio?" },
  { id: "preg", label: "Gravidanza", text: "È in gravidanza o ha altre controindicazioni?", fertile: true },
  { id: "metal", label: "Metalli", text: "Ha addosso oggetti metallici, gioielli o una protesi?" },
  { id: "move", label: "Collaborazione", text: "Riesce a collaborare e a restare fermo durante l'esame?" },
  { id: "ok", label: "Consenso", text: "Le spiego che faremo una radiografia. È d'accordo a procedere?" },
];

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
  const fertile = pregnancyApplicable(clinical);
  const metals = caseMetals(clinical);
  const removed = [...removedMetalIds(acceptance)];
  const gap = mode === "guided" ? guidedGap(acceptance, expected, clinical) : examGap(acceptance);
  const wrong =
    acceptance.modality !== null &&
    acceptance.district !== null &&
    (acceptance.modality !== "RX" || acceptance.district !== expected);
  const checks = [
    Boolean(acceptance.modality && acceptance.district),
    acceptance.identity && acceptance.documents && acceptance.pregnancy && acceptance.tolerance,
    !metalStillOn(acceptance, clinical),
    Boolean(acceptance.risMatch && acceptance.sideChecked && acceptance.consentObtained && acceptance.pregnancyStatus),
    acceptance.protection !== null,
    acceptance.instruction !== null,
  ];
  const done = checks.filter(Boolean).length;
  const stageRef = useRef<HTMLDivElement>(null);
  const [risOpen, setRisOpen] = useState(false);
  const [risSeen, setRisSeen] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [dock, setDock] = useState<DockTab | null>(null);
  const [cameraView, setCameraView] = useState<AcceptanceView | null>("center");
  const [cameraTick, setCameraTick] = useState(0);
  const [nativeFs, setNativeFs] = useState(false);
  const [fallbackFs, setFallbackFs] = useState(false);
  const [coach, setCoach] = useState<Coach>(mode === "exam" ? "advanced" : "base");
  const [speaking, setSpeaking] = useState(false);
  const level: Coach = mode === "exam" ? "advanced" : coach;
  const fullscreen = nativeFs || fallbackFs;
  const cluttered = risOpen || chatOpen || dock !== null;

  useEffect(() => {
    const sync = () => setNativeFs(document.fullscreenElement === stageRef.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.fullscreenElement === stageRef.current) return;
      if (fallbackFs) {
        setFallbackFs(false);
        return;
      }
      if (risOpen) setRisOpen(false);
      else if (chatOpen) setChatOpen(false);
      else setDock(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [risOpen, chatOpen, fallbackFs]);

  const toggleFullscreen = async () => {
    const node = stageRef.current;
    if (!node) return;
    if (document.fullscreenElement === node) {
      await document.exitFullscreen().catch(() => undefined);
      return;
    }
    if (fallbackFs) {
      setFallbackFs(false);
      return;
    }
    try {
      if (!document.fullscreenEnabled) throw new Error("fullscreen disabled");
      await node.requestFullscreen();
    } catch {
      setFallbackFs(true);
    }
  };

  const chooseCamera = (next: AcceptanceView) => {
    setCameraView(next);
    setCameraTick((tick) => tick + 1);
  };

  const clearOverlays = () => {
    setRisOpen(false);
    setChatOpen(false);
    setDock(null);
  };

  const openRis = () => {
    setRisSeen(true);
    setRisOpen((open) => !open);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
      <div
        ref={stageRef}
        className={
          fallbackFs
            ? "fixed inset-0 z-50 min-h-0 overflow-hidden bg-[#e9eeeb]"
            : "relative min-h-0 flex-1 overflow-hidden rounded-[24px] border border-[#e1e7e4] bg-[#e9eeeb] [&:fullscreen]:fixed [&:fullscreen]:inset-0 [&:fullscreen]:z-50 [&:fullscreen]:h-screen [&:fullscreen]:w-screen [&:fullscreen]:rounded-none [&:fullscreen]:border-0"
        }
      >
        <AcceptanceRoom3D
          clinical={clinical}
          mode={mode}
          speaking={speaking}
          protection={acceptance.protection}
          removedIds={removed}
          metals={metals}
          view={cameraView}
          viewTick={cameraTick}
          onUserMove={() => setCameraView(null)}
        />

        <div className="pointer-events-none absolute inset-x-0 top-0 z-40 flex flex-wrap items-center justify-between gap-2 px-2.5 pt-2.5">
          <div className="pointer-events-auto flex flex-wrap items-center gap-2">
            <button type="button" onClick={openRis} aria-pressed={risOpen} className={`${TOOL_BTN} ${risOpen ? "bg-[#141a18] text-white" : ""}`}>
              <FileText size={14} />
              Richiesta RIS
              {risSeen ? null : <span className="h-2 w-2 rounded-full bg-[#c9852a]" aria-label="Non ancora consultata" />}
            </button>
          </div>
          <div className="pointer-events-auto ml-auto flex flex-wrap items-center justify-end gap-2">
            <button type="button" onClick={clearOverlays} aria-pressed={cluttered} className={TOOL_BTN} title="Chiudi i pannelli aperti">
              <EyeOff size={14} />
              Vista pulita
            </button>
            <button
              type="button"
              onClick={() => {
                setChatOpen((open) => !open);
                setUnread(0);
              }}
              aria-pressed={chatOpen}
              className={`${TOOL_BTN} ${chatOpen ? "bg-[#141a18] text-white" : ""}`}
            >
              <MessageCircle size={14} />
              Chat paziente
              {unread > 0 ? <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#1d5c4b] px-1 text-[11px] text-white">{unread}</span> : null}
            </button>
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              aria-pressed={fullscreen}
              aria-label={fullscreen ? "Esci da schermo intero" : "Schermo intero"}
              title={fullscreen ? "Esci da schermo intero (Esc)" : "Schermo intero"}
              className={TOOL_BTN}
            >
              {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
              Schermo intero
            </button>
          </div>
        </div>

        {risOpen ? (
          <section className={`absolute top-[52px] left-3 z-30 flex max-h-[min(68%,420px)] w-[min(420px,calc(100%-1.5rem))] flex-col overflow-hidden ${FLOAT_PANEL}`}>
            <header className="flex items-start justify-between gap-3 border-b border-[#eef1ef] px-4 py-3">
              <div>
                <p className="text-[11px] font-medium tracking-wide text-slate-500 uppercase">Richiesta {clinical.id}</p>
                <h2 className="font-display text-[18px] leading-tight font-semibold">{clinical.title}</h2>
              </div>
              <button type="button" aria-label="Chiudi richiesta" onClick={() => setRisOpen(false)} className="grid h-8 w-8 place-items-center rounded-full hover:bg-[#f2f4f3]">
                <X size={16} />
              </button>
            </header>
            <div className="space-y-3 overflow-y-auto px-4 py-3 text-[13px] leading-snug rx-scroll">
              <p>
                <span className="text-slate-500">Anagrafica · </span>
                {clinical.pseudoId}, {clinical.ageYears} anni, {clinical.sex}, {clinical.weightKg} kg, {clinical.heightCm} cm
              </p>
              <p>
                <span className="text-slate-500">Codice richiesta · </span>
                {clinical.id} · {clinical.sessionId}
              </p>
              <p>
                <span className="text-slate-500">Medico richiedente · </span>
                Non nominato in scheda · {clinical.indication}
              </p>
              <p>
                <span className="text-slate-500">Prestazione · </span>
                {clinical.modality} · {clinical.bodyPart}
              </p>
              <p>
                <span className="text-slate-500">Quesito clinico · </span>
                {clinical.question}
              </p>
              <p className="text-slate-600">{clinical.history}</p>
            </div>
          </section>
        ) : null}

        <PatientChat
          open={chatOpen}
          stageRef={stageRef}
          level={level}
          fertile={fertile}
          clinical={clinical}
          mode={mode}
          acceptance={acceptance}
          onChange={onChange}
          onClose={() => setChatOpen(false)}
          onCoach={setCoach}
          onSpeaking={setSpeaking}
          onPatientReply={() => {
            if (!chatOpen) setUnread((count) => count + 1);
          }}
        />

        <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex items-end justify-between gap-2">
          <ActionDock
            tab={dock}
            onTab={setDock}
            clinical={clinical}
            mode={mode}
            level={level}
            acceptance={acceptance}
            expected={expected}
            wrong={wrong}
            fertile={fertile}
            metals={metals}
            onChange={onChange}
          />
          <div className={`pointer-events-auto flex max-w-[min(760px,58%)] flex-wrap justify-end gap-1 ${FLOAT_BAR}`}>
            {CAMERA_VIEWS.map((item) => (
              <ViewPreset key={item.id} active={cameraView === item.id} onClick={() => chooseCamera(item.id)} icon={item.icon}>
                {item.label}
              </ViewPreset>
            ))}
          </div>
        </div>
      </div>

      <ActionBar>
        <div className="flex items-center gap-3">
          <div className="flex gap-1" aria-hidden="true">
            {checks.map((ok, index) => (
              <span key={index} className={`h-1.5 w-5 rounded-full ${ok ? (mode === "exam" ? "bg-[#8aa39a]" : "bg-[#1d5c4b]") : "bg-[#e9edeb]"}`} />
            ))}
          </div>
          {mode === "exam" ? (
            <span className="text-[12px] text-slate-500">Accettazione</span>
          ) : (
            <span className="text-[13px] text-slate-600">
              {done} di {checks.length}
            </span>
          )}
        </div>
        <button type="button" disabled={gap !== null} onClick={onNext} className={primaryBtn}>
          {gap ?? (
            <>
              Procedi in Sala RX
              <ArrowRight size={16} />
            </>
          )}
        </button>
      </ActionBar>
    </div>
  );
}

function ActionDock({
  tab,
  onTab,
  clinical,
  mode,
  level,
  acceptance,
  expected,
  wrong,
  fertile,
  metals,
  onChange,
}: {
  tab: DockTab | null;
  onTab: (tab: DockTab | null) => void;
  clinical: ClinicalCase;
  mode: SimMode;
  level: Coach;
  acceptance: Acceptance;
  expected: Acceptance["district"];
  wrong: boolean;
  fertile: boolean;
  metals: ReturnType<typeof caseMetals>;
  onChange: (patch: Partial<Acceptance>) => void;
}) {
  const examDone = Boolean(
    acceptance.modality && acceptance.district && acceptance.risMatch && acceptance.sideChecked && acceptance.consentObtained && acceptance.pregnancyStatus,
  );
  const shieldDone = acceptance.protection !== null;
  const prepDone = acceptance.instruction !== null && !metalStillOn(acceptance, clinical);
  const doneOf: Record<DockTab, boolean> = { exam: examDone, shield: shieldDone, prep: prepDone };
  const titleOf: Record<DockTab, string> = {
    exam: "Metodica e distretto",
    shield: "Protezioni anti-RX",
    prep: "Istruzioni pre-posizionamento",
  };
  const [shield, setShield] = useState<Acceptance["protection"]>(acceptance.protection);
  const tabs: [DockTab, string][] = [
    ["exam", "Metodica"],
    ["shield", "Protezioni"],
    ["prep", "Istruzioni"],
  ];
  const choose = (next: DockTab) => onTab(tab === next ? null : next);
  const dot = (done: boolean) => (done ? (mode === "exam" ? "bg-[#8aa39a]" : "bg-[#1d5c4b]") : "bg-[#d7dedb]");
  return (
    <div className="pointer-events-none flex w-[min(440px,calc(100%-1.5rem))] flex-col items-start">
      {tab ? (
        <div className={`pointer-events-auto mb-2 max-h-[240px] w-full overflow-y-auto p-3 rx-scroll ${FLOAT_PANEL}`}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-[13px] font-semibold">{titleOf[tab]}</p>
            <button
              type="button"
              onClick={() => onTab(null)}
              className="flex h-8 items-center gap-1 rounded-full px-2 text-[12px] font-medium text-slate-500 hover:bg-[#f2f4f3]"
            >
              <X size={14} />
              Riduci
            </button>
          </div>
          {tab === "exam" ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {MODALITIES.map(([id, label]) => (
                  <Pick key={id} on={acceptance.modality === id} onClick={() => onChange({ modality: id })}>
                    {label}
                  </Pick>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DISTRICTS.map(([id, label]) => (
                  <Pick key={id} on={acceptance.district === id} onClick={() => onChange({ district: id })}>
                    {label}
                  </Pick>
                ))}
              </div>
              {wrong && level === "base" ? (
                <p className="text-[12px] leading-snug text-[#7a4a0c]">La richiesta indica RX {expected === "TORACE" ? "del torace" : `di ${clinical.bodyPart}`}.</p>
              ) : null}
              <div className="flex flex-wrap gap-1.5">
                <Pick on={acceptance.risMatch === "confirmed"} onClick={() => onChange({ risMatch: "confirmed" })}>
                  Quesito coerente
                </Pick>
                <Pick on={acceptance.risMatch === "mismatch"} onClick={() => onChange({ risMatch: "mismatch" })}>
                  Non coerente
                </Pick>
                <Pick on={acceptance.sideChecked === "bilaterale"} onClick={() => onChange({ sideChecked: "bilaterale" })}>
                  Bilaterale
                </Pick>
                <Pick on={acceptance.sideChecked === "dx"} onClick={() => onChange({ sideChecked: "dx" })}>
                  Destra
                </Pick>
                <Pick on={acceptance.sideChecked === "sx"} onClick={() => onChange({ sideChecked: "sx" })}>
                  Sinistra
                </Pick>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Pick on={acceptance.consentObtained} onClick={() => onChange({ consentObtained: true })}>
                  Consenso acquisito
                </Pick>
                {fertile ? (
                  (
                    [
                      ["excluded", "Gravidanza esclusa"],
                      ["possible", "Gravidanza possibile"],
                      ["unknown", "Non valutabile"],
                    ] as const
                  ).map(([id, label]) => (
                    <Pick key={id} on={acceptance.pregnancyStatus === id} onClick={() => onChange({ pregnancyStatus: id, pregnancy: true })}>
                      {label}
                    </Pick>
                  ))
                ) : (
                  <Pick on={acceptance.pregnancyStatus === "na"} onClick={() => onChange({ pregnancyStatus: "na", pregnancy: true })}>
                    Screening non applicabile
                  </Pick>
                )}
              </div>
            </div>
          ) : null}
          {tab === "shield" ? (
            <div className="space-y-2">
              <Pick on={shield === "collimation"} onClick={() => setShield("collimation")}>
                Nessuna schermatura di routine: collimazione e tecnica
              </Pick>
              <Pick on={shield === "contact"} onClick={() => setShield("contact")}>
                Schermatura a contatto nel fascio
              </Pick>
              <Pick on={shield === "apron"} onClick={() => setShield("apron")}>
                Camice piombato sul distretto extra-campo
              </Pick>
              <button
                type="button"
                disabled={!shield}
                onClick={() => shield && onChange({ protection: shield })}
                className={primaryBtn}
              >
                {acceptance.protection ? "Applicata al paziente" : "Consegna / Applica al paziente"}
              </button>
              {level === "base" && acceptance.protection === "contact" ? (
                <p className="text-[12px] text-slate-500">La schermatura dentro il fascio non è la pratica di routine.</p>
              ) : null}
            </div>
          ) : null}
          {tab === "prep" ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {metals.map((metal) => {
                  const gone = removedMetalIds(acceptance).has(metal.id);
                  return (
                    <Pick
                      key={metal.id}
                      on={gone}
                      onClick={() =>
                        gone
                          ? onChange(withMetalRestored(acceptance, metal.id))
                          : onChange({
                              ...withMetalRemoved(acceptance, metal.id),
                              inspectedZones: acceptance.inspectedZones.includes(metal.zone)
                                ? acceptance.inspectedZones
                                : [...acceptance.inspectedZones, metal.zone],
                            })
                      }
                    >
                      {gone ? `${metal.label} rimosso` : `Togli ${metal.label}`}
                    </Pick>
                  );
                })}
              </div>
              <Pick on={acceptance.instruction === "posture"} onClick={() => onChange({ instruction: "posture" })}>
                {clinical.requiresBreathHold === false
                  ? "Spiega la posizione e di non muovere l'arto"
                  : clinical.breathTarget === "ESP"
                    ? "Spiega posizione e apnea espiratoria"
                    : "Spiega postura, spalle e apnea"}
              </Pick>
              <Pick on={acceptance.instruction === "none"} onClick={() => onChange({ instruction: "none" })}>
                Nessuna istruzione
              </Pick>
              {mode === "guided" && level !== "advanced" ? <p className="text-[12px] text-slate-500">I metalli del distretto spariscono dalla scena quando li fai togliere.</p> : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="pointer-events-auto inline-flex items-center gap-0.5 rounded-full bg-white/92 p-1 shadow-[0_4px_18px_rgba(20,26,24,0.1)] backdrop-blur">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            onClick={() => choose(id)}
            className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium ${tab === id ? "bg-[#141a18] text-white" : "text-[#3b4743]"}`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${tab === id && !doneOf[id] ? "bg-white/70" : dot(doneOf[id])}`} />
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

type ChatBox = { x: number; y: number; w: number; h: number };

function chatSize(stage: HTMLElement) {
  return {
    w: Math.min(340, Math.max(240, stage.clientWidth - 16)),
    h: Math.min(440, Math.max(180, stage.clientHeight - 56)),
  };
}

function clampChat(stage: HTMLElement, box: ChatBox): ChatBox {
  const minX = 8;
  const minY = 48;
  const maxX = Math.max(minX, stage.clientWidth - box.w - minX);
  const maxY = Math.max(minY, stage.clientHeight - box.h - minX);
  return {
    ...box,
    x: Math.min(maxX, Math.max(minX, box.x)),
    y: Math.min(maxY, Math.max(minY, box.y)),
  };
}

function PatientChat({
  open,
  stageRef,
  level,
  fertile,
  clinical,
  mode,
  acceptance,
  onChange,
  onClose,
  onCoach,
  onSpeaking,
  onPatientReply,
}: {
  open: boolean;
  stageRef: RefObject<HTMLDivElement | null>;
  level: Coach;
  fertile: boolean;
  clinical: ClinicalCase;
  mode: SimMode;
  acceptance: Acceptance;
  onChange: (patch: Partial<Acceptance>) => void;
  onClose: () => void;
  onCoach: (level: Coach) => void;
  onSpeaking: (speaking: boolean) => void;
  onPatientReply: () => void;
}) {
  const [messages, setMessages] = useState<PatientTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [recording, setRecording] = useState(false);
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
  const stopMic = useRef<(() => void) | null>(null);
  const voice = dictationSupported();
  const [box, setBox] = useState<ChatBox | null>(null);
  const [grabbing, setGrabbing] = useState(false);
  const drag = useRef<{ px: number; py: number; x: number; y: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) return;
    const stage = stageRef.current;
    if (!stage) return;
    const size = chatSize(stage);
    setBox((current) =>
      clampChat(stage, current ? { ...current, ...size } : { x: stage.clientWidth - size.w - 12, y: 52, ...size }),
    );
  }, [open, stageRef]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const fit = () => {
      const size = chatSize(stage);
      setBox((current) => (current ? clampChat(stage, { ...current, ...size }) : current));
    };
    const observer = new ResizeObserver(fit);
    observer.observe(stage);
    const onFullscreen = () => {
      fit();
      requestAnimationFrame(fit);
    };
    document.addEventListener("fullscreenchange", onFullscreen);
    window.addEventListener("resize", fit);
    return () => {
      observer.disconnect();
      document.removeEventListener("fullscreenchange", onFullscreen);
      window.removeEventListener("resize", fit);
    };
  }, [stageRef]);

  useEffect(() => {
    const node = threadRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [messages, pending, open]);

  useEffect(() => () => stopMic.current?.(), []);

  const send = async (raw?: string) => {
    const userMessage = (raw ?? draft).trim();
    if (!userMessage || pending) return;
    const history = historyRef.current;
    const nextHistory: PatientTurn[] = [...history, { role: "user", text: userMessage }];
    historyRef.current = nextHistory;
    setMessages(nextHistory);
    setDraft("");
    setPending(true);
    onSpeaking(true);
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
      if (!response.ok || typeof data.reply !== "string" || !data.detectedMilestones) throw new Error(data.error || "chat");
      const spoken: PatientTurn[] = [...nextHistory, { role: "patient", text: data.reply }];
      historyRef.current = spoken;
      setMessages(spoken);
      onPatientReply();
      setMilestones(data.detectedMilestones);
      milestonesRef.current = data.detectedMilestones;
      const foundDocuments = mentionsPriorStudies(userMessage) || mentionsPriorStudies(data.reply);
      if (foundDocuments) setDocuments(true);
      const feedback = data.communicationFeedback;
      if (mode === "guided" && level === "base" && feedback?.briefNote) setNote(feedback.briefNote);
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
      onPatientReply();
    } finally {
      setPending(false);
      onSpeaking(false);
    }
  };

  const toggleMic = () => {
    if (!voice || pending) return;
    if (recording) {
      stopMic.current?.();
      stopMic.current = null;
      setRecording(false);
      return;
    }
    setRecording(true);
    stopMic.current = startItalianDictation({
      onPartial: setDraft,
      onFinal: (text) => {
        setDraft(text);
        void send(text);
      },
      onEnd: () => {
        stopMic.current = null;
        setRecording(false);
      },
    });
  };

  const topics = [
    ["identity", acceptance.identity, "Identità"],
    ["docs", documents, "Documenti"],
    ["preg", acceptance.pregnancy, fertile ? "Gravidanza" : "Controindicazioni"],
    ["move", acceptance.tolerance, "Collaborazione"],
    ["metal", milestones.metalAsked || !metalStillOn(acceptance, clinical), "Metalli"],
    ["prep", acceptance.instruction === "posture", "Preparazione"],
  ] as const;

  return (
    <aside
      role="dialog"
      aria-label="Chat paziente"
      aria-hidden={!open}
      className={`absolute z-30 flex flex-col overflow-hidden ${FLOAT_PANEL} ${open && box ? "" : "hidden"}`}
      style={box ? { left: box.x, top: box.y, width: box.w, height: box.h } : undefined}
    >
      <div
        className={`flex items-center justify-between gap-2 border-b border-[#eef1ef] px-3 py-2 select-none ${grabbing ? "cursor-grabbing" : "cursor-grab"}`}
        onPointerDown={(event) => {
          if ((event.target as HTMLElement).closest("button") || !box) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { px: event.clientX, py: event.clientY, x: box.x, y: box.y };
          setGrabbing(true);
        }}
        onPointerMove={(event) => {
          const stage = stageRef.current;
          if (!drag.current || !stage) return;
          const origin = drag.current;
          setBox((current) =>
            current
              ? clampChat(stage, {
                  ...current,
                  x: origin.x + event.clientX - origin.px,
                  y: origin.y + event.clientY - origin.py,
                })
              : current,
          );
        }}
        onPointerUp={() => {
          drag.current = null;
          setGrabbing(false);
        }}
      >
        <p className="text-[13px] font-semibold">Chat paziente</p>
        <div className="flex items-center gap-1">
          {mode === "guided" ? (
            <div className="flex rounded-full bg-[#f2f4f3] p-0.5 text-[11px]">
              {(
                [
                  ["base", "Base"],
                  ["intermediate", "Intermedio"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={level === id}
                  onClick={() => onCoach(id)}
                  className={`h-6 rounded-full px-2 ${level === id ? "bg-white font-medium text-[#1d5c4b]" : "text-slate-500"}`}
                >
                  {label}
                </button>
              ))}
            </div>
          ) : (
            <span className="text-[11px] text-slate-400">Esame</span>
          )}
          <button type="button" aria-label="Chiudi chat" onClick={onClose} className="grid h-8 w-8 place-items-center rounded-full hover:bg-[#f2f4f3]">
            <X size={15} />
          </button>
        </div>
      </div>
      {level === "base" ? (
        <div className="flex flex-wrap gap-1 border-b border-[#eef1ef] px-3 py-2">
          {topics.map(([id, on, label]) => (
            <span key={id} className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${on ? "bg-[#e6f1ec] text-[#1d5c4b]" : "bg-[#f2f4f3] text-slate-400"}`}>
              {label}
            </span>
          ))}
        </div>
      ) : null}
      {level === "intermediate" ? (
        <p className="border-b border-[#eef1ef] px-3 py-2 text-[11px] leading-snug text-slate-500">Identità · quesito · {fertile ? "gravidanza · " : ""}metalli · preparazione</p>
      ) : null}
      <div ref={threadRef} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-3 rx-scroll" aria-live="polite">
        {messages.length === 0 ? (
          <p className="m-auto text-center text-[12px] leading-relaxed text-slate-500">
            {level === "advanced" ? "Dialogo libero, come in accettazione." : "Una domanda alla volta, a voce o per iscritto."}
          </p>
        ) : (
          messages.map((turn, index) => (
            <p
              key={`${turn.role}-${index}`}
              className={`max-w-[90%] rounded-2xl px-3 py-2 text-[13px] leading-snug ${
                turn.role === "user" ? "ml-auto bg-[#1d5c4b] text-white" : "mr-auto bg-[#f5f7f6] text-[#1f3b33]"
              }`}
            >
              {turn.text}
            </p>
          ))
        )}
      </div>
      {level === "base" ? (
        <div className="flex gap-1 overflow-x-auto px-3 pb-1">
          {PROMPTS.filter((prompt) => !prompt.fertile || fertile).map((prompt) => (
            <button
              key={prompt.id}
              type="button"
              onClick={() => void send(prompt.text)}
              className="h-7 shrink-0 rounded-full bg-[#f2f4f3] px-2.5 text-[11px] text-[#1d5c4b]"
            >
              {prompt.label}
            </button>
          ))}
        </div>
      ) : null}
      <form
        className="flex items-center gap-1.5 p-2"
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
      >
        <button
          type="button"
          aria-label={voice ? (recording ? "Interrompi dettatura" : "Detta in italiano") : "Dettatura non disponibile in questo browser"}
          title={voice ? "Parla in italiano" : "Questo browser non espone la dettatura. Il messaggio si invia comunque da tastiera."}
          disabled={!voice || pending}
          onClick={toggleMic}
          className={`grid h-10 w-10 shrink-0 place-items-center rounded-full ${recording ? "animate-pulse bg-[#9b3a2f] text-white" : "bg-[#f2f4f3] text-[#1d5c4b] disabled:text-slate-300"}`}
        >
          <Mic size={16} />
        </button>
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder={recording ? "Ti ascolto…" : "Scrivi al paziente"}
          maxLength={600}
          className="h-10 min-w-0 flex-1 rounded-full border border-[#e3e8e5] px-3 text-[13px] outline-none focus:border-[#1d5c4b]"
        />
        <button type="submit" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#1d5c4b] text-white disabled:opacity-40" disabled={pending || draft.trim().length === 0} aria-label="Invia">
          <Send size={15} />
        </button>
      </form>
      {level === "base" && note ? <p className="px-3 pb-2 text-[11px] leading-snug text-slate-500">{note}</p> : null}
    </aside>
  );
}

function ViewPreset({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={children}
      title={children}
      className={`flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12px] font-medium transition-colors sm:px-3 ${
        active ? "bg-[#141a18] text-white" : "text-[#3d4743] hover:bg-[#eef2f0]"
      }`}
    >
      {icon}
      {children}
    </button>
  );
}
