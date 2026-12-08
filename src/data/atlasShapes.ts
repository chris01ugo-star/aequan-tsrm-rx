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

export const ATLAS_SHAPES: Record<string, AtlasShape> = {
  "tx-pa-apici": D("M20,11 C28,7 40,8 44,16 C38,22 26,21 20,16 Z M56,11 C64,7 78,8 82,17 C74,23 62,21 56,15 Z"),
  "tx-pa-clavicole": E(50, 23, 9, 3.5),
  "tx-pa-scapole": E(14, 38, 6, 12),
  "tx-pa-mediastino": E(50, 42, 7, 16),
  "tx-pa-cuore": E(58, 58, 13, 13),
  "tx-pa-diaframma": E(32, 74, 14, 4.5),
  "tx-pa-seni": D("M14,70 L24,70 L20,80 Z M78,72 L90,72 L86,82 Z"),
  "tx-ll-sterno": E(74, 34, 2.8, 16),
  "tx-ll-colonna": E(36, 48, 6, 28),
  "tx-ll-seni": E(52, 76, 11, 5),
  "tx-ll-cuore": E(50, 58, 13, 11),

  "add-ap-diaframma": P([
    [18, 28],
    [30, 16],
    [46, 18],
    [62, 14],
    [78, 22],
    [84, 32],
    [70, 30],
    [52, 28],
    [34, 30],
    [20, 34],
  ]),
  "add-ap-gas": E(46, 48, 20, 14),
  "add-ap-psoas": D("M38,40 L47,38 L45,70 L36,72 Z M54,38 L63,40 L66,72 L55,70 Z"),
  "add-ap-creste": P([
    [16, 80],
    [30, 70],
    [50, 74],
    [70, 70],
    [84, 80],
    [72, 86],
    [28, 86],
  ]),
  "add-ap-sinfisi": E(50, 91, 8, 3.5),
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

  "sp-ap-testa": E(76, 52, 11, 13),
  "sp-ap-clavicola": P([
    [22, 44],
    [40, 34],
    [62, 28],
    [76, 30],
    [72, 36],
    [48, 40],
    [24, 50],
  ]),
  "sp-ap-spazio": E(68, 50, 4, 6),
  "sp-ap-acromion": E(64, 32, 9, 4),
  "sp-ob-glena": E(58, 50, 7, 11),
  "sp-ob-testa": E(74, 54, 12, 14),

  "po-pa-radio": E(58, 73, 8, 10),
  "po-pa-ulna": E(43, 75, 6, 10),
  "po-pa-scafoide": E(60, 63, 5, 4),
  "po-pa-carpo": E(51, 62, 12, 6),
  "po-pa-campo": E(50, 68, 22, 16),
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

  "ca-ap-mortaio": E(50, 55, 14, 8),
  "ca-ap-malleoli": D("M30,48 L42,46 L44,64 L28,66 Z M58,46 L72,48 L74,66 L56,64 Z"),
  "ca-ap-rima": E(50, 60, 12, 3),
  "ca-ll-astragalo": E(46, 40, 9, 7),
  "ca-ll-calcagno": E(64, 58, 14, 10),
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
  const nums = shape.d.match(/-?\d*\.?\d+/g)?.map(Number) ?? [];
  let sx = 0;
  let sy = 0;
  let count = 0;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    sx += nums[i];
    sy += nums[i + 1];
    count += 1;
  }
  if (!count) return { x: 0.5, y: 0.5 };
  return { x: sx / count / 100, y: sy / count / 100 };
}
