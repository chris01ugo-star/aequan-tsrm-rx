"use client";

import { ArrowRight, Check, DoorClosed, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Room3DViewport } from "@/components/sim/Room3DViewport";
import { ActionBar, FieldStep, Segmented, StationCard } from "@/components/sim/stations/controls";
import { primaryBtn } from "@/components/ui/buttons";
import {
  CENTER_X_MAX_CM,
  CENTER_X_MIN_CM,
  CENTER_Y_MAX_CM,
  CENTER_Y_MIN_CM,
  COLL_MAX_CM,
  COLL_MIN_CM,
  ROTATION_MAX_DEG,
  ROTATION_MIN_DEG,
  SID_MAX_CM,
  SID_MIN_CM,
  TUBE_CC_MAX_DEG,
  TUBE_CC_MIN_DEG,
  TUBE_ML_MAX_DEG,
  TUBE_ML_MIN_DEG,
} from "@/lib/rxGeometry";
import type { MarkerSide, Projection, Respiration, SimMode, Technique } from "@/types/rx";

export function StationRoom({
  mode,
  technique,
  onTechnique,
  onNext,
}: {
  mode: SimMode;
  technique: Technique;
  onTechnique: (patch: Partial<Technique>) => void;
  onNext: () => void;
}) {
  const hint = mode === "guided";
  const posture =
    technique.respiration === "INSP" &&
    (technique.projection === "LL" || technique.decubitus === "SUPINO" || technique.shouldersRolledForward);
  const geometry =
    Math.abs(technique.patientRotationDeg) <= 3 &&
    Math.abs(technique.centeringOffsetXCm) <= 2 &&
    Math.abs(technique.centeringOffsetYCm) <= 2 &&
    technique.dff >= 170 &&
    Math.abs(technique.tubeAngulationCCDeg) <= 3 &&
    Math.abs(technique.tubeAngulationMLDeg) <= 3;
  const collimation =
    technique.collW >= 30 &&
    technique.collW <= 43 &&
    technique.collH >= 32 &&
    technique.collH <= 43 &&
    technique.markerSide !== "none";
  const stageRef = useRef<HTMLElement>(null);
  const [nativeFs, setNativeFs] = useState(false);
  const [fallbackFs, setFallbackFs] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const fullscreen = nativeFs || fallbackFs;

  useEffect(() => {
    const sync = () => setNativeFs(document.fullscreenElement === stageRef.current);
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);

  useEffect(() => {
    if (!fallbackFs) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFallbackFs(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fallbackFs]);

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

  const sentence = !posture
    ? "Scegli postura, proiezione e apnea. In PA eretta porta le spalle in avanti."
    : !geometry
      ? "Centra il raggio sul torace e tieni il tubo allineato al detettore."
      : !collimation
        ? "Collima sul campo utile del torace e applica il marker."
        : "Sala pronta: esci e chiudi la porta piombata.";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <section
          ref={stageRef}
          className={
            fallbackFs
              ? "fixed inset-0 z-50 flex h-full min-h-0 flex-col overflow-hidden bg-[#e9eeeb]"
              : "relative h-[min(78svh,620px)] min-h-[420px] overflow-hidden rounded-[28px] border border-[#e1e7e4] bg-[#e9eeeb] lg:h-auto lg:min-h-0 [&:fullscreen]:flex [&:fullscreen]:h-screen [&:fullscreen]:w-screen [&:fullscreen]:flex-col [&:fullscreen]:rounded-none"
          }
        >
          <Room3DViewport
            technique={technique}
            roomMode={mode === "guided" ? "training" : "exam"}
            fullscreen={fullscreen}
            onToggleFullscreen={() => void toggleFullscreen()}
          />
          {fullscreen ? (
            <FullscreenDrawer
              open={drawerOpen}
              technique={technique}
              onTechnique={onTechnique}
              onToggle={() => setDrawerOpen((open) => !open)}
            />
          ) : null}
          {hint ? (
            <div className="pointer-events-none absolute right-4 bottom-16 left-4 flex justify-center sm:right-auto sm:left-1/2 sm:-translate-x-1/2">
              <p className="rounded-full bg-white/95 px-4 py-2 text-[13px] text-[#141a18] shadow-lg backdrop-blur">{sentence}</p>
            </div>
          ) : null}
        </section>

        <aside className="flex min-h-0 flex-col gap-4 lg:overflow-y-auto rx-scroll">
          <StationCard step={1} title="Postura e proiezione" subtitle="Come si presenta il paziente" done={hint ? posture : undefined}>
            <div className="space-y-3">
              <Row label="Decubito">
                <Segmented
                  label="Decubito"
                  value={technique.decubitus}
                  options={[
                    ["ORTOSTATISMO", "Ortostatismo"],
                    ["SUPINO", "Supino"],
                  ]}
                  onChange={(decubitus) => onTechnique({ decubitus })}
                />
              </Row>
              <Row label="Proiezione">
                <Segmented
                  label="Proiezione"
                  value={technique.projection}
                  options={(["PA", "AP", "LL"] as Projection[]).map((p) => [p, p === "LL" ? "Laterale" : p] as [Projection, string])}
                  onChange={(projection) => onTechnique({ projection })}
                />
              </Row>
              <Row label="Respiro">
                <Segmented
                  label="Respiro"
                  value={technique.respiration}
                  options={
                    [
                      ["INSP", "Inspirio"],
                      ["ESP", "Espirio"],
                      ["LIBERO", "Libero"],
                    ] as [Respiration, string][]
                  }
                  onChange={(respiration) => onTechnique({ respiration })}
                />
              </Row>
              <button
                type="button"
                aria-pressed={technique.shouldersRolledForward}
                title={hint ? "In PA le scapole escono dai campi polmonari." : undefined}
                onClick={() => onTechnique({ shouldersRolledForward: !technique.shouldersRolledForward })}
                className="flex w-full items-center justify-between rounded-2xl bg-[#f5f7f6] px-4 py-3 text-left text-[14px]"
              >
                <span>
                  Antiversione delle spalle
                  <span className="block text-[12px] text-slate-500">Allontana le scapole dai campi polmonari</span>
                </span>
                <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${technique.shouldersRolledForward ? "bg-[#1d5c4b]" : "bg-[#d5dcd8]"}`}>
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                      technique.shouldersRolledForward ? "left-[22px]" : "left-0.5"
                    }`}
                  />
                </span>
              </button>
            </div>
          </StationCard>

          <StationCard step={2} title="Geometria del fascio" subtitle="Rotazione, centratura, distanza e angoli" done={hint ? geometry : undefined}>
            <div className="space-y-2">
              <p className="px-1 text-[11px] font-semibold tracking-[0.08em] text-slate-400 uppercase">Paziente</p>
              <FieldStep
                label="Rotazione paziente"
                value={technique.patientRotationDeg}
                unit="°"
                digits={0}
                step={1}
                min={ROTATION_MIN_DEG}
                max={ROTATION_MAX_DEG}
                center={0}
                onChange={(patientRotationDeg) => onTechnique({ patientRotationDeg })}
                resetLabel="Rotazione a zero"
                onReset={() => onTechnique({ patientRotationDeg: 0 })}
              />
              <FieldStep
                label="Centratura orizzontale"
                value={technique.centeringOffsetXCm}
                unit="cm"
                digits={0}
                step={1}
                min={CENTER_X_MIN_CM}
                max={CENTER_X_MAX_CM}
                center={0}
                onChange={(centeringOffsetXCm) => onTechnique({ centeringOffsetXCm })}
                resetLabel="Centra in orizzontale"
                onReset={() => onTechnique({ centeringOffsetXCm: 0 })}
              />
              <FieldStep
                label="Centratura verticale"
                value={technique.centeringOffsetYCm}
                unit="cm"
                digits={0}
                step={1}
                min={CENTER_Y_MIN_CM}
                max={CENTER_Y_MAX_CM}
                center={0}
                onChange={(centeringOffsetYCm) => onTechnique({ centeringOffsetYCm })}
                resetLabel="Centra in verticale"
                onReset={() => onTechnique({ centeringOffsetYCm: 0 })}
              />
              <p className="px-1 pt-2 text-[11px] font-semibold tracking-[0.08em] text-slate-400 uppercase">Tubo radiogeno</p>
              <FieldStep
                label="Distanza fuoco-detettore"
                value={technique.dff}
                unit="cm"
                digits={0}
                step={5}
                min={SID_MIN_CM}
                max={SID_MAX_CM}
                center={180}
                onChange={(dff) => onTechnique({ dff })}
                resetLabel="DFF di riferimento torace eretto"
                onReset={() => onTechnique({ dff: 180 })}
              />
              <FieldStep
                label="Angolo cranio-caudale"
                value={technique.tubeAngulationCCDeg}
                unit="°"
                digits={0}
                step={1}
                min={TUBE_CC_MIN_DEG}
                max={TUBE_CC_MAX_DEG}
                center={0}
                onChange={(tubeAngulationCCDeg) => onTechnique({ tubeAngulationCCDeg })}
                resetLabel="Angolo CC a zero"
                onReset={() => onTechnique({ tubeAngulationCCDeg: 0 })}
              />
              <FieldStep
                label="Angolo medio-laterale"
                value={technique.tubeAngulationMLDeg}
                unit="°"
                digits={0}
                step={1}
                min={TUBE_ML_MIN_DEG}
                max={TUBE_ML_MAX_DEG}
                center={0}
                onChange={(tubeAngulationMLDeg) => onTechnique({ tubeAngulationMLDeg })}
                resetLabel="Angolo ML a zero"
                onReset={() => onTechnique({ tubeAngulationMLDeg: 0 })}
              />
            </div>
          </StationCard>

          <StationCard step={3} title="Campo e marker" subtitle="Collimazione sul torace e lato" done={hint ? collimation : undefined}>
            <div className="space-y-2">
              <FieldStep
                label="Larghezza campo"
                value={technique.collW}
                unit="cm"
                digits={0}
                step={1}
                min={COLL_MIN_CM}
                max={COLL_MAX_CM}
                onChange={(collW) => onTechnique({ collW })}
              />
              <FieldStep
                label="Altezza campo"
                value={technique.collH}
                unit="cm"
                digits={0}
                step={1}
                min={COLL_MIN_CM}
                max={COLL_MAX_CM}
                onChange={(collH) => onTechnique({ collH })}
              />
            </div>
            <div className="mt-3">
              <Row label="Marker">
                <Segmented
                  label="Marker"
                  value={technique.markerSide}
                  options={
                    [
                      ["none", "Nessuno"],
                      ["DX", "DX"],
                      ["SX", "SX"],
                    ] as [MarkerSide, string][]
                  }
                  onChange={(markerSide) => onTechnique({ markerSide })}
                />
              </Row>
            </div>
          </StationCard>
        </aside>
      </div>

      <ActionBar>
        <div className="flex flex-wrap items-center gap-2">
          <Chip on={posture} label="Postura" />
          <Chip on={geometry} label="Geometria" />
          <Chip on={collimation} label="Collimazione" />
        </div>
        <button type="button" onClick={onNext} className={primaryBtn}>
          <DoorClosed size={16} />
          Esci e chiudi la porta piombata
          <ArrowRight size={16} />
        </button>
      </ActionBar>
    </div>
  );
}

function FullscreenDrawer({
  open,
  technique,
  onTechnique,
  onToggle,
}: {
  open: boolean;
  technique: Technique;
  onTechnique: (patch: Partial<Technique>) => void;
  onToggle: () => void;
}) {
  return (
    <div className="pointer-events-none absolute top-14 bottom-3 left-3 z-20 flex items-stretch">
      {open ? (
        <aside className="pointer-events-auto flex w-[min(340px,calc(100vw-88px))] min-h-0 flex-col overflow-hidden rounded-[22px] border border-[#e1e7e4] bg-white/95 shadow-[0_12px_40px_rgba(20,26,24,0.12)] backdrop-blur">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#eef1ef] px-3 py-2">
            <p className="text-[13px] font-semibold">Controlli sala</p>
            <button
              type="button"
              onClick={onToggle}
              aria-label="Chiudi controlli"
              className="grid h-8 w-8 place-items-center rounded-full text-slate-500 hover:bg-[#f2f4f3] hover:text-[#141a18]"
            >
              <PanelLeftClose size={16} />
            </button>
          </div>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3 rx-scroll">
            <Row label="Decubito">
              <Segmented
                label="Decubito"
                value={technique.decubitus}
                options={[
                  ["ORTOSTATISMO", "Ortostatismo"],
                  ["SUPINO", "Supino"],
                ]}
                onChange={(decubitus) => onTechnique({ decubitus })}
              />
            </Row>
            <Row label="Proiezione">
              <Segmented
                label="Proiezione"
                value={technique.projection}
                options={(["PA", "AP", "LL"] as Projection[]).map((p) => [p, p === "LL" ? "Laterale" : p] as [Projection, string])}
                onChange={(projection) => onTechnique({ projection })}
              />
            </Row>
            <Row label="Respiro">
              <Segmented
                label="Respiro"
                value={technique.respiration}
                options={
                  [
                    ["INSP", "Inspirio"],
                    ["ESP", "Espirio"],
                    ["LIBERO", "Libero"],
                  ] as [Respiration, string][]
                }
                onChange={(respiration) => onTechnique({ respiration })}
              />
            </Row>
            <button
              type="button"
              aria-pressed={technique.shouldersRolledForward}
              onClick={() => onTechnique({ shouldersRolledForward: !technique.shouldersRolledForward })}
              className="flex w-full items-center justify-between rounded-2xl bg-[#f5f7f6] px-3 py-2.5 text-left text-[13px]"
            >
              Antiversione delle spalle
              <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${technique.shouldersRolledForward ? "bg-[#1d5c4b]" : "bg-[#d5dcd8]"}`}>
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${technique.shouldersRolledForward ? "left-[22px]" : "left-0.5"}`} />
              </span>
            </button>
            <FieldStep
              label="Rotazione paziente"
              value={technique.patientRotationDeg}
              unit="°"
              digits={0}
              step={1}
              min={ROTATION_MIN_DEG}
              max={ROTATION_MAX_DEG}
              center={0}
              onChange={(patientRotationDeg) => onTechnique({ patientRotationDeg })}
              resetLabel="Rotazione a zero"
              onReset={() => onTechnique({ patientRotationDeg: 0 })}
            />
            <FieldStep
              label="Centratura orizzontale"
              value={technique.centeringOffsetXCm}
              unit="cm"
              digits={0}
              step={1}
              min={CENTER_X_MIN_CM}
              max={CENTER_X_MAX_CM}
              center={0}
              onChange={(centeringOffsetXCm) => onTechnique({ centeringOffsetXCm })}
              resetLabel="Centra in orizzontale"
              onReset={() => onTechnique({ centeringOffsetXCm: 0 })}
            />
            <FieldStep
              label="Centratura verticale"
              value={technique.centeringOffsetYCm}
              unit="cm"
              digits={0}
              step={1}
              min={CENTER_Y_MIN_CM}
              max={CENTER_Y_MAX_CM}
              center={0}
              onChange={(centeringOffsetYCm) => onTechnique({ centeringOffsetYCm })}
              resetLabel="Centra in verticale"
              onReset={() => onTechnique({ centeringOffsetYCm: 0 })}
            />
            <FieldStep
              label="Distanza fuoco-detettore"
              value={technique.dff}
              unit="cm"
              digits={0}
              step={5}
              min={SID_MIN_CM}
              max={SID_MAX_CM}
              center={180}
              onChange={(dff) => onTechnique({ dff })}
              resetLabel="DFF di riferimento"
              onReset={() => onTechnique({ dff: 180 })}
            />
            <FieldStep
              label="Angolo cranio-caudale"
              value={technique.tubeAngulationCCDeg}
              unit="°"
              digits={0}
              step={1}
              min={TUBE_CC_MIN_DEG}
              max={TUBE_CC_MAX_DEG}
              center={0}
              onChange={(tubeAngulationCCDeg) => onTechnique({ tubeAngulationCCDeg })}
              resetLabel="Angolo CC a zero"
              onReset={() => onTechnique({ tubeAngulationCCDeg: 0 })}
            />
            <FieldStep
              label="Angolo medio-laterale"
              value={technique.tubeAngulationMLDeg}
              unit="°"
              digits={0}
              step={1}
              min={TUBE_ML_MIN_DEG}
              max={TUBE_ML_MAX_DEG}
              center={0}
              onChange={(tubeAngulationMLDeg) => onTechnique({ tubeAngulationMLDeg })}
              resetLabel="Angolo ML a zero"
              onReset={() => onTechnique({ tubeAngulationMLDeg: 0 })}
            />
          </div>
        </aside>
      ) : (
        <button
          type="button"
          onClick={onToggle}
          className="pointer-events-auto flex h-10 items-center gap-2 self-start rounded-full border border-[#e1e7e4] bg-white px-3 text-[13px] font-medium shadow-md"
        >
          <PanelLeftOpen size={15} />
          Controlli
        </button>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-1.5 text-[12px] font-medium text-slate-500">{label}</p>
      {children}
    </div>
  );
}

function Chip({ on, label }: { on: boolean; label: string }) {
  return (
    <span
      className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium ${
        on ? "bg-[#e6f1ec] text-[#1d5c4b]" : "bg-[#f2f4f3] text-slate-500"
      }`}
    >
      {on ? <Check size={13} strokeWidth={2.5} /> : <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />}
      {label}
    </span>
  );
}
