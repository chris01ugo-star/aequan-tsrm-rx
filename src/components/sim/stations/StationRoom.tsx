"use client";

import { ArrowRight, Check, ChevronDown, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActionBar, FieldStep, Segmented } from "@/components/sim/stations/controls";
import { Teach, roomLesson } from "@/components/sim/stations/lesson";
import { primaryBtn } from "@/components/ui/buttons";
import { districtGuide } from "@/data/anatomyPresets";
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
import type { ClinicalCase, MarkerSide, Projection, Respiration, SimMode, Technique } from "@/types/rx";

const Room3DViewport = dynamic(() => import("@/components/sim/Room3DViewport").then((mod) => mod.Room3DViewport), {
  ssr: false,
  loading: () => (
    <div className="grid h-full min-h-[280px] place-items-center bg-[#e7eeea] text-[14px] text-[#5b6661]">Caricamento della sala…</div>
  ),
});

export function StationRoom({
  mode,
  clinical,
  technique,
  onTechnique,
  onNext,
}: {
  mode: SimMode;
  clinical?: ClinicalCase;
  technique: Technique;
  onTechnique: (patch: Partial<Technique>) => void;
  onNext: () => void;
}) {
  const hint = mode === "guided";
  const guide = districtGuide(clinical);
  const sidReset = guide.refSidCm;
  const posture = guide.chest
    ? technique.respiration === "INSP" &&
      (technique.projection === "LL" || technique.decubitus === "SUPINO" || technique.shouldersRolledForward)
    : (guide.decubitus === "ANY" || technique.decubitus === guide.decubitus) &&
      (guide.respiration === "ANY" || technique.respiration === guide.respiration);
  const geometry =
    Math.abs(technique.patientRotationDeg) <= guide.rotationDeg &&
    Math.abs(technique.centeringOffsetXCm) <= guide.centerCm &&
    Math.abs(technique.centeringOffsetYCm) <= guide.centerCm &&
    technique.dff >= guide.sidCm[0] &&
    technique.dff <= guide.sidCm[1] &&
    Math.abs(technique.tubeAngulationCCDeg) <= 3 &&
    Math.abs(technique.tubeAngulationMLDeg) <= 3;
  const collimation =
    technique.collW >= guide.collWCm[0] &&
    technique.collW <= guide.collWCm[1] &&
    technique.collH >= guide.collHCm[0] &&
    technique.collH <= guide.collHCm[1] &&
    technique.markerSide !== "none";
  const stageRef = useRef<HTMLElement>(null);
  const [nativeFs, setNativeFs] = useState(false);
  const [fallbackFs, setFallbackFs] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(true);
  const fullscreen = nativeFs || fallbackFs;
  const suggested = !hint || !posture ? "patient" : !geometry ? "beam" : "marker";
  const [panel, setPanel] = useState<"patient" | "beam" | "marker" | null>(null);
  const openPanel = panel ?? suggested;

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

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {hint ? <Teach text={roomLesson(technique, clinical)} /> : null}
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
              hint={hint}
              sidReset={sidReset}
              technique={technique}
              onTechnique={onTechnique}
              onToggle={() => setDrawerOpen((open) => !open)}
            />
          ) : null}
        </section>

        <aside className="flex min-h-0 flex-col overflow-y-auto rounded-[24px] border border-[#e9edeb] bg-white px-4 rx-scroll">
          <Panel label="Posizionamento del paziente" open={openPanel === "patient"} onOpen={() => setPanel("patient")}>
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
                      ["INSP", "Inspirazione"],
                      ["ESP", "Espirazione"],
                      ["LIBERO", "Libero"],
                    ] as [Respiration, string][]
                  }
                  onChange={(respiration) => onTechnique({ respiration })}
                />
              </Row>
              <FieldStep dense
                label="Obliquità"
                value={technique.patientRotationDeg}
                unit="°"
                digits={0}
                step={1}
                min={ROTATION_MIN_DEG}
                max={ROTATION_MAX_DEG}
                center={hint ? 0 : undefined}
                onChange={(patientRotationDeg) => onTechnique({ patientRotationDeg })}
                resetLabel="Riporta l'obliquità a 0°"
                onReset={() => onTechnique({ patientRotationDeg: 0 })}
              />
              <button
                type="button"
                aria-pressed={technique.shouldersRolledForward}
                title={hint ? (guide.chest ? "In PA proietta le scapole all'esterno dei campi polmonari." : "Manovra propria del torace PA: non applicabile al distretto in esame.") : undefined}
                onClick={() => onTechnique({ shouldersRolledForward: !technique.shouldersRolledForward })}
                className="flex w-full items-center justify-between rounded-xl bg-[#f5f7f6] px-3 py-1.5 text-left text-[13px]"
              >
                <span>Antiversione delle spalle</span>
                <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${technique.shouldersRolledForward ? "bg-[#1d5c4b]" : "bg-[#d5dcd8]"}`}>
                  <span
                    className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                      technique.shouldersRolledForward ? "left-[22px]" : "left-0.5"
                    }`}
                  />
                </span>
              </button>
          </Panel>
          <Panel label="Tubo radiogeno e fascio" open={openPanel === "beam"} onOpen={() => setPanel("beam")}>
            <div className="grid grid-cols-3 gap-1">
              <FieldStep dense
                label="Centratura orizzontale"
                value={technique.centeringOffsetXCm}
                unit="cm"
                digits={0}
                step={1}
                min={CENTER_X_MIN_CM}
                max={CENTER_X_MAX_CM}
                center={hint ? 0 : undefined}
                onChange={(centeringOffsetXCm) => onTechnique({ centeringOffsetXCm })}
                resetLabel="Riporta la centratura orizzontale a 0 cm"
                onReset={() => onTechnique({ centeringOffsetXCm: 0 })}
              />
              <FieldStep dense
                label="Centratura verticale"
                value={technique.centeringOffsetYCm}
                unit="cm"
                digits={0}
                step={1}
                min={CENTER_Y_MIN_CM}
                max={CENTER_Y_MAX_CM}
                center={hint ? 0 : undefined}
                onChange={(centeringOffsetYCm) => onTechnique({ centeringOffsetYCm })}
                resetLabel="Riporta la centratura verticale a 0 cm"
                onReset={() => onTechnique({ centeringOffsetYCm: 0 })}
              />
              <FieldStep dense
                label="DFF (fuoco-detettore)"
                value={technique.dff}
                unit="cm"
                digits={0}
                step={5}
                min={SID_MIN_CM}
                max={SID_MAX_CM}
                center={hint ? sidReset : undefined}
                onChange={(dff) => onTechnique({ dff })}
                resetLabel="DFF di riferimento del distretto"
                onReset={() => onTechnique({ dff: sidReset })}
              />
              <FieldStep dense
                label="Angolo cranio-caudale"
                value={technique.tubeAngulationCCDeg}
                unit="°"
                digits={0}
                step={1}
                min={TUBE_CC_MIN_DEG}
                max={TUBE_CC_MAX_DEG}
                center={hint ? 0 : undefined}
                onChange={(tubeAngulationCCDeg) => onTechnique({ tubeAngulationCCDeg })}
                resetLabel="Riporta l'angolo cranio-caudale a 0°"
                onReset={() => onTechnique({ tubeAngulationCCDeg: 0 })}
              />
              <FieldStep dense
                label="Angolo medio-laterale"
                value={technique.tubeAngulationMLDeg}
                unit="°"
                digits={0}
                step={1}
                min={TUBE_ML_MIN_DEG}
                max={TUBE_ML_MAX_DEG}
                center={hint ? 0 : undefined}
                onChange={(tubeAngulationMLDeg) => onTechnique({ tubeAngulationMLDeg })}
                resetLabel="Riporta l'angolo medio-laterale a 0°"
                onReset={() => onTechnique({ tubeAngulationMLDeg: 0 })}
              />
            </div>
          </Panel>
          <Panel label="Collimazione e marker" open={openPanel === "marker"} onOpen={() => setPanel("marker")}>
              <div className="grid grid-cols-2 gap-1">
              <FieldStep dense
                label="Larghezza campo"
                value={technique.collW}
                unit="cm"
                digits={0}
                step={1}
                min={COLL_MIN_CM}
                max={COLL_MAX_CM}
                onChange={(collW) => onTechnique({ collW })}
              />
              <FieldStep dense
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
              <Row label="Marker piombato">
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
          </Panel>
        </aside>
      </div>

      <ActionBar>
        <div className="flex flex-wrap items-center gap-2">
          {hint ? (
            <>
              <Chip on={posture} label="Posizionamento coerente" />
              <Chip on={geometry} label="Geometria del fascio coerente" />
              <Chip on={collimation} label="Collimazione e marker coerenti" />
            </>
          ) : (
            <span className="text-[13px] text-slate-500">Le impostazioni vengono valutate alla consegna.</span>
          )}
        </div>
        <button type="button" onClick={onNext} className={primaryBtn}>
          Procedere alla consolle
          <ArrowRight size={16} />
        </button>
      </ActionBar>
    </div>
  );
}

function Panel({ label, open, onOpen, children }: { label: string; open: boolean; onOpen: () => void; children: ReactNode }) {
  return (
    <section className="border-b border-[#eef1ef] last:border-b-0">
      <button type="button" onClick={onOpen} aria-expanded={open} className="flex w-full items-center justify-between py-3 text-left">
        <span className={`text-[14px] ${open ? "font-semibold text-[#1d5c4b]" : "font-medium text-[#141a18]"}`}>{label}</span>
        <ChevronDown size={16} className={`text-slate-400 transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open ? <div className="space-y-2 pb-4">{children}</div> : null}
    </section>
  );
}

function FullscreenDrawer({
  open,
  hint,
  sidReset,
  technique,
  onTechnique,
  onToggle,
}: {
  open: boolean;
  hint: boolean;
  sidReset: number;
  technique: Technique;
  onTechnique: (patch: Partial<Technique>) => void;
  onToggle: () => void;
}) {
  return (
    <div className="pointer-events-none absolute top-14 bottom-3 left-3 z-20 flex items-stretch">
      {open ? (
        <aside className="pointer-events-auto flex w-[min(340px,calc(100vw-88px))] min-h-0 flex-col overflow-hidden rounded-[22px] border border-[#e1e7e4] bg-white/95 shadow-[0_12px_40px_rgba(20,26,24,0.12)] backdrop-blur">
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#eef1ef] px-3 py-2">
            <p className="text-[13px] font-semibold">Controlli di sala</p>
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
                    ["INSP", "Inspirazione"],
                    ["ESP", "Espirazione"],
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
            <FieldStep dense
              label="Obliquità"
              value={technique.patientRotationDeg}
              unit="°"
              digits={0}
              step={1}
              min={ROTATION_MIN_DEG}
              max={ROTATION_MAX_DEG}
              center={hint ? 0 : undefined}
              onChange={(patientRotationDeg) => onTechnique({ patientRotationDeg })}
              resetLabel="Riporta l'obliquità a 0°"
              onReset={() => onTechnique({ patientRotationDeg: 0 })}
            />
            <FieldStep dense
              label="Centratura orizzontale"
              value={technique.centeringOffsetXCm}
              unit="cm"
              digits={0}
              step={1}
              min={CENTER_X_MIN_CM}
              max={CENTER_X_MAX_CM}
              center={hint ? 0 : undefined}
              onChange={(centeringOffsetXCm) => onTechnique({ centeringOffsetXCm })}
              resetLabel="Riporta la centratura orizzontale a 0 cm"
              onReset={() => onTechnique({ centeringOffsetXCm: 0 })}
            />
            <FieldStep dense
              label="Centratura verticale"
              value={technique.centeringOffsetYCm}
              unit="cm"
              digits={0}
              step={1}
              min={CENTER_Y_MIN_CM}
              max={CENTER_Y_MAX_CM}
              center={hint ? 0 : undefined}
              onChange={(centeringOffsetYCm) => onTechnique({ centeringOffsetYCm })}
              resetLabel="Riporta la centratura verticale a 0 cm"
              onReset={() => onTechnique({ centeringOffsetYCm: 0 })}
            />
            <FieldStep dense
              label="DFF (fuoco-detettore)"
              value={technique.dff}
              unit="cm"
              digits={0}
              step={5}
              min={SID_MIN_CM}
              max={SID_MAX_CM}
              center={hint ? sidReset : undefined}
              onChange={(dff) => onTechnique({ dff })}
              resetLabel="DFF di riferimento del distretto"
              onReset={() => onTechnique({ dff: sidReset })}
            />
            <FieldStep dense
              label="Angolo cranio-caudale"
              value={technique.tubeAngulationCCDeg}
              unit="°"
              digits={0}
              step={1}
              min={TUBE_CC_MIN_DEG}
              max={TUBE_CC_MAX_DEG}
              center={hint ? 0 : undefined}
              onChange={(tubeAngulationCCDeg) => onTechnique({ tubeAngulationCCDeg })}
              resetLabel="Riporta l'angolo cranio-caudale a 0°"
              onReset={() => onTechnique({ tubeAngulationCCDeg: 0 })}
            />
            <FieldStep dense
              label="Angolo medio-laterale"
              value={technique.tubeAngulationMLDeg}
              unit="°"
              digits={0}
              step={1}
              min={TUBE_ML_MIN_DEG}
              max={TUBE_ML_MAX_DEG}
              center={hint ? 0 : undefined}
              onChange={(tubeAngulationMLDeg) => onTechnique({ tubeAngulationMLDeg })}
              resetLabel="Riporta l'angolo medio-laterale a 0°"
                onReset={() => onTechnique({ tubeAngulationMLDeg: 0 })}
              />
            <FieldStep dense
              label="Larghezza campo"
              value={technique.collW}
              unit="cm"
              digits={0}
              step={1}
              min={COLL_MIN_CM}
              max={COLL_MAX_CM}
              onChange={(collW) => onTechnique({ collW })}
            />
            <FieldStep dense
              label="Altezza campo"
              value={technique.collH}
              unit="cm"
              digits={0}
              step={1}
              min={COLL_MIN_CM}
              max={COLL_MAX_CM}
              onChange={(collH) => onTechnique({ collH })}
            />
            <Row label="Marker piombato">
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
    <div className="flex items-center gap-2">
      <p className="w-[92px] shrink-0 text-[11px] font-medium text-slate-500">{label}</p>
      <div className="min-w-0 flex-1">{children}</div>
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
