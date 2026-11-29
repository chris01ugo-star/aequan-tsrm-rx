/**
 * Volume toracico in Unità Hounsfield, pronto per il DRR e per un binario clinico.
 * I byte 0..255 mappano linearmente −1024..+1024 HU (texture WebGL2 R8).
 * Le scapole e il diaframma respiratorio non sono congelati qui: li valuta lo shader.
 *
 * Assi in cm, origine al centro del volume: x laterale (destra del paziente < 0),
 * y cranio-caudale (craniale > 0), z antero-posteriore (anteriore > 0).
 */

export type VolumeSource = "procedural-ct" | "clinical-bin";

export type CtVolumeDescriptor = {
  id: string;
  dims: [number, number, number];
  spacingMm: [number, number, number];
  huMin: number;
  huMax: number;
  data: Uint8Array;
  source: VolumeSource;
};

export const HU_MIN = -1024;
export const HU_MAX = 1024;

const NX = 192;
const NY = 192;
const NZ = 140;
const SX_MM = 2.1;
const SY_MM = 2.1;
const SZ_MM = 2.1;

let cached: CtVolumeDescriptor | null = null;

export function huToByte(hu: number): number {
  const t = (hu - HU_MIN) / (HU_MAX - HU_MIN);
  if (t <= 0) return 0;
  if (t >= 1) return 255;
  return (t * 255 + 0.5) | 0;
}

type ClinicalMeta = {
  id?: string;
  dims: [number, number, number];
  spacingMm: [number, number, number];
  huMin?: number;
  huMax?: number;
};

/** Carica un volume esterno `.json` + `.bin` (uint8, stessa scala HU). */
export async function loadClinicalVolume(metaUrl: string, binUrl: string): Promise<CtVolumeDescriptor> {
  const meta = (await (await fetch(metaUrl)).json()) as ClinicalMeta;
  const buffer = await (await fetch(binUrl)).arrayBuffer();
  const data = new Uint8Array(buffer);
  const [nx, ny, nz] = meta.dims;
  if (!nx || !ny || !nz || data.length !== nx * ny * nz) {
    throw new Error("Volume clinico illeggibile: dims e buffer non coincidono.");
  }
  return {
    id: meta.id ?? "clinical",
    dims: [nx, ny, nz],
    spacingMm: meta.spacingMm,
    huMin: meta.huMin ?? HU_MIN,
    huMax: meta.huMax ?? HU_MAX,
    data,
    source: "clinical-bin",
  };
}

type V3 = [number, number, number];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash3(x: number, y: number, z: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function valueNoise(x: number, y: number, z: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fy = y - yi;
  const fz = z - zi;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const w = fz * fz * (3 - 2 * fz);
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const c = (dx: number, dy: number, dz: number) => hash3(xi + dx, yi + dy, zi + dz);
  return lerp(
    lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), v),
    lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), v),
    w,
  );
}

function fbm(x: number, y: number, z: number): number {
  return valueNoise(x, y, z) * 0.55 + valueNoise(x * 2.1, y * 2.1, z * 2.1) * 0.3 + valueNoise(x * 4.3, y * 4.3, z * 4.3) * 0.15;
}

function smooth(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Semiassi del tronco (cm) al livello y: torace a botte, spalle, collo. */
function torsoRadii(y: number): { w: number; d: number; z0: number } {
  const chest = 15.6 - 0.006 * (y + 2) * (y + 2);
  const neckBlend = smooth(13.5, 17.5, y);
  const w = chest * (1 - neckBlend) + 6.2 * neckBlend;
  const d = (10.6 - 0.004 * y * y) * (1 - neckBlend) + 6 * neckBlend;
  return { w, d, z0: -0.4 - neckBlend * 0.8 };
}

function superEllipse(x: number, z: number, w: number, d: number): number {
  return Math.pow(Math.abs(x) / w, 2.3) + Math.pow(Math.abs(z) / d, 2.1);
}

/** Campo di distanza dal segmento ab, con l'asse y scalato (sezione ellittica). */
function segDist(p: V3, a: V3, b: V3, yScale: number): number {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const abz = b[2] - a[2];
  const apx = p[0] - a[0];
  const apy = p[1] - a[1];
  const apz = p[2] - a[2];
  const len2 = abx * abx + aby * aby + abz * abz || 1e-6;
  const t = Math.min(1, Math.max(0, (apx * abx + apy * aby + apz * abz) / len2));
  const dx = apx - abx * t;
  const dy = (apy - aby * t) * yScale;
  const dz = apz - abz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function catmull(points: V3[], samples: number): V3[] {
  const out: V3[] = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    for (let s = 0; s < samples; s += 1) {
      const t = s / samples;
      const t2 = t * t;
      const t3 = t2 * t;
      const at = (k: number) =>
        0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3);
      out.push([at(0), at(1), at(2)]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/** Fantoccio TC del Caso 01. Generato una sola volta e tenuto in memoria. */
export function getThoraxCtVolume(): CtVolumeDescriptor {
  if (cached) return cached;

  const hu = new Float32Array(NX * NY * NZ);
  const lungMask = new Uint8Array(NX * NY * NZ);
  const sx = SX_MM / 10;
  const sy = SY_MM / 10;
  const sz = SZ_MM / 10;
  const ox = (-NX * sx) / 2;
  const oy = (-NY * sy) / 2;
  const oz = (-NZ * sz) / 2;
  const index = (x: number, y: number, z: number) => z * NY * NX + y * NX + x;
  const coord = (x: number, y: number, z: number): V3 => [ox + (x + 0.5) * sx, oy + (y + 0.5) * sy, oz + (z + 0.5) * sz];

  for (let z = 0; z < NZ; z += 1) {
    const pz = oz + (z + 0.5) * sz;
    for (let y = 0; y < NY; y += 1) {
      const py = oy + (y + 0.5) * sy;
      const { w, d, z0 } = torsoRadii(py);
      const zc = pz - z0;
      for (let x = 0; x < NX; x += 1) {
        const px = ox + (x + 0.5) * sx;
        const i = index(x, y, z);
        let body = superEllipse(px, zc, w, d);
        const shoulder =
          ((Math.abs(px) - 14.2) / 4.9) ** 2 + ((py - 12.4) / 4.4) ** 2 + ((pz + 1) / 6.2) ** 2;
        const k = 0.35;
        const blendT = Math.min(1, Math.max(0, 0.5 + (shoulder - body) / (2 * k)));
        body = shoulder * (1 - blendT) + body * blendT - k * blendT * (1 - blendT);
        if (body > 1.04) {
          hu[i] = -1000;
          continue;
        }
        const skinDepth = 1 - body;
        const fat = smooth(0.05, 0.11, skinDepth) * (1 - smooth(0.13, 0.19, skinDepth));
        let value = -1000 + 1035 * smooth(-0.04, 0.02, skinDepth);
        value += (-95 - 35) * fat;

        const inner = superEllipse(px, zc, w - 2.1, d - 2.2);
        if (inner < 1.08 && py < 15.8 && py > -17) {
          const ax = Math.abs(px);
          const apex = 15.4 - 0.11 * (ax - 6.4) ** 2 - 0.07 * (pz + 0.5) ** 2;
          let medial = 2.4 + 0.8 * smooth(10, 7, py);
          medial += smooth(-3.5, -5.5, pz) * Math.max(0, 3.4 + Math.max(0, -4.5 - pz) * 0.1 - medial);
          medial += Math.max(0, pz - 4) * 0.35;
          medial += Math.exp(-(((py - 2.5) / 3.2) ** 2)) * 1.6;
          const edge = 0.22;
          const lungness =
            smooth(medial - edge, medial + edge, ax) *
            smooth(apex + edge, apex - edge, py) *
            smooth(1.06, 0.96, inner);
          if (lungness > 0) {
            if (lungness > 0.5) lungMask[i] = 1;
            const lungHu = -840 + fbm(px * 0.9, py * 0.9, pz * 0.9) * 90;
            value += (lungHu - value) * lungness;
          }
        }
        hu[i] = value;
      }
    }
  }

  const stamp = (
    a: V3,
    b: V3,
    radius: number,
    paint: (dist: number, current: number, inLung: boolean, p: V3) => number,
    yScale = 1,
  ) => {
    const reach = radius + 0.4;
    const x0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - reach - ox) / sx));
    const x1 = Math.min(NX - 1, Math.ceil((Math.max(a[0], b[0]) + reach - ox) / sx));
    const y0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - reach / yScale - oy) / sy));
    const y1 = Math.min(NY - 1, Math.ceil((Math.max(a[1], b[1]) + reach / yScale - oy) / sy));
    const z0 = Math.max(0, Math.floor((Math.min(a[2], b[2]) - reach - oz) / sz));
    const z1 = Math.min(NZ - 1, Math.ceil((Math.max(a[2], b[2]) + reach - oz) / sz));
    for (let z = z0; z <= z1; z += 1) {
      for (let y = y0; y <= y1; y += 1) {
        for (let x = x0; x <= x1; x += 1) {
          const p = coord(x, y, z);
          const dist = segDist(p, a, b, yScale);
          if (dist > reach) continue;
          const i = index(x, y, z);
          hu[i] = paint(dist, hu[i], lungMask[i] === 1, p);
        }
      }
    }
  };

  const tube = (path: V3[], radius: number, paint: (dist: number, current: number, inLung: boolean, p: V3) => number, yScale = 1) => {
    for (let k = 0; k < path.length - 1; k += 1) stamp(path[k], path[k + 1], radius, paint, yScale);
  };

  const soft = (target: number, radius: number) => (dist: number, current: number) => {
    const cover = smooth(radius + 0.18, radius - 0.18, dist);
    return cover > 0 ? current + (target - current) * cover : current;
  };

  const cortical = (radius: number, shell: number, cortex: number, marrow: number) => (dist: number, current: number) => {
    if (dist > radius + 0.15) return current;
    const edge = smooth(radius + 0.15, radius - 0.15, dist);
    const t = Math.max(shell, 0.24);
    const ring = smooth(radius - t - 0.14, radius - t + 0.08, dist);
    const value = marrow + (cortex - marrow) * ring;
    return Math.max(current, current + (value - current) * edge);
  };

  const rng = mulberry32(20260129);

  const heart = (p: V3) => {
    const cx = p[0] - 2.6;
    const cy = p[1] + 5.4;
    const cz = p[2] - 1.6;
    const a = -0.5;
    const rx = cx * Math.cos(a) - cy * Math.sin(a);
    const ry = cx * Math.sin(a) + cy * Math.cos(a);
    return (rx / 8.4) ** 2 + (ry / 6.0) ** 2 + (cz / 6.2) ** 2;
  };
  for (let z = 0; z < NZ; z += 1) {
    for (let y = 0; y < NY; y += 1) {
      for (let x = 0; x < NX; x += 1) {
        const p = coord(x, y, z);
        if (p[1] > 4 || p[1] < -15) continue;
        const q = heart(p);
        if (q < 1.08) {
          const i = index(x, y, z);
          const cover = smooth(1.08, 0.92, q);
          hu[i] += (42 - hu[i]) * cover;
          if (cover > 0.5) lungMask[i] = 0;
        }
      }
    }
  }

  const great = (path: V3[], radius: number) =>
    tube(catmull(path, 8), radius, (dist, current, inLung, p) => {
      const value = soft(40, radius)(dist, current);
      if (dist < radius) lungMask[index(Math.round((p[0] - ox) / sx - 0.5), Math.round((p[1] - oy) / sy - 0.5), Math.round((p[2] - oz) / sz - 0.5))] = 0;
      return inLung || dist < radius ? value : current;
    });
  great(
    [
      [1.2, -1.5, 2.6],
      [0.9, 4, 2.2],
      [1.4, 7.4, 0.6],
      [3, 7.8, -2.2],
      [3.3, 5, -4.6],
      [2.6, -4, -5.2],
      [1.8, -16, -5.4],
    ],
    1.6,
  );
  great(
    [
      [1.6, 0.5, 3.4],
      [2.8, 2.8, 1.6],
      [5.2, 2.6, -0.4],
    ],
    1.25,
  );
  great(
    [
      [1.4, 1.2, 2.4],
      [-1.5, 2.8, 0.6],
      [-4.8, 2.4, -0.4],
    ],
    1.1,
  );
  great(
    [
      [-2.7, 11, 1.4],
      [-2.9, 5, 1.6],
      [-2.6, -1, 1.8],
    ],
    1.05,
  );

  const airway = (path: V3[], radius: number) =>
    tube(catmull(path, 8), radius + 0.25, (dist, current) => {
      if (dist < radius) return -980;
      if (dist < radius + 0.25) return Math.max(current, 30);
      return current;
    });
  airway(
    [
      [0, 20, 0.2],
      [0, 14, 0.4],
      [0, 7.2, 0],
    ],
    0.9,
  );
  airway(
    [
      [0, 7.2, 0],
      [-2.4, 5.2, -0.2],
      [-4.6, 3.6, -0.6],
    ],
    0.65,
  );
  airway(
    [
      [0, 7.2, 0],
      [2.6, 5.6, -0.4],
      [5, 3.4, -0.8],
    ],
    0.6,
  );

  const vessel = (start: V3, dir: V3, length: number, radius: number, depth: number) => {
    if (depth > 5 || radius < 0.06) return;
    const end: V3 = [start[0] + dir[0] * length, start[1] + dir[1] * length, start[2] + dir[2] * length];
    stamp(start, end, radius, (dist, current, inLung) => {
      if (!inLung) return current;
      const cover = smooth(radius + 0.16, Math.max(0, radius - 0.12), dist) * Math.min(1, radius / 0.1 + 0.3);
      return current + (50 - current) * cover;
    });
    const branches = depth < 2 ? 3 : 2;
    for (let k = 0; k < branches; k += 1) {
      const spread = 0.55 + rng() * 0.35;
      const nd: V3 = [
        dir[0] + (rng() - 0.5) * spread,
        dir[1] + (rng() - 0.5) * spread,
        dir[2] + (rng() - 0.5) * spread * 0.8,
      ];
      const n = Math.hypot(nd[0], nd[1], nd[2]) || 1;
      vessel(end, [nd[0] / n, nd[1] / n, nd[2] / n], length * (0.68 + rng() * 0.12), radius * 0.7, depth + 1);
    }
  };
  for (const side of [-1, 1]) {
    const hilum: V3 = [side * 5.2, 2.6, -0.4];
    const targets: V3[] = [
      [side * 4, 12, 0],
      [side * 8, 10, -2],
      [side * 10, 5, 1],
      [side * 11, 0, -2],
      [side * 9, -5, 2],
      [side * 8, -8, -4],
      [side * 5, -9, 1],
      [side * 12, -4, -1],
      [side * 6, 6, 4],
      [side * 7, -2, -6],
    ];
    for (const target of targets) {
      const dir: V3 = [target[0] - hilum[0], target[1] - hilum[1], target[2] - hilum[2]];
      const n = Math.hypot(dir[0], dir[1], dir[2]);
      vessel(hilum, [dir[0] / n, dir[1] / n, dir[2] / n], 3.4, 0.58, 0);
    }
  }

  for (let z = 0; z < NZ; z += 1) {
    for (let y = 0; y < NY; y += 1) {
      for (let x = 0; x < NX; x += 1) {
        const i = index(x, y, z);
        if (!lungMask[i]) continue;
        const p = coord(x, y, z);
        const q = ((p[0] + 9.4) / 3.6) ** 2 + ((p[1] + 7.4) / 3.0) ** 2 + ((p[2] + 2.5) / 4.6) ** 2;
        if (q > 2.6) continue;
        const n = fbm(p[0] * 0.8 + 11, p[1] * 0.8, p[2] * 0.8);
        const w = smooth(0.2, -0.35, q - 1 + (n - 0.5) * 1.6);
        if (w <= 0) continue;
        hu[i] += (20 - hu[i]) * w * (0.55 + n * 0.35);
      }
    }
  }
  airway(
    [
      [-4.6, 3.6, -0.6],
      [-6.4, -0.6, -1],
      [-8.2, -4.6, -2],
      [-9.6, -7.6, -2.6],
    ],
    0.32,
  );
  airway(
    [
      [-6.4, -0.6, -1],
      [-9, -4, -1.4],
      [-11, -7, -2.4],
    ],
    0.22,
  );

  const vertebraPitch = 2.55;
  for (let k = -9; k <= 8; k += 1) {
    const yc = k * vertebraPitch + 1.2;
    const half = vertebraPitch / 2 - 0.3;
    const radius = 1.75 + Math.max(0, -k) * 0.05;
    const yA = Math.max(0, Math.floor((yc - half - 0.3 - oy) / sy));
    const yB = Math.min(NY - 1, Math.ceil((yc + half + 0.3 - oy) / sy));
    const xA = Math.max(0, Math.floor((-radius - 0.3 - ox) / sx));
    const xB = Math.min(NX - 1, Math.ceil((radius + 0.3 - ox) / sx));
    const zA = Math.max(0, Math.floor((-5.6 - radius - 0.3 - oz) / sz));
    const zB = Math.min(NZ - 1, Math.ceil((-5.6 + radius + 0.3 - oz) / sz));
    for (let z = zA; z <= zB; z += 1) {
      for (let y = yA; y <= yB; y += 1) {
        for (let x = xA; x <= xB; x += 1) {
          const p = coord(x, y, z);
          const r = Math.hypot(p[0], (p[2] + 5.6) * 1.15);
          const dy = Math.abs(p[1] - yc);
          const i = index(x, y, z);
          if (r > radius + 0.1) continue;
          if (dy > half + 0.3) continue;
          if (dy > half) {
            hu[i] = Math.max(hu[i], 85);
            continue;
          }
          const shell = Math.min(radius - r, half - dy);
          hu[i] = Math.max(hu[i], shell < 0.25 ? 430 : 175);
        }
      }
    }
    stamp([-1.3, yc - 0.5, -7.4], [-1.1, yc + 0.5, -8.8], 0.45, cortical(0.45, 0.18, 520, 220));
    stamp([1.3, yc - 0.5, -7.4], [1.1, yc + 0.5, -8.8], 0.45, cortical(0.45, 0.18, 520, 220));
    stamp([0, yc, -9.0], [0, yc - 1.4, -10.0], 0.38, cortical(0.38, 0.15, 500, 220));
    stamp([-1.5, yc + 0.3, -7.8], [-3.6, yc + 0.6, -8.4], 0.42, cortical(0.42, 0.16, 500, 220));
    stamp([1.5, yc + 0.3, -7.8], [3.6, yc + 0.6, -8.4], 0.42, cortical(0.42, 0.16, 500, 220));
  }

  stamp([0, 11.6, 9.0], [0, 9.0, 9.2], 1.9, cortical(1.9, 0.3, 520, 200), 2.2);
  stamp([0, 8.6, 9.2], [0, -5.4, 9.6], 1.25, cortical(1.25, 0.25, 500, 190), 2.4);

  for (const side of [-1, 1]) {
    tube(
      catmull(
        [
          [side * 1.8, 11.4, 7.6],
          [side * 5.2, 12.2, 7.0],
          [side * 9, 12.4, 5.2],
          [side * 12.6, 13.2, 2.4],
          [side * 15.4, 14, -0.8],
        ],
        8,
      ),
      0.78,
      cortical(0.78, 0.24, 700, 230),
    );
  }

  for (let rib = 1; rib <= 12; rib += 1) {
    const headY = 14.2 - (rib - 1) * 2.18;
    const span = rib === 1 ? 2.3 : rib <= 7 ? 2.75 : rib <= 10 ? 2.5 : 1.55;
    const drop = rib === 1 ? 3 : 6.5 + Math.min(rib, 7) * 0.45 - Math.max(0, rib - 9) * 1.6;
    const radius = rib === 1 ? 0.46 : 0.52;
    for (const side of [-1, 1]) {
      const path: V3[] = [];
      const steps = 34;
      for (let s = 0; s <= steps; s += 1) {
        const t = s / steps;
        const theta = t * span;
        const yRef = headY - drop * t + Math.sin(t * Math.PI * 0.9) * 1.6;
        const { w, d, z0 } = torsoRadii(yRef);
        const rx = (w - 1.25) * (rib === 1 ? 0.72 : 1);
        const rz = d - 1.3;
        const x = side * (2.2 + (rx - 2.2) * Math.sin(theta));
        const zz = z0 - rz * Math.cos(theta) * (t < 0.08 ? 0.82 + t * 2.2 : 1);
        path.push([x, yRef, zz]);
      }
      const posterior = path.slice(0, 22);
      const anterior = path.slice(21);
      tube(posterior, radius, cortical(radius, 0.15, 600, 200), 0.95);
      tube(anterior, radius * 0.88, cortical(radius * 0.88, 0.13, 520, 180), 0.95);
      if (rib <= 10) {
        const end = path[path.length - 1];
        const sternumY = rib <= 7 ? 10.5 - (rib - 1) * 2.4 : end[1] - 1.2;
        const cart: V3[] = catmull(
          [
            end,
            [end[0] * 0.6, (end[1] + sternumY) / 2, end[2] + 1.2],
            [side * 1.4, sternumY, 9.2],
          ],
          6,
        );
        tube(cart, radius * 0.85, soft(110, radius * 0.85), 0.95);
      }
    }
  }

  for (let z = 0; z < NZ; z += 1) {
    for (let y = 0; y < NY; y += 1) {
      for (let x = 0; x < NX; x += 1) {
        const p = coord(x, y, z);
        const g = (p[0] - 6.6) ** 2 / 7.2 + (p[2] - 1.2) ** 2 / 7.2;
        if (p[1] > -14.2 && p[1] < -11.4 && g + ((p[1] + 14.2) / 3.2) ** 2 < 1) hu[index(x, y, z)] = -960;
      }
    }
  }

  const data = new Uint8Array(NX * NY * NZ);
  for (let i = 0; i < data.length; i += 1) data[i] = huToByte(hu[i]);

  cached = {
    id: "thorax-caso-01-r3",
    dims: [NX, NY, NZ],
    spacingMm: [SX_MM, SY_MM, SZ_MM],
    huMin: HU_MIN,
    huMax: HU_MAX,
    data,
    source: "procedural-ct",
  };
  return cached;
}
