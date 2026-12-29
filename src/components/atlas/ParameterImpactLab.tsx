"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "lucide-react";
import { AnatomyAtlasOverlay, type AtlasDrawStyle } from "@/components/atlas/AnatomyAtlasOverlay";
import { DistrictAnatomy3D, type AnatomyPose } from "@/components/atlas/DistrictAnatomy3D";
import { describeParameterEffect, telemetryOf, type StudyTelemetry } from "@/components/atlas/parameterEffect";
import { atlasFitMatrix } from "@/data/atlasPlateFit";
import {
  ATLAS_CATEGORY_LABEL,
  RADIOLOGICAL_ATLAS,
  atlasEntries,
  atlasProjectionOf,
  atlasViews,
  type AtlasEntry,
  type AtlasProjection,
} from "@/data/radiologicalAtlas";
import { presetForDistrict, referenceGridMode } from "@/data/anatomyPresets";
import { DEFAULT_TECHNIQUE } from "@/data/cases";
import { armCasePlates, casePlatesReady } from "@/lib/imageStore";
import { formatNum } from "@/lib/number";
import { clampTechnique } from "@/lib/rxGeometry";
import { getSessionImage } from "@/lib/sessionImageStore";
import { disposeDrrEngine } from "@/lib/drrEngine";
import {
  analyzeTechnique,
  computeExposurePhysics,
  DEFAULT_WINDOW,
  paintLatentToCanvas,
  renderLatent,
  techniqueForExposure,
  type PhysicsSubject,
} from "@/lib/rxPhysics";
import { disposeUniversalEngine, renderPlateExposure } from "@/lib/universalRxEngine";
import type { ClinicalCase, Dosimetry, ExposureShot, GridMode, Technique } from "@/types/rx";

const SEED = 11;
const DRR_DEBOUNCE_MS = 220;

type Cooperation = "collaborante" | "parziale" | "scarsa";

function cloneTechnique(technique: Technique): Technique {
  return { ...technique, aecChambers: { ...technique.aecChambers } };
}

function withGrid(technique: Technique, gridMode: GridMode): Technique {
  return { ...technique, gridMode, grid: gridMode !== "none" };
}

function spanMid(range: [number, number] | undefined, fallback: number): number {
  return range ? (range[0] + range[1]) / 2 : fallback;
}

/** Tecnica di riferimento del distretto: fluenza vicina a EI_T, campo aperto per leggere l'anatomia. */
function optimalTechnique(clinical: ClinicalCase): Technique {
  const preset = presetForDistrict(clinical.district);
  const slots = Object.keys(clinical.builtInImages ?? {});
  const projection = slots.includes("PA") ? "PA" : slots.includes("AP") ? "AP" : slots.includes("LL") ? "LL" : preset.id === "chest-pa" ? "PA" : "AP";
  return clampTechnique({
    ...DEFAULT_TECHNIQUE,
    projection,
    respiration: clinical.breathTarget === "ESP" ? "ESP" : clinical.requiresBreathHold === false ? "LIBERO" : "INSP",
    kvp: spanMid(clinical.targetKvpRange, preset.refKv),
    mas: spanMid(clinical.targetMasRange, preset.refMas),
    dff: spanMid(clinical.targetSidCm, preset.refSidCm),
    gridMode: referenceGridMode(clinical),
    patientRotationDeg: 0,
    centeringOffsetXCm: 0,
    centeringOffsetYCm: 0,
    tubeAngulationCCDeg: 0,
    tubeAngulationMLDeg: 0,
    collW: 43,
    collH: 43,
    exposureMode: "manual",
  });
}

function referenceTechnique(clinical: ClinicalCase): Technique {
  const slots = Object.keys(clinical.builtInImages ?? {});
  const projection = slots.includes("PA") ? "PA" : slots.includes("AP") ? "AP" : slots.includes("LL") ? "LL" : "PA";
  return clampTechnique({
    ...DEFAULT_TECHNIQUE,
    projection,
    respiration: clinical.breathTarget === "ESP" ? "ESP" : clinical.requiresBreathHold === false ? "LIBERO" : "INSP",
    kvp: clinical.targetKvpRange?.[0] ?? DEFAULT_TECHNIQUE.kvp,
    mas: clinical.targetMasRange?.[0] ?? DEFAULT_TECHNIQUE.mas,
    dff: clinical.targetSidCm?.[0] ?? DEFAULT_TECHNIQUE.dff,
    gridMode: clinical.requiresGrid ? referenceGridMode(clinical) : DEFAULT_TECHNIQUE.gridMode,
    patientRotationDeg: 0,
  });
}

export function ParameterImpactLab({
  clinical,
  technique,
  shot,
  yourImageUrl,
  thumbnailId,
  onClose,
}: {
  clinical: ClinicalCase;
  technique: Technique | null;
  shot: ExposureShot | null;
  yourImageUrl?: string;
  thumbnailId?: string;
  onClose: () => void;
}) {
  const resolved = technique ?? referenceTechnique(clinical);
  const [origin] = useState(() => cloneTechnique(resolved));
  const district = clinical.district ?? "torace";
  const [sandbox, setSandbox] = useState(() => cloneTechnique(resolved));
  const [weightKg, setWeightKg] = useState(clinical.weightKg);
  const [cooperation, setCooperation] = useState<Cooperation>(clinical.cooperation === "scarsa" ? "scarsa" : "collaborante");
  const [anatomy3d, setAnatomy3d] = useState(false);
  const [drawStyle, setDrawStyle] = useState<AtlasDrawStyle>("etichette");
  const [maskOpacity, setMaskOpacity] = useState(0.14);
  const [plateView, setPlateView] = useState<"optimal" | "yours" | "custom">("yours");
  const [category, setCategory] = useState<AtlasFilter>("tutte");
  const [hoverId, setHoverId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [focusSerial, setFocusSerial] = useState(0);
  const [compare, setCompare] = useState(false);
  const [showYours, setShowYours] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [telemetry, setTelemetry] = useState<StudyTelemetry | null>(null);
  const [baseline, setBaseline] = useState<StudyTelemetry | null>(null);
  const [status, setStatus] = useState("Preparazione del motore di calcolo…");
  const [archivedUrl, setArchivedUrl] = useState<string | null>(null);
  const simCanvas = useRef<HTMLCanvasElement>(null);
  const baseCanvas = useRef<HTMLCanvasElement>(null);
  const baselineRef = useRef<StudyTelemetry | null>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  const projection = atlasProjectionOf(sandbox);
  const views = atlasViews(district);
  const markers = useMemo(() => {
    const rows = atlasEntries(district, projection);
    return category === "tutte" ? rows : rows.filter((item) => matchesFilter(item, category));
  }, [district, projection, category]);
  const highlightId = hoverId ?? activeId;
  const fit = useMemo(() => atlasFitMatrix(district, projection, sandbox), [district, projection, sandbox]);
  const active = useMemo(() => {
    const id = hoverId ?? activeId;
    if (!id) return null;
    return markers.find((item) => item.id === id) ?? RADIOLOGICAL_ATLAS.find((item) => item.id === id) ?? null;
  }, [hoverId, activeId, markers]);
  const pose = useMemo<AnatomyPose>(
    () => ({
      district,
      projection: sandbox.projection,
      obliquityDeg: sandbox.patientRotationDeg,
      angleCC: sandbox.tubeAngulationCCDeg,
      angleML: sandbox.tubeAngulationMLDeg,
      respiration: sandbox.respiration,
      weightKg,
      referenceKg: clinical.weightKg,
      dffCm: sandbox.dff,
      collW: sandbox.collW,
      collH: sandbox.collH,
      activeId: highlightId,
    }),
    [district, sandbox, weightKg, clinical.weightKg, highlightId],
  );

  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCloseRef.current();
    };
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
      disposeDrrEngine();
      disposeUniversalEngine();
    };
  }, []);

  useEffect(() => {
    if (yourImageUrl || shot || !thumbnailId) return;
    let cancelled = false;
    void getSessionImage(thumbnailId).then((url) => {
      if (!cancelled && url) setArchivedUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [yourImageUrl, shot, thumbnailId]);

  useEffect(() => {
    const canvas = baseCanvas.current;
    if (!canvas || !shot) return;
    paintLatentToCanvas(canvas, shot.latent, DEFAULT_WINDOW);
  }, [shot]);

  useEffect(() => {
    let cancelled = false;
    let timer = 0;
    const chest = (clinical.district ?? "torace") === "torace";
    const delay = clinical.builtInImages ? 180 : DRR_DEBOUNCE_MS;

    const paint = (canvas: HTMLCanvasElement | null, tech: Technique, weight: number, help: Cooperation) => {
      if (!canvas) return null;
      const subject: PhysicsSubject = {
        weightKg: weight,
        heightCm: clinical.heightCm,
        district: clinical.district,
        contextProfile: clinical.contextProfile,
        mobility: clinical.mobility,
        cooperation: help,
        requiresBreathHold: clinical.requiresBreathHold,
      };
      const breathHeld = tech.respiration !== "LIBERO";
      const delivered = techniqueForExposure(tech, subject);
      const plate = renderPlateExposure(delivered, SEED, false, {
        subject,
        breathCommandGiven: breathHeld,
        hypoexpansion: chest && tech.respiration !== "INSP",
      });
      const latent = plate?.latent ?? renderLatent(delivered, SEED, false, subject, breathHeld);
      const dosimetry: Dosimetry = plate?.dosimetry ?? analyzeTechnique(delivered, subject).dosimetry;
      paintLatentToCanvas(canvas, latent, DEFAULT_WINDOW);
      return telemetryOf(dosimetry, computeExposurePhysics(delivered, subject, breathHeld));
    };

    void armCasePlates(clinical).then(() => {
      if (cancelled) return;
      if (!casePlatesReady(clinical)) {
        setStatus("Radiografia del caso non disponibile");
        return;
      }
      timer = window.setTimeout(() => {
        if (cancelled) return;
        try {
          if (!baselineRef.current) {
            baselineRef.current = paint(
              document.createElement("canvas"),
              origin,
              clinical.weightKg,
              clinical.cooperation === "scarsa" ? "scarsa" : "collaborante",
            );
            setBaseline(baselineRef.current);
          }
          const next = paint(simCanvas.current, sandbox, weightKg, cooperation);
          if (!next) return;
          setTelemetry(next);
          setStatus(clinical.builtInImages ? "Radiografia reale · motore 2D" : "DRR · motore volumetrico");
        } catch (error) {
          setStatus(error instanceof Error ? error.message : "Motore non disponibile");
        }
      }, delay);
    });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [clinical, sandbox, weightKg, cooperation, origin]);

  const effect = baseline && telemetry
    ? describeParameterEffect(origin, sandbox, baseline, telemetry, district)
    : "Modificare un parametro per visualizzarne l'effetto fisico su immagine e dose.";

  function chooseLandmark(id: string) {
    setActiveId(id);
    setFocusId(id);
    setFocusSerial((value) => value + 1);
  }

  function patch(partial: Partial<Technique>) {
    setPlateView("custom");
    setShowYours(false);
    setSandbox((current) => ({ ...current, ...partial, aecChambers: partial.aecChambers ?? current.aecChambers }));
  }

  function showOptimal() {
    setPlateView("optimal");
    setShowYours(false);
    setCompare(false);
    setSandbox(optimalTechnique(clinical));
  }

  function showStudentShot() {
    setPlateView("yours");
    setShowYours(false);
    setCompare(false);
    setSandbox(cloneTechnique(origin));
  }

  const originDi = baseline?.di ?? null;
  const exposureBanner =
    originDi !== null && Math.abs(originDi) >= 3 && plateView !== "optimal"
      ? `Immagine ${originDi > 0 ? "sovraesposta" : "sottoesposta"} (DI ${originDi > 0 ? "+" : ""}${formatNum(originDi, 1)}): selezionare «Tecnica di riferimento» per studiare l'anatomia su un'immagine correttamente esposta`
      : null;

  return (
    <div className="fixed inset-0 z-[80] bg-[#101614]/55 p-2 sm:p-3" role="dialog" aria-modal="true" aria-label="Laboratorio parametri e atlante">
      <div className="mx-auto flex h-full max-h-full min-h-0 w-full max-w-[1440px] flex-col overflow-hidden rounded-[24px] border border-[#e9edeb] bg-[#eef1ef] shadow-2xl">
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[#e9edeb] bg-white px-4 py-2">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold tracking-wide text-[#1d5c4b] uppercase">Laboratorio dei parametri · non modifica l’esposizione né la valutazione</p>
            <h2 className="truncate font-display text-[18px] leading-tight font-semibold">{clinical.id} — {clinical.title}</h2>
            <div className="mt-1 flex h-8 w-fit items-center rounded-full bg-[#f2f4f3] p-0.5">
              <button type="button" aria-pressed={!anatomy3d} onClick={() => setAnatomy3d(false)} className={`h-7 rounded-full px-3 text-[12px] font-medium ${anatomy3d ? "text-[#3b4743]" : "bg-[#1d5c4b] text-white"}`}>
                Solo radiografia 2D
              </button>
              <button type="button" aria-pressed={anatomy3d} onClick={() => setAnatomy3d(true)} className={`h-7 rounded-full px-3 text-[12px] font-medium ${anatomy3d ? "bg-[#1d5c4b] text-white" : "text-[#3b4743]"}`}>
                Affianca Anatomia 3D
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex h-9 items-center rounded-full bg-[#f2f4f3] p-0.5" role="group" aria-label="Immagine del laboratorio">
              <button type="button" aria-pressed={plateView === "optimal"} onClick={showOptimal} className={`h-8 rounded-full px-2.5 text-[12px] font-medium ${plateView === "optimal" ? "bg-[#1d5c4b] text-white" : "text-[#3b4743]"}`}>
                Tecnica di riferimento
              </button>
              <button type="button" aria-pressed={plateView === "yours"} onClick={showStudentShot} className={`h-8 rounded-full px-2.5 text-[12px] font-medium ${plateView === "yours" ? "bg-[#1d5c4b] text-white" : "text-[#3b4743]"}`}>
                Immagine consegnata
              </button>
            </div>
            <button
              type="button"
              className="h-9 rounded-full bg-[#141a18] px-3 text-[12px] font-medium text-white"
              onPointerDown={() => setCompare(true)}
              onPointerUp={() => setCompare(false)}
              onPointerLeave={() => setCompare(false)}
            >
              Tenere premuto per il confronto con l’esposizione consegnata
            </button>
            <button type="button" className="grid h-9 w-9 place-items-center rounded-full hover:bg-[#f2f4f3]" onClick={onClose} aria-label="Chiudi laboratorio">
              <X size={18} />
            </button>
          </div>
        </header>

        {exposureBanner ? (
          <p className="flex shrink-0 items-center gap-2 border-b border-[#eadcc4] bg-[#fbf6ee] px-4 py-1 text-[12px] leading-none text-[#6d5424]">
            <span className="min-w-0 truncate">{exposureBanner}</span>
            <button type="button" className="shrink-0 font-semibold text-[#1d5c4b]" onClick={showOptimal}>
              Tecnica di riferimento
            </button>
          </p>
        ) : null}

        <TelemetryBar baseline={baseline} current={telemetry} />

        <div className={`grid min-h-0 flex-1 overflow-hidden ${anatomy3d ? "grid-rows-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,168px)] lg:grid-rows-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_300px]" : "lg:grid-cols-[minmax(0,1fr)_340px]"}`}>
          <div
            className="relative min-h-0 overflow-hidden bg-black"
            data-atlas-style={drawStyle}
            data-atlas-opacity={String(Math.round(maskOpacity * 100))}
            onWheel={(event) => {
              event.preventDefault();
              setZoom((value) => Math.min(4, Math.max(1, value + (event.deltaY < 0 ? 0.15 : -0.15))));
            }}
            onPointerDown={(event) => {
              if (event.target instanceof Element && event.target.closest("button, [data-atlas]")) return;
              drag.current = { x: event.clientX, y: event.clientY, px: pan.x, py: pan.y };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              const state = drag.current;
              if (!state) return;
              setPan({ x: state.px + event.clientX - state.x, y: state.py + event.clientY - state.y });
            }}
            onPointerUp={() => {
              drag.current = null;
            }}
          >
            <div
              className="absolute top-1/2 left-1/2 h-[92%] max-w-[96%] bg-black"
              style={{
                aspectRatio: "1",
                transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px)) scale(${zoom})`,
              }}
            >
              <canvas ref={simCanvas} className={`h-full w-full bg-black ${compare || showYours ? "invisible" : ""}`} />
              {shot ? (
                <canvas ref={baseCanvas} className={`absolute inset-0 h-full w-full ${compare || showYours ? "" : "invisible"}`} />
              ) : yourImageUrl || archivedUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={yourImageUrl || archivedUrl || ""} alt="Scatto consegnato" className={`absolute inset-0 h-full w-full object-contain ${compare || showYours ? "" : "invisible"}`} />
              ) : null}
              {drawStyle !== "off" && !compare && !showYours ? (
                <AnatomyAtlasOverlay
                  entries={markers}
                  hoverId={hoverId}
                  selectedId={activeId}
                  style={drawStyle}
                  opacity={maskOpacity}
                  fit={fit}
                  onHover={setHoverId}
                  onSelect={chooseLandmark}
                />
              ) : null}
            </div>
            <p className="pointer-events-none absolute bottom-2 left-3 text-[11px] text-white/75">{status} · zoom {formatNum(zoom, 1)}×</p>
          </div>

          {anatomy3d ? (
            <div className="min-h-0 overflow-hidden border-t border-[#e9edeb] lg:border-t-0 lg:border-l">
              <DistrictAnatomy3D
                pose={pose}
                focusId={focusId}
                focusSerial={focusSerial}
                onHover={setHoverId}
                onSelect={(id) => {
                  setHoverId(null);
                  setActiveId(id);
                  setFocusId(id);
                  setFocusSerial((value) => value + 1);
                }}
              />
            </div>
          ) : null}

          <aside className="flex min-h-0 flex-col border-t border-[#e9edeb] bg-white lg:border-t-0 lg:border-l">
            <div className="shrink-0 border-b border-[#e9edeb] px-3 py-2">
              <p className="text-[12px] font-semibold text-[#1d5c4b]">Atlante anatomico</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                <FilterChip on={drawStyle === "etichette"} label="Etichette" onClick={() => setDrawStyle("etichette")} />
                <FilterChip on={drawStyle === "contorni"} label="Contorni" onClick={() => setDrawStyle("contorni")} />
                <FilterChip on={drawStyle === "off"} label="Nascosti" onClick={() => setDrawStyle("off")} />
              </div>
              <label className={`mt-1 block text-[10px] text-slate-500 ${drawStyle === "contorni" ? "" : "opacity-40"}`}>
                <span className="flex justify-between">
                  <span>Opacità</span>
                  <span className="tabular-nums text-[#141a18]">{Math.round(maskOpacity * 100)}%</span>
                </span>
                <input
                  className="mt-0.5 w-full accent-[#1d5c4b]"
                  type="range"
                  min={0}
                  max={45}
                  step={1}
                  value={Math.round(maskOpacity * 100)}
                  aria-label="Opacità dei contorni"
                  disabled={drawStyle !== "contorni"}
                  onChange={(event) => setMaskOpacity(Number(event.target.value) / 100)}
                />
              </label>
              <div className="mt-1 flex flex-wrap gap-1">
                <FilterChip on={category === "tutte"} label="Tutte" onClick={() => setCategory("tutte")} />
                <FilterChip on={category === "osseo"} label="Osseo" onClick={() => setCategory("osseo")} />
                <FilterChip on={category === "visceri"} label="Visceri e vasi" onClick={() => setCategory("visceri")} />
                <FilterChip on={category === "criteri"} label="Criteri" onClick={() => setCategory("criteri")} />
              </div>
              <p className="mt-1 text-[10px] text-slate-400">Vista {labelView(projection, views)}</p>
            </div>
            <ul className="max-h-[28%] min-h-[88px] shrink-0 overflow-y-auto border-b border-[#e9edeb] px-2 py-1">
              {markers.map((entry, index) => (
                <li key={entry.id}>
                  <button
                    type="button"
                    className={`flex w-full items-baseline gap-2 rounded-lg px-2 py-1 text-left text-[12px] ${entry.id === highlightId ? "bg-[#e6f1ec] text-[#1d5c4b]" : "hover:bg-[#f5f7f6]"}`}
                    onMouseEnter={() => setHoverId(entry.id)}
                    onMouseLeave={() => setHoverId(null)}
                    onClick={() => chooseLandmark(entry.id)}
                  >
                    <span className="w-4 shrink-0 tabular-nums">{index + 1}</span>
                    <span className="font-medium">{entry.label}</span>
                  </button>
                </li>
              ))}
            </ul>
            <StructureCard entry={active} />
            <div className="min-h-[132px] min-w-0 flex-1 overflow-y-auto px-3 pt-2 pb-24">
              <p className="text-[12px] font-semibold">Paziente</p>
              <div className="mt-1 flex flex-wrap gap-1">
                <FilterChip on={weightKg <= clinical.weightKg - 12} label="Esile" onClick={() => setWeightKg(Math.max(40, Math.round(clinical.weightKg * 0.75)))} />
                <FilterChip on={weightKg === clinical.weightKg} label="Peso del caso" onClick={() => setWeightKg(clinical.weightKg)} />
                <FilterChip on={weightKg >= clinical.weightKg + 20} label="Robusto" onClick={() => setWeightKg(clinical.weightKg + 25)} />
              </div>
              <Range label="Peso" min={40} max={140} step={1} value={weightKg} unit="kg" onChange={setWeightKg} />
              <div className="mt-1 flex flex-wrap gap-1">
                <FilterChip on={sandbox.respiration === "INSP"} label="Inspirazione" onClick={() => patch({ respiration: "INSP" })} />
                <FilterChip on={sandbox.respiration === "ESP"} label="Espirazione" onClick={() => patch({ respiration: "ESP" })} />
                <FilterChip on={sandbox.respiration === "LIBERO"} label="Libero" onClick={() => patch({ respiration: "LIBERO" })} />
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                <FilterChip on={cooperation === "collaborante"} label="Collaborante" onClick={() => setCooperation("collaborante")} />
                <FilterChip on={cooperation === "parziale"} label="Parziale" onClick={() => setCooperation("parziale")} />
                <FilterChip on={cooperation === "scarsa"} label="Scarsa" onClick={() => setCooperation("scarsa")} />
              </div>

              <p className="mt-3 text-[12px] font-semibold">Esposizione</p>
              <Range label="kVp" min={40} max={150} step={1} value={sandbox.kvp} unit="kV" onChange={(kvp) => patch({ kvp })} />
              <Range label="mAs" min={0.5} max={80} step={0.5} value={sandbox.mas} unit="mAs" digits={1} onChange={(mas) => patch({ mas, exposureMode: "manual" })} />
              <div className="mt-1 flex flex-wrap gap-1">
                <FilterChip on={sandbox.exposureMode === "manual"} label="Manuale" onClick={() => patch({ exposureMode: "manual" })} />
                <FilterChip on={sandbox.exposureMode === "aec"} label="AEC" onClick={() => patch({ exposureMode: "aec" })} />
                <FilterChip on={sandbox.aecChambers.left} label="SX" onClick={() => patch({ exposureMode: "aec", aecChambers: { ...sandbox.aecChambers, left: !sandbox.aecChambers.left } })} />
                <FilterChip on={sandbox.aecChambers.center} label="C" onClick={() => patch({ exposureMode: "aec", aecChambers: { ...sandbox.aecChambers, center: !sandbox.aecChambers.center } })} />
                <FilterChip on={sandbox.aecChambers.right} label="DX" onClick={() => patch({ exposureMode: "aec", aecChambers: { ...sandbox.aecChambers, right: !sandbox.aecChambers.right } })} />
              </div>
              <div className="mt-1 flex flex-wrap gap-1">
                <FilterChip on={sandbox.gridMode === "none"} label="Assente" onClick={() => patch(withGrid(sandbox, "none"))} />
                <FilterChip on={sandbox.gridMode === "focused_100"} label="Foc. 100 cm" onClick={() => patch(withGrid(sandbox, "focused_100"))} />
                <FilterChip on={sandbox.gridMode === "focused_180"} label="Foc. 180 cm" onClick={() => patch(withGrid(sandbox, "focused_180"))} />
              </div>

              <p className="mt-3 text-[12px] font-semibold">Geometria</p>
              <Range label="DFF" min={80} max={200} step={1} value={sandbox.dff} unit="cm" onChange={(dff) => patch({ dff })} />
              <Range label="Inclinazione CC" min={-20} max={20} step={1} value={sandbox.tubeAngulationCCDeg} unit="°" onChange={(tubeAngulationCCDeg) => patch({ tubeAngulationCCDeg })} />
              <Range label="Inclinazione ML" min={-15} max={15} step={1} value={sandbox.tubeAngulationMLDeg} unit="°" onChange={(tubeAngulationMLDeg) => patch({ tubeAngulationMLDeg })} />
              <Range label="Obliquità paziente" min={-25} max={25} step={1} value={sandbox.patientRotationDeg} unit="°" onChange={(patientRotationDeg) => patch({ patientRotationDeg })} />

              <p className="mt-3 text-[12px] font-semibold">Preset rapidi</p>
              <div className="mt-1 flex flex-wrap gap-1">
                <FilterChip on={false} label="Senza griglia" onClick={() => patch(withGrid(sandbox, "none"))} />
                <FilterChip on={false} label="kVp +30" onClick={() => patch({ kvp: Math.min(150, sandbox.kvp + 30) })} />
                <FilterChip on={false} label="Respiro libero" onClick={() => patch({ respiration: "LIBERO" })} />
                <FilterChip on={false} label="Paziente +25 kg" onClick={() => setWeightKg((value) => Math.min(140, value + 25))} />
                <FilterChip on={false} label="DFF ridotta" onClick={() => patch({ dff: district === "torace" ? 100 : 70 })} />
                <FilterChip
                  on={false}
                  label="Ripristina"
                  onClick={() => {
                    setSandbox(cloneTechnique(origin));
                    setPlateView("yours");
                    setWeightKg(clinical.weightKg);
                    setCooperation(clinical.cooperation === "scarsa" ? "scarsa" : "collaborante");
                    setShowYours(false);
                  }}
                />
              </div>
            </div>
            <p className="shrink-0 border-t border-[#e9edeb] px-3 py-2 text-[12px] leading-snug text-[#141a18]">
              <span className="font-semibold text-[#1d5c4b]">Effetto sull&apos;immagine. </span>
              {effect}
            </p>
          </aside>
        </div>
      </div>
    </div>
  );
}

type AtlasFilter = "tutte" | "osseo" | "visceri" | "criteri";

function matchesFilter(entry: AtlasEntry, filter: AtlasFilter): boolean {
  if (filter === "osseo") return entry.category === "osseo";
  if (filter === "criteri") return entry.category === "criterio_correttezza";
  if (filter === "visceri") return entry.category === "parenchima_visceri" || entry.category === "vascolare_mediastino";
  return true;
}

function labelView(projection: AtlasProjection, views: AtlasProjection[]): string {
  return views.includes(projection) ? projection : `${projection} → ${views[0] ?? "—"}`;
}

function FilterChip({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`h-7 rounded-full px-2.5 text-[11px] font-medium ${on ? "bg-[#1d5c4b] text-white" : "bg-[#f2f4f3] text-[#3b4743]"}`}>
      {label}
    </button>
  );
}

function Range({
  label,
  min,
  max,
  step,
  value,
  unit,
  digits = 0,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  unit: string;
  digits?: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="mt-1 block text-[11px] text-slate-500">
      <span className="flex justify-between">
        <span>{label}</span>
        <span className="tabular-nums text-[#141a18]">{formatNum(value, digits)} {unit}</span>
      </span>
      <input className="mt-0.5 w-full accent-[#1d5c4b]" type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

function StructureCard({ entry }: { entry: AtlasEntry | null }) {
  if (!entry) return <p className="shrink-0 px-3 py-2 text-[11px] text-slate-400">Selezionare un&apos;etichetta per consultare la scheda della struttura.</p>;
  return (
    <div className="shrink-0 border-b border-[#e9edeb] px-3 py-2">
      <p className="text-[12px] font-semibold">{entry.label}</p>
      <p className="text-[10px] font-medium text-[#1d5c4b]">{ATLAS_CATEGORY_LABEL[entry.category]}</p>
      <p className="mt-1 text-[11px] leading-snug text-slate-600">{entry.clinicalNote}</p>
      <p className="mt-1 text-[11px] text-slate-500">Fattore di degradazione prevalente: {entry.artifactSensitivity}.</p>
    </div>
  );
}

const METRICS: { key: keyof StudyTelemetry; label: string; digits: number; lowerIsBetter: boolean }[] = [
  { key: "ei", label: "EI", digits: 0, lowerIsBetter: false },
  { key: "di", label: "DI", digits: 1, lowerIsBetter: false },
  { key: "dap", label: "DAP", digits: 2, lowerIsBetter: true },
  { key: "scatter", label: "Radiazione diffusa", digits: 2, lowerIsBetter: true },
  { key: "gridCutoff", label: "Grid cutoff", digits: 2, lowerIsBetter: true },
  { key: "ugMm", label: "Penombra Ug", digits: 2, lowerIsBetter: true },
  { key: "motionPx", label: "Sfocatura cinetica", digits: 1, lowerIsBetter: true },
];

function TelemetryBar({ baseline, current }: { baseline: StudyTelemetry | null; current: StudyTelemetry | null }) {
  return (
    <div className="flex shrink-0 gap-2 overflow-x-auto border-b border-[#e9edeb] bg-white px-3 py-1.5">
      {METRICS.map((metric) => {
        const value = current?.[metric.key];
        const from = baseline?.[metric.key];
        const delta = value !== undefined && from !== undefined ? value - from : null;
        const worse = delta !== null && (metric.lowerIsBetter ? delta > 0.02 : metric.key === "di" ? Math.abs(value ?? 0) > Math.abs(from ?? 0) + 0.15 : false);
        const better = delta !== null && metric.lowerIsBetter && delta < -0.02;
        const tone = worse ? "text-rose-700" : better ? "text-[#1d5c4b]" : "text-slate-500";
        return (
          <div key={metric.key} className="min-w-[88px]">
            <p className="text-[10px] text-slate-400">{metric.label}</p>
            <p className="text-[13px] font-semibold tabular-nums">{value === undefined ? "—" : formatNum(value, metric.digits)}</p>
            <p className={`text-[10px] tabular-nums ${tone}`}>
              {delta === null ? "" : `${delta > 0 ? "+" : ""}${formatNum(delta, metric.digits)}`}
            </p>
          </div>
        );
      })}
    </div>
  );
}
