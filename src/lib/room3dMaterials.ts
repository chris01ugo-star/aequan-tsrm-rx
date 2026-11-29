import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export type StudioLook = {
  medicalWhite: THREE.MeshPhysicalMaterial;
  brushed: THREE.MeshStandardMaterial;
  anthracite: THREE.MeshStandardMaterial;
  carbon: THREE.MeshStandardMaterial;
  slate: THREE.MeshStandardMaterial;
  leadGlass: THREE.MeshPhysicalMaterial;
  fresnelSkin: THREE.ShaderMaterial;
  examSkin: THREE.MeshStandardMaterial;
  gown: THREE.MeshStandardMaterial;
  bone: THREE.MeshStandardMaterial;
  lung: THREE.MeshStandardMaterial;
  heart: THREE.MeshStandardMaterial;
  beam: THREE.ShaderMaterial;
  field: THREE.LineBasicMaterial;
  laser: THREE.LineBasicMaterial;
  ray: THREE.LineBasicMaterial;
  mark: THREE.MeshBasicMaterial;
  chamber: THREE.MeshBasicMaterial;
  chamberIdle: THREE.MeshBasicMaterial;
  detectorFace: THREE.MeshStandardMaterial;
  floor: THREE.MeshStandardMaterial;
  screen: THREE.MeshStandardMaterial;
  lamp: THREE.MeshStandardMaterial;
  key: THREE.DirectionalLight;
  environment: THREE.WebGLRenderTarget;
  dispose: () => void;
};

const FRESNEL_VERT = `
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vec4 viewPos = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-viewPos.xyz);
  gl_Position = projectionMatrix * viewPos;
}
`;

const FRESNEL_FRAG = `
precision highp float;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  float fres = pow(1.0 - abs(dot(normalize(vNormal), normalize(vView))), 2.15);
  vec3 core = vec3(0.62, 0.80, 0.74);
  vec3 edge = vec3(0.11, 0.42, 0.34);
  gl_FragColor = vec4(mix(core, edge, fres), mix(0.22, 0.85, fres));
}
`;

const BEAM_VERT = `
attribute float aAlong;
varying float vAlong;
void main() {
  vAlong = aAlong;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const BEAM_FRAG = `
precision highp float;
varying float vAlong;
uniform float uHot;
void main() {
  vec3 cool = vec3(1.0, 0.86, 0.55);
  vec3 hot = vec3(0.91, 0.64, 0.24);
  float body = smoothstep(0.02, 0.22, vAlong) * (1.0 - smoothstep(0.82, 1.0, vAlong));
  gl_FragColor = vec4(mix(cool, hot, uHot), body * mix(0.26, 0.45, uHot));
}
`;

function canvasTexture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D non disponibile");
  paint(ctx);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function carbonMap(): THREE.CanvasTexture {
  const texture = canvasTexture(64, 64, (ctx) => {
    ctx.fillStyle = "#c5ced8";
    ctx.fillRect(0, 0, 64, 64);
    ctx.strokeStyle = "#f4f7fb";
    ctx.lineWidth = 1;
    for (let i = -64; i < 128; i += 4) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + 64, 64);
      ctx.stroke();
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 3);
  return texture;
}

/** Vinile ospedaliero: fondo caldo, puntinato leggero, giunti a quadrotte da 60 cm. */
function floorMap(): THREE.CanvasTexture {
  const texture = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = "#dfe3df";
    ctx.fillRect(0, 0, 256, 256);
    let seed = 7;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    for (let i = 0; i < 2600; i += 1) {
      const tone = 196 + Math.floor(rand() * 44);
      ctx.fillStyle = `rgba(${tone - 8},${tone},${tone - 6},0.55)`;
      ctx.fillRect(rand() * 256, rand() * 256, 1.4, 1.4);
    }
    ctx.strokeStyle = "rgba(150,162,156,0.45)";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(0.75, 0.75, 254.5, 254.5);
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(7, 6);
  return texture;
}

/** Griglia di centratura del flat panel: croce, centimetri, bordo campo. */
export function detectorMap(): THREE.CanvasTexture {
  return canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = "#26302d";
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = "#3a4844";
    ctx.lineWidth = 1;
    for (let i = 16; i < 256; i += 16) {
      ctx.beginPath();
      ctx.moveTo(i, 8);
      ctx.lineTo(i, 248);
      ctx.moveTo(8, i);
      ctx.lineTo(248, i);
      ctx.stroke();
    }
    ctx.strokeStyle = "#7fc4ad";
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 18, 220, 220);
    ctx.beginPath();
    ctx.moveTo(128, 28);
    ctx.lineTo(128, 228);
    ctx.moveTo(28, 128);
    ctx.lineTo(228, 128);
    ctx.stroke();
    ctx.fillStyle = "#F8FAFC";
    ctx.fillRect(124, 124, 8, 8);
  });
}

export function createHeadDisplay(): { texture: THREE.CanvasTexture; paint: (sid: number, cc: number, ml: number) => void } {
  const canvas = document.createElement("canvas");
  canvas.width = 160;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D non disponibile");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const paint = (sid: number, cc: number, ml: number) => {
    ctx.fillStyle = "#141a18";
    ctx.fillRect(0, 0, 160, 64);
    ctx.strokeStyle = "#2c3833";
    ctx.strokeRect(1, 1, 158, 62);
    ctx.fillStyle = "#7fc4ad";
    ctx.font = "16px ui-monospace, monospace";
    ctx.fillText(`SID  ${sid} cm`, 10, 26);
    ctx.fillStyle = "#F8FAFC";
    ctx.fillText(`CC ${cc}°   ML ${ml}°`, 10, 48);
    texture.needsUpdate = true;
  };
  paint(180, 0, 0);
  return { texture, paint };
}

/** Luci da studio, ambiente PMREM e materiali PBR della sala. */
export function createStudioLook(renderer: THREE.WebGLRenderer): StudioLook {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const environment = pmrem.fromScene(envScene, 0.04);
  envScene.traverse((node) => {
    const mesh = node as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.dispose();
    const material = mesh.material;
    if (Array.isArray(material)) material.forEach((item) => item.dispose());
    else material.dispose();
  });
  pmrem.dispose();

  const textures: THREE.Texture[] = [];
  const remember = <T extends THREE.Texture>(texture: T) => {
    textures.push(texture);
    return texture;
  };
  const carbon = remember(carbonMap());
  const resin = remember(floorMap());
  const panel = remember(detectorMap());

  const medicalWhite = new THREE.MeshPhysicalMaterial({
    color: 0xf3f6fa,
    roughness: 0.28,
    metalness: 0.04,
    clearcoat: 0.42,
    clearcoatRoughness: 0.18,
  });
  const brushed = new THREE.MeshStandardMaterial({
    color: 0xb9c2be,
    roughness: 0.32,
    metalness: 0.75,
  });
  const anthracite = new THREE.MeshStandardMaterial({
    color: 0x3b4541,
    roughness: 0.5,
    metalness: 0.25,
  });
  const carbonMat = new THREE.MeshStandardMaterial({
    map: carbon,
    color: 0x56625d,
    roughness: 0.45,
    metalness: 0.2,
  });
  const slate = new THREE.MeshStandardMaterial({
    color: 0x4f6a63,
    roughness: 0.8,
    metalness: 0.05,
  });
  const leadGlass = new THREE.MeshPhysicalMaterial({
    color: 0xc5d5e4,
    roughness: 0.04,
    metalness: 0.08,
    transparent: true,
    opacity: 0.28,
    transmission: 0.65,
    thickness: 0.6,
    ior: 1.45,
    depthWrite: false,
  });
  const fresnelSkin = new THREE.ShaderMaterial({
    vertexShader: FRESNEL_VERT,
    fragmentShader: FRESNEL_FRAG,
    transparent: true,
    depthWrite: false,
  });
  const examSkin = new THREE.MeshStandardMaterial({
    color: 0xe0c3ad,
    roughness: 0.6,
    metalness: 0.02,
  });
  const gown = new THREE.MeshStandardMaterial({
    color: 0x8fb4c6,
    roughness: 0.85,
    metalness: 0.03,
  });
  const bone = new THREE.MeshStandardMaterial({
    color: 0xede6d6,
    roughness: 0.45,
    metalness: 0.04,
  });
  const lung = new THREE.MeshStandardMaterial({
    color: 0x7fc4ad,
    roughness: 0.55,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  const heart = new THREE.MeshStandardMaterial({
    color: 0xc0505a,
    roughness: 0.5,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const beam = new THREE.ShaderMaterial({
    vertexShader: BEAM_VERT,
    fragmentShader: BEAM_FRAG,
    uniforms: { uHot: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const field = new THREE.LineBasicMaterial({ color: 0xe8a33d });
  const laser = new THREE.LineBasicMaterial({ color: 0xff3b30 });
  const ray = new THREE.LineBasicMaterial({ color: 0x1d5c4b });
  const mark = new THREE.MeshBasicMaterial({ color: 0xe8a33d });
  const chamber = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const chamberIdle = new THREE.MeshBasicMaterial({
    color: 0x1d5c4b,
    transparent: true,
    opacity: 0.08,
    depthWrite: false,
  });
  const detectorFace = new THREE.MeshStandardMaterial({
    map: panel,
    roughness: 0.55,
    metalness: 0.2,
  });
  const floor = new THREE.MeshStandardMaterial({
    map: resin,
    color: 0xffffff,
    roughness: 0.55,
    metalness: 0.0,
  });
  const screen = new THREE.MeshStandardMaterial({
    color: 0x1d2a26,
    emissive: 0x2f7a63,
    emissiveIntensity: 0.55,
    roughness: 0.3,
  });
  const lamp = new THREE.MeshStandardMaterial({
    color: 0xe8a33d,
    emissive: 0xe8a33d,
    emissiveIntensity: 1.4,
    roughness: 0.35,
  });

  const key = new THREE.DirectionalLight(0xfffaf2, 1.15);
  key.position.set(-60, 300, -90);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.radius = 3;
  key.shadow.camera.near = 40;
  key.shadow.camera.far = 480;
  key.shadow.camera.left = -160;
  key.shadow.camera.right = 160;
  key.shadow.camera.top = 160;
  key.shadow.camera.bottom = -160;
  key.shadow.bias = -0.00025;
  key.shadow.normalBias = 0.035;

  const materials: THREE.Material[] = [
    medicalWhite,
    brushed,
    anthracite,
    carbonMat,
    slate,
    leadGlass,
    fresnelSkin,
    examSkin,
    gown,
    bone,
    lung,
    heart,
    beam,
    field,
    laser,
    ray,
    mark,
    chamber,
    chamberIdle,
    detectorFace,
    floor,
    screen,
    lamp,
  ];

  return {
    medicalWhite,
    brushed,
    anthracite,
    carbon: carbonMat,
    slate,
    leadGlass,
    fresnelSkin,
    examSkin,
    gown,
    bone,
    lung,
    heart,
    beam,
    field,
    laser,
    ray,
    mark,
    chamber,
    chamberIdle,
    detectorFace,
    floor,
    screen,
    lamp,
    key,
    environment,
    dispose: () => {
      materials.forEach((material) => material.dispose());
      textures.forEach((texture) => texture.dispose());
      environment.dispose();
      key.shadow.map?.dispose();
    },
  };
}
