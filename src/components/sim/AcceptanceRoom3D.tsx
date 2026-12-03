"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { createStudioLook } from "@/lib/room3dMaterials";
import { createPhantom } from "@/lib/room3dPhantom";
import { getPatientRigProfile } from "@/lib/room3dPatientGlb";
import type { CaseMetal, ClinicalCase, MetalZone, RoomGeometryState } from "@/types/rx";
import type { Acceptance } from "@/components/sim/examSession";

const STANDING: RoomGeometryState = {
  projection: "AP",
  decubitus: "ortostatismo",
  patientRotationDeg: 0,
  shouldersRolledForward: false,
  respiration: "respiro_libero",
  centeringOffsetXCm: 0,
  centeringOffsetYCm: 0,
  sidCm: 180,
  tubeAngulationCCDeg: 0,
  tubeAngulationMLDeg: 0,
  collimationWidthCm: 35,
  collimationHeightCm: 40,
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

function easeOut(t: number) {
  return 1 - (1 - t) ** 3;
}

export function AcceptanceRoom3D({
  clinical,
  speaking,
  protection,
  removedIds,
  metals,
}: {
  clinical: ClinicalCase;
  speaking: boolean;
  protection: Acceptance["protection"];
  removedIds: string[];
  metals: CaseMetal[];
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const speakingRef = useRef(speaking);
  const protectionRef = useRef(protection);
  const removedRef = useRef(removedIds);
  const metalsRef = useRef(metals);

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
    renderer.setClearColor(0xe7eeea, 1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.domElement.className = "absolute inset-0 h-full w-full";
    host.prepend(renderer.domElement);

    const look = createStudioLook(renderer);
    const scene = new THREE.Scene();
    scene.environment = look.environment.texture;
    scene.environmentIntensity = 0.8;
    scene.add(look.key);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd5ddd8, 0.7));

    const geometries: THREE.BufferGeometry[] = [];
    const extras: THREE.Material[] = [];
    const track = (geometry: THREE.BufferGeometry) => {
      geometries.push(geometry);
      return geometry;
    };
    const box = (size: [number, number, number], material: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(track(new THREE.BoxGeometry(...size)), material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
      return mesh;
    };

    const floor = box([520, 2, 520], look.floor, 0, 0, 0);
    floor.receiveShadow = true;
    box([240, 160, 4], look.medicalWhite, 0, 80, -150);
    box([90, 8, 46], look.anthracite, -78, 72, 70);
    box([70, 46, 3], look.slate, -78, 98, 48);

    const rig = createPhantom(look, track);
    rig.skinMeshes.forEach((mesh) => {
      mesh.material = look.examSkin;
    });
    rig.torso.visible = true;
    rig.gown.visible = false;
    rig.skeleton.visible = false;
    rig.t7.visible = false;
    rig.scapMark.visible = false;
    rig.surfaceMarks.visible = false;
    rig.armL.position.set(-18, 14, 1);
    rig.armR.position.set(18, 14, 1);
    rig.armL.rotation.set(0.15, 0, 0.35);
    rig.armR.rotation.set(0.15, 0, -0.35);
    rig.patientBody.position.set(0, 0, 0);
    rig.patientBody.rotation.set(0, 0, 0);
    rig.patient.position.set(0, 128, 0);

    const walk = new THREE.Group();
    walk.add(rig.patient);
    scene.add(walk);

    const markerMat = new THREE.MeshStandardMaterial({ color: 0xc9852a, roughness: 0.45, metalness: 0.2, emissive: 0x8a5a12, emissiveIntensity: 0.25 });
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

    const interview = { ...getPatientRigProfile(), station: "stativo" as const, district: "torace" as const };
    rig.avatar.sync(getPatientRigProfile());
    let posed: string | null = null;

    const camera = new THREE.PerspectiveCamera(32, 1, 2, 2000);
    camera.position.set(78, 146, 228);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 118, 10);
    controls.enableDamping = true;
    controls.minDistance = 150;
    controls.maxDistance = 340;
    controls.minPolarAngle = 1.05;
    controls.maxPolarAngle = 1.5;
    controls.minAzimuthAngle = -0.55;
    controls.maxAzimuthAngle = 0.55;
    controls.enablePan = false;

    const started = performance.now();
    const resize = () => {
      const width = host.clientWidth;
      const height = host.clientHeight;
      if (width < 2 || height < 2) return;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    resize();

    const paintAccessories = () => {
      const worn = protectionRef.current;
      apron.visible = worn === "apron";
      collar.visible = worn === "apron";
      contact.visible = worn === "contact";
      const removed = new Set(removedRef.current);
      const present = metalsRef.current.filter((metal) => !removed.has(metal.id));
      while (markerRoot.children.length > present.length) {
        const last = markerRoot.children[markerRoot.children.length - 1];
        markerRoot.remove(last);
      }
      present.forEach((metal, index) => {
        let mesh = markerRoot.children[index] as THREE.Mesh | undefined;
        if (!mesh) {
          mesh = new THREE.Mesh(track(new THREE.SphereGeometry(1.7, 12, 10)), markerMat);
          markerRoot.add(mesh);
        }
        const spot = ZONE_AT[metal.zone];
        const side = index % 2 === 0 ? 1 : -1;
        mesh.position.set(spot[0] + side * (index * 1.4), spot[1], spot[2]);
        mesh.visible = true;
      });
    };

    renderer.setAnimationLoop(() => {
      const now = performance.now();
      const walkT = Math.min(1, (now - started) / 1800);
      walk.position.z = THREE.MathUtils.lerp(-170, 0, easeOut(walkT));
      if (walkT >= 1) {
        const idle = (now - started - 1800) / 1000;
        walk.position.y = Math.sin(idle * 1.5) * 1.1;
        walk.rotation.z = Math.sin(idle * 1.05) * 0.012;
        const nod = speakingRef.current ? Math.sin(idle * 7) * 0.045 : Math.sin(idle * 0.8) * 0.01;
        rig.patient.rotation.x = nod;
      }
      const kind = rig.rigKind();
      if (kind === "glb" && posed !== kind) {
        posed = kind;
        rig.avatar.pose(STANDING, interview);
        renderer.domElement.dataset.patientRig = "glb";
      } else if (posed === null) {
        posed = kind;
        renderer.domElement.dataset.patientRig = kind;
      }
      paintAccessories();
      controls.update();
      renderer.render(scene, camera);
    });

    return () => {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      controls.dispose();
      rig.releaseExternal();
      geometries.forEach((geometry) => geometry.dispose());
      extras.forEach((material) => material.dispose());
      look.dispose();
      scene.clear();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
  }, [clinical.id]);

  return (
    <div ref={hostRef} className="absolute inset-0" data-acceptance-room={clinical.id}>
      {speaking ? (
        <p className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 rounded-full bg-white/95 px-3 py-1 text-[12px] font-medium text-[#1d5c4b] shadow">
          Il paziente sta rispondendo
        </p>
      ) : null}
    </div>
  );
}
