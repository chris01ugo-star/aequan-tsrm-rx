/**
 * DRR conico WebGL2. Un solo contesto offscreen, riusato per ogni scatto.
 * Se WebGL2 non c'è, il chiamante torna al renderer procedurale.
 */

import { getThoraxCtVolume, type CtVolumeDescriptor } from "@/lib/ctVolume";
import { stampUnremovedMetal } from "@/lib/foreignMetal";
import { oidCm, toRoomGeometry } from "@/lib/rxGeometry";
import type { LatentImage, Technique } from "@/types/rx";

export const DRR_SIZE = 768;
const STEPS = 232;
/** Fattore di scala dei raggi in pixel rispetto alla matrice storica a 512. */
const PX = DRR_SIZE / 512;

export type DrrExposure = {
  /** Fluenza relativa al detettore. 1 = tecnica di riferimento. */
  fluence: number;
  exposureTimeMs: number;
  ugMm: number;
  gridCutoff: number;
  gridAsymmetry: number;
  anodeHeel: number;
  /** Frazione di scatter già calcolata in rxPhysics. */
  scatterMix: number;
  /** Raggio del mosso su una matrice da 512 px. */
  motionPx: number;
  /** Rapporto di spessore. 1 = adulto di riferimento. */
  habitus: number;
  contrastExp: number;
  oidCm?: number;
};

type Engine = {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  program: WebGLProgram;
  vao: WebGLVertexArrayObject;
  texture: WebGLTexture;
  volumeId: string;
  loc: Record<string, WebGLUniformLocation | null>;
};

let engine: Engine | null = null;
let unavailable = false;

const VERT = `#version 300 es
void main() {
  vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
  gl_Position = vec4(p, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp sampler3D;

uniform sampler3D uVolume;
uniform float uSid;
uniform float uOid;
uniform float uRot;
uniform float uCc;
uniform float uMl;
uniform vec2 uCenter;
uniform float uProj;
uniform vec3 uOrigin;
uniform vec3 uSize;
uniform float uKvp;
uniform float uInsp;
uniform float uRolled;
uniform float uSeed;
uniform float uHabitus;
uniform float uContrastExp;

out vec4 outColor;

vec4 pack(float v) {
  vec4 bit = vec4(1.0, 255.0, 65025.0, 16581375.0);
  vec4 enc = fract(bit * clamp(v, 0.0, 1.0));
  enc -= enc.yzww * vec4(1.0 / 255.0, 1.0 / 255.0, 1.0 / 255.0, 0.0);
  return enc;
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453);
}

vec3 beamToPatient(vec3 b) {
  vec3 q = vec3(b.x - uCenter.x, b.y + uCenter.y, b.z - uOid);
  float c = cos(uRot);
  float s = sin(uRot);
  q = vec3(c * q.x + s * q.z, q.y, -s * q.x + c * q.z);
  if (uProj < 0.5) return vec3(q.x, q.y, -q.z);
  if (uProj < 1.5) return vec3(q.x, q.y, q.z);
  return vec3(-q.z, q.y, -q.x);
}

float scapula(vec3 p) {
  float ax = abs(p.x);
  float lateral = mix(8.6, 15.2, uRolled);
  float zc = mix(-5.4, 4.2, uRolled);
  float dx = (ax - lateral) / 3.4;
  float dy = (p.y - 7.6) / 6.2;
  float dz = (p.z - zc) / 0.42;
  float q = dx * dx + dy * dy + dz * dz;
  if (q > 1.0 || p.y < 1.2 || p.y > 14.5) return 0.0;
  return 1.0 - q;
}

float muOf(vec3 p) {
  vec3 uv = (p - uOrigin) / uSize;
  float inside = step(0.0, uv.x) * step(uv.x, 1.0) * step(0.0, uv.y) * step(uv.y, 1.0) * step(0.0, uv.z) * step(uv.z, 1.0);
  float stored = texture(uVolume, clamp(uv, 0.0, 1.0)).r * 2048.0 - 1024.0;
  float ax = abs(p.x);
  float off = ax - 6.8;
  float dome = (p.x < 0.0 ? -6.0 : -7.4) - (uInsp - 0.65) * 7.2;
  dome -= off > 0.0 ? off * off * 0.085 : off * off * 0.05;
  dome += min(p.z + 1.0, 0.0) * 0.42 - max(p.z - 5.0, 0.0) * 0.12;
  float lungish = 1.0 - smoothstep(-860.0, -420.0, stored);
  float below = smoothstep(dome + 0.25, dome - 0.25, p.y);
  if (lungish > 0.45 && below > 0.0) {
    stored = mix(stored, 45.0, below);
    lungish *= 1.0 - below;
  }
  if (lungish > 0.5) stored -= (uInsp - 0.5) * 160.0;

  float boneW = smoothstep(180.0, 720.0, stored);
  float scap = scapula(p);
  boneW = max(boneW, scap);
  float density = clamp((stored + 1000.0) / 1000.0, 0.0, 1.12);
  density *= 1.0 - boneW;
  float E = max(28.0, uKvp * 0.40 + 12.0);
  float pe = pow(56.0 / E, uContrastExp);
  float mu = density * (0.155 + 0.045 * pe) + boneW * (0.30 + 0.3 * pe);
  if (lungish > 0.5) mu *= mix(1.28, 0.82, uInsp);
  if (uInsp < 0.5) {
    float hx = (p.x - 2.6) / 7.4;
    float hy = (p.y + 4.4) / 5.8;
    float hz = (p.z - 2.6) / 5.4;
    float heart = hx * hx + hy * hy + hz * hz;
    if (heart < 1.0) mu += (0.5 - uInsp) * 0.22;
  }
  return mu * inside * max(uHabitus, 0.2);
}

void main() {
  vec2 uv = gl_FragCoord.xy / vec2(${DRR_SIZE}.0);
  vec3 det = vec3((uv.x - 0.5) * 43.0, (uv.y - 0.5) * 43.0, 0.0);
  vec3 source = vec3(-tan(uMl) * uSid, -tan(uCc) * uSid, uSid);
  vec3 ro = beamToPatient(source);
  vec3 rd = beamToPatient(det) - ro;
  float len = length(rd);
  rd = len > 0.001 ? rd / len : vec3(0.0, 0.0, 1.0);
  vec3 bmin = uOrigin;
  vec3 bmax = uOrigin + uSize;
  vec3 inv = 1.0 / (rd + vec3(1e-5));
  vec3 t0 = (bmin - ro) * inv;
  vec3 t1 = (bmax - ro) * inv;
  vec3 tsm = min(t0, t1);
  vec3 tbg = max(t0, t1);
  float tN = max(max(tsm.x, tsm.y), tsm.z);
  float tF = min(min(tbg.x, tbg.y), tbg.z);
  float hit = tF > max(tN, 0.0) ? 1.0 : 0.0;
  float t = max(tN, 0.0);
  float stepLen = max((tF - t) / float(${STEPS - 1}), 0.08);
  t += hash(gl_FragCoord.xy) * stepLen;
  float tau = 0.0;
  for (int i = 0; i < ${STEPS}; i++) {
    float live = hit * step(t, tF);
    tau += muOf(ro + rd * t) * stepLen * live;
    t += stepLen;
  }
  outColor = pack(min(exp(-tau), 0.99999));
}`;

/** Rumore approssimativamente gaussiano (σ ≈ 0,58), senza pattern a righe. */
function grain(index: number, seed: number): number {
  let sum = 0;
  for (let k = 0; k < 4; k += 1) {
    let h = Math.imul(index ^ Math.imul(seed + k, 0x9e3779b1), 0x85ebca6b);
    h ^= h >>> 13;
    h = Math.imul(h, 0xc2b2ae35);
    h ^= h >>> 16;
    h = Math.imul(h ^ (index >>> 7), 0x27d4eb2f);
    h ^= h >>> 15;
    sum += (h >>> 0) / 4294967296;
  }
  return sum - 2;
}

/** Box blur a somme cumulative, O(1) per pixel qualunque sia il raggio. */
function boxPass(src: Float32Array, dst: Float32Array, size: number, r: number, horizontal: boolean) {
  const stride = horizontal ? 1 : size;
  const lineStep = horizontal ? size : 1;
  for (let line = 0; line < size; line += 1) {
    const base = line * lineStep;
    let sum = 0;
    let n = 0;
    for (let k = 0; k <= Math.min(r, size - 1); k += 1) {
      sum += src[base + k * stride];
      n += 1;
    }
    for (let k = 0; k < size; k += 1) {
      dst[base + k * stride] = sum / n;
      const add = k + r + 1;
      const drop = k - r;
      if (add < size) {
        sum += src[base + add * stride];
        n += 1;
      }
      if (drop >= 0) {
        sum -= src[base + drop * stride];
        n -= 1;
      }
    }
  }
}

function blurSeparable(
  src: Float32Array,
  size: number,
  radius: number,
  verticalOnly: boolean,
  passes = 1,
): Float32Array {
  const r = Math.max(1, Math.round(radius));
  let a = new Float32Array(src);
  let b = new Float32Array(src.length);
  for (let pass = 0; pass < passes; pass += 1) {
    if (!verticalOnly) {
      boxPass(a, b, size, r, true);
      [a, b] = [b, a];
    }
    boxPass(a, b, size, verticalOnly ? r : Math.max(1, Math.round(r * 0.9)), false);
    [a, b] = [b, a];
  }
  return a;
}

function percentile(values: Float32Array, count: number, q: number): number {
  const bins = 2048;
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < count; i += 1) {
    const v = values[i];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (!(hi > lo)) return lo;
  const hist = new Uint32Array(bins);
  const scale = (bins - 1) / (hi - lo);
  for (let i = 0; i < count; i += 1) hist[((values[i] - lo) * scale) | 0] += 1;
  const target = q * count;
  let acc = 0;
  for (let k = 0; k < bins; k += 1) {
    acc += hist[k];
    if (acc >= target) return lo + k / scale;
  }
  return hi;
}

const GLYPH: Record<"D" | "X" | "S", number[]> = {
  D: [0b11110, 0b10001, 0b10001, 0b10001, 0b10001, 0b10001, 0b11110],
  X: [0b10001, 0b10001, 0b01010, 0b00100, 0b01010, 0b10001, 0b10001],
  S: [0b01111, 0b10000, 0b10000, 0b01110, 0b00001, 0b00001, 0b11110],
};

function stampMarker(pixels: Float32Array, shutter: Uint8Array, side: "DX" | "SX", collW: number, collH: number) {
  const letters = side === "DX" ? (["D", "X"] as const) : (["S", "X"] as const);
  const scale = Math.round(3 * PX);
  const glyphW = 5 * scale;
  const gap = Math.round(2 * PX);
  const bw = glyphW * 2 + gap + Math.round(8 * PX);
  const bh = 7 * scale + Math.round(6 * PX);
  const margin = Math.round(8 * PX);
  const fieldLeft = ((1 - collW / 43) / 2) * DRR_SIZE;
  const fieldTop = ((1 - collH / 43) / 2) * DRR_SIZE;
  const fieldRight = DRR_SIZE - fieldLeft;
  const x0 = Math.round(side === "DX" ? fieldLeft + margin : fieldRight - bw - margin);
  const y0 = Math.round(fieldTop + margin);
  for (let y = 0; y < bh; y += 1) {
    for (let x = 0; x < bw; x += 1) {
      const px = x0 + x;
      const py = y0 + y;
      if (px < 0 || py < 0 || px >= DRR_SIZE || py >= DRR_SIZE) continue;
      const i = py * DRR_SIZE + px;
      if (shutter[i] === 0) continue;
      pixels[i] = 3980;
    }
  }
  letters.forEach((letter, index) => {
    const rows = GLYPH[letter];
    const ox = x0 + Math.round(4 * PX) + index * (glyphW + gap);
    const oy = y0 + Math.round(3 * PX);
    for (let row = 0; row < 7; row += 1) {
      for (let col = 0; col < 5; col += 1) {
        if (((rows[row] >> (4 - col)) & 1) === 0) continue;
        for (let sy = 0; sy < scale; sy += 1) {
          for (let sx = 0; sx < scale; sx += 1) {
            const px = ox + col * scale + sx;
            const py = oy + row * scale + sy;
            if (px < 0 || py < 0 || px >= DRR_SIZE || py >= DRR_SIZE) continue;
            const i = py * DRR_SIZE + px;
            if (shutter[i] === 0) continue;
            pixels[i] = 360;
          }
        }
      }
    }
  });
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error("Shader WebGL non creato");
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) ?? "";
    gl.deleteShader(shader);
    throw new Error(log);
  }
  return shader;
}

function uploadVolume(gl: WebGL2RenderingContext, texture: WebGLTexture, volume: CtVolumeDescriptor) {
  const [nx, ny, nz] = volume.dims;
  gl.bindTexture(gl.TEXTURE_3D, texture);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, nx, ny, nz, 0, gl.RED, gl.UNSIGNED_BYTE, volume.data);
}

function ensure(volume: CtVolumeDescriptor): Engine | null {
  if (unavailable) return null;
  if (engine && engine.volumeId === volume.id && !engine.gl.isContextLost()) return engine;
  disposeDrrEngine();
  const canvas = document.createElement("canvas");
  canvas.width = DRR_SIZE;
  canvas.height = DRR_SIZE;
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    preserveDrawingBuffer: true,
    powerPreference: "high-performance",
  });
  if (!gl) {
    unavailable = true;
    return null;
  }
  const vs = compile(gl, gl.VERTEX_SHADER, VERT);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAG);
  const program = gl.createProgram();
  if (!program) throw new Error("Programma DRR non creato");
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) ?? "";
    gl.deleteProgram(program);
    throw new Error(log);
  }
  const vao = gl.createVertexArray();
  if (!vao) throw new Error("VAO DRR non creato");
  const texture = gl.createTexture();
  if (!texture) throw new Error("Texture 3D non creata");
  uploadVolume(gl, texture, volume);
  const names = [
    "uVolume", "uSid", "uOid", "uRot", "uCc", "uMl", "uCenter", "uProj",
    "uOrigin", "uSize", "uKvp", "uInsp", "uRolled", "uSeed", "uHabitus", "uContrastExp",
  ];
  const loc: Engine["loc"] = {};
  for (const name of names) loc[name] = gl.getUniformLocation(program, name);
  engine = { canvas, gl, program, vao, texture, volumeId: volume.id, loc };
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    if (engine?.gl === gl) engine = null;
  });
  return engine;
}

export function disposeDrrEngine(): void {
  if (!engine) return;
  const { gl, program, texture, vao } = engine;
  gl.deleteProgram(program);
  gl.deleteTexture(texture);
  gl.deleteVertexArray(vao);
  engine = null;
  gl.getExtension("WEBGL_lose_context")?.loseContext();
}

export function warmupDrr(): void {
  if (unavailable || typeof document === "undefined") return;
  try {
    ensure(getThoraxCtVolume());
  } catch {
    unavailable = true;
    disposeDrrEngine();
  }
}

function inspirationOf(technique: Technique): number {
  if (technique.respiration === "INSP") return 1;
  if (technique.respiration === "ESP") return 0.35;
  return 0.65;
}

/**
 * Ray-marching conico sul volume TC. Ritorna null se WebGL2 non è disponibile,
 * così il chiamante usa il renderer procedurale.
 */
export function renderDrr(
  technique: Technique,
  seed: number,
  exposure: DrrExposure,
  unremovedMetalArtifact = false,
): LatentImage | null {
  if (unavailable || typeof document === "undefined") return null;
  let current: Engine;
  try {
    const ready = ensure(getThoraxCtVolume());
    if (!ready) return null;
    current = ready;
  } catch {
    unavailable = true;
    disposeDrrEngine();
    return null;
  }

  const volume = getThoraxCtVolume();
  const state = toRoomGeometry(technique);
  const [nx, ny, nz] = volume.dims;
  const sizeCm: [number, number, number] = [
    (nx * volume.spacingMm[0]) / 10,
    (ny * volume.spacingMm[1]) / 10,
    (nz * volume.spacingMm[2]) / 10,
  ];
  const origin: [number, number, number] = [-sizeCm[0] / 2, -sizeCm[1] / 2, -sizeCm[2] / 2];
  const proj = state.projection === "LL" ? 2 : state.projection === "AP" ? 1 : 0;
  const { gl, program, loc, vao, texture } = current;

  gl.viewport(0, 0, DRR_SIZE, DRR_SIZE);
  gl.useProgram(program);
  gl.bindVertexArray(vao);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_3D, texture);
  gl.uniform1i(loc.uVolume, 0);
  gl.uniform1f(loc.uSid, state.sidCm);
  gl.uniform1f(loc.uOid, exposure.oidCm ?? oidCm(state));
  gl.uniform1f(loc.uRot, (state.patientRotationDeg * Math.PI) / 180);
  gl.uniform1f(loc.uCc, (state.tubeAngulationCCDeg * Math.PI) / 180);
  gl.uniform1f(loc.uMl, (state.tubeAngulationMLDeg * Math.PI) / 180);
  gl.uniform2f(loc.uCenter, state.centeringOffsetXCm, state.centeringOffsetYCm);
  gl.uniform1f(loc.uProj, proj);
  gl.uniform3f(loc.uOrigin, origin[0], origin[1], origin[2]);
  gl.uniform3f(loc.uSize, sizeCm[0], sizeCm[1], sizeCm[2]);
  gl.uniform1f(loc.uKvp, technique.kvp);
  gl.uniform1f(loc.uInsp, inspirationOf(technique));
  gl.uniform1f(loc.uRolled, state.shouldersRolledForward ? 1 : 0);
  gl.uniform1f(loc.uSeed, (seed % 997) / 997);
  gl.uniform1f(loc.uHabitus, Math.max(0.2, exposure.habitus || 1));
  gl.uniform1f(loc.uContrastExp, exposure.contrastExp || 2.4);
  gl.getError();
  gl.drawArrays(gl.TRIANGLES, 0, 3);

  const error = gl.getError();
  if (error !== gl.NO_ERROR) return null;

  const packed = new Uint8Array(DRR_SIZE * DRR_SIZE * 4);
  gl.readPixels(0, 0, DRR_SIZE, DRR_SIZE, gl.RGBA, gl.UNSIGNED_BYTE, packed);

  const count = DRR_SIZE * DRR_SIZE;
  const transmission = new Float32Array(count);
  for (let y = 0; y < DRR_SIZE; y += 1) {
    const srcRow = (DRR_SIZE - 1 - y) * DRR_SIZE;
    const dstRow = y * DRR_SIZE;
    for (let x = 0; x < DRR_SIZE; x += 1) {
      const o = (srcRow + x) * 4;
      const r = packed[o] / 255;
      const g = packed[o + 1] / 255;
      const b = packed[o + 2] / 255;
      const a = packed[o + 3] / 255;
      transmission[dstRow + x] = r + g / 255 + b / 65025 + a / 16581375;
    }
  }

  const fluence = Math.max(0.05, exposure.fluence);
  let signal: Float32Array<ArrayBufferLike> = new Float32Array(count);
  for (let i = 0; i < count; i += 1) signal[i] = transmission[i] * fluence;

  const blurred = blurSeparable(signal, DRR_SIZE, 14 * PX, false, 2);
  const scatter = Math.min(0.62, Math.max(0, exposure.scatterMix));
  for (let i = 0; i < count; i += 1) {
    signal[i] = signal[i] * (1 - scatter) + blurred[i] * scatter;
  }

  const cutoff = exposure.gridCutoff;
  if (cutoff > 0.02) {
    for (let y = 0; y < DRR_SIZE; y += 1) {
      for (let x = 0; x < DRR_SIZE; x += 1) {
        const nx = x / (DRR_SIZE - 1);
        const edge = Math.max(0, Math.abs(nx - 0.5) - 0.28) / 0.22;
        const side = nx < 0.5 ? 1 - exposure.gridAsymmetry : 1 + exposure.gridAsymmetry;
        const fall = Math.min(1, edge * edge) * cutoff * Math.max(0.25, side);
        signal[y * DRR_SIZE + x] *= 1 - Math.min(0.92, fall);
      }
    }
  }

  const heel = Math.min(0.18, exposure.anodeHeel);
  if (heel > 0.002) {
    for (let y = 0; y < DRR_SIZE; y += 1) {
      const gain = 1 - heel * (0.5 - y / DRR_SIZE);
      const row = y * DRR_SIZE;
      for (let x = 0; x < DRR_SIZE; x += 1) signal[row + x] *= gain;
    }
  }

  const ugPx = Math.min(2.4, exposure.ugMm * 3.2) * PX;
  if (ugPx >= 0.45) signal = blurSeparable(signal, DRR_SIZE, ugPx, false);

  const motion = Math.min(14, Math.max(0, exposure.motionPx)) * (DRR_SIZE / 512);
  if (motion > 0.45) {
    const vertical = blurSeparable(signal, DRR_SIZE, motion, true);
    for (let i = 0; i < count; i += 1) signal[i] = signal[i] * 0.35 + vertical[i] * 0.65;
  }

  const rngSeed = seed >>> 0 || 1;
  for (let i = 0; i < count; i += 1) {
    const sigma = (0.0125 / Math.sqrt(Math.max(fluence, 0.05))) * Math.sqrt(Math.max(signal[i], 1e-6));
    signal[i] = Math.max(1e-6, signal[i] + grain(i, rngSeed) * sigma);
  }

  const pixels = new Float32Array(count);
  const shutter = new Uint8Array(count);
  const edgeGain = new Float32Array(count);
  const halfW = (technique.collW / 43) * 0.5 * DRR_SIZE;
  const halfH = (technique.collH / 43) * 0.5 * DRR_SIZE;
  const cx = DRR_SIZE / 2;
  const cy = DRR_SIZE / 2;
  const penumbra = 2.2 * PX;
  let fieldCount = 0;
  for (let y = 0; y < DRR_SIZE; y += 1) {
    for (let x = 0; x < DRR_SIZE; x += 1) {
      const i = y * DRR_SIZE + x;
      const outside = Math.max(Math.abs(x - cx) - halfW, Math.abs(y - cy) - halfH);
      if (outside > penumbra) continue;
      shutter[i] = 1;
      edgeGain[i] = outside > 0 ? 1 - outside / penumbra : 1;
      fieldCount += 1;
    }
  }
  if (fieldCount === 0) return { width: DRR_SIZE, height: DRR_SIZE, pixels, shutter };

  // Elaborazione DR: log, equalizzazione delle grandi aree, esaltazione dei dettagli, LUT.
  const logImg = new Float32Array(count);
  let fieldSum = 0;
  for (let i = 0; i < count; i += 1) {
    if (!shutter[i]) continue;
    const v = -Math.log(Math.max(signal[i] / fluence, 1e-5));
    logImg[i] = v;
    fieldSum += v;
  }
  const fieldMean = fieldSum / fieldCount;
  for (let i = 0; i < count; i += 1) if (!shutter[i]) logImg[i] = fieldMean;

  // Equalizzazione normalizzata sul solo tessuto: l'aria non deve creare aloni sul profilo cutaneo.
  const tissue = new Float32Array(count);
  const weighted = new Float32Array(count);
  let tissueSum = 0;
  let tissueW = 0;
  for (let i = 0; i < count; i += 1) {
    const v = logImg[i];
    const w = shutter[i] ? Math.min(1, Math.max(0, (v - 0.35) / 0.4)) : 0;
    tissue[i] = w;
    weighted[i] = v * w;
    tissueSum += v * w;
    tissueW += w;
  }
  const tissueMean = tissueW > 0 ? tissueSum / tissueW : fieldMean;
  const largeW = blurSeparable(weighted, DRR_SIZE, 30 * PX, false, 2);
  const largeM = blurSeparable(tissue, DRR_SIZE, 30 * PX, false, 2);
  const equalized = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    const local = largeM[i] > 0.02 ? largeW[i] / largeM[i] : tissueMean;
    equalized[i] = logImg[i] - 0.55 * tissue[i] * (local - tissueMean);
  }
  const fine = blurSeparable(equalized, DRR_SIZE, 2 * PX, false, 2);
  const mid = blurSeparable(equalized, DRR_SIZE, 7 * PX, false, 1);
  const detail = new Float32Array(fieldCount);
  let n = 0;
  for (let i = 0; i < count; i += 1) {
    const v = equalized[i] + 0.7 * (equalized[i] - fine[i]) + 0.6 * (fine[i] - mid[i]);
    equalized[i] = v;
    if (shutter[i]) detail[n++] = v;
  }

  const lo = Math.min(percentile(detail, fieldCount, 0.004), 0.08);
  const hi = Math.max(percentile(detail, fieldCount, 0.998), lo + 0.5);
  const shift = -0.075 * Math.log(fluence);
  const tanhK = Math.tanh(1.12);
  for (let i = 0; i < count; i += 1) {
    if (!shutter[i]) continue;
    let t = (equalized[i] - lo) / (hi - lo);
    t = Math.max(-0.1, Math.min(1.1, t));
    t = t > 0 ? Math.pow(t, 1.12) : t;
    let v = 0.5 + (0.5 * Math.tanh((t - 0.52) * 2.2)) / tanhK + shift;
    if (fluence > 4) {
      const wash = Math.min(0.34, (fluence - 4) / 30);
      v = v * (1 - wash) + 0.4 * wash;
    }
    const di = 10 * Math.log(Math.max(fluence, 0.02)) / Math.LN10;
    if (di > 2) {
      const s = Math.min(1, (di - 2) / 8);
      const thin = Math.max(0, Math.min(1, (0.55 - v) / 0.55));
      v = v * (1 - 0.4 * s * thin) * (1 - 0.1 * s);
    } else if (di < -2) {
      const s = Math.min(1, (-di - 2) / 6);
      v = v * (1 - 0.28 * s) + 0.5 * s;
    }
    // Aria e raggi che mancano il volume: nero radiografico, non un riquadro chiaro.
    if (logImg[i] < 0.07) {
      pixels[i] = 0;
      continue;
    }
    v = Math.min(0.9, Math.max(0, v));
    const mono = (1230 + v * 2100) * edgeGain[i];
    pixels[i] = Math.max(0, Math.min(4095, mono));
  }

  // L'aria fuori dal corpo, anche dopo lo scatter, resta nera: niente riquadro chiaro intorno alla lastra.
  const outsideAir = new Uint8Array(count);
  const stack: number[] = [];
  const markAir = (i: number) => {
    if (outsideAir[i] || !shutter[i] || transmission[i] < 0.8) return;
    outsideAir[i] = 1;
    stack.push(i);
  };
  for (let y = 0; y < DRR_SIZE; y += 1) {
    for (let x = 0; x < DRR_SIZE; x += 1) {
      const i = y * DRR_SIZE + x;
      if (!shutter[i] || transmission[i] < 0.8) continue;
      const onFieldEdge =
        x === 0 ||
        y === 0 ||
        x === DRR_SIZE - 1 ||
        y === DRR_SIZE - 1 ||
        !shutter[i - 1] ||
        !shutter[i + 1] ||
        (i >= DRR_SIZE && !shutter[i - DRR_SIZE]) ||
        (i < count - DRR_SIZE && !shutter[i + DRR_SIZE]);
      if (onFieldEdge) markAir(i);
    }
  }
  while (stack.length > 0) {
    const i = stack.pop() as number;
    const x = i % DRR_SIZE;
    if (x > 0) markAir(i - 1);
    if (x < DRR_SIZE - 1) markAir(i + 1);
    if (i >= DRR_SIZE) markAir(i - DRR_SIZE);
    if (i < count - DRR_SIZE) markAir(i + DRR_SIZE);
  }
  for (let i = 0; i < count; i += 1) if (outsideAir[i]) pixels[i] = 0;

  if (technique.markerSide === "DX" || technique.markerSide === "SX") {
    stampMarker(pixels, shutter, technique.markerSide, technique.collW, technique.collH);
  }
  if (unremovedMetalArtifact) stampUnremovedMetal(pixels, shutter, DRR_SIZE, DRR_SIZE);

  return { width: DRR_SIZE, height: DRR_SIZE, pixels, shutter };
}
