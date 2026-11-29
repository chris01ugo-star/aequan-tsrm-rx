"use client";

import { ArrowLeft, ArrowRight, DoorClosed, DoorOpen, Video, Zap } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ViewerPanel, type ViewerTool } from "@/components/console/ViewerPanel";
import { Room3DViewport } from "@/components/sim/Room3DViewport";
import { ActionBar, FieldStep, Guide, Metric, Segmented, StationCard } from "@/components/sim/stations/controls";
import { exposeBtn, primaryBtn, secondaryBtn } from "@/components/ui/buttons";
import { formatNum } from "@/lib/number";
import { playExposureCue } from "@/lib/rxAudio";
import { aecBlocksExposure, DRL_CHEST_PA } from "@/lib/rxPhysics";
import type {
  AecDensityStep,
  Analysis,
  ClinicalCase,
  ExposureShot,
  FocalSpot,
  GrayWindow,
  GridMode,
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
  onExpose: () => void;
  onNext: () => void;
}) {
  const [camera, setCamera] = useState(false);
  const [phase, setPhase] = useState<"idle" | "prep" | "beam">("idle");
  const timers = useRef<number[]>([]);
  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((id) => window.clearTimeout(id));
  }, []);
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
            : "Eroga RX";
  const dose = shot?.dosimetry ?? null;
  const drl = shot?.drlDapDGyCm2 ?? DRL_CHEST_PA.dapDGyCm2;
  const dapRatio = dose ? dose.dapDGyCm2 / drl : 0;
  const toggleChamber = (key: "left" | "center" | "right") =>
    onTechnique({ aecChambers: { ...technique.aecChambers, [key]: !technique.aecChambers[key] } });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {mode === "guided" ? (
        <Guide text="Regola del 15%: +15% di kVp permette di dimezzare circa i mAs. Ogni 5 cm di spessore in più chiedono un aggiustamento dell’esposizione." />
      ) : null}
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <section className="relative flex h-[520px] min-h-0 flex-col overflow-hidden lg:h-auto">
          {phase !== "idle" ? (
            <div
              className={`pointer-events-none absolute top-16 left-1/2 z-30 -translate-x-1/2 rounded-full px-4 py-1.5 text-[13px] font-semibold shadow-lg ${
                phase === "beam" ? "bg-[#e8a33d] text-[#141a18]" : "bg-white text-[#141a18]"
              }`}
            >
              {phase === "prep" ? "Preparazione anodo…" : "Raggi X in corso"}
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

        <aside className="flex min-h-0 flex-col gap-4 lg:overflow-y-auto rx-scroll">
          <section className={`rounded-[24px] p-5 ${doorClosed ? "bg-[#1d5c4b] text-white" : "bg-[#fdf3e3] text-[#7a4a0c]"}`}>
            <div className="flex items-center gap-3">
              <span className={`grid h-10 w-10 place-items-center rounded-full ${doorClosed ? "bg-white/15" : "bg-white"}`}>
                {doorClosed ? <DoorClosed size={18} /> : <DoorOpen size={18} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-[15px] font-semibold">{doorClosed ? "Sala in sicurezza" : "Porta aperta"}</p>
                <p className={`text-[12px] ${doorClosed ? "text-white/75" : ""}`}>
                  {doorClosed ? "Porta piombata chiusa, erogazione abilitata" : "L’erogazione resta bloccata"}
                </p>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {doorClosed ? null : (
                <button type="button" onClick={() => onDoor(true)} className="h-9 rounded-full bg-[#141a18] px-4 text-[13px] font-medium text-white">
                  Chiudi porta
                </button>
              )}
              <button
                type="button"
                aria-pressed={camera}
                onClick={() => setCamera((value) => !value)}
                className={`flex h-9 items-center gap-2 rounded-full px-4 text-[13px] font-medium ${
                  doorClosed ? "bg-white/15 text-white hover:bg-white/25" : "bg-white text-[#141a18]"
                }`}
              >
                <Video size={15} />
                {camera ? "Nascondi telecamera" : "Telecamera sala"}
              </button>
            </div>
            {camera ? (
              <div className="mt-4 h-44 overflow-hidden rounded-2xl">
                <Room3DViewport technique={technique} roomMode={mode === "guided" ? "training" : "exam"} variant="feed" />
              </div>
            ) : null}
          </section>

          <StationCard title="Generatore DR" subtitle={aec ? "Esposimetro automatico a 3 camere" : "Tensione e carico impostati a mano"}>
            <Segmented
              label="Modalità di esposizione"
              value={technique.exposureMode}
              options={[
                ["manual", "Manuale"],
                ["aec", "AEC"],
              ]}
              onChange={(exposureMode) => onTechnique({ exposureMode })}
            />
            {aec ? (
              <div className="mt-4 space-y-3">
                <div>
                  <p className="mb-1.5 text-[12px] font-medium text-slate-500">Camere attive</p>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ["left", "Sinistra"],
                        ["center", "Centrale"],
                        ["right", "Destra"],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={technique.aecChambers[key]}
                        onClick={() => toggleChamber(key)}
                        className={`h-10 rounded-full text-[13px] transition ${
                          technique.aecChambers[key] ? "bg-[#141a18] font-medium text-white" : "bg-[#f2f4f3] text-slate-600 hover:bg-[#e8ece9]"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-1.5 text-[12px] font-medium text-slate-500">Densità</p>
                  <Segmented
                    label="Densità AEC"
                    value={technique.aecDensityStep}
                    options={DENSITY.map((step) => [step, step > 0 ? `+${step}` : `${step}`] as [AecDensityStep, string])}
                    onChange={(aecDensityStep) => onTechnique({ aecDensityStep })}
                  />
                </div>
              </div>
            ) : null}
            <div className="mt-3 divide-y divide-[#f0f2f1]">
              <FieldStep
                label="Tensione"
                value={technique.kvp}
                unit="kVp"
                digits={0}
                step={2}
                min={50}
                max={140}
                onChange={(kvp) => onTechnique({ kvp })}
                hint={mode === "guided" ? "+15% di kVp ≈ metà dei mAs, a parità di annerimento." : undefined}
              />
              {aec ? null : (
                <FieldStep
                  label="Carico"
                  value={technique.mas}
                  unit="mAs"
                  digits={1}
                  step={0.5}
                  min={0.5}
                  max={40}
                  onChange={(mas) => onTechnique({ mas })}
                  hint={mode === "guided" ? "Oltre 5 cm di spessore serve più esposizione, non solo più kVp." : undefined}
                />
              )}
            </div>
          </StationCard>

          <StationCard title="Griglia e macchia focale">
            <p className="mb-1.5 text-[12px] font-medium text-slate-500">Griglia antidiffusione</p>
            <Segmented
              label="Griglia"
              value={technique.gridMode}
              options={
                [
                  ["none", "Rimossa"],
                  ["focused_100", "Foc. 100 cm"],
                  ["focused_180", "Foc. 180 cm"],
                ] as [GridMode, string][]
              }
              onChange={(gridMode) => onTechnique({ gridMode, grid: gridMode !== "none" })}
            />
            <p className="mt-4 mb-1.5 text-[12px] font-medium text-slate-500">Macchia focale</p>
            <Segmented
              label="Macchia focale"
              value={technique.focal}
              options={
                [
                  ["FINE", "Fine 0,6 mm"],
                  ["GROSSA", "Grossa 1,2 mm"],
                ] as [FocalSpot, string][]
              }
              onChange={(focal) => onTechnique({ focal })}
            />
          </StationCard>

          <StationCard title="Dosimetria" subtitle={dose ? `Scatto ${shot?.index} · t ${formatNum(dose.exposureTimeMs, 0)} ms` : "Disponibile dopo il primo scatto"}>
            <div className="grid grid-cols-2 gap-2">
              <Metric label="Exposure index" value={dose ? formatNum(dose.ei, 0) : "—"} />
              <Metric
                label="Deviation index"
                value={dose ? `${dose.di > 0 ? "+" : ""}${formatNum(dose.di, 1)}` : "—"}
                tone={dose ? (Math.abs(dose.di) > 3 ? "bad" : Math.abs(dose.di) > 1 ? "warn" : "ok") : undefined}
              />
              <Metric
                label={`DAP · DRL ${formatNum(drl, 2)}`}
                value={dose ? formatNum(dose.dapDGyCm2, 2) : "—"}
                unit="dGy·cm²"
                tone={dose ? (dapRatio > 1 ? "bad" : dapRatio > 0.75 ? "warn" : "ok") : undefined}
              />
              <Metric label="ESD" value={dose ? formatNum(dose.esdMgy, 3) : "—"} unit="mGy" />
            </div>
          </StationCard>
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
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={blocked}
            onClick={() => {
              playExposureCue();
              setPhase("prep");
              timers.current.push(window.setTimeout(() => setPhase("beam"), 180));
              timers.current.push(
                window.setTimeout(() => {
                  setPhase("idle");
                  onExpose();
                }, 350),
              );
            }}
            className={exposeBtn}
          >
            <Zap size={16} />
            {reason}
          </button>
          <button type="button" disabled={shots.length < 1} onClick={onNext} className={primaryBtn}>
            Controllo qualità
            <ArrowRight size={16} />
          </button>
        </div>
      </ActionBar>
    </div>
  );
}
