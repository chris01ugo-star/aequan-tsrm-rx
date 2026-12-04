"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { createEquipment, ROOM_ONLY_LAYER } from "@/lib/room3dEquipment";
import { createStudioLook } from "@/lib/room3dMaterials";
import { createPhantom, posePhantom } from "@/lib/room3dPhantom";
import { getPatientRigProfile } from "@/lib/room3dPatientGlb";
import type { CaseMetal, ClinicalCase, MetalZone, RoomGeometryState, SimMode } from "@/types/rx";
import type { Acceptance } from "@/components/sim/examSession";

const STANDING: RoomGeometryState = {
  projection: "AP",
  decubitus: "ortostatismo",
  patientRotationDeg: 0,
  shouldersRolledForward: false,
  respiration: "respiro_libero",
  centeringOffsetXCm: 0,
  centeringOffsetYCm: 0,
  sidCm: 110,
  tubeAngulationCCDeg: 0,
  tubeAngulationMLDeg: 0,
  collimationWidthCm: 43,
  collimationHeightCm: 43,
  focalSpot: "broad",
  gridMode: "none",
  markerSide: "none",
};

const ZONE_AT: Record<MetalZone, [number, number, number]> = {
  neck: [0, 28, 6],
  chest: [0, 8, 10],
  clothing: [0, -6, 10],
  pockets: [10, -22, 8],
  wrists: [24, -8, 4],
  ankles: [8, -100, 6],
};

const WALK_FROM = new THREE.Vector3(-108, 128, 148);
const WALK_TO = new THREE.Vector3(-72, 128, -28);
const TRAVEL_YAW = Math.atan2(WALK_TO.x - WALK_FROM.x, WALK_TO.z - WALK_FROM.z);
const WALK_MS = 1800;
const CAMERA_TWEEN_MS = 650;

export type AcceptanceView = "interview" | "profile" | "metals" | "room" | "center";

/** Pose di colloquio, relative al paziente fermo. Lo yaw di ingresso guarda verso −Z. */
function acceptancePose(view: AcceptanceView, anchor: THREE.Vector3) {
  const at = (x: number, y: number, z: number) => anchor.clone().add(new THREE.Vector3(x, y, z));
  if (view === "interview") return { position: at(22, 36, -128), target: at(0, 18, 2) };
  if (view === "profile") return { position: at(148, 32, 6), target: at(0, 12, 0) };
  if (view === "metals") return { position: at(46, 18, -54), target: at(0, -8, 6) };
  if (view === "room") return { position: new THREE.Vector3(188, 196, 132), target: new THREE.Vector3(-24, 108, -36) };
  return { position: at(96, 34, -210), target: at(0, 8, 0) };
}

function easeInOut(t: number) {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

function wrapAngle(delta: number) {
  return Math.atan2(Math.sin(delta), Math.cos(delta));
}

export function AcceptanceRoom3D({
  clinical,
  mode,
  speaking,
  protection,
  removedIds,
  metals,
  view,
  viewTick,
  onUserMove,
}: {
  clinical: ClinicalCase;
  mode: SimMode;
  speaking: boolean;
  protection: Acceptance["protection"];
  removedIds: string[];
  metals: CaseMetal[];
  view: AcceptanceView | null;
  viewTick: number;
  onUserMove?: () => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const speakingRef = useRef(speaking);
  const protectionRef = useRef(protection);
  const removedRef = useRef(removedIds);
  const metalsRef = useRef(metals);
  const viewRef = useRef(view);
  const tickRef = useRef(viewTick);
  const onUserMoveRef = useRef(onUserMove);

  useLayoutEffect(() => {
    viewRef.current = view;
    tickRef.current = viewTick;
    onUserMoveRef.current = onUserMove;
  }, [view, viewTick, onUserMove]);

  useEffect(() => {
    speakingRef.current = speaking;
  }, [speaking]);
  useEffect(() => {
    protectionRef.current = protection;
  }, [protection]);
  useEffect(() => {
    removedRef.current = removedIds;
  }, [removedIds]);
  useEffect(() => {
    metalsRef.current = metals;
  }, [metals]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    } catch {
      return;
    }
    renderer.setClearColor(0xe9eeeb, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.domElement.className = "absolute inset-0 block h-full w-full";
    renderer.domElement.style.touchAction = "none";
    host.prepend(renderer.domElement);

    const look = createStudioLook(renderer);
    const scene = new THREE.Scene();
    scene.environment = look.environment.texture;
    scene.environmentIntensity = 0.85;
    const sky = new THREE.HemisphereLight(0xffffff, 0xd9ddd8, 0.85);
    const rim = new THREE.DirectionalLight(0xe6f2ec, 0.5);
    rim.position.set(180, 190, -40);
    const fill = new THREE.DirectionalLight(0xfff6ea, 0.35);
    fill.position.set(-90, 70, 160);
    scene.add(look.key, sky, rim, fill);

    const geometries: THREE.BufferGeometry[] = [];
    const extras: THREE.Material[] = [];
    const track = (geometry: THREE.BufferGeometry) => {
      geometries.push(geometry);
      return geometry;
    };
    const room = createEquipment(scene, look, track);
    room.table.visible = true;
    room.stand.visible = true;
    room.beam.visible = false;
    room.field.visible = false;
    room.laser.visible = false;
    room.laserGlow.visible = false;
    room.centralRay.visible = false;
    room.aecGroup.visible = false;
    const parked = new THREE.Vector3(0, 128, -110);
    const detector = new THREE.Vector3(0, 128, 0);
    room.tube.position.copy(parked);
    room.tube.lookAt(detector);
    room.column.position.set(parked.x, (parked.y + 236) / 2, parked.z);
    room.column.scale.y = Math.max(8, 236 - parked.y);
    room.paintDisplay(110, 0, 0);

    const training = mode !== "exam";
    const skin = training ? look.fresnelSkin : look.examSkin;
    const rig = createPhantom(look, track);
    scene.add(rig.patient);
    rig.patient.position.copy(WALK_FROM);
    rig.patient.rotation.order = "YXZ";
    rig.patient.rotation.y = TRAVEL_YAW;

    const markerMat = new THREE.MeshStandardMaterial({
      color: 0xc9852a,
      roughness: 0.45,
      metalness: 0.2,
      emissive: 0x8a5a12,
      emissiveIntensity: 0.25,
    });
    extras.push(markerMat);
    const markerRoot = new THREE.Group();
    rig.patientBody.add(markerRoot);
    const apron = new THREE.Mesh(track(new THREE.BoxGeometry(30, 46, 1.4)), look.anthracite);
    apron.position.set(0, -4, 11);
    apron.visible = false;
    apron.castShadow = true;
    const collar = new THREE.Mesh(track(new THREE.TorusGeometry(6.2, 1.1, 8, 18)), look.anthracite);
    collar.position.set(0, 24, 5);
    collar.rotation.x = Math.PI / 2.4;
    collar.visible = false;
    const contact = new THREE.Mesh(track(new THREE.BoxGeometry(16, 12, 1.2)), look.slate);
    contact.position.set(0, -16, 11);
    contact.visible = false;
    rig.patientBody.add(apron, collar, contact);

    const base = {
      armL: new THREE.Euler(),
      armR: new THREE.Euler(),
      legL: new THREE.Euler(),
      legR: new THREE.Euler(),
      shankL: new THREE.Euler(),
      shankR: new THREE.Euler(),
      armLp: new THREE.Vector3(),
      armRp: new THREE.Vector3(),
    };
    let posed: string | null = null;
    const capturePose = () => {
      posePhantom(rig, STANDING, training, skin);
      rig.patientBody.position.set(0, 0, 0);
      rig.patientBody.rotation.set(0, 0, 0);
      base.armL.copy(rig.armL.rotation);
      base.armR.copy(rig.armR.rotation);
      base.legL.copy(rig.legL.rotation);
      base.legR.copy(rig.legR.rotation);
      base.shankL.copy(rig.shankL.rotation);
      base.shankR.copy(rig.shankR.rotation);
      base.armLp.copy(rig.armL.position);
      base.armRp.copy(rig.armR.position);
      posed = rig.rigKind();
      renderer.domElement.dataset.patientRig = posed;
    };
    capturePose();

    const camera = new THREE.PerspectiveCamera(42, 1, 2, 2500);
    camera.layers.enable(1);
    camera.layers.enable(ROOM_ONLY_LAYER);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.75;
    controls.zoomSpeed = 0.95;
    controls.panSpeed = 0.55;
    controls.zoomToCursor = true;
    controls.minDistance = 36;
    controls.maxDistance = 480;
    controls.minPolarAngle = 0.15;
    controls.maxPolarAngle = Math.PI * 0.49;
    controls.enablePan = true;

    const opening = acceptancePose("center", WALK_TO);
    camera.position.copy(opening.position);
    controls.target.copy(opening.target);

    let appliedTick = tickRef.current;
    let tween: { fromP: THREE.Vector3; fromT: THREE.Vector3; toP: THREE.Vector3; toT: THREE.Vector3; start: number } | null = null;
    const releaseCamera = () => {
      tween = null;
      onUserMoveRef.current?.();
    };
    controls.addEventListener("start", releaseCamera);
    renderer.domElement.addEventListener("wheel", releaseCamera, { passive: true });
    controls.addEventListener("change", () => {
      const target = controls.target;
      target.x = THREE.MathUtils.clamp(target.x, -170, 150);
      target.y = THREE.MathUtils.clamp(target.y, 16, 210);
      target.z = THREE.MathUtils.clamp(target.z, -150, 155);
    });

    const started = performance.now();
    let last = started;
    let accessoryKey = "";
    let ackUntil = 0;

    const resize = () => {
      const width = Math.round(host.clientWidth);
      const height = Math.round(host.clientHeight);
      if (width < 2 || height < 2) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(width, height, false);
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    const onFullscreen = () => {
      resize();
      requestAnimationFrame(resize);
    };
    document.addEventListener("fullscreenchange", onFullscreen);
    resize();

    const paintAccessories = (pulse: number) => {
      const worn = protectionRef.current;
      apron.visible = worn === "apron";
      collar.visible = worn === "apron";
      contact.visible = worn === "contact";
      const pop = 1 + pulse * 0.14;
      apron.scale.setScalar(worn === "apron" ? pop : 1);
      collar.scale.setScalar(worn === "apron" ? pop : 1);
      contact.scale.setScalar(worn === "contact" ? pop : 1);
      const removed = new Set(removedRef.current);
      const present = metalsRef.current.filter((metal) => !removed.has(metal.id));
      while (markerRoot.children.length > present.length) markerRoot.remove(markerRoot.children[markerRoot.children.length - 1]);
      present.forEach((metal, index) => {
        let mesh = markerRoot.children[index] as THREE.Mesh | undefined;
        if (!mesh) {
          mesh = new THREE.Mesh(track(new THREE.SphereGeometry(1.7, 12, 10)), markerMat);
          markerRoot.add(mesh);
        }
        const spot = ZONE_AT[metal.zone];
        const side = index % 2 === 0 ? 1 : -1;
        mesh.position.set(spot[0] + side * index * 1.4, spot[1], spot[2]);
        mesh.scale.setScalar(1);
        mesh.visible = true;
      });
    };

    renderer.setAnimationLoop(() => {
      const now = performance.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const walkT = Math.min(1, (now - started) / WALK_MS);
      const arrived = walkT >= 1;
      const idle = Math.max(0, now - started - WALK_MS) / 1000;
      const stride = walkT * Math.PI * 5.2;
      rig.patient.position.lerpVectors(WALK_FROM, WALK_TO, easeInOut(walkT));
      const step = arrived ? Math.abs(Math.sin(idle * 1.45)) * 0.55 : Math.abs(Math.sin(stride)) * 1.6;
      rig.patient.position.y = 128 + step;

      const kind = rig.rigKind();
      if (posed !== kind) capturePose();

      const swing = arrived ? Math.sin(idle * 1.15) * 0.05 : Math.sin(stride) * 0.55;
      const leg = arrived ? Math.sin(idle * 0.85) * 0.03 : Math.sin(stride) * 0.42;
      rig.armL.position.copy(base.armLp);
      rig.armR.position.copy(base.armRp);
      rig.armL.rotation.copy(base.armL);
      rig.armR.rotation.copy(base.armR);
      rig.legL.rotation.copy(base.legL);
      rig.legR.rotation.copy(base.legR);
      rig.shankL.rotation.copy(base.shankL);
      rig.shankR.rotation.copy(base.shankR);
      rig.armL.rotation.x += swing;
      rig.armR.rotation.x -= swing;
      rig.legL.rotation.x -= leg;
      rig.legR.rotation.x += leg;
      rig.shankL.rotation.x += Math.max(0, -leg) * 0.7;
      rig.shankR.rotation.x += Math.max(0, leg) * 0.7;

      const breath = Math.sin((arrived ? idle : walkT) * 1.6) * 0.016;
      if (rig.torso.visible) rig.torso.scale.set(1, 1 + breath, 0.7);
      if (rig.gown.visible) rig.gown.scale.set(1, 1 + breath, 0.74);

      let head = 0;
      let yaw = TRAVEL_YAW;
      if (arrived) {
        const dx = camera.position.x - rig.patient.position.x;
        const dz = camera.position.z - rig.patient.position.z;
        const desired = Math.atan2(dx, dz);
        const turn = THREE.MathUtils.clamp(wrapAngle(desired - Math.PI), -0.45, 0.45);
        head = speakingRef.current ? turn : turn * 0.18;
        yaw = Math.PI + (speakingRef.current ? turn * 0.35 : Math.sin(idle * 0.45) * 0.03);
      }
      rig.patient.rotation.y = THREE.MathUtils.damp(rig.patient.rotation.y, yaw, 5, dt);
      rig.avatar.pose(STANDING, getPatientRigProfile());
      rig.avatar.nudge({ arm: swing, leg, head, chest: breath * 4 + (speakingRef.current ? 0.04 : 0) });

      const signature = `${protectionRef.current}|${removedRef.current.join(",")}`;
      if (accessoryKey && accessoryKey !== signature) ackUntil = now + 720;
      accessoryKey = signature;
      const ack = now < ackUntil ? Math.sin(((720 - (ackUntil - now)) / 720) * Math.PI) : 0;
      const nod = speakingRef.current && arrived ? Math.sin(idle * 6.4) * 0.045 : Math.sin(idle * 1.05) * 0.012;
      rig.patient.rotation.x = nod + ack * 0.16;
      rig.patient.rotation.z = Math.sin(idle * 0.8) * (arrived ? 0.014 : 0.028) + swing * 0.02;
      paintAccessories(ack);

      if (tickRef.current !== appliedTick) {
        appliedTick = tickRef.current;
        const anchor = (arrived ? rig.patient.position : WALK_TO).clone();
        anchor.y = 128;
        const next = acceptancePose(viewRef.current ?? "center", anchor);
        tween = {
          fromP: camera.position.clone(),
          fromT: controls.target.clone(),
          toP: next.position,
          toT: next.target,
          start: now,
        };
      }
      if (tween) {
        const t = Math.min(1, (now - tween.start) / CAMERA_TWEEN_MS);
        const e = easeInOut(t);
        camera.position.lerpVectors(tween.fromP, tween.toP, e);
        controls.target.lerpVectors(tween.fromT, tween.toT, e);
        if (t >= 1) tween = null;
      }
      controls.update();
      if (camera.position.y < 14) camera.position.y = 14;
      renderer.render(scene, camera);
    });

    return () => {
      renderer.setAnimationLoop(null);
      document.removeEventListener("fullscreenchange", onFullscreen);
      observer.disconnect();
      renderer.domElement.removeEventListener("wheel", releaseCamera);
      controls.removeEventListener("start", releaseCamera);
      controls.dispose();
      rig.releaseExternal();
      geometries.forEach((geometry) => geometry.dispose());
      extras.forEach((material) => material.dispose());
      room.dispose();
      look.dispose();
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [clinical.id, mode]);

  return (
    <div ref={hostRef} className="absolute inset-0" data-acceptance-room={clinical.id}>
      {speaking ? (
        <p className="pointer-events-none absolute top-16 left-1/2 z-10 -translate-x-1/2 rounded-full bg-white/95 px-3 py-1 text-[12px] font-medium text-[#1d5c4b] shadow">
          Il paziente sta rispondendo
        </p>
      ) : null}
    </div>
  );
}
