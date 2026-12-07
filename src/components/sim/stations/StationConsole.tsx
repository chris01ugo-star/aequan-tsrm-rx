"use client";

import { ArrowLeft, ArrowRight, DoorClosed, DoorOpen, Video, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ViewerPanel, type ViewerTool } from "@/components/console/ViewerPanel";
import { Room3DViewport } from "@/components/sim/Room3DViewport";
import { ActionBar, Guide, Segmented } from "@/components/sim/stations/controls";
import { exposeBtn, primaryBtn, secondaryBtn } from "@/components/ui/buttons";
import { formatNum } from "@/lib/number";
import { playExposureCue, playVoiceCue } from "@/lib/rxAudio";
import { aecBlocksExposure } from "@/lib/rxPhysics";
import type {
  AecDensityStep,
  Analysis,
  ClinicalCase,
  ExposureShot,
  FocalSpot,
  GrayWindow,
  SimMode,
  Technique,
} from "@/types/rx";

const DENSITY: AecDensityStep[] = [-2, -1, 0, 1, 2];

export function StationConsole({
  mode,
  clinical,
  technique,
  analysis,
  shots,
  selectedIndex,
  acquiring,
  doorClosed,
  cumulativeDap,
  gray,
  zoom,
  panX,
  panY,
  overlay,
  tool,
  onTechnique,
  onSelectShot,
  onGray,
  onView,
  onResetView,
  onDoor,
  onBack,
  onExpose,
  onNext,
}: {
  mode: SimMode;
  clinical: ClinicalCase;
  technique: Technique;
  analysis: Analysis;
  shots: ExposureShot[];
  selectedIndex: number;
  acquiring: boolean;
  doorClosed: boolean;
  cumulativeDap: number;
  gray: GrayWindow;
  zoom: number;
  panX: number;
  panY: number;
  overlay: boolean;
  tool: ViewerTool;
  onTechnique: (patch: Partial<Technique>) => void;
  onSelectShot: (index: number) => void;
  onGray: (patch: Partial<GrayWindow>) => void;
  onView: (patch: { zoom?: number; panX?: number; panY?: number; overlay?: boolean; tool?: ViewerTool }) => void;
  onResetView: () => void;
  onDoor: (closed: boolean) => void;
  onBack: () => void;
  onExpose: (detail?: { breathHeld?: boolean }) => void;
  onNext: () => void;
}) {
  const [camera, setCamera] = useState(false);
  const [phase, setPhase] = useState<"idle" | "prep" | "beam">("idle");
  const [breathKind, setBreathKind] = useState<"inspire" | "still" | "free" | null>(null);
  const [breathUntil, setBreathUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const timers = useRef<number[]>([]);
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((id) => window.clearTimeout(id));
  }, []);
  useEffect(() => {
    if (!breathKind || breathUntil <= Date.now()) return;
    const id = window.setInterval(() => setNow(Date.now()), 200);
    return () => window.clearInterval(id);
  }, [breathKind, breathUntil]);
  const shot = shots[selectedIndex] ?? null;
  const aec = technique.exposureMode === "aec";
  const atLimit = shots.length >= 3;
  const blocked = !doorClosed || aecBlocksExposure(technique) || atLimit || acquiring || phase !== "idle";
  const reason = !doorClosed
    ? "Chiudi la porta per erogare"
    : aecBlocksExposure(technique)
      ? "Seleziona almeno una camera AEC"
      : atLimit
        ? "Limite di tre scatti raggiunto"
        : phase === "prep"
          ? "Preparazione anodo…"
          : phase === "beam" || acquiring
            ? "Raggi X in corso"
            : shots.length > 0
          ? "Ripeti acquisizione"
          : "Eroga RX";
  const remaining = Math.max(0, breathUntil - now);
  const holdBreath = clinical.requiresBreathHold !== false;
  const breathHeld = holdBreath
    ? (breathKind === "inspire" || breathKind === "still") && remaining > 0
    : breathKind === "still" && remaining > 0;
  const heat = Math.min(99, Math.round(shots.reduce((sum, item) => sum + item.technique.kvp * item.technique.mas, 0) / 80));
  const dose = shot?.dosimetry ?? null;
  const toggleChamber = (key: "left" | "center" | "right") =>
    onTechnique({ aecChambers: { ...technique.aecChambers, [key]: !technique.aecChambers[key] } });
  const command = (kind: "inspire" | "still" | "free") => {
    playVoiceCue();
    setBreathKind(kind);
    setBreathUntil(Date.now() + 8000);
    setNow(Date.now());
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {mode === "guided" ? (
        <Guide text="Regola del 15%: +15% di kVp permette di dimezzare circa i mAs. Ogni 5 cm di spessore in più chiedono un aggiustamento dell’esposizione." />
      ) : null}
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {phase !== "idle" ? (
            <div
              className={`pointer-events-none absolute top-16 left-1/2 z-30 -translate-x-1/2 rounded-full px-4 py-1.5 text-[13px] font-semibold shadow-lg ${
                phase === "beam" ? "bg-[#e8a33d] text-[#141a18]" : "bg-white text-[#141a18]"
              }`}
            >
              {phase === "prep" ? "Prep / Rotore" : "Emissione RX"}
            </div>
          ) : null}
          <ViewerPanel
            clinical={clinical}
            technique={technique}
            analysis={analysis}
            shot={shot}
            dirty={false}
            acquiring={acquiring}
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

        <aside className="flex min-h-0 flex-col gap-2">
          <section className={`rounded-[20px] px-3 py-2 ${doorClosed ? "bg-[#1d5c4b] text-white" : "bg-[#fdf3e3] text-[#7a4a0c]"}`}>
            <div className="flex items-center gap-2">
              <span className={`grid h-8 w-8 place-items-center rounded-full ${doorClosed ? "bg-white/15" : "bg-white"}`}>
                {doorClosed ? <DoorClosed size={16} /> : <DoorOpen size={16} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-semibold leading-none">{doorClosed ? "Interlock porta chiuso" : "Interlock porta aperto"}</p>
                <p className={`mt-1 text-[11px] leading-none ${doorClosed ? "text-white/75" : ""}`}>
                  {doorClosed ? "Erogazione abilitata" : "Erogazione bloccata"}
                </p>
              </div>
              {doorClosed ? null : (
                <button type="button" onClick={onBack} className="h-8 rounded-full bg-[#141a18] px-3 text-[12px] font-medium text-white">
                  Chiudi in sala
                </button>
              )}
              {doorClosed ? null : (
                <button type="button" onClick={() => onDoor(true)} className="h-8 rounded-full bg-white px-3 text-[12px] font-medium text-[#141a18]">
                  Chiudi porta
                </button>
              )}
              <button
                type="button"
                aria-pressed={camera}
                title={camera ? "Nascondi telecamera" : "Telecamera sala"}
                onClick={() => setCamera((value) => !value)}
                className={`grid h-8 w-8 place-items-center rounded-full ${
                  doorClosed ? "bg-white/15 text-white hover:bg-white/25" : "bg-white text-[#141a18]"
                }`}
              >
                <Video size={14} />
              </button>
            </div>
            {camera ? (
              <div className="mt-2 h-28 overflow-hidden rounded-xl">
                <Room3DViewport technique={technique} roomMode={mode === "guided" ? "training" : "exam"} variant="feed" />
              </div>
            ) : null}
          </section>

          <section className="rounded-[20px] bg-[#101614] p-3 text-white">
            <p className="text-[11px] tracking-wide text-white/55">Generatore DR</p>
            <div className="mt-2 grid grid-cols-4 gap-1.5">
              <Readout label="kVp" value={formatNum(technique.kvp, 0)} />
              <Readout label="mAs" value={formatNum(technique.mas, 1)} />
              <Readout label="ms" value={formatNum(analysis.dosimetry.exposureTimeMs, 0)} />
              <Readout label="Anodo" value={`${heat}%`} />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <Stepper label="kVp" value={technique.kvp} digits={0} step={1} min={45} max={140} onChange={(kvp) => onTechnique({ kvp })} />
              <Stepper
                label="mAs"
                value={technique.mas}
                digits={1}
                step={technique.mas <= 10 ? 0.5 : 1}
                min={1}
                max={40}
                onChange={(mas) => onTechnique({ mas })}
              />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <Segmented
                label="Modalità"
                value={technique.exposureMode}
                options={[
                  ["manual", "Manuale"],
                  ["aec", "AEC"],
                ]}
                onChange={(exposureMode) => onTechnique({ exposureMode })}
              />
              <Segmented
                label="Fuoco"
                value={technique.focal}
                options={[
                  ["FINE", "Fine"],
                  ["GROSSA", "Grosso"],
                ] as [FocalSpot, string][]}
                onChange={(focal) => onTechnique({ focal })}
              />
            </div>
            <div className="mt-2">
              <Segmented
                label="Griglia"
                value={technique.gridMode}
                options={[
                  ["none", "Assente"],
                  ["focused_100", "Foc. 100 cm"],
                  ["focused_180", "Foc. 180 cm"],
                ]}
                onChange={(gridMode) => onTechnique({ gridMode, grid: gridMode !== "none" })}
              />
            </div>
            <div className="mt-2" aria-label="Camere AEC">
              <div className="relative mx-auto h-11 w-24 rounded-md border border-white/25">
                {(
                  [
                    ["left", "S", "left-1"],
                    ["center", "C", "left-1/2 -translate-x-1/2"],
                    ["right", "D", "right-1"],
                  ] as const
                ).map(([key, label, place]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={technique.aecChambers[key]}
                    onClick={() => toggleChamber(key)}
                    className={`absolute top-1/2 h-8 w-5 -translate-y-1/2 rounded-sm text-[10px] font-medium ${place} ${
                      technique.aecChambers[key] ? "bg-[#e8a33d] text-[#141a18]" : "bg-white/10 text-white/70"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {aec ? (
              <div className="mt-2">
                <Segmented
                  label="Densità AEC"
                  value={technique.aecDensityStep}
                  options={DENSITY.map((step) => [step, step > 0 ? `+${step}` : `${step}`] as [AecDensityStep, string])}
                  onChange={(aecDensityStep) => onTechnique({ aecDensityStep })}
                />
              </div>
            ) : null}
          </section>

          <section className="rounded-[20px] border border-[#e9edeb] bg-white px-3 py-2">
            <p className="text-[12px] font-medium text-[#141a18]">Interfono Sala RX</p>
            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              <VoiceButton
                label={clinical.breathTarget === "ESP" ? "Espiri e trattenga" : "Inspiri e trattenga"}
                emphasize={holdBreath}
                onClick={() => command("inspire")}
              />
              <VoiceButton
                label={holdBreath ? "Rimanga immobile" : "Non muova l'arto"}
                emphasize={!holdBreath}
                onClick={() => command("still")}
              />
              <VoiceButton label={holdBreath ? "Respiri normalmente" : "Può rilassare l'arto"} onClick={() => command("free")} />
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-slate-600">
              {breathHeld
                ? breathKind === "still"
                  ? holdBreath
                    ? "Immobilità attiva — finestra ottimale 8s"
                    : "Immobilità dell'arto attiva — il motion blur si azzera"
                  : clinical.breathTarget === "ESP"
                    ? "Apnea espiratoria attiva — finestra ottimale 8s"
                    : "Apnea inspiratoria attiva — finestra ottimale 8s"
                : breathKind === "free"
                  ? holdBreath
                    ? "Respiro libero: lo scatto resta senza apnea"
                    : "L'arto non è stato fermato: lo scatto resta mosso"
                  : holdBreath
                    ? "Nessun comando vocale prima dello scatto"
                    : "Per l'estremità il comando valido è: rimanga immobile, non muova l'arto"}
            </p>
            <div className="mt-1 h-1 overflow-hidden rounded-full bg-[#e9edeb]">
              <div className="h-full bg-[#1d5c4b]" style={{ width: breathHeld ? `${(remaining / 8000) * 100}%` : "0%" }} />
            </div>
          </section>

        </aside>
      </div>

      <ActionBar>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <button type="button" onClick={onBack} className={secondaryBtn}>
            <ArrowLeft size={16} />
            Torna in sala
          </button>
          <span className="text-[13px] text-slate-500">
            Scatti <strong className="font-display text-[16px] text-[#141a18] tabular-nums">{shots.length}/3</strong>
          </span>
          <span className="text-[13px] text-slate-500">
            Dose cumulativa{" "}
            <strong className="font-display text-[16px] text-[#141a18] tabular-nums">{formatNum(cumulativeDap, 2)}</strong> dGy·cm²
          </span>
          {dose && shot ? (
            <span className="flex items-center gap-2 text-[12px] text-slate-600">
              <span>EI {formatNum(dose.ei, 0)}</span>
              <span>EI_T {formatNum(dose.eiTarget, 0)}</span>
              <span>DI {dose.di > 0 ? "+" : ""}{formatNum(dose.di, 1)}</span>
              <span>DAP {formatNum(dose.dapDGyCm2, 2)}</span>
              <span className="relative h-1.5 w-16 overflow-hidden rounded-full bg-[#e9edeb]">
                <span
                  className={`absolute top-0 h-full w-1 ${Math.abs(dose.di) > 3 ? "bg-[#9b3a2f]" : Math.abs(dose.di) > 1 ? "bg-[#c9852a]" : "bg-[#1d5c4b]"}`}
                  style={{ left: `${Math.max(0, Math.min(90, ((dose.di + 3) / 6) * 100))}%` }}
                />
              </span>
              {shot.projectionMismatch ? <span>Proiezione sostituita</span> : null}
            </span>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={blocked}
            onClick={() => {
              const held = breathHeld;
              playExposureCue();
              setPhase("prep");
              timers.current.push(
                window.setTimeout(() => {
                  setPhase("beam");
                  onExpose({ breathHeld: held });
                }, 350),
              );
              timers.current.push(window.setTimeout(() => setPhase("idle"), 700));
            }}
            className={exposeBtn}
          >
            <Zap size={16} />
            {reason}
          </button>
          <button type="button" disabled={shots.length < 1 || phase !== "idle"} onClick={onNext} className={primaryBtn}>
            Accetta e invia a Controllo Qualità
            <ArrowRight size={16} />
          </button>
        </div>
      </ActionBar>
    </div>
  );
}

function Readout({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-black px-1.5 py-1">
      <p className="text-[9px] tracking-wide text-[#9fdfc4]">{label}</p>
      <p className="font-mono text-[16px] leading-none font-semibold text-[#d8ffe8] tabular-nums">{value}</p>
    </div>
  );
}

function VoiceButton({ label, onClick, emphasize = false }: { label: string; onClick: () => void; emphasize?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-8 rounded-xl px-1.5 text-[10px] leading-tight text-[#141a18] hover:bg-[#e6eeea] ${emphasize ? "bg-[#e6f1ec] ring-1 ring-[#1d5c4b]" : "bg-[#f2f4f3]"}`}
    >
      {label}
    </button>
  );
}

function Stepper({
  label,
  value,
  digits,
  step,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  digits: number;
  step: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  const next = (dir: number) => onChange(Math.min(max, Math.max(min, Math.round((value + dir * step) * 10) / 10)));
  const span = Math.max(0.001, max - min);
  const pct = Math.min(1, Math.max(0, (value - min) / span));
  return (
    <div className="flex items-center gap-1 rounded-md bg-white/10 px-1 py-0.5">
      <button type="button" aria-label={`Diminuisci ${label}`} onClick={() => next(-1)} className="h-6 w-6 shrink-0 rounded text-[14px] text-white">
        −
      </button>
      <div className="relative h-6 min-w-0 flex-1">
        <span className="pointer-events-none absolute inset-x-1.5 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/25" />
        <span
          className="pointer-events-none absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-[#9fdfc4]"
          style={{ left: 6, width: `calc((100% - 12px) * ${pct})` }}
        />
        <input
          type="range"
          className="rx-slider"
          min={min}
          max={max}
          step={step}
          value={value}
          aria-label={label}
          aria-valuetext={`${formatNum(value, digits)} ${label}`}
          onChange={(event) => onChange(Math.min(max, Math.max(min, Number(event.target.value))))}
        />
      </div>
      <button type="button" aria-label={`Aumenta ${label}`} onClick={() => next(1)} className="h-6 w-6 shrink-0 rounded text-[14px] text-white">
        +
      </button>
    </div>
  );
}
