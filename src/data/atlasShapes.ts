import type { BodyDistrict } from "@/types/rx";
import type { AtlasProjection, AtlasShape } from "@/data/radiologicalAtlas";

/**
 * Sagome in spazio immagine 0..100 (angolo in alto a sinistra della lastra sorgente).
 * Il viewer le proietta sul frame quadrato con la stessa lettera-box del motore.
 *
 * Calibrazione:
 * - Torace PA/LL: fantoccio DRR 43 cm, apici ~15 cm craniali, basi e seni verso y immagine 74–80.
 * - Addome, rachide, spalla, polso, femore, piede, caviglia: JPEG di libreria
 *   (RX-05…RX-08, RX-10…RX-12). Il polso PA include l'intera mano: radio e scafoide
 *   stanno nel terzo inferiore, non a metà fotogramma.
 * - RX-09 è una mano ingessata ruotata: gli slot AP/LL non condividono l'inquadratura
 *   di RX-08, quindi le sagome del distretto restano quelle del polso standard.
 */
const P = (points: Array<[number, number]>): AtlasShape => ({ type: "polygon", points });
const E = (cx: number, cy: number, rx: number, ry: number, rotation?: number): AtlasShape =>
  rotation ? { type: "ellipse", cx, cy, rx, ry, rotation } : { type: "ellipse", cx, cy, rx, ry };
const D = (d: string): AtlasShape => ({ type: "path", d });

function smoothClosed(pts: Array<[number, number]>): string {
  const n = pts.length;
  const f = (value: number) => value.toFixed(1);
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`;
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C${f(c1x)},${f(c1y)} ${f(c2x)},${f(c2y)} ${f(p2[0])},${f(p2[1])}`;
  }
  return `${d} Z`;
}

/** Profilo chiuso irregolare: Bézier, non un'ellisse geometrica. */
function blob(cx: number, cy: number, rx: number, ry: number, rotation = 0, wobble = 0.16): AtlasShape {
  const rad = (rotation * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const count = 7;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
    const scale = 1 + wobble * Math.sin(i * 2.2 + cx * 0.07);
    const x = Math.cos(angle) * rx * scale;
    const y = Math.sin(angle) * ry * scale;
    pts.push([cx + x * cos - y * sin, cy + x * sin + y * cos]);
  }
  return D(smoothClosed(pts));
}

export const ATLAS_SHAPES: Record<string, AtlasShape> = {
  "tx-pa-apici": D("M31,21 C33,14 39,12 44,16 C43,22 36,23 31,21 Z M56,16 C59,12 67,13 70,20 C66,23 58,22 56,16 Z"),
  "tx-pa-clavicole": blob(50, 23, 11, 3.2, -6, 0.2),
  "tx-pa-scapole": blob(14, 38, 5.5, 13, 10, 0.18),
  "tx-pa-mediastino": D("M46,28 C51,26 55,30 55,38 C56,50 53,58 49,60 C45,57 44,46 45,36 C45,31 45,29 46,28 Z"),
  "tx-pa-cuore": D("M52,48 C62,46 72,52 72,62 C72,72 64,76 56,74 C48,72 46,64 49,56 C50,51 50,49 52,48 Z"),
  "tx-pa-diaframma": D("M18,76 C24,68 32,67 40,69 C48,72 48,77 40,79 C30,80 22,79 18,76 Z"),
  "tx-pa-seni": D("M14,78 C17,72 24,75 22,83 C18,87 14,85 14,80 Z M78,78 C82,72 88,76 86,84 C82,88 78,85 78,80 Z"),
  "tx-ll-sterno": blob(74, 34, 2.6, 16, 0, 0.12),
  "tx-ll-colonna": blob(36, 48, 5.5, 28, 0, 0.1),
  "tx-ll-seni": D("M40,74 C48,70 60,72 64,78 C56,82 46,81 40,77 Z"),
  "tx-ll-cuore": D("M42,50 C52,46 64,52 64,62 C64,72 54,76 46,72 C40,68 38,58 42,50 Z"),

  "add-ap-diaframma": D("M18,32 C28,16 42,14 52,20 C64,14 78,18 84,32 C68,28 50,32 34,30 C24,32 18,34 18,32 Z"),
  "add-ap-gas": blob(46, 48, 18, 12, -8, 0.2),
  "add-ap-psoas": D("M40,40 C44,37 46,44 45,54 C44,66 42,72 37,72 C36,58 37,46 40,40 Z M57,38 C61,36 64,42 64,54 C63,66 61,72 56,71 C55,58 54,44 57,38 Z"),
  "add-ap-creste": D("M16,82 C28,68 42,66 50,72 C60,66 74,68 84,82 C68,88 32,88 16,82 Z"),
  "add-ap-sinfisi": blob(50, 91, 8, 3.2, 0, 0.14),
  "add-ll-aria": E(36, 30, 14, 8),
  "add-ll-livelli": E(48, 50, 18, 12),

  "ra-ap-peduncoli": P([
    [44, 18],
    [56, 18],
    [56, 66],
    [44, 66],
  ]),
  "ra-ap-corpi": P([
    [40, 16],
    [60, 16],
    [60, 68],
    [40, 68],
  ]),
  "ra-ap-trasversi": D("M26,20 L42,18 L42,66 L26,68 Z M58,18 L74,20 L74,68 L58,66 Z"),
  "ra-ap-creste": P([
    [16, 74],
    [84, 74],
    [86, 86],
    [14, 86],
  ]),
  "ra-ll-dischi": P([
    [46, 16],
    [64, 16],
    [66, 72],
    [44, 72],
  ]),
  "ra-ll-forami": P([
    [36, 18],
    [50, 16],
    [50, 70],
    [34, 72],
  ]),
  "ra-ll-sacro": P([
    [40, 72],
    [70, 70],
    [76, 94],
    [38, 96],
  ]),

  "sp-ap-testa": blob(76, 52, 11, 13, 8, 0.12),
  "sp-ap-clavicola": D("M24,46 C36,36 52,28 68,28 C76,28 80,32 78,36 C70,34 54,38 40,44 C30,48 24,50 24,46 Z"),
  "sp-ap-spazio": blob(68, 50, 3.4, 6.5, -18, 0.18),
  "sp-ap-acromion": D("M54,34 C60,26 70,26 76,30 C74,36 64,38 56,36 C54,35 54,34 54,34 Z"),
  "sp-ob-glena": blob(58, 50, 6.5, 11, 4, 0.14),
  "sp-ob-testa": blob(74, 54, 12, 14, 6, 0.12),

  "po-pa-radio": blob(58, 73, 8, 11, 6, 0.1),
  "po-pa-ulna": blob(43, 75, 5.5, 11, -8, 0.12),
  "po-pa-scafoide": D("M56,60 C61,57 66,59 66,63 C65,67 59,68 55,65 C53,63 54,61 56,60 Z"),
  "po-pa-carpo": blob(51, 62, 12, 5.5, -4, 0.16),
  "po-pa-campo": blob(50, 68, 20, 14, 0, 0.08),
  "po-ll-allineamento": E(48, 50, 7, 11, -18),
  "po-ll-semilunare": E(52, 46, 4.5, 4),
  "po-ob-scafoide": E(56, 62, 7, 4, -22),
  "po-ob-trapezio": E(66, 56, 4, 4),

  "fe-ap-testa": E(64, 24, 13, 11),
  "fe-ap-trocanteri": E(46, 34, 8, 7),
  "fe-ap-diafisi": P([
    [40, 40],
    [56, 38],
    [52, 96],
    [36, 96],
  ]),
  "fe-ap-inclusione": E(56, 52, 24, 38),
  "fe-ll-collo": E(60, 28, 15, 8, -28),
  "fe-ll-corticali": P([
    [38, 42],
    [56, 40],
    [50, 96],
    [34, 96],
  ]),
  "fe-ob-profilo": P([
    [42, 30],
    [60, 28],
    [54, 96],
    [38, 96],
  ]),

  "pi-ap-falangi": E(48, 14, 18, 9),
  "pi-ap-metatarsi": E(48, 36, 15, 13),
  "pi-ap-tarso": E(50, 62, 15, 11),
  "pi-ap-campo": E(48, 40, 22, 32),
  "pi-ob-quinto": E(32, 56, 6, 5),
  "pi-ob-cuboide": E(40, 66, 7, 6),
  "pi-ll-astragalo": E(56, 34, 8, 7),
  "pi-ll-calcagno": E(74, 50, 12, 10),

  "ca-ap-mortaio": D("M36,60 C38,48 44,46 50,48 C58,46 64,50 66,60 C58,56 42,56 36,60 Z"),
  "ca-ap-malleoli": D("M32,48 C38,44 42,48 41,58 C40,66 34,68 30,64 C29,56 30,50 32,48 Z M60,46 C66,44 72,48 72,58 C71,66 64,68 60,62 C58,54 58,48 60,46 Z"),
  "ca-ap-rima": D("M38,59 C44,56 56,56 62,59 C56,63 44,63 38,59 Z"),
  "ca-ll-astragalo": blob(46, 40, 9, 7, -8, 0.14),
  "ca-ll-calcagno": blob(64, 58, 14, 9, 8, 0.12),
  "ca-ob-seno": E(48, 54, 7, 5),
  "ca-ob-malleolo": E(36, 46, 6, 8),
};

/** Larghezza/altezza delle JPEG di libreria. Il torace DRR è già quadrato. */
const ASPECT: Record<string, number> = {
  "addome:AP": 1019 / 1024,
  "addome:LL": 1024 / 742,
  "rachide:AP": 572 / 1024,
  "rachide:LL": 527 / 1024,
  "spalla:AP": 1024 / 824,
  "spalla:OBLIQUA": 1024 / 522,
  "polso:PA": 664 / 1024,
  "polso:LL": 489 / 1024,
  "polso:OBLIQUA": 708 / 1024,
  "femore:AP": 767 / 1024,
  "femore:LL": 763 / 1024,
  "femore:OBLIQUA": 682 / 1024,
  "piede:AP": 508 / 1024,
  "piede:OBLIQUA": 576 / 1024,
  "piede:LL": 1024 / 697,
  "caviglia:AP": 598 / 1024,
  "caviglia:LL": 712 / 1024,
  "caviglia:OBLIQUA": 555 / 1024,
};

export function plateAspect(district: BodyDistrict, projection: AtlasProjection): number {
  return ASPECT[`${district}:${projection}`] ?? 1;
}

export function shapeAnchor(shape: AtlasShape): { x: number; y: number } {
  if (shape.type === "ellipse") return { x: shape.cx / 100, y: shape.cy / 100 };
  if (shape.type === "polygon") {
    const count = shape.points.length || 1;
    const x = shape.points.reduce((sum, point) => sum + point[0], 0) / count;
    const y = shape.points.reduce((sum, point) => sum + point[1], 0) / count;
    return { x: x / 100, y: y / 100 };
  }
  const first = shape.d.split(/[Mm]/).find((part) => /\d/.test(part)) ?? shape.d;
  const nums = first.match(/-?\d*\.?\d+/g)?.map(Number) ?? [];
  let minX = 100;
  let maxX = 0;
  let minY = 100;
  let maxY = 0;
  let count = 0;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    minX = Math.min(minX, nums[i]);
    maxX = Math.max(maxX, nums[i]);
    minY = Math.min(minY, nums[i + 1]);
    maxY = Math.max(maxY, nums[i + 1]);
    count += 1;
  }
  if (!count) return { x: 0.5, y: 0.5 };
  return { x: (minX + maxX) / 200, y: (minY + maxY) / 200 };
}
