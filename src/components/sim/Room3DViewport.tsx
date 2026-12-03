"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Box, Columns2, LocateFixed, Maximize2, Minimize2, Minus, Plus, Radiation, RotateCcw, RotateCw, Ruler, ScanLine, User } from "lucide-react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { formatNum } from "@/lib/number";
import { clampTechnique } from "@/lib/rxGeometry";
import { PLAN_LAYER, ROOM_ONLY_LAYER, SIDE_LAYER } from "@/lib/room3dEquipment";
import type { Technique } from "@/types/rx";
import { createRoomScene, type RoomMode } from "@/components/sim/roomScene";
import { patientRigKey } from "@/lib/room3dPatientGlb";

const PAD = 10;
const GAP = 10;
const ROOM_CLEAR = 0xe9eeeb;
const PLAN_CLEAR = 0xf7f9f8;

type ViewMode = "split" | "3d" | "plan";
type Rect = { x: number; y: number; w: number; h: number };

type RoomFrames = {
  width: number;
  height: number;
  compact: boolean;
  view: ViewMode;
  main: Rect | null;
  axial: Rect | null;
  side: Rect | null;
};

/** Rettangoli in coordinate CSS (y dall'alto). La conversione WebGL avviene al momento del disegno. */
function layoutOf(width: number, height: number, requested: ViewMode | null, feed: boolean): RoomFrames {
  const compact = width < 640 || height < 380;
  const view: ViewMode = feed ? "3d" : (requested ?? (compact ? "3d" : "split"));
  const pad = feed ? 0 : PAD;
  const innerW = Math.max(1, width - pad * 2);
  const innerH = Math.max(1, height - pad * 2);
  const base = { width, height, compact, view };

  if (view === "3d") {
    return { ...base, main: { x: pad, y: pad, w: innerW, h: innerH }, axial: null, side: null };
  }
  if (view === "plan") {
    if (width / height >= 1.15) {
      const half = Math.floor((innerW - GAP) / 2);
      return {
        ...base,
        main: null,
        axial: { x: pad, y: pad, w: half, h: innerH },
        side: { x: pad + half + GAP, y: pad, w: innerW - half - GAP, h: innerH },
      };
    }
    const half = Math.floor((innerH - GAP) / 2);
    return {
      ...base,
      main: null,
      axial: { x: pad, y: pad, w: innerW, h: half },
      side: { x: pad, y: pad + half + GAP, w: innerW, h: innerH - half - GAP },
    };
  }
  if (width >= 860 && width / height >= 1.3) {
    const colW = Math.round(Math.min(Math.max(width * 0.3, 240), 380));
    const mainW = innerW - colW - GAP;
    const half = Math.floor((innerH - GAP) / 2);
    return {
      ...base,
      main: { x: pad, y: pad, w: mainW, h: innerH },
      axial: { x: pad + mainW + GAP, y: pad, w: colW, h: half },
      side: { x: pad + mainW + GAP, y: pad + half + GAP, w: colW, h: innerH - half - GAP },
    };
  }
  const topH = Math.round(Math.min(Math.max(innerH * 0.36, 140), 240));
  const half = Math.floor((innerW - GAP) / 2);
  return {
    ...base,
    main: { x: pad, y: pad + topH + GAP, w: innerW, h: innerH - topH - GAP },
    axial: { x: pad, y: pad, w: half, h: topH },
    side: { x: pad + half + GAP, y: pad, w: innerW - half - GAP, h: topH },
  };
}

type OrthoSpans = {
  axialRight: number;
  axialUp: number;
  sideRight: number;
  sideUp: number;
  axialCenter: THREE.Vector3;
  sideCenter: THREE.Vector3;
  axialHeight: number;
};

function orthoSpans(supine: boolean, sidCm: number): OrthoSpans {
  const reach = Math.min(Math.max(sidCm, 90), 200);
  if (supine) {
    const x0 = -78;
    const x1 = 78;
    const z0 = -110;
    const z1 = 150;
    const y0 = 70;
    const y1 = 78 + reach + 22;
    return {
      axialRight: x1 - x0,
      axialUp: z1 - z0,
      sideRight: z1 - z0,
      sideUp: y1 - y0,
      axialCenter: new THREE.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2),
      sideCenter: new THREE.Vector3(0, (y0 + y1) / 2, (z0 + z1) / 2),
      axialHeight: y1 + 48,
    };
  }
  const x0 = -34;
  const x1 = 48;
  const z0 = -(reach + 30);
  const z1 = 24;
  const y0 = -4;
  const y1 = 196;
  return {
    axialRight: x1 - x0,
    axialUp: z1 - z0,
    sideRight: z1 - z0,
    sideUp: y1 - y0,
    axialCenter: new THREE.Vector3((x0 + x1) / 2, 0, (z0 + z1) / 2),
    sideCenter: new THREE.Vector3(0, (y0 + y1) / 2, (z0 + z1) / 2),
    axialHeight: 246,
  };
}

/** Semialtezza in cm che fa entrare la campata nel riquadro con un margine. */
function orthoHalfHeight(widthPx: number, heightPx: number, spanRight: number, spanUp: number) {
  const aspect = widthPx / Math.max(1, heightPx);
  const margin = 1.18;
  return Math.max((spanUp * margin) / 2, (spanRight * margin) / 2 / Math.max(0.01, aspect));
}

function fitOrtho(camera: THREE.OrthographicCamera, rect: Rect, spanRight: number, spanUp: number) {
  const halfH = orthoHalfHeight(rect.w, rect.h, spanRight, spanUp);
  const halfW = halfH * (rect.w / Math.max(1, rect.h));
  camera.left = -halfW;
  camera.right = halfW;
  camera.top = halfH;
  camera.bottom = -halfH;
  camera.updateProjectionMatrix();
}

function placeOrtho(axial: THREE.OrthographicCamera, side: THREE.OrthographicCamera, spans: OrthoSpans) {
  const a = spans.axialCenter;
  axial.position.set(a.x, spans.axialHeight, a.z);
  axial.up.set(0, 0, -1);
  axial.lookAt(a.x, 0, a.z);
  const s = spans.sideCenter;
  side.position.set(230, s.y, s.z);
  side.up.set(0, 1, 0);
  side.lookAt(0, s.y, s.z);
}

type CameraPreset = "clinical" | "patient" | "tube" | "detector" | "room";
type CameraCommand =
  | { kind: "preset"; preset: CameraPreset }
  | { kind: "orbit"; angle: number }
  | { kind: "zoom"; factor: number }
  | { kind: "center" };
type Pose = { position: THREE.Vector3; target: THREE.Vector3 };

/** Pose di camera relative al torace del paziente, così seguono centratura e decubito. */
function presetPose(preset: CameraPreset, supine: boolean, focus: THREE.Vector3): Pose {
  const at = (x: number, y: number, z: number) => focus.clone().add(new THREE.Vector3(x, y, z));
  if (preset === "clinical") {
    return supine
      ? { position: at(110, 86, 78), target: at(0, 6, 0) }
      : { position: at(118, 42, -64), target: at(0, 6, 6) };
  }
  if (preset === "tube") {
    return supine
      ? { position: at(34, 150, 74), target: at(0, 6, 0) }
      : { position: at(44, 28, -205), target: at(0, 0, -10) };
  }
  if (preset === "detector") {
    return supine
      ? { position: at(0, 120, 8), target: at(0, 0, 0) }
      : { position: at(18, 6, 72), target: at(0, 0, 0) };
  }
  if (preset === "room") {
    return supine
      ? { position: new THREE.Vector3(170, 190, -160), target: new THREE.Vector3(-10, 100, 0) }
      : { position: new THREE.Vector3(190, 176, -160), target: new THREE.Vector3(-10, 116, -20) };
  }
  return supine
    ? { position: at(84, 64, 54), target: at(0, 4, -4) }
    : { position: at(78, 22, -82), target: at(0, 0, -6) };
}

const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

function inside(rect: Rect | null, x: number, y: number) {
  return Boolean(rect && x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h);
}

export function Room3DViewport({
  technique: incoming,
  roomMode,
  variant = "full",
  fullscreen = false,
  onToggleFullscreen,
}: {
  technique: Technique;
  roomMode?: RoomMode;
  variant?: "full" | "feed";
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
}) {
  const technique = useMemo(() => clampTechnique(incoming), [incoming]);
  const feed = variant === "feed";
  const hostRef = useRef<HTMLDivElement>(null);
  const techniqueRef = useRef(technique);
  const modeRef = useRef<RoomMode>(roomMode ?? "training");
  const landmarksRef = useRef(true);
  const fieldLightRef = useRef(true);
  const [landmarksOn, setLandmarksOn] = useState(true);
  const [fieldLight, setFieldLight] = useState(true);
  const commandsRef = useRef<CameraCommand[]>([]);
  const [activePreset, setActivePreset] = useState<CameraPreset | null>("patient");
  const [touched, setTouched] = useState(false);
  const chooseCamera = (preset: CameraPreset) => {
    setRequestedView(preset === "room" ? "3d" : "split");
    send({ kind: "preset", preset });
  };
  const send = (command: CameraCommand) => {
    commandsRef.current.push(command);
    setActivePreset(command.kind === "preset" ? command.preset : null);
  };
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const [requestedView, setRequestedView] = useState<ViewMode | null>(null);
  const [localMode, setLocalMode] = useState<RoomMode>("training");
  const [failed, setFailed] = useState(false);
  const mode = roomMode ?? localMode;

  const frames = useMemo(
    () => (size ? layoutOf(size.w, size.h, requestedView, feed) : null),
    [size, requestedView, feed],
  );
  const framesRef = useRef<RoomFrames | null>(frames);

  useEffect(() => {
    techniqueRef.current = technique;
  }, [technique]);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    framesRef.current = frames;
  }, [frames]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const measure = () => {
      const w = Math.round(host.clientWidth);
      const h = Math.round(host.clientHeight);
      if (w < 2 || h < 2) return;
      setSize((prev) => (prev && prev.w === w && prev.h === h ? prev : { w, h }));
    };
    const observer = new ResizeObserver(() => measure());
    observer.observe(host);
    const onFullscreen = () => {
      measure();
      requestAnimationFrame(measure);
    };
    document.addEventListener("fullscreenchange", onFullscreen);

    let renderer: THREE.WebGLRenderer;
    let room: ReturnType<typeof createRoomScene>;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
      room = createRoomScene(renderer);
    } catch {
      document.removeEventListener("fullscreenchange", onFullscreen);
      observer.disconnect();
      queueMicrotask(() => setFailed(true));
      return;
    }

    renderer.setClearColor(ROOM_CLEAR, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.autoClear = false;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, feed ? 1.25 : 2));
    renderer.domElement.className = "absolute inset-0 block h-full w-full";
    renderer.domElement.style.touchAction = "none";
    host.prepend(renderer.domElement);

    const main = new THREE.PerspectiveCamera(44, 1, 2, 2500);
    const axial = new THREE.OrthographicCamera(-120, 120, 120, -120, 1, 2200);
    const side = new THREE.OrthographicCamera(-120, 120, 120, -120, 1, 2200);
    main.layers.enable(1);
    main.layers.enable(ROOM_ONLY_LAYER);
    axial.layers.enable(PLAN_LAYER);
    side.layers.enable(1);
    side.layers.enable(PLAN_LAYER);
    side.layers.enable(SIDE_LAYER);

    const controls = new OrbitControls(main, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.1;
    controls.rotateSpeed = 0.65;
    controls.zoomSpeed = 0.9;
    controls.panSpeed = 0.8;
    controls.zoomToCursor = true;
    controls.minDistance = 40;
    controls.maxDistance = 520;
    controls.minPolarAngle = 0.12;
    controls.maxPolarAngle = Math.PI * 0.5;
    controls.enablePan = !feed;
    controls.enableZoom = !feed;
    controls.enableRotate = !feed;

    room.update(techniqueRef.current, modeRef.current, {
      landmarks: landmarksRef.current,
      fieldLight: fieldLightRef.current,
    });
    const initial = presetPose("patient", techniqueRef.current.decubitus === "SUPINO", room.patientFocus());
    main.position.copy(initial.position);
    controls.target.copy(initial.target);
    controls.update();

    let dirty = true;
    let tween: { from: Pose; to: Pose; start: number; duration: number } | null = null;
    const startTween = (to: Pose, duration = 650) => {
      tween = {
        from: { position: main.position.clone(), target: controls.target.clone() },
        to,
        start: performance.now(),
        duration,
      };
    };
    controls.addEventListener("change", () => {
      dirty = true;
      const t = controls.target;
      t.set(THREE.MathUtils.clamp(t.x, -170, 170), THREE.MathUtils.clamp(t.y, 10, 230), THREE.MathUtils.clamp(t.z, -170, 160));
    });
    controls.addEventListener("start", () => {
      tween = null;
      setActivePreset(null);
      setTouched(true);
    });

    const raycaster = new THREE.Raycaster();
    raycaster.layers.mask = main.layers.mask;
    const focusAt = (event: MouseEvent) => {
      const rect = framesRef.current?.main;
      if (feed || !rect || !inside(rect, event.offsetX, event.offsetY)) return;
      const ndc = new THREE.Vector2(
        ((event.offsetX - rect.x) / rect.w) * 2 - 1,
        -((event.offsetY - rect.y) / rect.h) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, main);
      const hit = raycaster.intersectObjects(room.scene.children, true).find((item) => item.object.visible);
      if (!hit) return;
      const offset = main.position.clone().sub(controls.target).multiplyScalar(0.75);
      startTween({ position: hit.point.clone().add(offset), target: hit.point.clone() });
      setActivePreset(null);
      setTouched(true);
    };
    renderer.domElement.addEventListener("dblclick", focusAt);
    const gate = (event: PointerEvent | WheelEvent) => {
      controls.enabled = !feed && inside(framesRef.current?.main ?? null, event.offsetX, event.offsetY);
    };
    renderer.domElement.addEventListener("pointerdown", gate, true);
    renderer.domElement.addEventListener("wheel", gate, { capture: true, passive: true });

    let lastTechnique: Technique | null = null;
    let lastMode: RoomMode | null = null;
    let lastFlags = "";
    let lastFrames: RoomFrames | null = null;
    let shadowKey = "";

    renderer.setAnimationLoop(() => {
      const layout = framesRef.current;
      if (!layout) return;
      const current = techniqueRef.current;
      const currentMode = modeRef.current;
      const supine = current.decubitus === "SUPINO";

      if (layout !== lastFrames) {
        renderer.setSize(layout.width, layout.height, false);
        lastFrames = layout;
        lastTechnique = null;
        dirty = true;
      }

      const flags = `${landmarksRef.current}|${fieldLightRef.current}|${patientRigKey()}|${room.rigKind()}`;
      if (current !== lastTechnique || currentMode !== lastMode || flags !== lastFlags) {
        lastFlags = flags;
        room.update(current, currentMode, { landmarks: landmarksRef.current, fieldLight: fieldLightRef.current });
        renderer.domElement.dataset.patientRig = room.rigKind();
        const spans = orthoSpans(supine, current.dff);
        placeOrtho(axial, side, spans);
        if (layout.axial) fitOrtho(axial, layout.axial, spans.axialRight, spans.axialUp);
        if (layout.side) fitOrtho(side, layout.side, spans.sideRight, spans.sideUp);
        if (layout.main) {
          main.aspect = layout.main.w / Math.max(1, layout.main.h);
          main.updateProjectionMatrix();
        }
        const nextShadow = [
          current.decubitus,
          current.projection,
          current.dff,
          current.patientRotationDeg,
          current.centeringOffsetXCm,
          current.centeringOffsetYCm,
          current.tubeAngulationCCDeg,
          current.tubeAngulationMLDeg,
          current.shouldersRolledForward,
          currentMode,
          patientRigKey(),
          room.rigKind(),
        ].join("|");
        if (nextShadow !== shadowKey) {
          renderer.shadowMap.needsUpdate = true;
          shadowKey = nextShadow;
        }
        if (lastTechnique && lastTechnique.decubitus !== current.decubitus) {
          commandsRef.current.push({ kind: "preset", preset: "patient" });
        }
        lastTechnique = current;
        lastMode = currentMode;
        dirty = true;
      }

      const command = commandsRef.current.shift();
      if (command) {
        const target = tween ? tween.to.target.clone() : controls.target.clone();
        const position = tween ? tween.to.position.clone() : main.position.clone();
        if (command.kind === "preset") {
          startTween(presetPose(command.preset, supine, room.patientFocus()));
        } else if (command.kind === "orbit") {
          const offset = position.sub(target).applyAxisAngle(new THREE.Vector3(0, 1, 0), command.angle);
          startTween({ position: target.clone().add(offset), target }, 420);
        } else if (command.kind === "zoom") {
          const offset = position.sub(target);
          const length = THREE.MathUtils.clamp(offset.length() * command.factor, controls.minDistance, controls.maxDistance);
          startTween({ position: target.clone().add(offset.setLength(length)), target }, 320);
        } else {
          const focus = room.patientFocus();
          const offset = position.sub(target);
          startTween({ position: focus.clone().add(offset), target: focus });
        }
      }
      if (tween) {
        const k = Math.min(1, (performance.now() - tween.start) / tween.duration);
        const e = easeInOut(k);
        main.position.lerpVectors(tween.from.position, tween.to.position, e);
        controls.target.lerpVectors(tween.from.target, tween.to.target, e);
        if (k >= 1) tween = null;
        dirty = true;
      }
      if (controls.update()) dirty = true;
      if (!dirty) return;
      dirty = false;

      renderer.setScissorTest(false);
      renderer.setClearColor(ROOM_CLEAR, 1);
      renderer.setViewport(0, 0, layout.width, layout.height);
      renderer.clear(true, true, true);
      renderer.setScissorTest(true);
      const paint = (rect: Rect | null, camera: THREE.Camera, clear: number) => {
        if (!rect) return;
        const y = layout.height - rect.y - rect.h;
        renderer.setViewport(rect.x, y, rect.w, rect.h);
        renderer.setScissor(rect.x, y, rect.w, rect.h);
        renderer.setClearColor(clear, 1);
        renderer.clear(true, true, true);
        renderer.render(room.scene, camera);
      };
      paint(layout.main, main, ROOM_CLEAR);
      paint(layout.axial, axial, PLAN_CLEAR);
      paint(layout.side, side, PLAN_CLEAR);
    });

    return () => {
      renderer.setAnimationLoop(null);
      document.removeEventListener("fullscreenchange", onFullscreen);
      observer.disconnect();
      renderer.domElement.removeEventListener("pointerdown", gate, true);
      renderer.domElement.removeEventListener("wheel", gate, true);
      renderer.domElement.removeEventListener("dblclick", focusAt);
      controls.dispose();
      room.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [feed]);

  const supine = technique.decubitus === "SUPINO";
  const spans = orthoSpans(supine, technique.dff);
  const rotation = formatNum(technique.patientRotationDeg, 0);
  const signedRotation = technique.patientRotationDeg > 0 ? `+${rotation}` : rotation;
  const cc = formatNum(technique.tubeAngulationCCDeg, 0);
  const scale = (rect: Rect, right: number, up: number) => rect.h / (2 * orthoHalfHeight(rect.w, rect.h, right, up));

  const view = frames?.view ?? (requestedView ?? "split");
  return (
    <div className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-[#e9eeeb]">
      {!feed ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-2.5 pt-2.5">
          <div className="flex rounded-full bg-white p-1 shadow-[0_1px_2px_rgba(20,26,24,0.05)]">
            <ViewButton active={view === "split"} onClick={() => setRequestedView("split")} icon={<Columns2 size={14} />}>
              Combinata
            </ViewButton>
            <ViewButton active={view === "3d"} onClick={() => setRequestedView("3d")} icon={<Box size={14} />}>
              3D
            </ViewButton>
            <ViewButton active={view === "plan"} onClick={() => setRequestedView("plan")} icon={<Ruler size={14} />}>
              Planning
            </ViewButton>
          </div>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            {roomMode ? (
              <span className="hidden items-center gap-2 rounded-full bg-white px-3 py-1.5 text-[12px] font-medium text-[#141a18] shadow-[0_1px_2px_rgba(20,26,24,0.05)] sm:inline-flex">
                <span className={`h-2 w-2 rounded-full ${roomMode === "training" ? "bg-[#1d5c4b]" : "bg-[#e8a33d]"}`} />
                {roomMode === "training" ? "Fantoccio didattico · anatomia visibile" : "Paziente in sala · reperi di superficie"}
              </span>
            ) : (
              <div className="flex rounded-full bg-white p-1">
                <ViewButton active={mode === "training"} onClick={() => setLocalMode("training")}>Training</ViewButton>
                <ViewButton active={mode === "exam"} onClick={() => setLocalMode("exam")}>Esame</ViewButton>
              </div>
            )}
            {onToggleFullscreen ? (
              <button
                type="button"
                onClick={onToggleFullscreen}
                aria-pressed={fullscreen}
                aria-label={fullscreen ? "Esci da schermo intero" : "Schermo intero"}
                title={fullscreen ? "Esci da schermo intero (Esc)" : "Schermo intero"}
                className="flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-[12px] font-medium text-[#141a18] shadow-[0_1px_2px_rgba(20,26,24,0.05)]"
              >
                {fullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                Schermo intero
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
      <div
        ref={hostRef}
        tabIndex={feed ? undefined : 0}
        aria-label="Sala 3D: frecce per ruotare, più e meno per lo zoom, C per centrare sul paziente"
        onKeyDown={(event) => {
          if (feed) return;
          const command: CameraCommand | null =
            event.key === "ArrowLeft"
              ? { kind: "orbit", angle: -Math.PI / 12 }
              : event.key === "ArrowRight"
                ? { kind: "orbit", angle: Math.PI / 12 }
                : event.key === "+" || event.key === "=" || event.key === "ArrowUp"
                  ? { kind: "zoom", factor: 0.82 }
                  : event.key === "-" || event.key === "ArrowDown"
                    ? { kind: "zoom", factor: 1.22 }
                    : event.key.toLowerCase() === "c"
                      ? { kind: "center" }
                      : null;
          if (!command) return;
          event.preventDefault();
          send(command);
        }}
        className="relative min-h-0 flex-1 outline-none focus-visible:ring-2 focus-visible:ring-[#1d5c4b]/40"
      >
        {failed ? (
          <p className="flex h-full items-center justify-center px-6 text-center text-sm text-[#5b6661]">
            La sala 3D richiede WebGL, che questo browser non mette a disposizione.
          </p>
        ) : null}

        {frames?.axial ? (
          <PlanFrame
            rect={frames.axial}
            title="Vista dall'alto"
            subtitle="Piano assiale"
            chips={[`Rotazione ${signedRotation}°`, `SID ${formatNum(technique.dff, 0)} cm`]}
            degrees={technique.patientRotationDeg}
            pxPerCm={scale(frames.axial, spans.axialRight, spans.axialUp)}
          />
        ) : null}
        {frames?.side ? (
          <PlanFrame
            rect={frames.side}
            title="Vista laterale"
            subtitle="Piano sagittale"
            chips={[`CC ${cc}°`, `ML ${formatNum(technique.tubeAngulationMLDeg, 0)}°`]}
            degrees={technique.tubeAngulationCCDeg}
            tilt
            pxPerCm={scale(frames.side, spans.sideRight, spans.sideUp)}
          />
        ) : null}

        {frames?.main && !feed ? (
          <div
            className="pointer-events-none absolute rounded-[22px] ring-1 ring-black/5"
            style={{ left: frames.main.x, top: frames.main.y, width: frames.main.w, height: frames.main.h }}
          >
            {!touched ? (
              <p className="absolute top-3 left-3 max-w-[calc(100%-80px)] rounded-full bg-white/90 px-3 py-1.5 text-[11.5px] text-[#5b6661] shadow-[0_2px_10px_rgba(20,26,24,0.06)] backdrop-blur">
                {frames.compact
                  ? "Un dito ruota · due dita per zoom e spostamento"
                  : "Trascina per ruotare · rotella per lo zoom · tasto destro sposta · doppio clic centra"}
              </p>
            ) : null}
            <div className={`pointer-events-auto absolute right-3 flex flex-col ${frames.compact ? "top-3" : "top-1/2 -translate-y-1/2"} items-center gap-0.5 rounded-full bg-white/92 p-1 shadow-[0_4px_18px_rgba(20,26,24,0.1)] backdrop-blur`}>
              <NavButton label="Avvicina" onClick={() => send({ kind: "zoom", factor: 0.72 })}><Plus size={16} /></NavButton>
              <NavButton label="Allontana" onClick={() => send({ kind: "zoom", factor: 1.38 })}><Minus size={16} /></NavButton>
              <span className="my-0.5 h-px w-5 bg-[#e3e8e5]" />
              <NavButton label="Ruota a sinistra" onClick={() => send({ kind: "orbit", angle: -Math.PI / 8 })}><RotateCcw size={15} /></NavButton>
              <NavButton label="Ruota a destra" onClick={() => send({ kind: "orbit", angle: Math.PI / 8 })}><RotateCw size={15} /></NavButton>
              <span className="my-0.5 h-px w-5 bg-[#e3e8e5]" />
              <NavButton label="Centra sul paziente" onClick={() => send({ kind: "center" })}><LocateFixed size={15} /></NavButton>
            </div>
            <p className={`pointer-events-none absolute left-1/2 z-10 max-w-[calc(100%-9rem)] -translate-x-1/2 truncate rounded-full bg-[#141a18]/82 px-3 py-1 text-[11px] font-medium text-white tabular-nums ${touched ? "top-3" : "top-12"}`}>
              SID {formatNum(technique.dff, 0)} cm · Campo {formatNum(technique.collW, 0)}×{formatNum(technique.collH, 0)} cm · CC {cc}° ML {formatNum(technique.tubeAngulationMLDeg, 0)}° · {technique.projection}
            </p>
            <div className="pointer-events-none absolute bottom-3 left-3 flex max-w-[calc(100%-72px)]">
              <div className="pointer-events-auto flex max-w-full flex-wrap gap-1 rounded-2xl bg-white/92 p-1 shadow-[0_4px_18px_rgba(20,26,24,0.1)] backdrop-blur">
                <PresetButton active={activePreset === "clinical"} onClick={() => chooseCamera("clinical")}>3/4</PresetButton>
                <PresetButton active={activePreset === "patient"} onClick={() => chooseCamera("patient")} icon={<User size={14} />}>Paziente</PresetButton>
                <PresetButton active={activePreset === "tube"} onClick={() => chooseCamera("tube")} icon={<Radiation size={14} />}>Tubo</PresetButton>
                <PresetButton active={activePreset === "detector"} onClick={() => chooseCamera("detector")} icon={<ScanLine size={14} />}>Stativo</PresetButton>
                <PresetButton active={requestedView === "plan"} onClick={() => setRequestedView("plan")}>Top / Side</PresetButton>
                <PresetButton active={false} onClick={() => chooseCamera("patient")}>Reset</PresetButton>
                <PresetButton active={fieldLight} onClick={() => { const next = !fieldLightRef.current; fieldLightRef.current = next; setFieldLight(next); }}>Luce campo</PresetButton>
                {mode === "training" ? (
                  <PresetButton active={landmarksOn} onClick={() => { const next = !landmarksRef.current; landmarksRef.current = next; setLandmarksOn(next); }}>Reperi</PresetButton>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        {feed && frames ? (
          <div className="pointer-events-none absolute top-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-[#141a18]/80 px-2.5 py-1 text-[11px] font-medium text-white">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#ef4444]" />
            Telecamera sala
          </div>
        ) : null}

      </div>
    </div>
  );
}

function ViewButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon?: ReactNode;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`flex h-8 items-center gap-1.5 rounded-full px-3 text-[12px] font-medium transition-colors ${
        active ? "bg-[#141a18] text-white" : "text-[#5b6661] hover:text-[#141a18]"
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

function PlanFrame({
  rect,
  title,
  subtitle,
  chips,
  degrees,
  tilt = false,
  pxPerCm,
}: {
  rect: Rect;
  title: string;
  subtitle: string;
  chips: string[];
  degrees: number;
  tilt?: boolean;
  pxPerCm: number;
}) {
  const barCm = pxPerCm * 50 > rect.w * 0.4 ? 20 : 50;
  return (
    <div
      className="pointer-events-none absolute overflow-hidden rounded-[22px] ring-1 ring-[#dfe5e2]"
      style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h }}
    >
      <div className="absolute top-2.5 left-2.5 flex items-center gap-2 rounded-full bg-white/90 py-1 pr-3 pl-1 shadow-[0_2px_10px_rgba(20,26,24,0.06)] backdrop-blur">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-[#e6f1ec]">
          <MiniArc degrees={degrees} tilt={tilt} />
        </span>
        <span className="text-[12px] leading-none font-semibold text-[#141a18]">{title}</span>
        <span className="hidden text-[11px] leading-none text-[#7b8681] min-[420px]:inline">{subtitle}</span>
      </div>
      <div className="absolute right-2.5 bottom-2.5 flex flex-wrap justify-end gap-1">
        {chips.map((chip) => (
          <span key={chip} className="rounded-full bg-[#141a18]/85 px-2 py-0.5 font-mono text-[10.5px] text-white tabular-nums">
            {chip}
          </span>
        ))}
      </div>
      <div className="absolute bottom-3 left-3 flex flex-col gap-1">
        <span className="text-[10px] font-medium text-[#5b6661]">{barCm} cm</span>
        <span className="h-1.5 border-x-2 border-b-2 border-[#1d5c4b]" style={{ width: Math.max(12, barCm * pxPerCm) }} />
      </div>
    </div>
  );
}

function MiniArc({ degrees, tilt }: { degrees: number; tilt: boolean }) {
  const clamped = Math.max(tilt ? -30 : -40, Math.min(tilt ? 30 : 40, degrees));
  const rad = tilt ? (clamped * Math.PI) / 180 : ((90 - clamped) * Math.PI) / 180;
  const x = 9 + (tilt ? Math.sin(rad) * 6 : Math.cos(rad) * 6);
  const y = 14 - (tilt ? Math.cos(rad) * 6 : Math.sin(rad) * 6);
  return (
    <svg width="16" height="16" viewBox="0 0 18 18" aria-hidden className="shrink-0">
      <path d="M3 14 A6 6 0 0 1 15 14" fill="none" stroke="#9bb8ad" strokeWidth="1.4" />
      <line x1="9" y1="4" x2="9" y2="14" stroke="#9bb8ad" strokeDasharray="1.5 1.5" strokeWidth="1.2" />
      <line x1="9" y1="14" x2={x} y2={y} stroke="#1d5c4b" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function PresetButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon?: ReactNode;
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
      <span className="hidden sm:inline">{children}</span>
    </button>
  );
}

function NavButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="grid h-8 w-8 place-items-center rounded-full text-[#3d4743] transition-colors hover:bg-[#141a18] hover:text-white"
    >
      {children}
    </button>
  );
}
