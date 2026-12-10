"use client";

import { ArrowLeft, ArrowRight, Zap } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ViewerPanel, type ViewerTool } from "@/components/console/ViewerPanel";
import dynamic from "next/dynamic";
import { warmupDrr } from "@/lib/drrEngine";
import { ActionBar, Segmented } from "@/components/sim/stations/controls";
import { Teach, consoleLesson } from "@/components/sim/stations/lesson";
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

const Room3DViewport = dynamic(() => import("@/components/sim/Room3DViewport").then((mod) => mod.Room3DViewport), {
  ssr: false,
});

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
    const id = window.setTimeout(() => warmupDrr(), 80);
    return () => window.clearTimeout(id);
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
  const breathHeld = (breathKind === "inspire" || breathKind === "still") && remaining > 0;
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
      {mode === "guided" ? <Teach {...consoleLesson(technique, doorClosed, breathHeld, shots.length)} /> : null}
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

        <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto rx-scroll">
          <section className="rounded-[24px] border border-[#e9edeb] bg-white px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[14px] font-medium">
                {doorClosed ? "Porta chiusa" : "Porta aperta"}
              </p>
              <span className={`h-2 w-2 rounded-full ${doorClosed ? "bg-[#1d5c4b]" : "bg-[#e8a33d]"}`} />
            </div>
            <p className="mt-1 text-[13px] text-slate-500">
              {doorClosed ? "Puoi esporre da questa consolle." : "Chiudi la porta prima di esporre."}
            </p>
            {doorClosed ? null : (
              <button type="button" onClick={() => onDoor(true)} className={`${primaryBtn} mt-3 w-full`}>
                Chiudi la porta
              </button>
            )}
            <button type="button" onClick={() => setCamera((value) => !value)} className="mt-3 text-[13px] text-slate-500 underline decoration-slate-300 underline-offset-2">
              {camera ? "Nascondi la sala" : "Vedi la sala"}
            </button>
            {camera ? (
              <div className="mt-3 h-28 overflow-hidden rounded-2xl">
                <Room3DViewport technique={technique} roomMode={mode === "guided" ? "training" : "exam"} variant="feed" />
              </div>
            ) : null}
          </section>

          <section className="rounded-[24px] border border-[#e9edeb] bg-white p-4">
            <p className="text-[13px] text-slate-500">Generatore</p>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <Dial label="kVp" value={formatNum(technique.kvp, 0)} onDec={() => onTechnique({ kvp: Math.max(50, technique.kvp - 1) })} onInc={() => onTechnique({ kvp: Math.min(140, technique.kvp + 1) })} />
              <Dial label="mAs" value={formatNum(technique.mas, 1)} onDec={() => onTechnique({ mas: Math.max(0.5, Math.round((technique.mas - 0.5) * 10) / 10) })} onInc={() => onTechnique({ mas: Math.min(40, Math.round((technique.mas + 0.5) * 10) / 10) })} />
            </div>
            <p className="mt-3 text-[13px] text-slate-500">
              {formatNum(analysis.dosimetry.exposureTimeMs, 0)} ms · anodo {heat}%
            </p>
            <div className="mt-4 space-y-3">
              <Labeled label="Esposizione">
                <Segmented
                  label="Modalità"
                  value={technique.exposureMode}
                  options={[
                    ["manual", "Manuale"],
                    ["aec", "AEC"],
                  ]}
                  onChange={(exposureMode) => onTechnique({ exposureMode })}
                />
              </Labeled>
              <Labeled label="Fuoco">
                <Segmented
                  label="Fuoco"
                  value={technique.focal}
                  options={[
                    ["FINE", "Fine"],
                    ["GROSSA", "Grosso"],
                  ] as [FocalSpot, string][]}
                  onChange={(focal) => onTechnique({ focal })}
                />
              </Labeled>
              <Labeled label="Griglia">
                <Segmented
                  label="Griglia"
                  value={technique.gridMode === "none" ? "none" : "in"}
                  options={[
                    ["in", "Inserita"],
                    ["none", "Fuori"],
                  ]}
                  onChange={(modeId) =>
                    onTechnique(modeId === "none" ? { gridMode: "none", grid: false } : { gridMode: "focused_100", grid: true })
                  }
                />
              </Labeled>
              <Labeled label="Camere">
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      ["left", "Sinistra"],
                      ["center", "Centro"],
                      ["right", "Destra"],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={technique.aecChambers[key]}
                      onClick={() => toggleChamber(key)}
                      className={`h-9 rounded-full text-[13px] ${
                        technique.aecChambers[key] ? "bg-[#e6f1ec] font-medium text-[#1d5c4b]" : "bg-[#f2f4f3] text-slate-600"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </Labeled>
              {aec ? (
                <Labeled label="Densità">
                  <Segmented
                    label="Densità AEC"
                    value={technique.aecDensityStep}
                    options={DENSITY.map((step) => [step, step > 0 ? `+${step}` : `${step}`] as [AecDensityStep, string])}
                    onChange={(aecDensityStep) => onTechnique({ aecDensityStep })}
                  />
                </Labeled>
              ) : null}
            </div>
          </section>

          <section className="rounded-[24px] border border-[#e9edeb] bg-white p-4">
            <p className="text-[13px] text-slate-500">Dici al paziente</p>
            <div className="mt-3 grid gap-2">
              <VoiceButton on={breathHeld && breathKind === "inspire"} label="Inspira e trattieni" onClick={() => command("inspire")} />
              <VoiceButton on={breathHeld && breathKind === "still"} label="Resta immobile" onClick={() => command("still")} />
              <VoiceButton on={breathKind === "free"} label="Respira normalmente" onClick={() => command("free")} />
            </div>
            <div className="mt-3 h-1 overflow-hidden rounded-full bg-[#e9edeb]">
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
            Valuta la lastra
            <ArrowRight size={16} />
          </button>
        </div>
      </ActionBar>
    </div>
  );
}

function Dial({ label, value, onDec, onInc }: { label: string; value: string; onDec: () => void; onInc: () => void }) {
  return (
    <div className="rounded-2xl bg-[#f6f8f7] px-3 py-3">
      <p className="text-[12px] text-slate-500">{label}</p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <button type="button" aria-label={`Diminuisci ${label}`} onClick={onDec} className="grid h-9 w-9 place-items-center rounded-full bg-white text-[18px] text-[#141a18] shadow-[0_0_0_1px_#e6eae8]">
          −
        </button>
        <span className="font-display text-[28px] leading-none font-semibold tabular-nums">{value}</span>
        <button type="button" aria-label={`Aumenta ${label}`} onClick={onInc} className="grid h-9 w-9 place-items-center rounded-full bg-white text-[18px] text-[#141a18] shadow-[0_0_0_1px_#e6eae8]">
          +
        </button>
      </div>
    </div>
  );
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-[12px] text-slate-500">{label}</p>
      {children}
    </div>
  );
}

function VoiceButton({ label, on, onClick }: { label: string; on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`h-11 rounded-full px-4 text-left text-[14px] ${on ? "bg-[#e6f1ec] font-medium text-[#1d5c4b]" : "bg-[#f6f8f7] text-[#141a18] hover:bg-[#eef2f0]"}`}
    >
      {label}
    </button>
  );
}
