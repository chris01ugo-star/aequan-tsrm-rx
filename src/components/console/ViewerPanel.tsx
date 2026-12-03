"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent } from "react";
import { notePacsTool } from "@/components/sim/examSession";
import { overlayMarkers } from "@/lib/chestRenderer";
import { getImageStudioSnapshot, sourceLabel, subscribeImageStudio } from "@/lib/imageStore";
import { clamp, formatNum } from "@/lib/number";
import {
  computeGeometry,
  DEFAULT_WINDOW,
  LATENT_HEIGHT,
  LATENT_WIDTH,
  paintLatentToCanvas,
} from "@/lib/rxPhysics";
import type {
  Analysis,
  BodyDistrict,
  ClinicalCase,
  ExposureShot,
  GrayWindow,
  Technique,
} from "@/types/rx";

type ViewerTool = "wl" | "pan" | "ruler";

const WINDOW_PRESETS = [
  { id: "STD", ww: 2100, wl: 2280 },
  { id: "POLMONE", ww: 3400, wl: 1200 },
  { id: "MEDIASTINO", ww: 900, wl: 2100 },
  { id: "OSSO", ww: 1600, wl: 2800 },
] as const;

type ViewerPanelProps = {
  clinical: ClinicalCase;
  technique: Technique;
  analysis: Analysis;
  shot: ExposureShot | null;
  dirty: boolean;
  acquiring: boolean;
  gray: GrayWindow;
  zoom: number;
  panX: number;
  panY: number;
  overlay: boolean;
  tool: ViewerTool;
  shots?: ExposureShot[];
  selectedIndex?: number;
  onSelectShot?: (index: number) => void;
  onGray: (patch: Partial<GrayWindow>) => void;
  onView: (patch: { zoom?: number; panX?: number; panY?: number; overlay?: boolean; tool?: ViewerTool }) => void;
  onReset: () => void;
};

const RESPIRATION_LABEL = {
  INSP: "APNEA INSPIRATORIA",
  ESP: "APNEA ESPIRATORIA",
  LIBERO: "RESPIRO LIBERO",
} as const;

export function ViewerPanel({
  clinical,
  technique,
  analysis,
  shot,
  dirty,
  acquiring,
  gray,
  zoom,
  panX,
  panY,
  overlay,
  tool,
  shots = [],
  selectedIndex = 0,
  onSelectShot,
  onGray,
  onView,
  onReset,
}: ViewerPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const bufferRef = useRef<HTMLCanvasElement | null>(null);
  const [fit, setFit] = useState({ w: 0, h: 0 });
  const drag = useRef<{
    x: number;
    y: number;
    mode: ViewerTool;
    ww: number;
    wl: number;
    px: number;
    py: number;
  } | null>(null);
  const [gridOn, setGridOn] = useState(false);
  const [compare, setCompare] = useState(false);
  const [ruler, setRuler] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const compareRef = useRef<HTMLCanvasElement>(null);

  const studioRev = useSyncExternalStore(subscribeImageStudio, getImageStudioSnapshot, () => "0");
  void studioRev;
  const sourceLine = shot?.sourceLabel ?? sourceLabel();
  const shown = shot?.technique ?? technique;
  const dose = shot?.dosimetry ?? analysis.dosimetry;
  const frameW = shot?.latent.width ?? LATENT_WIDTH;
  const frameH = shot?.latent.height ?? LATENT_HEIGHT;
  const markers = overlayMarkers(computeGeometry(shown));

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const draw = () => {
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      if (width <= 0 || height <= 0) return;
      const next = fitFrame(width, height, frameW, frameH);
      setFit((prev) => (prev.w === next.w && prev.h === next.h ? prev : next));
      const canvas = canvasRef.current;
      if (!canvas || !shot) return;
      if (!bufferRef.current) bufferRef.current = document.createElement("canvas");
      paintDisplay(canvas, bufferRef.current, shot, gray, next.w, next.h);
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [shot, gray, frameW, frameH]);

  const prior = shots.length > 1 ? shots[selectedIndex === 0 ? 1 : selectedIndex - 1] : null;
  useEffect(() => {
    const canvas = compareRef.current;
    if (!canvas || !compare || !prior) return;
    paintLatentToCanvas(canvas, prior.latent, gray);
  }, [compare, prior, gray]);

  const fieldLeft = ((1 - technique.collW / 43) / 2) * 100;
  const fieldTop = ((1 - technique.collH / 43) / 2) * 100;
  const shiftX = (technique.centeringOffsetXCm / 43) * 100;
  const shiftY = (technique.centeringOffsetYCm / 43) * 100;

  function pointOf(event: PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / Math.max(1, rect.width),
      y: (event.clientY - rect.top) / Math.max(1, rect.height),
    };
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!shot) return;
    if (event.button === 2) {
      onView({ tool: "wl" });
      notePacsTool("wl");
    }
    if (tool === "ruler" && event.button === 0) {
      const point = pointOf(event);
      setRuler({ x0: point.x, y0: point.y, x1: point.x, y1: point.y });
      notePacsTool("ruler");
      event.currentTarget.setPointerCapture(event.pointerId);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      mode: event.button === 2 ? "wl" : tool,
      ww: gray.windowWidth,
      wl: gray.windowLevel,
      px: panX,
      py: panY,
    };
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (tool === "ruler" && ruler && event.currentTarget.hasPointerCapture(event.pointerId)) {
      const point = pointOf(event);
      setRuler((current) => (current ? { ...current, x1: point.x, y1: point.y } : current));
      return;
    }
    const state = drag.current;
    if (!state) return;
    const dx = event.clientX - state.x;
    const dy = event.clientY - state.y;
    if (state.mode === "wl") {
      onGray({
        windowWidth: clamp(Math.round(state.ww + dx * 6), 200, 4095),
        windowLevel: clamp(Math.round(state.wl - dy * 4), 0, 4095),
      });
      return;
    }
    onView({ panX: state.px + dx, panY: state.py + dy });
  }

  function onPointerUp() {
    drag.current = null;
  }

  const sideBySide = compare && prior;
  const frameScale = sideBySide ? 0.56 : 1;
  const frameStyle: CSSProperties = {
    width: fit.w > 0 ? Math.round(fit.w * frameScale) : "100%",
    height: fit.h > 0 ? Math.round(fit.h * frameScale) : "100%",
    transform: `translate(${panX}px, ${panY}px) scale(${zoom})`,
    transformOrigin: "center center",
  };

  return (
    <section className="flex h-full min-h-0 w-full flex-col overflow-hidden rounded-[28px] bg-[#0d1211] text-white">
      <div className="relative z-20 flex shrink-0 flex-wrap items-center gap-x-2 gap-y-2 border-b border-white/10 px-4 py-3">
        <span className="text-[12px] text-white/50">W</span>
        <input
          className="rx-range w-16"
          type="range"
          min={200}
          max={4095}
          step={10}
          value={gray.windowWidth}
          aria-label="Window width"
          onChange={(event) => onGray({ windowWidth: Number(event.target.value) })}
        />
        <span className="w-11 text-[12px] font-medium tabular-nums text-white">
          {formatNum(gray.windowWidth, 0)}
        </span>
        <span className="text-[12px] text-white/50">L</span>
        <input
          className="rx-range w-16"
          type="range"
          min={0}
          max={4095}
          step={10}
          value={gray.windowLevel}
          aria-label="Window level"
          onChange={(event) => onGray({ windowLevel: Number(event.target.value) })}
        />
        <span className="w-11 text-[12px] font-medium tabular-nums text-white">
          {formatNum(gray.windowLevel, 0)}
        </span>
        {WINDOW_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => onGray({ windowWidth: preset.ww, windowLevel: preset.wl })}
            className={`h-8 rounded-full px-3 text-[12px] capitalize transition ${
              gray.windowWidth === preset.ww && gray.windowLevel === preset.wl
                ? "bg-white font-medium text-[#141a18]"
                : "bg-white/10 text-white/75 hover:bg-white/20"
            }`}
          >
            {preset.id.toLowerCase()}
          </button>
        ))}
        <div className="ml-auto flex max-w-full flex-wrap items-center justify-end gap-1">
          <ToolButton active={tool === "wl"} onClick={() => onView({ tool: "wl" })}>
            W/L
          </ToolButton>
          <ToolButton active={tool === "pan"} onClick={() => onView({ tool: "pan" })}>
            Sposta
          </ToolButton>
          <ToolButton onClick={() => onView({ zoom: clamp(Number((zoom / 1.15).toFixed(2)), 1, 5) })}>
            Zoom −
          </ToolButton>
          <ToolButton onClick={() => onView({ zoom: clamp(Number((zoom * 1.15).toFixed(2)), 1, 5) })}>
            Zoom +
          </ToolButton>
          <ToolButton active={tool === "ruler"} onClick={() => onView({ tool: "ruler" })}>
            Righello
          </ToolButton>
          <ToolButton onClick={onReset}>Adatta</ToolButton>
          <ToolButton
            active={gray.invert}
            onClick={() => {
              notePacsTool("invert");
              onGray({ invert: !gray.invert });
            }}
          >
            Inverti
          </ToolButton>
          <ToolButton
            active={gridOn}
            onClick={() => {
              notePacsTool("grid");
              setGridOn((value) => !value);
            }}
          >
            Griglia
          </ToolButton>
          <ToolButton
            active={compare}
            disabled={shots.length < 2}
            onClick={() => {
              notePacsTool("compare");
              setCompare((value) => !value);
            }}
          >
            Confronta
          </ToolButton>
          <ToolButton
            active={overlay}
            disabled={!shot}
            onClick={() => onView({ overlay: !overlay })}
          >
            {overlay ? "Nascondi overlay" : "Overlay anatomico"}
          </ToolButton>
        </div>
      </div>

      <div ref={stageRef} className="relative min-h-[260px] w-full flex-1 overflow-hidden bg-[#000000]">
        <div className="absolute inset-0 flex items-center justify-center">
          <div
            className={`rx-plate-in relative ${shot ? "cursor-crosshair" : ""}`}
            style={frameStyle}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onContextMenu={(event) => event.preventDefault()}
            onWheel={(event) => {
              const next = clamp(zoom * (event.deltaY > 0 ? 0.9 : 1.1), 1, 4);
              onView({ zoom: Number(next.toFixed(2)) });
            }}
          >
            {shot ? (
              <canvas ref={canvasRef} className="block h-full w-full" />
            ) : (
              <CenteringField
                left={fieldLeft}
                top={fieldTop}
                shiftX={shiftX}
                shiftY={shiftY}
                rotation={technique.patientRotationDeg}
                lateral={technique.projection === "LL"}
                district={clinical.district}
              />
            )}
            {shot && overlay ? (
              <svg
                viewBox={`0 0 ${shot.latent.width} ${shot.latent.height}`}
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                {markers.map((marker) => {
                  const rightSide = marker.x > 0.58;
                  return (
                    <g key={marker.id}>
                      <circle
                        cx={marker.x * shot.latent.width}
                        cy={marker.y * shot.latent.height}
                        r="4"
                        fill="none"
                        stroke="#6BA3DE"
                      />
                      <text
                        x={marker.x * shot.latent.width + (rightSide ? -8 : 8)}
                        y={marker.y * shot.latent.height - 8}
                        fill="#6BA3DE"
                        fontSize="13"
                        fontFamily="ui-monospace, monospace"
                        textAnchor={rightSide ? "end" : "start"}
                      >
                        {marker.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            ) : null}
            {shot && gridOn ? (
              <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full">
                <line x1="50" y1="0" x2="50" y2="100" stroke="#F8FAFC" strokeOpacity="0.55" strokeWidth="0.35" />
                <line x1="0" y1="50" x2="100" y2="50" stroke="#F8FAFC" strokeOpacity="0.55" strokeWidth="0.35" />
                <line x1="25" y1="0" x2="25" y2="100" stroke="#F8FAFC" strokeOpacity="0.22" strokeWidth="0.2" />
                <line x1="75" y1="0" x2="75" y2="100" stroke="#F8FAFC" strokeOpacity="0.22" strokeWidth="0.2" />
                <line x1="0" y1="25" x2="100" y2="25" stroke="#F8FAFC" strokeOpacity="0.22" strokeWidth="0.2" />
                <line x1="0" y1="75" x2="100" y2="75" stroke="#F8FAFC" strokeOpacity="0.22" strokeWidth="0.2" />
              </svg>
            ) : null}
            {shot && ruler ? (
              <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
                <line
                  x1={ruler.x0 * 100}
                  y1={ruler.y0 * 100}
                  x2={ruler.x1 * 100}
                  y2={ruler.y1 * 100}
                  stroke="#F8FAFC"
                  strokeWidth="0.7"
                />
                <text x={ruler.x1 * 100} y={ruler.y1 * 100} fill="#F8FAFC" fontSize="4" fontFamily="ui-monospace, monospace">
                  {formatNum(Math.hypot((ruler.x1 - ruler.x0) * 43, (ruler.y1 - ruler.y0) * 43), 1)} cm
                </text>
              </svg>
            ) : null}
          </div>
          {compare && prior ? (
            <div className="ml-2 flex h-[86%] w-[42%] shrink-0 flex-col overflow-hidden border border-white/15 bg-[#000000]">
              <canvas ref={compareRef} className="min-h-0 w-full flex-1 object-contain" />
              <p className="px-2 py-1 font-mono text-[10px] text-[#F8FAFC]">
                Prec. {formatNum(prior.technique.kvp, 0)} kVp · {formatNum(prior.technique.mas, 1)} mAs · EI {formatNum(prior.dosimetry.ei, 0)} · DI{" "}
                {formatNum(prior.dosimetry.di, 1)}
              </p>
            </div>
          ) : null}
        </div>

        <div className="pointer-events-none absolute inset-0 z-10">
          <Corner className="top-2 left-2" lines={topLeft(clinical, shot, sourceLine)} />
          <Corner className="top-2 right-2 text-right" lines={topRight(shown)} />
          <Corner className="bottom-2 left-2" lines={bottomLeft(shown, shot)} />
          <Corner
            className="right-2 bottom-2 text-right"
            lines={bottomRight(gray, zoom, dose.ei, dose.di, Boolean(shot))}
          />
          {dirty && shot ? (
            <div className="absolute top-2 left-1/2 -translate-x-1/2 border border-[#8A5A12] bg-[#0B1320] px-2 py-1 font-mono text-[10px] tracking-[0.12em] text-[#F39C12]">
              GENERATORE MODIFICATO — IMMAGINE NON AGGIORNATA
            </div>
          ) : null}
          {acquiring ? (
            <>
              <div className="rx-flash absolute inset-0" />
              <div className="rx-acquire absolute top-0 right-0 left-0 h-px bg-[#F39C12]" />
              <div className="absolute top-6 left-1/2 -translate-x-1/2 font-mono text-[11px] tracking-[0.22em] text-[#0B1320]">
                RAGGI X
              </div>
            </>
          ) : null}
        </div>
      </div>

      {onSelectShot ? (
        <Filmstrip shots={shots} selectedIndex={selectedIndex} onSelectShot={onSelectShot} />
      ) : null}
    </section>
  );
}

function fitFrame(width: number, height: number, frameW: number, frameH: number) {
  const aspect = frameW / Math.max(1, frameH);
  let cssW = width;
  let cssH = cssW / aspect;
  if (cssH > height) {
    cssH = height;
    cssW = cssH * aspect;
  }
  return { w: Math.max(1, Math.floor(cssW)), h: Math.max(1, Math.floor(cssH)) };
}

/** JPEG compresso della lastra accettata, lato massimo 640 px, per il referto. */
export function snapshotLatent(shot: ExposureShot, gray: GrayWindow): string {
  const source = document.createElement("canvas");
  paintLatentToCanvas(source, shot.latent, gray);
  const edge = Math.max(shot.latent.width, shot.latent.height);
  const scale = Math.min(1, 640 / edge);
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(shot.latent.width * scale));
  out.height = Math.max(1, Math.round(shot.latent.height * scale));
  const ctx = out.getContext("2d");
  if (!ctx) return "";
  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.drawImage(source, 0, 0, out.width, out.height);
  return out.toDataURL("image/jpeg", 0.72);
}

function paintDisplay(
  canvas: HTMLCanvasElement,
  buffer: HTMLCanvasElement,
  shot: ExposureShot,
  gray: GrayWindow,
  cssW: number,
  cssH: number,
) {
  paintLatentToCanvas(buffer, shot.latent, gray);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const pixelW = Math.max(1, Math.round(cssW * dpr));
  const pixelH = Math.max(1, Math.round(cssH * dpr));
  if (canvas.width !== pixelW || canvas.height !== pixelH) {
    canvas.width = pixelW;
    canvas.height = pixelH;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(buffer, 0, 0, pixelW, pixelH);
}

function Filmstrip({
  shots,
  selectedIndex,
  onSelectShot,
}: {
  shots: ExposureShot[];
  selectedIndex: number;
  onSelectShot: (index: number) => void;
}) {
  return (
    <div className="relative z-20 flex shrink-0 items-center gap-2 overflow-x-auto border-t border-white/10 px-4 py-3">
      <span className="shrink-0 text-[12px] text-white/50">
        Scatti
        {shots.length > 0
          ? ` · ${formatNum(shots.reduce((sum, item) => sum + item.dosimetry.dapDGyCm2, 0), 2)} dGy·cm²`
          : ""}
      </span>
      {shots.length === 0 ? (
        <span className="text-[12px] text-white/40">Nessuna esposizione in sessione</span>
      ) : (
        shots.map((item, index) => (
          <Thumb
            key={`${item.index}-${item.timestampLabel}`}
            shot={item}
            active={index === selectedIndex}
            onClick={() => onSelectShot(index)}
          />
        ))
      )}
    </div>
  );
}

function Thumb({
  shot,
  active,
  onClick,
}: {
  shot: ExposureShot;
  active: boolean;
  onClick: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    paintLatentToCanvas(canvas, shot.latent, DEFAULT_WINDOW);
  }, [shot]);

  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative h-12 w-14 shrink-0 overflow-hidden rounded-xl border-2 bg-black ${
        active ? "border-white" : "border-transparent hover:border-white/40"
      }`}
      aria-label={`Rivedi scatto ${shot.index}`}
    >
      <canvas ref={ref} className="h-full w-full object-contain" />
      <span className="absolute right-1 bottom-1 rounded-full bg-black/70 px-1.5 text-[10px] font-medium tabular-nums text-white">
        {shot.index}
      </span>
      <span
        className={`absolute top-0.5 left-0.5 rounded-full px-1 text-[8px] font-medium ${
          shot.rejectReason ? "bg-[#7a4a0c] text-white" : active ? "bg-[#1d5c4b] text-white" : "bg-black/60 text-white/80"
        }`}
      >
        {shot.rejectReason ? "Scartata" : active ? "Accettata" : "Scatto"}
      </span>
    </button>
  );
}

function topLeft(clinical: ClinicalCase, shot: ExposureShot | null, sourceLine: string): string[] {
  return [
    "AEQUAN DIDATTICA",
    clinical.pseudoId,
    clinical.demographics,
    `${clinical.weightKg} kg   ${clinical.heightCm} cm`,
    clinical.bodyPart,
    sourceLine,
    shot ? shot.timestampLabel : "NON ACQUISITO",
  ];
}

function topRight(technique: Technique): string[] {
  const marker = technique.markerSide === "none" ? "MARKER —" : technique.markerSide;
  return [
    marker,
    `${technique.projection}  ${technique.decubitus === "ORTOSTATISMO" ? "ORTOSTATISMO" : "SUPINO"}`,
    RESPIRATION_LABEL[technique.respiration],
  ];
}

function gridLabel(technique: Technique): string {
  if (technique.gridMode === "focused_100") return "GRIGLIA FOC. 100 cm";
  if (technique.gridMode === "focused_180") return "GRIGLIA FOC. 180 cm";
  return "NO GRIGLIA";
}

function bottomLeft(technique: Technique, shot: ExposureShot | null): string[] {
  return [
    shot ? "ACQUISIZIONE" : "PRE-ESPOSIZIONE / CENTRATURA",
    shot
      ? `${formatNum(technique.kvp, 0)} kVp    ${formatNum(technique.mas, 1)} mAs    t ${formatNum(shot.dosimetry.exposureTimeMs, 0)} ms`
      : `${formatNum(technique.kvp, 0)} kVp    ${formatNum(technique.mas, 1)} mAs`,
    `DFF ${formatNum(technique.dff, 0)} cm`,
    `${technique.focal === "FINE" ? "FF 0,6 mm" : "FF 1,2 mm"}   ${gridLabel(technique)}`,
    `COLL ${formatNum(technique.collW, 0)} × ${formatNum(technique.collH, 0)} cm`,
  ];
}

function bottomRight(
  gray: GrayWindow,
  zoom: number,
  ei: number,
  di: number,
  acquired: boolean,
): string[] {
  const diText = `${di > 0 ? "+" : ""}${formatNum(di, 1)}`;
  return [
    `W ${formatNum(gray.windowWidth, 0)}   L ${formatNum(gray.windowLevel, 0)}`,
    `ZOOM ${formatNum(zoom, 1)}×`,
    acquired ? `EI ${formatNum(ei, 0)}   DI ${diText}` : "EI —   DI —",
    gray.invert ? "INVERSIONE ON" : "MONOCHROME2",
    "NON DIAGNOSTICO",
  ];
}

function Corner({ className, lines }: { className: string; lines: string[] }) {
  return (
    <div
      className={`pointer-events-none absolute font-mono text-[10px] leading-[1.35] tracking-wide text-[#F8FAFC] drop-shadow-[0_1px_1px_rgba(0,0,0,0.85)] ${className}`}
    >
      {lines.map((line, index) => (
        <div key={`${line}-${index}`}>{line}</div>
      ))}
    </div>
  );
}

function ToolButton({
  children,
  onClick,
  active = false,
  disabled = false,
}: {
  children: string;
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`h-8 shrink-0 rounded-full px-3 text-[12px] transition disabled:opacity-35 ${
        active ? "bg-white font-medium text-[#141a18]" : "bg-white/10 text-white/75 hover:bg-white/20"
      }`}
    >
      {children}
    </button>
  );
}

function CenteringField({
  left,
  top,
  shiftX,
  shiftY,
  rotation,
  lateral,
  district,
}: {
  left: number;
  top: number;
  shiftX: number;
  shiftY: number;
  rotation: number;
  lateral: boolean;
  district?: BodyDistrict;
}) {
  const clip = `inset(${top}% ${left}% ${top}% ${left}%)`;
  const guideShift = { transform: `translate(${shiftX}%, ${shiftY}%) rotate(${rotation * 0.35}deg)` };
  const chest = !district || district === "torace";
  return (
    <div className="absolute inset-0 bg-black">
      {chest ? (
        <ChestGuide lateral={lateral} className="opacity-20" style={guideShift} />
      ) : (
        <DistrictGuide district={district} className="opacity-20" style={guideShift} />
      )}
      <div
        className="absolute border border-[#F39C12] bg-[rgba(243,156,18,0.08)]"
        style={{ left: `${left}%`, top: `${top}%`, right: `${left}%`, bottom: `${top}%` }}
      >
        <div className="absolute top-1/2 right-0 left-0 h-px bg-[rgba(107,163,222,0.85)]" />
        <div className="absolute top-0 bottom-0 left-1/2 w-px bg-[rgba(107,163,222,0.85)]" />
      </div>
      {chest ? (
        <ChestGuide lateral={lateral} className="opacity-80" style={{ clipPath: clip, ...guideShift }} />
      ) : (
        <DistrictGuide district={district} className="opacity-80" style={{ clipPath: clip, ...guideShift }} />
      )}
      <div className="pointer-events-none absolute inset-x-0 top-8 flex justify-center px-6">
        <div className="max-w-md border border-line bg-obsidian/95 px-3 py-1.5 text-center">
          <p className="font-display text-[12px] leading-snug text-ice">
            Sala pronta — Calibra posizionamento, geometria e parametri fisici prima di esporre
          </p>
          <p className="mt-0.5 font-mono text-[10px] tracking-[0.14em] text-amber-rx">
            LUCE DI COLLIMAZIONE
          </p>
        </div>
      </div>
    </div>
  );
}

const DISTRICT_LABEL: Record<Exclude<BodyDistrict, "torace">, string> = {
  addome: "ADDOME",
  rachide: "RACHIDE",
  spalla: "SPALLA",
  polso: "POLSO",
  femore: "FEMORE",
  piede: "PIEDE",
  caviglia: "CAVIGLIA",
};

function DistrictGuide({
  district,
  className,
  style,
}: {
  district: Exclude<BodyDistrict, "torace">;
  className?: string;
  style?: CSSProperties;
}) {
  const stroke = { fill: "none", stroke: "#6BA3DE", strokeWidth: 0.7 };
  return (
    <svg
      viewBox="0 0 100 116"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className ?? ""}`}
      style={style}
      aria-hidden="true"
    >
      <g {...stroke}>
        {district === "addome" ? (
          <>
            <path d="M24 22 C24 14 76 14 76 22 L82 96 C82 106 18 106 18 96 Z" />
            <path d="M22 34 Q50 46 78 34" />
            <path d="M50 30 V98" />
            <path d="M20 86 Q50 74 80 86" />
          </>
        ) : null}
        {district === "rachide" ? (
          <>
            {Array.from({ length: 8 }, (_, index) => (
              <rect key={index} x="40" y={14 + index * 12} width="20" height="8" rx="1.5" />
            ))}
            <path d="M50 12 V112" />
          </>
        ) : null}
        {district === "spalla" ? (
          <>
            <path d="M16 28 Q40 18 78 26" />
            <circle cx="46" cy="58" r="16" />
            <path d="M58 48 Q74 58 70 78 L58 72" />
            <path d="M46 74 L42 104" />
          </>
        ) : null}
        {district === "polso" ? (
          <>
            <path d="M34 8 L40 62" />
            <path d="M66 8 L58 62" />
            <ellipse cx="50" cy="74" rx="16" ry="10" />
            <path d="M40 84 L36 108 M50 84 L50 110 M60 84 L66 106" />
          </>
        ) : null}
        {district === "femore" ? (
          <>
            <circle cx="38" cy="22" r="10" />
            <path d="M46 28 Q58 36 54 48 L48 96 Q44 108 36 108 Q30 100 40 92 L44 48 Q34 34 32 28" />
          </>
        ) : null}
        {district === "piede" ? (
          <>
            <path d="M18 70 Q22 48 48 44 Q78 42 86 58 Q90 78 70 86 Q40 96 22 84 Z" />
            <path d="M30 62 L70 58 M34 72 L74 66" />
          </>
        ) : null}
        {district === "caviglia" ? (
          <>
            <path d="M36 8 L40 58" />
            <path d="M64 8 L58 58" />
            <path d="M32 58 Q50 52 68 58 L64 78 Q50 88 36 78 Z" />
            <path d="M42 78 L38 108 M58 78 L64 108" />
          </>
        ) : null}
      </g>
      <text x="50" y="10" textAnchor="middle" fill="#6BA3DE" fontSize="5" fontFamily="ui-sans-serif, sans-serif">
        {DISTRICT_LABEL[district]}
      </text>
    </svg>
  );
}

function ChestGuide({
  lateral,
  className,
  style,
}: {
  lateral: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <svg
      viewBox="0 0 100 116"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className ?? ""}`}
      style={style}
      aria-hidden="true"
    >
      {lateral ? (
        <ellipse cx="50" cy="58" rx="22" ry="40" fill="none" stroke="#6BA3DE" strokeWidth="0.6" />
      ) : (
        <g fill="none" stroke="#6BA3DE" strokeWidth="0.6">
          <path d="M50 8 C62 8 78 14 84 22 C90 32 88 48 86 70 C84 88 80 102 74 108 L26 108 C20 102 16 88 14 70 C12 48 10 32 16 22 C22 14 38 8 50 8 Z" />
          <path d="M42 22 C32 24 24 34 22 52 C20 70 24 86 32 92 C40 86 44 70 44 52 C44 36 44 26 42 22 Z" />
          <path d="M58 22 C68 24 76 34 78 52 C80 72 76 90 66 96 C58 88 56 70 56 54 C56 40 56 28 58 22 Z" />
        </g>
      )}
    </svg>
  );
}

export type { ViewerTool };
