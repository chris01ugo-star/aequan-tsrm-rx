"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RADIOLOGICAL_ATLAS } from "@/data/radiologicalAtlas";
import {
  describeProjectiveGeometry,
  districtAnatomy,
  type AnatomyPart,
  type AnatomyShape,
  type DistrictAnatomyModel,
} from "@/data/anatomy3dDistricts";
import type { BodyDistrict, Projection, Respiration } from "@/types/rx";

const DETECTOR_Z = 0.26;
const BONE = 0xe7d8c4;
const SOFT = 0xcbbba8;

export type AnatomyPose = {
  district: BodyDistrict;
  projection: Projection;
  obliquityDeg: number;
  angleCC: number;
  angleML: number;
  respiration: Respiration;
  weightKg: number;
  referenceKg: number;
  dffCm: number;
  collW: number;
  collH: number;
  activeId: string | null;
};

type CameraMode = "beam" | "clinical" | "lateral" | "orbit";

const LABEL = new Map(RADIOLOGICAL_ATLAS.map((entry) => [entry.id, entry.label]));

export function DistrictAnatomy3D({ pose, onSelect }: { pose: AnatomyPose; onSelect: (id: string) => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const poseRef = useRef(pose);
  const onSelectRef = useRef(onSelect);
  const [cameraMode, setCameraMode] = useState<CameraMode>("clinical");
  const [beamOn, setBeamOn] = useState(true);
  const cameraModeRef = useRef(cameraMode);
  const beamOnRef = useRef(beamOn);

  useEffect(() => {
    poseRef.current = pose;
  }, [pose]);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);
  useEffect(() => {
    cameraModeRef.current = cameraMode;
  }, [cameraMode]);
  useEffect(() => {
    beamOnRef.current = beamOn;
  }, [beamOn]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const model = districtAnatomy(poseRef.current.district);
    const canvas = document.createElement("canvas");
    canvas.className = "block h-full w-full";
    canvas.style.touchAction = "none";
    host.prepend(canvas);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: "low-power" });
    } catch {
      canvas.remove();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setClearColor(0x101614, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xf6f3ee, 0x1c3330, 1.15));
    const key = new THREE.DirectionalLight(0xfff8f0, 0.85);
    key.position.set(-0.4, 0.8, 0.6);
    scene.add(key);

    const patient = new THREE.Group();
    scene.add(patient);
    const built = buildDistrict(model, patient);

    const detector = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.56),
      new THREE.MeshStandardMaterial({ color: 0x1a2622, roughness: 0.85, metalness: 0 }),
    );
    detector.position.set(0, 0, DETECTOR_Z);
    scene.add(detector);
    const detectorEdge = new THREE.LineSegments(
      new THREE.EdgesGeometry(detector.geometry),
      new THREE.LineBasicMaterial({ color: 0x1d5c4b }),
    );
    detector.add(detectorEdge);

    const beamGeo = new THREE.BufferGeometry();
    const beamPositions = new Float32Array(18 * 3);
    beamGeo.setAttribute("position", new THREE.BufferAttribute(beamPositions, 3));
    beamGeo.setDrawRange(0, 16);
    const beam = new THREE.LineSegments(beamGeo, new THREE.LineBasicMaterial({ color: 0x8fb5a8 }));
    scene.add(beam);
    const rayGeo = new THREE.BufferGeometry();
    const rayPositions = new Float32Array(6);
    rayGeo.setAttribute("position", new THREE.BufferAttribute(rayPositions, 3));
    const ray = new THREE.Line(rayGeo, new THREE.LineBasicMaterial({ color: 0x1d5c4b }));
    scene.add(ray);
    const sourceMark = new THREE.Mesh(
      new THREE.SphereGeometry(0.02, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0x1d5c4b, roughness: 0.4 }),
    );
    scene.add(sourceMark);

    const camera = new THREE.PerspectiveCamera(32, 1, 0.02, 12);
    const orbit = { azimuth: 0.62, polar: 1.02, radius: model.orbitRadius };
    const target = new THREE.Vector3();
    const desiredTarget = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const source = new THREE.Vector3();
    const hit = new THREE.Vector3(0, 0, DETECTOR_Z);
    const forward = new THREE.Vector3();
    const offset = new THREE.Vector3();
    const world = new THREE.Vector3();
    const ndc = new THREE.Vector2();
    const raycaster = new THREE.Raycaster();

    let disposed = false;
    const abort = new AbortController();
    void loadOptionalGlb(model, patient, built.procedural, abort.signal);

    const resize = () => {
      const width = Math.max(1, host.clientWidth);
      const height = Math.max(1, host.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    let dragging = false;
    let moved = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (event: PointerEvent) => {
      dragging = true;
      moved = false;
      lastX = event.clientX;
      lastY = event.clientY;
      canvas.setPointerCapture(event.pointerId);
    };
    const onPointerMove = (event: PointerEvent) => {
      if (!dragging) return;
      const dx = event.clientX - lastX;
      const dy = event.clientY - lastY;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      lastX = event.clientX;
      lastY = event.clientY;
      if (cameraModeRef.current !== "orbit") {
        cameraModeRef.current = "orbit";
        setCameraMode("orbit");
      }
      orbit.azimuth -= dx * 0.008;
      orbit.polar = Math.min(2.6, Math.max(0.25, orbit.polar + dy * 0.008));
    };
    const onPointerUp = (event: PointerEvent) => {
      dragging = false;
      if (moved) return;
      const rect = canvas.getBoundingClientRect();
      ndc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      patient.updateWorldMatrix(true, true);
      const hits = raycaster.intersectObjects(built.markers, false);
      const id = hits[0]?.object.userData.atlasId as string | undefined;
      if (id) onSelectRef.current(id);
    };
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (cameraModeRef.current === "beam") cameraModeRef.current = "orbit";
      orbit.radius = Math.min(3.2, Math.max(0.18, orbit.radius * (event.deltaY > 0 ? 1.08 : 0.92)));
    };
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    const tick = () => {
      if (disposed) return;
      const current = poseRef.current;
      const yaw = projectionYaw(current.projection) + THREE.MathUtils.degToRad(current.obliquityDeg);
      patient.rotation.y = yaw;
      const breath = current.district === "torace" ? breathGain(current.respiration) : 0;
      const habitus = Math.min(1.65, Math.max(0.72, current.weightKg / Math.max(40, current.referenceKg)));
      let lungY = 1;
      for (const mesh of built.animated) {
        const role = mesh.userData.breath as string | undefined;
        const base = mesh.userData.baseScale as THREE.Vector3;
        const basePos = mesh.userData.basePos as THREE.Vector3;
        if (role === "lung") {
          mesh.scale.set(base.x * (1 + breath * 0.08), base.y * (1 + breath * 0.22), base.z * (1 + breath * 0.1));
          lungY = mesh.scale.y / Math.max(0.001, base.y);
        } else if (role === "cage") {
          mesh.scale.set(base.x * (1 + breath * 0.05), base.y * (1 + breath * 0.06), base.z * (1 + breath * 0.05));
        } else if (role === "diaphragm") {
          mesh.position.set(basePos.x, basePos.y - breath * 0.045, basePos.z);
          mesh.scale.copy(base);
        } else if (mesh.userData.habitus) {
          mesh.scale.set(base.x * habitus, base.y * (0.94 + habitus * 0.06), base.z * habitus);
        }
        const ids = mesh.userData.atlasIds as string[] | undefined;
        const mat = mesh.material as THREE.MeshStandardMaterial;
        const on = Boolean(current.activeId && ids?.includes(current.activeId));
        mat.emissive.set(on ? 0x1d5c4b : 0x000000);
        mat.emissiveIntensity = on ? 0.65 : 0;
      }
      for (const marker of built.markers) {
        const on = marker.userData.atlasId === current.activeId;
        marker.scale.setScalar(on ? 1.85 : 1);
        const mat = marker.material as THREE.MeshStandardMaterial;
        mat.emissive.set(on ? 0xd7efe6 : 0x000000);
        mat.emissiveIntensity = on ? 0.8 : 0;
      }

      aimBeam(dir, current.angleCC, current.angleML);
      source.copy(hit).addScaledVector(dir, -Math.max(0.4, current.dffCm) / 100);
      writeBeam(beamPositions, rayPositions, source, hit, current.collW, current.collH);
      beamGeo.attributes.position.needsUpdate = true;
      rayGeo.attributes.position.needsUpdate = true;
      beam.visible = beamOnRef.current;
      ray.visible = beamOnRef.current;
      sourceMark.visible = beamOnRef.current;
      sourceMark.position.copy(source);

      const mode = cameraModeRef.current;
      if (mode === "clinical") {
        orbit.azimuth = 0.62;
        orbit.polar = 1.02;
        orbit.radius = model.orbitRadius;
      } else if (mode === "lateral") {
        orbit.azimuth = Math.PI / 2;
        orbit.polar = Math.PI / 2;
        orbit.radius = model.orbitRadius * 0.92;
      }
      desiredTarget.set(0, 0, 0);
      if (current.activeId && mode !== "beam") {
        const marker = built.markers.find((item) => item.userData.atlasId === current.activeId);
        if (marker) {
          marker.getWorldPosition(desiredTarget);
          orbit.radius = Math.min(orbit.radius, model.orbitRadius * 0.72);
        }
      }
      target.lerp(desiredTarget, mode === "beam" ? 1 : 0.18);

      if (mode === "beam") {
        const field = Math.max(current.collW, current.collH) / 100;
        const distance = Math.max(0.4, current.dffCm) / 100;
        camera.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(field / (2 * distance))) * 1.2, 8, 48);
        camera.position.copy(source);
        camera.up.set(0, 1, 0);
        camera.lookAt(hit);
      } else {
        camera.fov = 32;
        offset.setFromSpherical(new THREE.Spherical(orbit.radius, orbit.polar, orbit.azimuth));
        camera.position.copy(target).add(offset);
        camera.up.set(0, 1, 0);
        camera.lookAt(target);
      }
      camera.updateProjectionMatrix();
      camera.getWorldDirection(forward);
      const aligned = forward.dot(dir) > 0.98;
      host.dataset.camera = mode;
      host.dataset.aligned = aligned ? "1" : "0";
      host.dataset.lung = lungY.toFixed(3);
      host.dataset.habitus = habitus.toFixed(3);
      host.dataset.yaw = THREE.MathUtils.radToDeg(yaw).toFixed(1);
      host.dataset.cc = String(Math.round(current.angleCC));
      host.dataset.ml = String(Math.round(current.angleML));
      host.dataset.sourceZ = source.z.toFixed(3);
      host.dataset.active = current.activeId ?? "";
      placeLabel(host, labelRef.current, built.markers, camera, current.activeId, world);
      renderer.render(scene, camera);
    };
    renderer.setAnimationLoop(tick);

    return () => {
      disposed = true;
      abort.abort();
      renderer.setAnimationLoop(null);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      disposeTree(scene);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, [pose.district]);

  const geometry = describeProjectiveGeometry({
    district: pose.district,
    obliquityDeg: pose.obliquityDeg,
    angleCC: pose.angleCC,
    angleML: pose.angleML,
    dffCm: pose.dffCm,
  });

  return (
    <div ref={hostRef} className="relative h-full min-h-0 overflow-hidden bg-[#101614] text-white">
      <div className="absolute top-2 right-2 left-2 z-10 flex flex-wrap gap-1">
        <ViewButton on={cameraMode === "beam"} label="Vista fascio RX" onClick={() => setCameraMode("beam")} />
        <ViewButton on={cameraMode === "clinical"} label="3/4 Clinica" onClick={() => setCameraMode("clinical")} />
        <ViewButton on={cameraMode === "lateral"} label="Laterale / Profilo" onClick={() => setCameraMode("lateral")} />
        <ViewButton on={beamOn} label="Fascio" onClick={() => setBeamOn((value) => !value)} />
      </div>
      <div
        ref={labelRef}
        className="pointer-events-none absolute z-10 max-w-[180px] -translate-x-1/2 rounded-lg bg-[#141a18]/92 px-2 py-1 text-[11px] leading-snug shadow-lg"
      />
      <p className="pointer-events-none absolute right-2 bottom-2 left-2 z-10 rounded-xl bg-[#141a18]/88 px-2.5 py-1.5 text-[11px] leading-snug text-white/90">
        <span className="font-semibold text-[#8fc7b4]">Geometria proiettiva 3D → 2D. </span>
        {geometry}
      </p>
    </div>
  );
}

function ViewButton({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`h-7 rounded-full px-2.5 text-[11px] font-medium ${on ? "bg-[#1d5c4b] text-white" : "bg-white/90 text-[#141a18]"}`}
    >
      {label}
    </button>
  );
}

function projectionYaw(projection: Projection): number {
  if (projection === "AP") return Math.PI;
  if (projection === "LL") return Math.PI / 2;
  return 0;
}

function breathGain(respiration: Respiration): number {
  if (respiration === "INSP") return 1;
  if (respiration === "ESP") return -0.75;
  return 0.2;
}

function aimBeam(dir: THREE.Vector3, angleCC: number, angleML: number) {
  dir.set(0, 0, 1);
  dir.applyAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(-angleCC));
  dir.applyAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(angleML));
  dir.normalize();
}

function writeBeam(segments: Float32Array, rayLine: Float32Array, source: THREE.Vector3, hit: THREE.Vector3, collW: number, collH: number) {
  const halfW = Math.max(4, collW) / 200;
  const halfH = Math.max(4, collH) / 200;
  const corners: [number, number][] = [
    [-halfW, -halfH],
    [halfW, -halfH],
    [halfW, halfH],
    [-halfW, halfH],
  ];
  let offset = 0;
  const put = (x: number, y: number, z: number) => {
    segments[offset] = x;
    segments[offset + 1] = y;
    segments[offset + 2] = z;
    offset += 3;
  };
  for (let i = 0; i < 4; i += 1) {
    const [x, y] = corners[i];
    const [nx, ny] = corners[(i + 1) % 4];
    put(x, y, DETECTOR_Z);
    put(nx, ny, DETECTOR_Z);
    put(source.x, source.y, source.z);
    put(x, y, DETECTOR_Z);
  }
  rayLine[0] = source.x;
  rayLine[1] = source.y;
  rayLine[2] = source.z;
  rayLine[3] = hit.x;
  rayLine[4] = hit.y;
  rayLine[5] = hit.z;
}

function placeLabel(
  host: HTMLElement,
  label: HTMLDivElement | null,
  markers: THREE.Mesh[],
  camera: THREE.Camera,
  activeId: string | null,
  world: THREE.Vector3,
) {
  if (!label) return;
  const marker = activeId ? markers.find((item) => item.userData.atlasId === activeId) : undefined;
  const text = activeId ? LABEL.get(activeId) : undefined;
  if (!marker || !text) {
    label.style.display = "none";
    return;
  }
  marker.getWorldPosition(world);
  world.project(camera);
  if (world.z > 1) {
    label.style.display = "none";
    return;
  }
  label.style.display = "block";
  label.style.left = `${(world.x * 0.5 + 0.5) * host.clientWidth}px`;
  label.style.top = `${(-world.y * 0.5 + 0.5) * host.clientHeight}px`;
  label.textContent = text;
}

type BuiltDistrict = { markers: THREE.Mesh[]; animated: THREE.Mesh[]; procedural: THREE.Object3D[] };

function buildDistrict(model: DistrictAnatomyModel, patient: THREE.Group): BuiltDistrict {
  const markers: THREE.Mesh[] = [];
  const animated: THREE.Mesh[] = [];
  const procedural: THREE.Object3D[] = [];
  for (const part of model.parts) {
    const mesh = meshOf(part);
    mesh.position.set(part.at[0], part.at[1], part.at[2]);
    if (part.rot) mesh.rotation.set(THREE.MathUtils.degToRad(part.rot[0]), THREE.MathUtils.degToRad(part.rot[1]), THREE.MathUtils.degToRad(part.rot[2]));
    mesh.userData.breath = part.breath;
    mesh.userData.atlasIds = part.atlasIds ?? [];
    mesh.userData.habitus = part.id.startsWith("envelope");
    mesh.userData.baseScale = mesh.scale.clone();
    mesh.userData.basePos = mesh.position.clone();
    patient.add(mesh);
    animated.push(mesh);
    procedural.push(mesh);
  }
  for (const landmark of model.landmarks) {
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.014, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0x1d5c4b, roughness: 0.35, emissive: 0x000000 }),
    );
    marker.position.set(landmark.at[0], landmark.at[1], landmark.at[2]);
    marker.userData.atlasId = landmark.atlasId;
    marker.name = landmark.atlasId;
    patient.add(marker);
    markers.push(marker);
    procedural.push(marker);
  }
  return { markers, animated, procedural };
}

function meshOf(part: AnatomyPart): THREE.Mesh {
  const geometry = geometryOf(part.shape);
  const soft = part.layer !== "osso";
  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(part.tint ?? (part.layer === "osso" ? BONE : part.layer === "articolare" ? 0x1d5c4b : SOFT)),
    roughness: part.layer === "osso" ? 0.42 : 0.62,
    metalness: 0.02,
    transparent: soft,
    opacity: part.opacity ?? (part.layer === "osso" ? 1 : part.layer === "parenchima" ? 0.42 : part.layer === "articolare" ? 0.28 : 0.14),
    depthWrite: part.layer === "osso",
    emissive: 0x000000,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = part.layer === "osso" ? 2 : 1;
  if (part.shape.kind === "sphere" && part.shape.scale) mesh.scale.set(part.shape.scale[0], part.shape.scale[1], part.shape.scale[2]);
  return mesh;
}

function geometryOf(shape: AnatomyShape): THREE.BufferGeometry {
  if (shape.kind === "box") return new THREE.BoxGeometry(shape.size[0], shape.size[1], shape.size[2]);
  if (shape.kind === "sphere") return new THREE.SphereGeometry(shape.r, 20, 14);
  if (shape.kind === "capsule") return new THREE.CapsuleGeometry(shape.r, Math.max(0.001, shape.len), 4, 8);
  if (shape.kind === "cylinder") return new THREE.CylinderGeometry(shape.r, shape.r * 0.92, shape.h, 12);
  return new THREE.TorusGeometry(shape.r, shape.tube, 8, 16, shape.arc ?? Math.PI * 2);
}

async function loadOptionalGlb(model: DistrictAnatomyModel, patient: THREE.Group, procedural: THREE.Object3D[], signal: AbortSignal) {
  try {
    const head = await fetch(model.glbUrl, { method: "HEAD", signal });
    if (!head.ok || signal.aborted) return;
    const { GLTFLoader } = await import("three/examples/jsm/loaders/GLTFLoader.js");
    if (signal.aborted) return;
    const gltf = await new GLTFLoader().loadAsync(model.glbUrl);
    if (signal.aborted) {
      disposeTree(gltf.scene);
      return;
    }
    const bounds = new THREE.Box3().setFromObject(gltf.scene);
    const size = bounds.getSize(new THREE.Vector3());
    const center = bounds.getCenter(new THREE.Vector3());
    const fit = 0.42 / Math.max(size.x, size.y, size.z, 0.001);
    gltf.scene.scale.setScalar(fit);
    gltf.scene.position.set(-center.x * fit, -center.y * fit, -center.z * fit);
    patient.add(gltf.scene);
    for (const object of procedural) object.visible = false;
  } catch {
    /* Il GLB è opzionale: lo schema procedurale resta la vista. */
  }
}

function disposeTree(root: THREE.Object3D) {
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material?.dispose();
  });
}
