"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { ViewerTool } from "@/components/console/ViewerPanel";
import { ParameterImpactLab } from "@/components/atlas/ParameterImpactLab";
import { expectedDistrict, MODE_LABEL, type Acceptance, type QualityReview, type StationId } from "@/components/sim/examSession";
import { QuickGuideDialog } from "@/components/sim/QuickGuideDialog";
import { StationAcceptance } from "@/components/sim/stations/StationAcceptance";
import { StationConsole } from "@/components/sim/stations/StationConsole";
import { StationQuality } from "@/components/sim/stations/StationQuality";
import { StationRoom } from "@/components/sim/stations/StationRoom";
import { AequanLogo } from "@/components/brand/AequanLogo";
import { CircleHelp, LogOut, Pause, Play, Timer, Volume2, VolumeX } from "lucide-react";
import { ghostBtn, primaryBtn } from "@/components/ui/buttons";
import { Stepper } from "@/components/ui/Stepper";
import { publishPatientRig } from "@/lib/room3dPatientGlb";
import { birthDateLabel, getAgeFromDob, patientFullName, patientInitials } from "@/lib/patientIdentity";
import { isRxAudioEnabled, setRxAudioEnabled, subscribeRxAudio } from "@/lib/rxAudio";
import type { Analysis, ClinicalCase, ExposureShot, GrayWindow, RejectReason, SimMode, Technique } from "@/types/rx";

const STEPS = ["Accettazione", "Sala RX", "Sala comandi", "Qualità e PACS"];

/** Compare in esame: descrive la fase, senza indicazioni tecniche o cliniche sul caso. */
const STATION_AIM = [
  "",
  "Verifica della richiesta, dell'identità e delle condizioni di esecuzione dell'esame.",
  "Posizionamento del paziente, geometria del fascio, collimazione e marcatura.",
  "Impostazione dei parametri di esposizione e acquisizione dell'immagine.",
  "Valutazione della qualità dell'immagine, interpretazione tecnica e archiviazione.",
];

export function SimulationScreen({
  clinical,
  mode,
  station,
  technique,
  analysis,
  shots,
  selectedIndex,
  acquiring,
  elapsedSec,
  doorClosed,
  acceptance,
  quality,
  gray,
  zoom,
  panX,
  panY,
  overlay,
  tool,
  cumulativeDap,
  onTechnique,
  onAcceptance,
  onQuality,
  onStation,
  onDoor,
  onSelectShot,
  onGray,
  onView,
  onResetView,
  onReject,
  onExpose,
  onDeliver,
  onPauseChange,
  onExit,
}: {
  clinical: ClinicalCase;
  mode: SimMode;
  station: StationId;
  technique: Technique;
  analysis: Analysis;
  shots: ExposureShot[];
  selectedIndex: number;
  acquiring: boolean;
  elapsedSec: number;
  doorClosed: boolean;
  acceptance: Acceptance;
  quality: QualityReview;
  gray: GrayWindow;
  zoom: number;
  panX: number;
  panY: number;
  overlay: boolean;
  tool: ViewerTool;
  cumulativeDap: number;
  onTechnique: (patch: Partial<Technique>) => void;
  onAcceptance: (patch: Partial<Acceptance>) => void;
  onQuality: (patch: Partial<QualityReview>) => void;
  onStation: (station: StationId) => void;
  onDoor: (closed: boolean) => void;
  onSelectShot: (index: number) => void;
  onGray: (patch: Partial<GrayWindow>) => void;
  onView: (patch: { zoom?: number; panX?: number; panY?: number; overlay?: boolean; tool?: ViewerTool }) => void;
  onResetView: () => void;
  onReject: (index: number, reason: RejectReason) => void;
  onExpose: (detail?: { breathHeld?: boolean }) => void;
  onDeliver: () => void;
  onPauseChange: (paused: boolean) => void;
  onExit: () => void;
}) {
  useLayoutEffect(() => {
    publishPatientRig(clinical);
  }, [clinical]);

  const [guide, setGuide] = useState(false);
  const [atlasOpen, setAtlasOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const onPauseChangeRef = useRef(onPauseChange);
  useEffect(() => {
    onPauseChangeRef.current = onPauseChange;
  }, [onPauseChange]);
  const setPause = (next: boolean) => {
    pausedRef.current = next;
    onPauseChangeRef.current(next);
    if (next && document.fullscreenElement) void document.exitFullscreen();
    setPaused(next);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "p" || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable) return;
      }
      event.preventDefault();
      const next = !pausedRef.current;
      pausedRef.current = next;
      onPauseChangeRef.current(next);
      if (next && document.fullscreenElement) void document.exitFullscreen();
      setPaused(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const audioOn = useSyncExternalStore(subscribeRxAudio, isRxAudioEnabled, () => true);
  const seconds = mode === "exam" ? Math.max(0, 600 - elapsedSec) : elapsedSec;
  const clock = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const view = { gray, zoom, panX, panY, overlay, tool, onGray, onView, onResetView };

  const stationBody =
    "flex min-h-0 flex-1 flex-col lg:overflow-hidden";

  return (
    <div className="relative flex min-h-dvh flex-col gap-4 overflow-x-hidden bg-[#eef1ef] p-3 text-[#141a18] sm:p-5 lg:h-dvh lg:overflow-hidden">
      <header className="flex shrink-0 flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="flex h-5 items-center gap-2 text-[13px] leading-5 text-slate-500">
            <AequanLogo variant="mark" className="h-4 w-auto shrink-0" />
            <span className="min-w-0 truncate">
              {clinical.id} <span className="mx-1 text-slate-300">/</span> {clinical.title}
              <span className="mx-1 text-slate-300">/</span> Stazione {station} di {STEPS.length}
            </span>
          </p>
          <h1 className="mt-1 font-display text-[28px] leading-none font-semibold tracking-[-0.02em] sm:text-[34px]">{STEPS[station - 1]}</h1>
          {mode === "exam" ? <p className="mt-2 max-w-xl text-[14px] leading-snug text-slate-500">{STATION_AIM[station]}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-3 rounded-full bg-white py-1 pr-4 pl-1 shadow-[0_0_0_1px_#e6eae8]">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-[#e6f1ec] text-[12px] font-semibold text-[#1d5c4b]">{patientInitials(clinical)}</span>
            <span className="leading-tight">
              <span className="block text-[13px] font-semibold">{patientFullName(clinical)}</span>
              <span className="block text-[12px] text-slate-500">
                {birthDateLabel(clinical)} · {getAgeFromDob(clinical.birthDate)} anni · {clinical.sex}
              </span>
            </span>
          </span>
          <span
            className={`flex h-11 items-center gap-2 rounded-full px-4 text-[14px] font-semibold tabular-nums shadow-[0_0_0_1px_#e6eae8] ${
              mode === "exam" && seconds < 60 ? "bg-rose-50 text-rose-700" : "bg-white"
            }`}
            title={mode === "exam" ? "Tempo residuo" : "Tempo trascorso"}
          >
            <Timer size={16} strokeWidth={1.8} className="text-slate-400" />
            {mode === "exam" && seconds === 0 ? "Tempo scaduto" : clock}
          </span>
          <div className="flex h-11 items-center rounded-full bg-white px-1 shadow-[0_0_0_1px_#e6eae8]">
            <IconPill label={audioOn ? "Disattiva audio" : "Attiva audio"} pressed={audioOn} onClick={() => setRxAudioEnabled(!audioOn)}>
              {audioOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
            </IconPill>
            {mode === "guided" ? (
              <IconPill label="Guida" onClick={() => setGuide(true)}>
                <CircleHelp size={17} />
              </IconPill>
            ) : null}
            <IconPill label="Pausa" onClick={() => setPause(true)}>
              <Pause size={17} />
            </IconPill>
            <IconPill label="Esci" onClick={onExit}>
              <LogOut size={17} />
            </IconPill>
          </div>
        </div>
      </header>
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <Stepper steps={STEPS} current={station - 1} />
        <span className="text-[13px] text-slate-500">{MODE_LABEL[mode]}</span>
        {mode === "guided" && (station === 2 || station === 3) ? (
          <button type="button" onClick={() => setAtlasOpen(true)} className="text-[13px] font-medium text-[#1d5c4b]">
            Atlante anatomico e parametri
          </button>
        ) : null}
      </div>
      <div className={stationBody}>
      {station === 1 ? (
        <StationAcceptance
          clinical={clinical}
          mode={mode}
          acceptance={acceptance}
          onChange={onAcceptance}
          onNext={() => {
            if (mode === "exam" && (acceptance.modality !== "RX" || acceptance.district !== expectedDistrict(clinical))) {
              onAcceptance({ itemAFailed: true });
            }
            onStation(2);
          }}
        />
      ) : null}
      {station === 2 ? (
        <StationRoom
          mode={mode}
          clinical={clinical}
          technique={technique}
          onTechnique={onTechnique}
          onNext={() => {
            onDoor(true);
            onStation(3);
          }}
        />
      ) : null}
      {station === 3 ? (
        <StationConsole
          mode={mode}
          clinical={clinical}
          technique={technique}
          analysis={analysis}
          shots={shots}
          selectedIndex={selectedIndex}
          acquiring={acquiring}
          doorClosed={doorClosed}
          cumulativeDap={cumulativeDap}
          {...view}
          onTechnique={onTechnique}
          onSelectShot={onSelectShot}
          onDoor={onDoor}
          onBack={() => {
            onDoor(false);
            onStation(2);
          }}
          onExpose={onExpose}
          onNext={() => onStation(4)}
        />
      ) : null}
      {station === 4 ? (
        <StationQuality
          mode={mode}
          clinical={clinical}
          technique={technique}
          analysis={analysis}
          shots={shots}
          selectedIndex={selectedIndex}
          quality={quality}
          {...view}
          onQuality={onQuality}
          onSelectShot={onSelectShot}
          onReject={onReject}
          onBack={() => onStation(3)}
          onDeliver={onDeliver}
        />
      ) : null}
      </div>
      {mode === "guided" && guide ? <QuickGuideDialog onClose={() => setGuide(false)} /> : null}
      {mode === "guided" && (station === 2 || station === 3) && atlasOpen ? (
        <ParameterImpactLab
          clinical={clinical}
          technique={technique}
          shot={shots[selectedIndex] ?? null}
          onClose={() => setAtlasOpen(false)}
        />
      ) : null}
      {paused ? (
        <div
          className={`fixed inset-0 z-[60] flex items-center justify-center p-6 ${
            mode === "exam" ? "bg-[#141a18]/50 backdrop-blur-md" : "bg-[#eef1ef]/80"
          }`}
        >
          <div className="w-full max-w-md rounded-[28px] border border-[#e9edeb] bg-white px-8 py-8 text-center shadow-[0_20px_60px_rgba(20,26,24,0.12)]">
            <p className="text-[13px] text-slate-500">
              Stazione {station} di {STEPS.length} · {STEPS[station - 1]}
            </p>
            <h2 className="mt-2 font-display text-[32px] leading-none font-semibold tracking-[-0.02em]">Simulazione sospesa</h2>
            <p className="mt-5 font-display text-[44px] leading-none font-semibold tabular-nums">{clock}</p>
            <p className="mt-2 text-[13px] text-slate-500">{mode === "exam" ? "Tempo residuo" : "Tempo trascorso"}</p>
            <p className="mt-3 text-[13px] leading-relaxed text-slate-600">Il cronometro è sospeso. Alla ripresa la stazione e le impostazioni correnti restano invariate.</p>
            <button type="button" className={`${primaryBtn} mt-6 w-full`} onClick={() => setPause(false)}>
              <Play size={16} />
              Riprendere la simulazione
            </button>
            <button type="button" className={`${ghostBtn} mt-2`} onClick={onExit}>
              Tornare agli scenari clinici
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function IconPill({ label, pressed, onClick, children }: { label: string; pressed?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
      className="grid h-9 w-9 place-items-center rounded-full text-slate-600 transition hover:bg-[#f2f4f3] hover:text-[#141a18]"
    >
      {children}
    </button>
  );
}
