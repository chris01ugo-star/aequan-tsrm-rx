"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  atlasIdForMesh,
  breathRole,
  describeProjectiveGeometry,
  districtAnatomy,
  districtLayerGroups,
  internationalAnatomicalName,
  isNcName,
  LAYER_GROUP_LABEL,
  layerGroup,
  layerLabel,
  meshesForAtlas,
  organTint,
  translateAnatomicalName,
  type AnatomyLayerGroup,
} from "@/data/anatomy3dDistricts";
import type { BodyDistrict, Projection, Respiration } from "@/types/rx";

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
type RenderMode = "anatomico" | "xray";
type LayerFlags = Record<AnatomyLayerGroup, boolean>;

type ExtraCard = {
  district: BodyDistrict;
  serial: number;
  name: string;
  italian: string;
  international: string;
  layer: string;
};

type StageUi = {
  camera: CameraMode;
  presetNonce: number;
  render: RenderMode;
  layers: LayerFlags;
  beam: boolean;
  isolate: boolean;
  focusId: string | null;
  focusSerial: number;
};

const XRAY_VERT = `
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-viewPosition.xyz);
  gl_Position = projectionMatrix * viewPosition;
}
`;

const XRAY_FRAG = `
precision highp float;
varying vec3 vNormal;
varying vec3 vView;
uniform float uHot;
uniform float uDim;
void main() {
  float fres = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.05);
  vec3 edge = vec3(0.718, 0.894, 0.855);
  vec3 hot = vec3(0.114, 0.361, 0.294);
  vec3 color = mix(edge, hot, clamp(uHot, 0.0, 1.0));
  float alpha = mix(0.05, 0.86, fres);
  alpha = mix(alpha, max(alpha, 0.5), clamp(uHot, 0.0, 1.0));
  alpha *= mix(1.0, 0.2, clamp(uDim, 0.0, 1.0));
  gl_FragColor = vec4(mix(color * 0.16, color, fres), alpha);
}
`;

export function DistrictAnatomy3D({
  pose,
  focusId,
  focusSerial,
  onSelect,
  onHover,
}: {
  pose: AnatomyPose;
  focusId: string | null;
  focusSerial: number;
  onSelect: (id: string) => void;
  onHover?: (id: string | null) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const licenseRef = useRef<HTMLDivElement>(null);
  const poseRef = useRef(pose);
  const onSelectRef = useRef(onSelect);
  const onHoverRef = useRef(onHover);
  const [cameraMode, setCameraMode] = useState<CameraMode>("clinical");
  const [renderMode, setRenderMode] = useState<RenderMode>("anatomico");
  const [layers, setLayers] = useState<LayerFlags>({ bone: true, organ: true, muscle: true });
  const [beamOn, setBeamOn] = useState(true);
  const [isolate, setIsolate] = useState(false);
  const [readyDistrict, setReadyDistrict] = useState<BodyDistrict | null>(null);
  const [failedDistrict, setFailedDistrict] = useState<BodyDistrict | null>(null);
  const [licenseOpen, setLicenseOpen] = useState(false);
  const [extra, setExtra] = useState<ExtraCard | null>(null);
  const ui = useRef<StageUi>({
    camera: "clinical",
    presetNonce: 0,
    render: "anatomico",
    layers: { bone: true, organ: true, muscle: true },
    beam: true,
    isolate: false,
    focusId: null,
    focusSerial: 0,
  });
  const extraRef = useRef<ExtraCard | null>(null);

  useEffect(() => {
    poseRef.current = pose;
  }, [pose]);
  useEffect(() => {
    onSelectRef.current = onSelect;
    onHoverRef.current = onHover;
  }, [onSelect, onHover]);
  useEffect(() => {
    ui.current.camera = cameraMode;
    ui.current.render = renderMode;
    ui.current.layers = layers;
    ui.current.beam = beamOn;
    ui.current.isolate = isolate;
    ui.current.focusId = focusId;
    ui.current.focusSerial = focusSerial;
  }, [cameraMode, renderMode, layers, beamOn, isolate, focusId, focusSerial]);

  useEffect(() => {
    if (!licenseOpen) return;
    const close = (event: PointerEvent) => {
      if (event.target instanceof Node && licenseRef.current?.contains(event.target)) return;
      setLicenseOpen(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [licenseOpen]);

  useEffect(() => {
    const host = hostRef.current;
    const tip = tipRef.current;
    if (!host || !tip) return;
    const district = poseRef.current.district;
    const model = districtAnatomy(district);
    const canvas = document.createElement("canvas");
    canvas.className = "block h-full w-full";
    canvas.style.position = "absolute";
    canvas.style.inset = "0";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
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
    renderer.setClearColor(0x080c0e, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;

    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xd5e4ea, 0x12181b, 0.62));
    const key = new THREE.DirectionalLight(0xfff6ee, 1.45);
    key.position.set(0.7, 1.35, 0.85);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0xc9ddd4, 0.38);
    fill.position.set(-0.6, 0.2, 0.9);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0x9fd0e6, 0.95);
    rim.position.set(-0.9, 0.45, -1.25);
    scene.add(rim);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envMap = pmrem.fromScene(room, 0.04).texture;
    scene.environment = envMap;
    scene.environmentIntensity = 0.58;
    disposeObject(room);
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(32, 1, 0.02, 40);
    const backdrop = new THREE.Mesh(new THREE.SphereGeometry(12, 28, 18), backdropMaterial());
    backdrop.frustumCulled = false;
    camera.add(backdrop);
    scene.add(camera);

    const patient = new THREE.Group();
    scene.add(patient);
    const anatomy: THREE.Mesh[] = [];
    const byName = new Map<string, THREE.Mesh[]>();
    let fitRadius = model.orbitRadius;
    let detectorZ = 0.22;
    let envelope: THREE.Mesh | null = null;

    const detector = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshStandardMaterial({ color: 0x12181b, roughness: 0.9, metalness: 0.02 }),
    );
    const detectorEdge = new THREE.LineSegments(new THREE.EdgesGeometry(detector.geometry), new THREE.LineBasicMaterial({ color: 0x1d5c4b }));
    detector.add(detectorEdge);
    scene.add(detector);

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
      new THREE.SphereGeometry(0.012, 14, 10),
      new THREE.MeshStandardMaterial({ color: 0x1d5c4b, roughness: 0.35, emissive: 0x1d5c4b, emissiveIntensity: 0.35 }),
    );
    scene.add(sourceMark);

    const controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.rotateSpeed = 0.82;
    controls.zoomSpeed = 0.75;
    controls.minPolarAngle = 0.18;
    controls.maxPolarAngle = 2.75;
    controls.target.set(0, 0, 0);
    const home = cameraPose("clinical", fitRadius);
    camera.position.copy(home.pos);
    camera.lookAt(home.target);
    controls.update();

    const draco = new DRACOLoader();
    draco.setDecoderPath("/draco/");
    const loader = new GLTFLoader();
    loader.setDRACOLoader(draco);

    let disposed = false;
    let seenPreset = ui.current.presetNonce;
    let seenFocus = ui.current.focusSerial;
    let blend = 1;
    let blendStart = 0;
    const fromPos = new THREE.Vector3();
    const toPos = new THREE.Vector3();
    const fromTarget = new THREE.Vector3();
    const toTarget = new THREE.Vector3();
    let fromFov = 32;
    let toFov = 32;
    const dir = new THREE.Vector3();
    const source = new THREE.Vector3();
    const hit = new THREE.Vector3();
    const forward = new THREE.Vector3();
    const center = new THREE.Vector3();
    const offset = new THREE.Vector3();
    const ndc = new THREE.Vector2();
    const raycaster = new THREE.Raycaster();
    let pointerMoved = false;
    let hoverAtlas: string | null = null;
    const emitHover = (id: string | null) => {
      if (hoverAtlas === id) return;
      hoverAtlas = id;
      onHoverRef.current?.(id);
    };
    let downX = 0;
    let downY = 0;
    let hovered: THREE.Mesh | null = null;

    const startBlend = (position: THREE.Vector3, target: THREE.Vector3, fov: number) => {
      fromPos.copy(camera.position);
      fromTarget.copy(controls.target);
      toPos.copy(position);
      toTarget.copy(target);
      fromFov = camera.fov;
      toFov = fov;
      blend = 0;
      blendStart = performance.now();
      controls.enabled = false;
    };

    const focusNames = (names: readonly string[]) => {
      center.set(0, 0, 0);
      let count = 0;
      for (const name of names) {
        for (const mesh of byName.get(name) ?? []) {
          worldCenter(mesh, offset);
          center.add(offset);
          count += 1;
        }
      }
      if (count === 0) return;
      center.multiplyScalar(1 / count);
      offset.copy(camera.position).sub(controls.target);
      if (offset.lengthSq() < 1e-6) offset.set(0.45, 0.28, 0.72);
      offset.setLength(Math.min(offset.length(), fitRadius * 0.78));
      startBlend(center.clone().add(offset), center, camera.fov);
    };

    const adopt = (root: THREE.Object3D) => {
      const found: THREE.Mesh[] = [];
      root.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.isMesh) found.push(mesh);
      });
      let blocked = 0;
      for (const mesh of found) {
        const meta = anatomyMeta(mesh);
        if (!meta) continue;
        const anatomicalName = meta.name;
        if (isNcName(mesh.name) || isNcName(anatomicalName)) {
          blocked += 1;
          mesh.removeFromParent();
          mesh.geometry?.dispose();
          disposeMaterial(mesh.material);
          continue;
        }
        const layer = meta.layer;
        const previous = mesh.material;
        const clinical = clinicalMaterial(anatomicalName, layer);
        const xray = xrayMaterial();
        mesh.material = clinical;
        mesh.userData.layer = layer;
        mesh.userData.group = layerGroup(layer);
        mesh.userData.anatomicalName = anatomicalName;
        mesh.userData.breath = breathRole(anatomicalName);
        mesh.userData.baseScale = mesh.scale.clone();
        mesh.userData.basePos = mesh.position.clone();
        mesh.userData.baseOpacity = clinical.opacity;
        mesh.userData.clinical = clinical;
        mesh.userData.xray = xray;
        mesh.name = anatomicalName;
        disposeMaterial(previous);
        anatomy.push(mesh);
        const list = byName.get(mesh.name) ?? [];
        list.push(mesh);
        byName.set(mesh.name, list);
      }
      patient.add(root);
      const bounds = new THREE.Box3().setFromObject(root);
      const size = bounds.getSize(center);
      fitRadius = Math.max(size.x, size.y, size.z, 0.08) * 2.15;
      detectorZ = bounds.max.z + Math.max(0.012, size.z * 0.04);
      controls.minDistance = fitRadius * 0.22;
      controls.maxDistance = fitRadius * 4.2;
      const shell = new THREE.Mesh(
        new THREE.SphereGeometry(0.5, 28, 20),
        new THREE.MeshPhysicalMaterial({
          color: 0xd9c7b8,
          transparent: true,
          opacity: 0.1,
          roughness: 0.86,
          metalness: 0,
          depthWrite: false,
        }),
      );
      shell.scale.set(Math.max(size.x, 0.04) * 1.08, Math.max(size.y, 0.04) * 1.04, Math.max(size.z, 0.04) * 0.96);
      shell.userData.baseScale = shell.scale.clone();
      shell.raycast = () => {
        /* L'inviluppo dei tessuti molli non è una struttura selezionabile. */
      };
      patient.add(shell);
      envelope = shell;
      host.dataset.status = "ready";
      host.dataset.meshCount = String(byName.size);
      host.dataset.kidneys = String(blocked);
      host.dataset.nc = blocked === 0 ? "pass" : "fail";
      if (ui.current.camera === "clinical" || ui.current.camera === "lateral") {
        const next = cameraPose(ui.current.camera, fitRadius);
        startBlend(next.pos, next.target, 32);
      }
    };

    void loader.loadAsync(model.glbUrl).then(
      (gltf) => {
        if (disposed) {
          disposeObject(gltf.scene);
          return;
        }
        adopt(gltf.scene);
        setReadyDistrict(district);
      },
      () => {
        if (!disposed) {
          host.dataset.status = "fallback";
          host.dataset.nc = "pass";
          host.dataset.kidneys = "0";
          setFailedDistrict(district);
        }
      },
    );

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

    const hideTip = () => {
      hovered = null;
      tip.style.display = "none";
      canvas.style.cursor = "grab";
      emitHover(null);
    };

    const hoverAt = (event: PointerEvent) => {
      const mesh = pickMesh(event, canvas, camera, anatomy, raycaster, ndc);
      hovered = mesh;
      if (!mesh) {
        hideTip();
        return;
      }
      const rect = host.getBoundingClientRect();
      const name = String(mesh.userData.anatomicalName ?? mesh.name);
      const poseNow = poseRef.current;
      emitHover(atlasIdForMesh(poseNow.district, name, poseNow.projection, poseNow.obliquityDeg));
      tip.textContent = `${translateAnatomicalName(name)} · ${layerLabel(String(mesh.userData.layer ?? ""))}`;
      tip.style.display = "block";
      const left = Math.min(rect.width - 12, Math.max(12, event.clientX - rect.left));
      const top = Math.min(rect.height - 12, Math.max(28, event.clientY - rect.top));
      tip.style.left = `${left}px`;
      tip.style.top = `${top}px`;
      canvas.style.cursor = "pointer";
    };

    const pickAt = (event: PointerEvent) => {
      const mesh = pickMesh(event, canvas, camera, anatomy, raycaster, ndc);
      if (!mesh) {
        extraRef.current = null;
        setExtra(null);
        return;
      }
      const name = String(mesh.userData.anatomicalName ?? mesh.name);
      const current = poseRef.current;
      const atlasId = atlasIdForMesh(current.district, name, current.projection, current.obliquityDeg);
      if (atlasId) {
        extraRef.current = null;
        setExtra(null);
        onSelectRef.current(atlasId);
        return;
      }
      const card: ExtraCard = {
        district: current.district,
        serial: ui.current.focusSerial,
        name,
        italian: translateAnatomicalName(name),
        international: internationalAnatomicalName(name),
        layer: layerLabel(String(mesh.userData.layer ?? "")),
      };
      extraRef.current = card;
      setExtra(card);
      if (ui.current.camera !== "beam") focusNames([name]);
    };

    const onPointerDown = (event: PointerEvent) => {
      pointerMoved = false;
      downX = event.clientX;
      downY = event.clientY;
    };
    const onPointerMove = (event: PointerEvent) => {
      if (event.buttons > 0 && Math.abs(event.clientX - downX) + Math.abs(event.clientY - downY) > 4) {
        pointerMoved = true;
        hideTip();
        return;
      }
      if (event.buttons === 0) hoverAt(event);
    };
    const onPointerUp = (event: PointerEvent) => {
      if (!pointerMoved) pickAt(event);
    };
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointerleave", hideTip);
    controls.addEventListener("start", () => {
      blend = 1;
      if (ui.current.camera !== "orbit") {
        ui.current.camera = "orbit";
        setCameraMode("orbit");
      }
    });

    const tick = () => {
      if (disposed) return;
      const current = poseRef.current;
      const mode = ui.current.camera;
      if (ui.current.presetNonce !== seenPreset) {
        seenPreset = ui.current.presetNonce;
        if (mode === "beam") {
          fromPos.copy(camera.position);
          fromTarget.copy(controls.target);
          fromFov = camera.fov;
          blend = 0;
          blendStart = performance.now();
          controls.enabled = false;
        } else if (mode === "clinical" || mode === "lateral") {
          const next = cameraPose(mode, fitRadius);
          startBlend(next.pos, next.target, 32);
        }
      }
      if (ui.current.focusSerial !== seenFocus) {
        seenFocus = ui.current.focusSerial;
        if (ui.current.focusId && mode !== "beam") focusNames(meshesForAtlas(ui.current.focusId));
      }

      const yaw = projectionYaw(current.projection) + THREE.MathUtils.degToRad(current.obliquityDeg);
      patient.rotation.y = yaw;
      const breath = current.district === "torace" ? breathGain(current.respiration) : 0;
      const habitus = Math.min(1.65, Math.max(0.72, current.weightKg / Math.max(40, current.referenceKg)));
      let lungY = 1;
      const selected = selectedNames(current, extraRef.current, ui.current.focusSerial);
      const renderModeNow = ui.current.render;
      for (const mesh of anatomy) {
        const group = mesh.userData.group as AnatomyLayerGroup | null;
        mesh.visible = group ? ui.current.layers[group] : true;
        const baseScale = mesh.userData.baseScale as THREE.Vector3;
        const basePos = mesh.userData.basePos as THREE.Vector3;
        const role = mesh.userData.breath as string | null;
        if (current.district === "torace" && role === "lung") {
          mesh.scale.set(baseScale.x * (1 + breath * 0.06), baseScale.y * (1 + breath * 0.14), baseScale.z * (1 + breath * 0.08));
          lungY = mesh.scale.y / Math.max(0.001, baseScale.y);
        } else if (current.district === "torace" && role === "cage") {
          mesh.scale.set(baseScale.x * (1 + breath * 0.035), baseScale.y * (1 + breath * 0.04), baseScale.z * (1 + breath * 0.045));
        } else if (current.district === "torace" && role === "diaphragm") {
          mesh.position.set(basePos.x, basePos.y - breath * 0.022, basePos.z);
          mesh.scale.copy(baseScale);
        } else {
          mesh.position.copy(basePos);
          mesh.scale.copy(baseScale);
        }
        const hot = hovered === mesh ? 0.55 : selected.has(mesh.name) ? 1 : 0;
        const dim = ui.current.isolate && selected.size > 0 && !selected.has(mesh.name);
        const clinicalMat = mesh.userData.clinical as THREE.MeshStandardMaterial;
        const xrayMat = mesh.userData.xray as THREE.ShaderMaterial;
        mesh.material = renderModeNow === "xray" ? xrayMat : clinicalMat;
        const baseOpacity = mesh.userData.baseOpacity as number;
        if (renderModeNow === "xray") {
          xrayMat.uniforms.uHot.value = hot;
          xrayMat.uniforms.uDim.value = dim ? 1 : 0;
        } else {
          clinicalMat.emissive.set(hot > 0 ? 0x1d5c4b : 0x000000);
          clinicalMat.emissiveIntensity = hot > 0.8 ? 0.9 : hot > 0 ? 0.42 : 0;
          clinicalMat.opacity = dim ? Math.min(0.16, baseOpacity * 0.28) : baseOpacity;
          clinicalMat.transparent = clinicalMat.opacity < 0.995;
          clinicalMat.depthWrite = !clinicalMat.transparent && mesh.userData.layer === "bone";
        }
      }
      if (envelope) {
        const base = envelope.userData.baseScale as THREE.Vector3;
        envelope.scale.set(base.x * habitus, base.y * (0.94 + habitus * 0.06), base.z * habitus);
        envelope.visible = renderModeNow === "anatomico";
      }

      aimBeam(dir, current.angleCC, current.angleML);
      hit.set(0, 0, detectorZ);
      source.copy(hit).addScaledVector(dir, -Math.max(0.35, current.dffCm) / 100);
      const halfW = Math.max(4, current.collW) / 200;
      const halfH = Math.max(4, current.collH) / 200;
      detector.position.set(0, 0, detectorZ);
      detector.scale.set(halfW * 2 + 0.03, halfH * 2 + 0.03, 1);
      writeBeam(beamPositions, rayPositions, source, hit, halfW, halfH, detectorZ);
      beamGeo.attributes.position.needsUpdate = true;
      rayGeo.attributes.position.needsUpdate = true;
      const showBeam = ui.current.beam;
      beam.visible = showBeam;
      ray.visible = showBeam;
      sourceMark.visible = showBeam;
      detector.visible = showBeam;
      sourceMark.position.copy(source);

      if (mode === "beam") {
        const field = Math.max(halfW, halfH) * 2;
        const distance = Math.max(0.35, source.distanceTo(hit));
        toFov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(2 * Math.atan(field / (2 * distance))) * 1.15, 8, 48);
        toPos.copy(source);
        toTarget.copy(hit);
        controls.enabled = false;
      }
      if (blend < 1) {
        blend = Math.min(1, (performance.now() - blendStart) / 350);
        const k = blend * blend * (3 - 2 * blend);
        camera.position.lerpVectors(fromPos, toPos, k);
        controls.target.lerpVectors(fromTarget, toTarget, k);
        camera.fov = THREE.MathUtils.lerp(fromFov, toFov, k);
        camera.updateProjectionMatrix();
        camera.lookAt(controls.target);
      } else if (mode === "beam") {
        camera.position.copy(source);
        controls.target.copy(hit);
        camera.fov = toFov;
        camera.updateProjectionMatrix();
        camera.lookAt(hit);
      } else {
        controls.enabled = true;
        controls.update();
      }

      camera.getWorldDirection(forward);
      host.dataset.camera = mode;
      host.dataset.aligned = forward.dot(dir) > 0.98 ? "1" : "0";
      host.dataset.lung = lungY.toFixed(3);
      host.dataset.habitus = habitus.toFixed(3);
      host.dataset.yaw = THREE.MathUtils.radToDeg(yaw).toFixed(1);
      host.dataset.cc = String(Math.round(current.angleCC));
      host.dataset.ml = String(Math.round(current.angleML));
      host.dataset.sourceZ = source.z.toFixed(3);
      host.dataset.active = current.activeId ?? "";
      host.dataset.render = renderModeNow;
      host.dataset.beam = showBeam ? "1" : "0";
      renderer.render(scene, camera);
    };
    renderer.setAnimationLoop(tick);

    return () => {
      disposed = true;
      renderer.setAnimationLoop(null);
      observer.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointerleave", hideTip);
      controls.dispose();
      draco.dispose();
      envMap.dispose();
      disposeObject(scene);
      renderer.dispose();
      canvas.addEventListener("webglcontextlost", (event) => event.preventDefault(), { once: true });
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
  const loading = readyDistrict !== pose.district && failedDistrict !== pose.district;
  const failed = failedDistrict === pose.district;
  const presentGroups = districtLayerGroups(pose.district);
  const card = extra && extra.district === pose.district && extra.serial === focusSerial ? extra : null;

  const chooseCamera = (mode: CameraMode) => {
    ui.current.camera = mode;
    ui.current.presetNonce += 1;
    setCameraMode(mode);
  };

  return (
    <div ref={hostRef} className="relative h-full min-h-0 overflow-hidden bg-[#080c0e] text-white">
      <div className="absolute top-1.5 right-1.5 left-1.5 z-10 flex flex-col gap-1">
        <div className="flex flex-wrap gap-1">
          <ViewButton on={cameraMode === "beam"} label="Vista fascio RX" onClick={() => chooseCamera("beam")} />
          <ViewButton on={cameraMode === "clinical"} label="3/4" onClick={() => chooseCamera("clinical")} />
          <ViewButton on={cameraMode === "lateral"} label="Laterale" onClick={() => chooseCamera("lateral")} />
          <ViewButton on={false} label="Reset" onClick={() => chooseCamera("clinical")} />
          <ViewButton on={renderMode === "anatomico"} label="Anatomico" onClick={() => setRenderMode("anatomico")} />
          <ViewButton on={renderMode === "xray"} label="Raggi-X" onClick={() => setRenderMode("xray")} />
        </div>
        <div className="flex flex-wrap gap-1">
          {presentGroups.map((group) => (
            <ViewButton
              key={group}
              on={layers[group]}
              label={LAYER_GROUP_LABEL[group]}
              onClick={() => setLayers((current) => ({ ...current, [group]: !current[group] }))}
            />
          ))}
          <ViewButton on={beamOn} label="Fascio RX" onClick={() => setBeamOn((value) => !value)} />
          <ViewButton on={isolate} label="Isola" onClick={() => setIsolate((value) => !value)} />
        </div>
      </div>

      {loading ? (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center">
          <div className="flex items-center gap-2 rounded-full bg-[#080c0e]/80 px-3 py-1.5 text-[11px] text-white/80">
            <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-white/25 border-t-[#b7e4da]" />
            Decodifica anatomica…
          </div>
        </div>
      ) : null}
      {failed ? (
        <p className="pointer-events-none absolute top-16 right-3 left-3 z-10 text-center text-[11px] text-white/70">
          Modello non disponibile. Il fascio resta visibile.
        </p>
      ) : null}

      <div
        ref={tipRef}
        className="pointer-events-none absolute z-20 hidden max-w-[200px] -translate-x-1/2 -translate-y-[130%] rounded-lg bg-[#141a18]/92 px-2 py-1 text-[11px] leading-snug text-white shadow-lg"
      />

      {card ? (
        <div className="absolute bottom-12 left-1.5 z-10 max-w-[230px] rounded-xl bg-[#141a18]/92 px-2.5 py-1.5 text-[11px] leading-snug shadow-lg">
          <p className="font-medium text-white">{card.italian}</p>
          <p className="text-white/65">{card.international}</p>
          <p className="text-[#8fc7b4]">{card.layer}</p>
        </div>
      ) : null}

      <div className="absolute right-1.5 bottom-1.5 left-1.5 z-10 flex items-end gap-1.5">
        <p className="pointer-events-none min-w-0 flex-1 rounded-lg bg-[#080c0e]/82 px-2 py-1 text-[10px] leading-snug text-white/85 line-clamp-2">
          <span className="font-semibold text-[#8fc7b4]">Geometria proiettiva 3D → 2D. </span>
          {geometry}
        </p>
        <div ref={licenseRef} className="relative shrink-0">
          {licenseOpen ? (
            <div className="absolute right-0 bottom-8 w-64 rounded-xl bg-[#141a18] p-2.5 text-[10px] leading-snug text-white/85 shadow-xl">
              <p>BodyParts3D - The Database Center for Life Science - CC-BY-SA 2.1 Japan</p>
              <a className="mt-1 block text-[#8fc7b4] underline" href="https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html" target="_blank" rel="noreferrer">
                dbarchive.biosciencedbc.jp
              </a>
              <p className="mt-2">Z-Anatomy - The libre 3D atlas of anatomy - CC-BY-SA 4.0</p>
              <p className="mt-2 text-white/70">Gli asset CC BY-NC (reni, orecchio interno, encefalo) sono esclusi.</p>
              <a className="mt-1 block text-[#8fc7b4] underline" href="/models/anatomy/LICENSE.md" target="_blank" rel="noreferrer">
                Licenza dei modelli
              </a>
            </div>
          ) : null}
          <button
            type="button"
            className="h-6 rounded-full bg-white/90 px-2 text-[10px] font-medium text-[#141a18]"
            onClick={() => setLicenseOpen((value) => !value)}
          >
            Modelli 3D · CC BY-SA 4.0
          </button>
        </div>
      </div>
    </div>
  );
}

function ViewButton({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`h-6 rounded-full px-2 text-[10px] font-medium ${on ? "bg-[#1d5c4b] text-white" : "bg-white/90 text-[#141a18]"}`}
    >
      {label}
    </button>
  );
}

function selectedNames(pose: AnatomyPose, extra: ExtraCard | null, serial: number): Set<string> {
  if (extra && extra.district === pose.district && extra.serial === serial) return new Set([extra.name]);
  if (pose.activeId) return new Set(meshesForAtlas(pose.activeId));
  return new Set<string>();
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

function cameraPose(mode: "clinical" | "lateral", radius: number) {
  const phi = mode === "lateral" ? Math.PI / 2 : 1.02;
  const theta = mode === "lateral" ? Math.PI / 2 : 0.62;
  return {
    pos: new THREE.Vector3().setFromSpherical(new THREE.Spherical(radius, phi, theta)),
    target: new THREE.Vector3(),
  };
}

function writeBeam(
  segments: Float32Array,
  rayLine: Float32Array,
  source: THREE.Vector3,
  hit: THREE.Vector3,
  halfW: number,
  halfH: number,
  detectorZ: number,
) {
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
    put(x, y, detectorZ);
    put(nx, ny, detectorZ);
    put(source.x, source.y, source.z);
    put(x, y, detectorZ);
  }
  rayLine[0] = source.x;
  rayLine[1] = source.y;
  rayLine[2] = source.z;
  rayLine[3] = hit.x;
  rayLine[4] = hit.y;
  rayLine[5] = hit.z;
}

function anatomyMeta(object: THREE.Object3D): { name: string; layer: string } | null {
  let current: THREE.Object3D | null = object;
  while (current) {
    const name = current.userData.anatomicalName;
    const layer = current.userData.layer;
    if (typeof name === "string" && name && typeof layer === "string" && layer) return { name, layer };
    current = current.parent;
  }
  return null;
}

function worldCenter(mesh: THREE.Mesh, target: THREE.Vector3) {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  mesh.geometry.boundingBox?.getCenter(target);
  mesh.localToWorld(target);
}

function pickMesh(
  event: PointerEvent,
  canvas: HTMLCanvasElement,
  camera: THREE.Camera,
  anatomy: THREE.Mesh[],
  raycaster: THREE.Raycaster,
  ndc: THREE.Vector2,
) {
  const rect = canvas.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1) return null;
  ndc.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(anatomy, false);
  return hits.find((hit) => hit.object.visible)?.object as THREE.Mesh | undefined ?? null;
}

function clinicalMaterial(name: string, layer: string) {
  if (layer === "bone") {
    return new THREE.MeshStandardMaterial({ color: 0xede6d8, roughness: 0.56, metalness: 0.04 });
  }
  if (layer === "cartilage") {
    return new THREE.MeshStandardMaterial({ color: 0xd7e6ee, roughness: 0.4, metalness: 0.02, transparent: true, opacity: 0.74, depthWrite: false });
  }
  if (layer === "muscle") {
    return new THREE.MeshStandardMaterial({ color: 0xc9aaa4, roughness: 0.64, metalness: 0, transparent: true, opacity: 0.48, depthWrite: false });
  }
  const tint = layer === "vessel" ? "heart" : organTint(name);
  if (tint === "heart") {
    return new THREE.MeshStandardMaterial({ color: 0x9a5348, roughness: 0.46, metalness: 0.05, transparent: true, opacity: 0.92, depthWrite: false });
  }
  if (tint === "lung") {
    return new THREE.MeshStandardMaterial({ color: 0xa9c0cc, roughness: 0.72, metalness: 0, transparent: true, opacity: 0.4, depthWrite: false });
  }
  if (tint === "liver") {
    return new THREE.MeshStandardMaterial({ color: 0x8d5c54, roughness: 0.6, metalness: 0, transparent: true, opacity: 0.58, depthWrite: false });
  }
  if (tint === "spleen") {
    return new THREE.MeshStandardMaterial({ color: 0x7a5562, roughness: 0.6, metalness: 0, transparent: true, opacity: 0.58, depthWrite: false });
  }
  if (tint === "gut") {
    return new THREE.MeshStandardMaterial({ color: 0xc4a08c, roughness: 0.58, metalness: 0, transparent: true, opacity: 0.52, depthWrite: false });
  }
  return new THREE.MeshStandardMaterial({ color: 0xe0d5c8, roughness: 0.5, metalness: 0.02, transparent: true, opacity: 0.72, depthWrite: false });
}

function xrayMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uHot: { value: 0 }, uDim: { value: 0 } },
    vertexShader: XRAY_VERT,
    fragmentShader: XRAY_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function backdropMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: "varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "varying vec3 vPos; void main(){ float h = clamp(vPos.y / 12.0 + 0.5, 0.0, 1.0); vec3 color = mix(vec3(0.031,0.047,0.055), vec3(0.055,0.082,0.094), h); gl_FragColor = vec4(color, 1.0); }",
  });
}

function disposeMaterial(material: THREE.Material | THREE.Material[] | undefined) {
  if (!material) return;
  if (Array.isArray(material)) material.forEach((item) => item.dispose());
  else material.dispose();
}

function disposeObject(root: THREE.Object3D) {
  const seen = new Set<THREE.BufferGeometry | THREE.Material>();
  root.traverse((object) => {
    const mesh = object as THREE.Mesh;
    if (mesh.geometry && !seen.has(mesh.geometry)) {
      seen.add(mesh.geometry);
      mesh.geometry.dispose();
    }
    const stored = [mesh.material, mesh.userData.clinical, mesh.userData.xray];
    for (const material of stored) {
      const list = Array.isArray(material) ? material : [material];
      for (const item of list) {
        if (item && typeof item.dispose === "function" && !seen.has(item)) {
          seen.add(item);
          item.dispose();
        }
      }
    }
  });
}
