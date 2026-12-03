import * as THREE from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { BodyDistrict, ClinicalCase, RoomGeometryState } from "@/types/rx";

export type PatientRigKind = "glb" | "procedural";

export type PatientRigProfile = {
  sex: "M" | "F";
  district: BodyDistrict;
  station: "stativo" | "tavolo";
};

type BoneRole =
  | "hips"
  | "spine"
  | "chest"
  | "head"
  | "upperArmL"
  | "foreArmL"
  | "handL"
  | "upperArmR"
  | "foreArmR"
  | "handR"
  | "thighL"
  | "shinL"
  | "thighR"
  | "shinR";

type BoundBone = {
  bone: THREE.Bone;
  bind: THREE.Quaternion;
  axis: THREE.Vector3;
};

type LimbAim = {
  upperL: readonly [number, number, number];
  upperR: readonly [number, number, number];
  foreL: readonly [number, number, number];
  foreR: readonly [number, number, number];
  thighL: readonly [number, number, number];
  thighR: readonly [number, number, number];
  shinL: readonly [number, number, number];
  shinR: readonly [number, number, number];
  chestX: number;
};

const MODEL_URL: Record<PatientRigProfile["sex"], string> = {
  M: "/models/patient-male.glb",
  F: "/models/patient-female.glb",
};

/** Quota del busto rispetto all'altezza: allinea il torace all'origine T7 della sala (128 cm su 175). */
const CHEST_RATIO = 128 / 175;

const PREFERRED: Record<BoneRole, readonly string[]> = {
  hips: ["hips", "pelvis", "hip"],
  spine: ["spine", "spine01", "spine1"],
  chest: ["spine2", "spine02", "chest", "spine03", "spine3"],
  head: ["head"],
  upperArmL: ["leftarm", "leftupperarm", "upperarml", "lupperarm", "arml"],
  foreArmL: ["leftforearm", "leftlowerarm", "lowerarml", "forearml", "lforearm"],
  handL: ["lefthand", "handl", "lhand"],
  upperArmR: ["rightarm", "rightupperarm", "upperarmr", "rupperarm", "armr"],
  foreArmR: ["rightforearm", "rightlowerarm", "lowerarmr", "forearmr", "rforearm"],
  handR: ["righthand", "handr", "rhand"],
  thighL: ["leftupleg", "leftthigh", "thighl", "lupleg", "upperlegl"],
  shinL: ["leftleg", "leftcalf", "calfl", "shinl", "lowerlegl"],
  thighR: ["rightupleg", "rightthigh", "thighr", "rupleg", "upperlegr"],
  shinR: ["rightleg", "rightcalf", "calfr", "shinr", "lowerlegr"],
};

const RANK = new Map<string, { role: BoneRole; rank: number }>();
(Object.keys(PREFERRED) as BoneRole[]).forEach((role) => {
  PREFERRED[role].forEach((name, rank) => RANK.set(name, { role, rank }));
});

const DOWN_L: LimbAim = {
  upperL: [0.22, -0.97, 0.08],
  upperR: [-0.22, -0.97, 0.08],
  foreL: [0.12, -1, 0.05],
  foreR: [-0.12, -1, 0.05],
  thighL: [0.08, -1, 0.04],
  thighR: [-0.08, -1, 0.04],
  shinL: [0.04, -1, 0.02],
  shinR: [-0.04, -1, 0.02],
  chestX: 0,
};

const POSES = {
  pa: {
    ...DOWN_L,
    upperL: [-0.32, -0.72, 0.58],
    upperR: [0.32, -0.72, 0.58],
    foreL: [-0.18, -0.12, 1],
    foreR: [0.18, -0.12, 1],
    chestX: 0.12,
  },
  paRolled: {
    ...DOWN_L,
    upperL: [-0.48, -0.5, 0.72],
    upperR: [0.48, -0.5, 0.72],
    foreL: [-0.22, 0.02, 1],
    foreR: [0.22, 0.02, 1],
    chestX: 0.24,
  },
  ll: {
    ...DOWN_L,
    upperL: [0.16, 1, 0.06],
    upperR: [-0.16, 1, 0.06],
    foreL: [0.04, 1, 0],
    foreR: [-0.04, 1, 0],
  },
  shoulder: {
    ...DOWN_L,
    upperL: [0.9, 0.2, 0.28],
    upperR: [-0.9, 0.2, 0.28],
    foreL: [0.82, -0.12, 0.42],
    foreR: [-0.82, -0.12, 0.42],
  },
  table: {
    ...DOWN_L,
    upperL: [0.38, -0.88, 0.22],
    upperR: [-0.38, -0.88, 0.22],
    foreL: [0.22, -0.85, 0.28],
    foreR: [-0.22, -0.85, 0.28],
    thighL: [0.06, -0.92, 0.28],
    thighR: [-0.06, -0.92, 0.28],
    shinL: [0.02, -0.55, 0.84],
    shinR: [-0.02, -0.55, 0.84],
  },
  tableLl: {
    ...DOWN_L,
    upperL: [-0.12, -0.2, 0.97],
    upperR: [0.12, -0.2, 0.97],
    foreL: [-0.06, -0.05, 1],
    foreR: [0.06, -0.05, 1],
    thighL: [0.04, -0.9, 0.35],
    thighR: [-0.04, -0.9, 0.35],
    shinL: [0.02, -0.45, 0.9],
    shinR: [-0.02, -0.45, 0.9],
  },
  wrist: {
    ...DOWN_L,
    upperL: [0.98, 0.06, 0.16],
    upperR: [-0.2, -0.96, 0.12],
    foreL: [1, -0.02, 0.06],
    foreR: [-0.1, -1, 0.04],
    thighL: [0.06, -0.94, 0.22],
    thighR: [-0.06, -0.94, 0.22],
    shinL: [0.02, -0.7, 0.7],
    shinR: [-0.02, -0.7, 0.7],
  },
} satisfies Record<string, LimbAim>;

const _profile: PatientRigProfile = { sex: "M", district: "torace", station: "stativo" };
const templates = new Map<string, THREE.Group | null>();
const inflight = new Map<string, Promise<THREE.Group | null>>();
const bindAxis = new THREE.Vector3();
const aimDelta = new THREE.Quaternion();
const swingEuler = new THREE.Euler();
const swingQuat = new THREE.Quaternion();
const worldDir = new THREE.Vector3();
const parentDir = new THREE.Vector3();
const parentInverse = new THREE.Matrix4();
const fallbackAxis = new THREE.Vector3();

let gltfLoader: GLTFLoader | null = null;
let reported = "";

function decoderLoader(): GLTFLoader {
  if (gltfLoader) return gltfLoader;
  const draco = new DRACOLoader();
  draco.setDecoderPath("/draco/");
  gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(draco);
  return gltfLoader;
}

function normalizeBoneName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "").replace(/^mixamorig/, "");
}

/** Nomi Mixamo (`mixamorig:LeftArm`) e MPFB/UE (`upperarm_l`, `pelvis`) sullo stesso ruolo. */
export function resolvePatientBones(root: THREE.Object3D): Partial<Record<BoneRole, THREE.Bone>> {
  const found = new Map<BoneRole, { bone: THREE.Bone; rank: number }>();
  root.traverse((node) => {
    const bone = node as THREE.Bone;
    if (!bone.isBone) return;
    const match = RANK.get(normalizeBoneName(bone.name));
    if (!match) return;
    const current = found.get(match.role);
    if (!current || match.rank < current.rank) found.set(match.role, { bone, rank: match.rank });
  });
  const resolved: Partial<Record<BoneRole, THREE.Bone>> = {};
  found.forEach((entry, role) => {
    resolved[role] = entry.bone;
  });
  return resolved;
}

function childAxis(bone: THREE.Bone): THREE.Vector3 {
  const child = bone.children.find((node) => (node as THREE.Bone).isBone) as THREE.Bone | undefined;
  if (!child || child.position.lengthSq() < 1e-8) return new THREE.Vector3(0, 1, 0);
  return child.position.clone().normalize();
}

function captureBind(root: THREE.Object3D): BoundBone[] {
  const resolved = resolvePatientBones(root);
  return (Object.keys(resolved) as BoneRole[])
    .map((role) => resolved[role])
    .filter((bone): bone is THREE.Bone => Boolean(bone))
    .map((bone) => ({ bone, bind: bone.quaternion.clone(), axis: childAxis(bone) }));
}

function standAndFit(source: THREE.Object3D, sex: PatientRigProfile["sex"]): THREE.Group {
  source.position.set(0, 0, 0);
  source.rotation.set(0, 0, 0);
  source.scale.set(1, 1, 1);
  source.updateMatrixWorld(true);
  const size = new THREE.Box3().setFromObject(source).getSize(new THREE.Vector3());
  const orient = new THREE.Group();
  orient.add(source);
  if (size.z > size.y && size.z >= size.x) orient.rotation.x = -Math.PI / 2;
  else if (size.x > size.y && size.x >= size.z) orient.rotation.z = Math.PI / 2;
  orient.updateMatrixWorld(true);

  const measured = new THREE.Box3().setFromObject(orient).getSize(new THREE.Vector3());
  const target = sex === "F" ? 165 : 175;
  orient.scale.setScalar(target / Math.max(measured.y, 0.001));
  orient.updateMatrixWorld(true);

  const fitted = new THREE.Box3().setFromObject(orient);
  const center = fitted.getCenter(new THREE.Vector3());
  orient.position.set(-center.x, -fitted.min.y, -center.z);

  const ground = new THREE.Group();
  ground.name = "patient-ground";
  ground.add(orient);
  const rig = new THREE.Group();
  rig.name = "patient-rig";
  rig.add(ground);
  ground.position.y = -target * CHEST_RATIO;

  rig.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    if ((mesh as THREE.SkinnedMesh).isSkinnedMesh) mesh.frustumCulled = false;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    materials.forEach((entry) => {
      const physical = entry as THREE.MeshStandardMaterial;
      if (!physical.isMeshStandardMaterial) return;
      physical.roughness = Math.max(physical.roughness, 0.42);
      physical.metalness = Math.min(physical.metalness, 0.08);
      physical.envMapIntensity = 0.85;
    });
  });
  return rig;
}

function ownInstance(root: THREE.Object3D) {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  root.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry = mesh.geometry.clone();
    geometries.push(mesh.geometry);
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const cloned = list.map((material) => material.clone());
    mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
    materials.push(...cloned);
  });
  return () => {
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
  };
}

async function loadTemplate(sex: PatientRigProfile["sex"]): Promise<THREE.Group | null> {
  const url = MODEL_URL[sex];
  if (templates.has(url)) return templates.get(url) ?? null;
  const pending = inflight.get(url);
  if (pending) return pending;
  const request = (async () => {
    try {
      const response = await fetch(url);
      if (!response.ok) {
        templates.set(url, null);
        return null;
      }
      const buffer = await response.arrayBuffer();
      const gltf = await decoderLoader().parseAsync(buffer, url);
      const rig = standAndFit(gltf.scene, sex);
      templates.set(url, rig);
      return rig;
    } catch {
      templates.set(url, null);
      return null;
    } finally {
      inflight.delete(url);
    }
  })();
  inflight.set(url, request);
  return request;
}

function aimBone(entry: BoundBone, root: THREE.Object3D, direction: readonly [number, number, number]) {
  const parent = entry.bone.parent;
  if (!parent) return;
  worldDir.set(direction[0], direction[1], direction[2]).normalize();
  worldDir.transformDirection(root.matrixWorld);
  parentInverse.copy(parent.matrixWorld).invert();
  parentDir.copy(worldDir).transformDirection(parentInverse).normalize();
  bindAxis.copy(entry.axis).applyQuaternion(entry.bind).normalize();
  const dot = THREE.MathUtils.clamp(bindAxis.dot(parentDir), -1, 1);
  if (dot > 0.9995) {
    entry.bone.quaternion.copy(entry.bind);
    return;
  }
  if (dot < -0.9995) {
    fallbackAxis.set(Math.abs(bindAxis.y) < 0.9 ? 0 : 1, Math.abs(bindAxis.y) < 0.9 ? 1 : 0, 0);
    fallbackAxis.cross(bindAxis).normalize();
    aimDelta.setFromAxisAngle(fallbackAxis, Math.PI);
  } else {
    aimDelta.setFromUnitVectors(bindAxis, parentDir);
  }
  entry.bone.quaternion.copy(entry.bind).premultiply(aimDelta);
}

function swingBone(entry: BoundBone | undefined, x: number) {
  if (!entry) return;
  swingEuler.set(x, 0, 0);
  swingQuat.setFromEuler(swingEuler);
  entry.bone.quaternion.copy(entry.bind).multiply(swingQuat);
}

function poseOf(state: RoomGeometryState, profile: PatientRigProfile): LimbAim {
  const table = profile.station === "tavolo" && state.decubitus === "supino";
  if (profile.district === "polso" && (table || state.decubitus === "supino")) return POSES.wrist;
  if (profile.district === "spalla" && !table) return POSES.shoulder;
  if (table && state.projection === "LL") return POSES.tableLl;
  if (table) return POSES.table;
  if (state.projection === "LL") return POSES.ll;
  if (state.projection === "PA") return state.shouldersRolledForward ? POSES.paRolled : POSES.pa;
  return DOWN_L;
}

function applyPose(root: THREE.Object3D, bones: BoundBone[], pose: LimbAim, breath: RoomGeometryState["respiration"]) {
  const find = (role: BoneRole) => bones.find((entry) => RANK.get(normalizeBoneName(entry.bone.name))?.role === role);
  const aim = (role: BoneRole, direction: readonly [number, number, number]) => {
    const entry = find(role);
    if (entry) aimBone(entry, root, direction);
  };
  bones.forEach((entry) => entry.bone.quaternion.copy(entry.bind));
  const breathX = breath === "apnea_inspiratoria" ? -0.06 : breath === "apnea_espiratoria" ? 0.05 : 0;
  swingBone(find("chest") ?? find("spine"), pose.chestX + breathX);
  root.updateWorldMatrix(true, true);
  aim("upperArmL", pose.upperL);
  aim("upperArmR", pose.upperR);
  aim("thighL", pose.thighL);
  aim("thighR", pose.thighR);
  root.updateWorldMatrix(true, true);
  aim("foreArmL", pose.foreL);
  aim("foreArmR", pose.foreR);
  aim("shinL", pose.shinL);
  aim("shinR", pose.shinR);
}

export function publishPatientRig(clinical: Pick<ClinicalCase, "sex" | "district" | "recommendedStation">) {
  _profile.sex = /^f/i.test(clinical.sex.trim()) ? "F" : "M";
  _profile.district = clinical.district ?? "torace";
  _profile.station = clinical.recommendedStation ?? "stativo";
}

export function getPatientRigProfile(): PatientRigProfile {
  return _profile;
}

export function patientRigKey(): string {
  return `${_profile.sex}|${_profile.district}|${_profile.station}`;
}

export type ReceptionMotion = {
  arm: number;
  leg: number;
  head: number;
  chest: number;
};

function boneRole(bone: THREE.Bone): BoneRole | undefined {
  return RANK.get(normalizeBoneName(bone.name))?.role;
}

/** Delta locale sopra la posa già applicata. Non tocca il bind: la sala non lo chiama. */
function nudgeBones(bones: BoundBone[], motion: ReceptionMotion) {
  const tilt = (role: BoneRole, x: number, y = 0) => {
    const entry = bones.find((item) => boneRole(item.bone) === role);
    if (!entry) return;
    swingEuler.set(x, y, 0);
    swingQuat.setFromEuler(swingEuler);
    entry.bone.quaternion.multiply(swingQuat);
  };
  tilt("upperArmL", motion.arm);
  tilt("upperArmR", -motion.arm);
  tilt("foreArmL", motion.arm * 0.45);
  tilt("foreArmR", -motion.arm * 0.45);
  tilt("thighL", -motion.leg);
  tilt("thighR", motion.leg);
  tilt("shinL", Math.max(0, motion.leg) * 0.55);
  tilt("shinR", Math.max(0, -motion.leg) * 0.55);
  tilt("head", motion.chest * 0.25, motion.head);
  tilt("chest", motion.chest, motion.head * 0.4);
}

export type PatientAvatar = {
  sync: (profile: PatientRigProfile) => void;
  pose: (state: RoomGeometryState, profile: PatientRigProfile) => void;
  nudge: (motion: ReceptionMotion) => void;
  kind: () => PatientRigKind;
  dispose: () => void;
};

export function createPatientAvatar(host: THREE.Group, procedural: THREE.Object3D, onKind: (kind: PatientRigKind) => void): PatientAvatar {
  let token = 0;
  let sex: PatientRigProfile["sex"] | null = null;
  let kind: PatientRigKind = "procedural";
  let instance: THREE.Object3D | null = null;
  let release: (() => void) | null = null;
  let bones: BoundBone[] = [];

  const report = (next: PatientRigKind, active: PatientRigProfile["sex"]) => {
    kind = next;
    onKind(next);
    const label = `${active} ${next}`;
    if (reported === label) return;
    reported = label;
    console.debug(`[sala-3d] manichino ${label}`);
  };

  const drop = () => {
    release?.();
    release = null;
    instance?.removeFromParent();
    instance = null;
    bones = [];
    procedural.visible = true;
    kind = "procedural";
  };

  const mount = (template: THREE.Group, active: PatientRigProfile["sex"]) => {
    drop();
    const copy = cloneSkeleton(template);
    release = ownInstance(copy);
    bones = captureBind(copy);
    if (bones.length < 4) {
      release();
      release = null;
      copy.removeFromParent();
      report("procedural", active);
      return;
    }
    host.add(copy);
    instance = copy;
    procedural.visible = false;
    report("glb", active);
  };

  return {
    sync(profile) {
      if (sex === profile.sex) return;
      sex = profile.sex;
      const active = profile.sex;
      const current = ++token;
      void loadTemplate(active).then((template) => {
        if (current !== token || sex !== active) return;
        if (!template) {
          drop();
          report("procedural", active);
          return;
        }
        mount(template, active);
      });
    },
    pose(state, profile) {
      if (!instance || bones.length === 0) return;
      applyPose(instance, bones, poseOf(state, profile), state.respiration);
    },
    nudge(motion) {
      if (!instance || bones.length === 0) return;
      nudgeBones(bones, motion);
    },
    kind: () => kind,
    dispose() {
      token += 1;
      drop();
      onKind("procedural");
    },
  };
}
