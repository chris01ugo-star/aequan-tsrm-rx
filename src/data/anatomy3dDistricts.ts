import type { BodyDistrict } from "@/types/rx";

/**
 * Schema 3D didattico, pronto per un GLB futuro in `/models/anatomy/<distretto>.glb`.
 * I reperi usano gli stessi `id` di `radiologicalAtlas.ts`.
 * Unità: metri. +Y craniale, +Z verso il detettore (PA di fronte al piano).
 */

export type AnatomyVec3 = [number, number, number];
export type AnatomyLayer = "osso" | "parenchima" | "articolare" | "tessuto";
export type AnatomyBreath = "cage" | "lung" | "diaphragm";

export type AnatomyShape =
  | { kind: "box"; size: AnatomyVec3 }
  | { kind: "sphere"; r: number; scale?: AnatomyVec3 }
  | { kind: "capsule"; r: number; len: number }
  | { kind: "cylinder"; r: number; h: number }
  | { kind: "torus"; r: number; tube: number; arc?: number };

export type AnatomyPart = {
  id: string;
  layer: AnatomyLayer;
  at: AnatomyVec3;
  rot?: AnatomyVec3;
  shape: AnatomyShape;
  breath?: AnatomyBreath;
  atlasIds?: string[];
  tint?: string;
  opacity?: number;
};

export type AnatomyLandmark3D = {
  atlasId: string;
  at: AnatomyVec3;
};

export type DistrictAnatomyModel = {
  district: BodyDistrict;
  /** Asset opzionale. Se il file non c'è, resta lo schema procedurale. */
  glbUrl: string;
  /** Distanza della camera clinica, in metri. */
  orbitRadius: number;
  parts: AnatomyPart[];
  landmarks: AnatomyLandmark3D[];
};

type Extra = {
  rot?: AnatomyVec3;
  breath?: AnatomyBreath;
  atlasIds?: string[];
  tint?: string;
  opacity?: number;
  scale?: AnatomyVec3;
};

function box(id: string, layer: AnatomyLayer, at: AnatomyVec3, size: AnatomyVec3, extra?: Extra): AnatomyPart {
  return { id, layer, at, shape: { kind: "box", size }, ...extra };
}
function sphere(id: string, layer: AnatomyLayer, at: AnatomyVec3, r: number, extra?: Extra): AnatomyPart {
  const { scale, ...rest } = extra ?? {};
  return { id, layer, at, shape: { kind: "sphere", r, scale }, ...rest };
}
function capsule(id: string, layer: AnatomyLayer, at: AnatomyVec3, r: number, len: number, extra?: Extra): AnatomyPart {
  return { id, layer, at, shape: { kind: "capsule", r, len }, ...extra };
}
function cyl(id: string, layer: AnatomyLayer, at: AnatomyVec3, r: number, h: number, extra?: Extra): AnatomyPart {
  return { id, layer, at, shape: { kind: "cylinder", r, h }, ...extra };
}
function torus(id: string, layer: AnatomyLayer, at: AnatomyVec3, r: number, tube: number, extra?: Extra & { arc?: number }): AnatomyPart {
  const { arc, ...rest } = extra ?? {};
  return { id, layer, at, shape: { kind: "torus", r, tube, arc }, ...rest };
}

function ribs(): AnatomyPart[] {
  return [0, 1, 2, 3, 4, 5].map((i) =>
    torus(`rib-${i}`, "osso", [0, 0.14 - i * 0.045, 0.01], 0.105 + i * 0.006, 0.005, {
      rot: [80, 0, 0],
      arc: Math.PI * 1.25,
      breath: "cage",
    }),
  );
}

function lumbar(): AnatomyPart[] {
  const parts: AnatomyPart[] = [];
  for (let i = 0; i < 5; i += 1) {
    const y = 0.1 - i * 0.046;
    const level = [`ra-ap-corpi`, `ra-ll-dischi`];
    parts.push(box(`vb-${i}`, "osso", [0, y, 0.012], [0.052, 0.03, 0.038], { atlasIds: level }));
    parts.push(box(`ped-r-${i}`, "osso", [-0.016, y, -0.01], [0.012, 0.016, 0.016], { atlasIds: ["ra-ap-peduncoli"] }));
    parts.push(box(`ped-l-${i}`, "osso", [0.016, y, -0.01], [0.012, 0.016, 0.016], { atlasIds: ["ra-ap-peduncoli"] }));
    parts.push(box(`spin-${i}`, "osso", [0, y, -0.028], [0.008, 0.018, 0.016], { atlasIds: ["ra-ll-forami"] }));
    parts.push(box(`tr-r-${i}`, "osso", [-0.034, y, 0], [0.016, 0.008, 0.01], { atlasIds: ["ra-ap-trasversi"] }));
    parts.push(box(`tr-l-${i}`, "osso", [0.034, y, 0], [0.016, 0.008, 0.01], { atlasIds: ["ra-ap-trasversi"] }));
    if (i < 4) parts.push(box(`disc-${i}`, "articolare", [0, y - 0.023, 0.012], [0.046, 0.008, 0.032], { atlasIds: ["ra-ll-dischi"] }));
  }
  return parts;
}

function model(district: BodyDistrict, orbitRadius: number, parts: AnatomyPart[], landmarks: AnatomyLandmark3D[]): DistrictAnatomyModel {
  return {
    district,
    glbUrl: `/models/anatomy/${district}.glb`,
    orbitRadius,
    parts: [sphere("envelope", "tessuto", [0, 0, 0], 0.12, { scale: [1.15, 1.7, 0.85], opacity: 0.14 }), ...parts],
    landmarks,
  };
}

const TORACE = model(
  "torace",
  1.05,
  [
    ...ribs(),
    cyl("colonna", "osso", [0, 0.02, -0.06], 0.016, 0.4, { atlasIds: ["tx-ll-colonna"] }),
    box("sterno", "osso", [0, 0.05, 0.1], [0.028, 0.16, 0.012], { atlasIds: ["tx-ll-sterno"], breath: "cage" }),
    capsule("clav-r", "osso", [-0.08, 0.16, 0.06], 0.008, 0.1, { rot: [0, 0, 70], atlasIds: ["tx-pa-clavicole"] }),
    capsule("clav-l", "osso", [0.08, 0.16, 0.06], 0.008, 0.1, { rot: [0, 0, -70], atlasIds: ["tx-pa-clavicole"] }),
    box("scap-r", "osso", [-0.12, 0.05, -0.05], [0.07, 0.12, 0.008], { rot: [0, 20, 0], atlasIds: ["tx-pa-scapole"] }),
    box("scap-l", "osso", [0.12, 0.05, -0.05], [0.07, 0.12, 0.008], { rot: [0, -20, 0], atlasIds: ["tx-pa-scapole"] }),
    sphere("lung-r", "parenchima", [-0.06, 0.02, 0.03], 0.075, { scale: [0.85, 1.45, 0.72], breath: "lung", atlasIds: ["tx-pa-apici", "tx-pa-seni", "tx-ll-seni"], tint: "#8eb4c6" }),
    sphere("lung-l", "parenchima", [0.065, 0.03, 0.03], 0.07, { scale: [0.8, 1.4, 0.7], breath: "lung", atlasIds: ["tx-pa-apici"], tint: "#8eb4c6" }),
    sphere("heart", "parenchima", [0.03, -0.02, 0.055], 0.05, { scale: [1, 1.15, 0.85], atlasIds: ["tx-pa-cuore", "tx-ll-cuore"], tint: "#c47d88", opacity: 0.55 }),
    torus("arco-aortico", "parenchima", [0.02, 0.07, 0.05], 0.026, 0.008, { rot: [20, 70, 0], arc: Math.PI * 0.85, atlasIds: ["tx-pa-mediastino"], tint: "#a85a64", opacity: 0.8 }),
    sphere("diaframma", "parenchima", [0.01, -0.15, 0.03], 0.09, { scale: [1.3, 0.22, 0.8], breath: "diaphragm", atlasIds: ["tx-pa-diaframma"], tint: "#d7c4b0", opacity: 0.45 }),
  ],
  [
    { atlasId: "tx-pa-apici", at: [-0.05, 0.16, 0.05] },
    { atlasId: "tx-pa-clavicole", at: [0, 0.16, 0.08] },
    { atlasId: "tx-pa-scapole", at: [-0.12, 0.06, -0.05] },
    { atlasId: "tx-pa-mediastino", at: [0.02, 0.07, 0.06] },
    { atlasId: "tx-pa-cuore", at: [0.035, -0.02, 0.08] },
    { atlasId: "tx-pa-diaframma", at: [0.05, -0.15, 0.06] },
    { atlasId: "tx-pa-seni", at: [0.1, -0.2, 0.05] },
    { atlasId: "tx-ll-sterno", at: [0, 0.06, 0.11] },
    { atlasId: "tx-ll-colonna", at: [0, 0.02, -0.06] },
    { atlasId: "tx-ll-seni", at: [0.02, -0.19, 0.02] },
    { atlasId: "tx-ll-cuore", at: [0.03, -0.01, 0.04] },
  ],
);

const ADDOME = model(
  "addome",
  0.95,
  [
    sphere("dia", "parenchima", [0, 0.16, 0.02], 0.1, { scale: [1.35, 0.28, 0.7], atlasIds: ["add-ap-diaframma", "add-ll-aria"], tint: "#d7c4b0", opacity: 0.4 }),
    sphere("fegato", "parenchima", [-0.05, 0.06, 0.03], 0.07, { scale: [1.1, 0.8, 0.7], tint: "#b96a62", opacity: 0.4 }),
    sphere("gas-1", "parenchima", [0.02, 0.0, 0.04], 0.03, { atlasIds: ["add-ap-gas", "add-ll-livelli"], tint: "#d9e4c8", opacity: 0.35 }),
    sphere("gas-2", "parenchima", [-0.03, -0.05, 0.03], 0.025, { atlasIds: ["add-ap-gas"], tint: "#d9e4c8", opacity: 0.35 }),
    capsule("psoas-r", "parenchima", [-0.04, -0.02, -0.01], 0.016, 0.16, { atlasIds: ["add-ap-psoas"], tint: "#c4a090", opacity: 0.55 }),
    capsule("psoas-l", "parenchima", [0.04, -0.02, -0.01], 0.016, 0.16, { atlasIds: ["add-ap-psoas"], tint: "#c4a090", opacity: 0.55 }),
    box("cresta-r", "osso", [-0.09, -0.12, 0], [0.06, 0.016, 0.04], { atlasIds: ["add-ap-creste"] }),
    box("cresta-l", "osso", [0.09, -0.12, 0], [0.06, 0.016, 0.04], { atlasIds: ["add-ap-creste"] }),
    sphere("sinfisi", "osso", [0, -0.2, 0.03], 0.018, { atlasIds: ["add-ap-sinfisi"] }),
    cyl("rachide-add", "osso", [0, 0.02, -0.04], 0.018, 0.28),
  ],
  [
    { atlasId: "add-ap-diaframma", at: [0, 0.16, 0.04] },
    { atlasId: "add-ap-gas", at: [0.02, 0, 0.05] },
    { atlasId: "add-ap-psoas", at: [-0.04, -0.02, 0] },
    { atlasId: "add-ap-creste", at: [0, -0.12, 0.02] },
    { atlasId: "add-ap-sinfisi", at: [0, -0.2, 0.04] },
    { atlasId: "add-ll-aria", at: [-0.04, 0.12, 0.06] },
    { atlasId: "add-ll-livelli", at: [0.02, -0.02, 0.05] },
  ],
);

const RACHIDE = model(
  "rachide",
  0.72,
  [
    ...lumbar(),
    box("creste", "osso", [0, -0.16, 0.01], [0.2, 0.02, 0.06], { atlasIds: ["ra-ap-creste"] }),
    box("sacro", "osso", [0, -0.2, -0.01], [0.09, 0.07, 0.04], { atlasIds: ["ra-ll-sacro"] }),
    sphere("envelope-rachide", "tessuto", [0, -0.02, 0.02], 0.08, { scale: [1.4, 2.2, 0.9], opacity: 0.1 }),
  ],
  [
    { atlasId: "ra-ap-peduncoli", at: [0.016, 0.008, -0.01] },
    { atlasId: "ra-ap-corpi", at: [0, 0.008, 0.02] },
    { atlasId: "ra-ap-trasversi", at: [-0.04, 0.008, 0] },
    { atlasId: "ra-ap-creste", at: [0.08, -0.16, 0.02] },
    { atlasId: "ra-ll-dischi", at: [0, -0.015, 0.02] },
    { atlasId: "ra-ll-forami", at: [0.02, 0.03, -0.02] },
    { atlasId: "ra-ll-sacro", at: [0, -0.2, 0] },
  ],
);

const SPALLA = model(
  "spalla",
  0.55,
  [
    sphere("testa", "osso", [0.02, 0.02, 0.02], 0.04, { atlasIds: ["sp-ap-testa", "sp-ob-testa"] }),
    capsule("diafisi", "osso", [0.02, -0.08, 0.02], 0.016, 0.12, { atlasIds: ["sp-ap-testa"] }),
    box("glena", "osso", [-0.03, 0.02, 0], [0.012, 0.04, 0.032], { atlasIds: ["sp-ob-glena", "sp-ap-spazio"] }),
    box("rima", "articolare", [-0.008, 0.02, 0.01], [0.008, 0.036, 0.028], { atlasIds: ["sp-ap-spazio"] }),
    capsule("clavicola", "osso", [-0.06, 0.08, 0.03], 0.008, 0.12, { rot: [0, 0, 24], atlasIds: ["sp-ap-clavicola"] }),
    box("acromion", "osso", [-0.02, 0.075, 0.01], [0.05, 0.012, 0.028], { atlasIds: ["sp-ap-acromion"] }),
    box("scapola", "osso", [-0.06, -0.01, -0.02], [0.08, 0.1, 0.008], { rot: [0, 25, 0] }),
  ],
  [
    { atlasId: "sp-ap-testa", at: [0.02, 0.02, 0.05] },
    { atlasId: "sp-ap-clavicola", at: [-0.05, 0.08, 0.04] },
    { atlasId: "sp-ap-spazio", at: [-0.008, 0.02, 0.03] },
    { atlasId: "sp-ap-acromion", at: [-0.02, 0.08, 0.03] },
    { atlasId: "sp-ob-glena", at: [-0.03, 0.02, 0.02] },
    { atlasId: "sp-ob-testa", at: [0.03, 0.01, 0.04] },
  ],
);

const POLSO = model(
  "polso",
  0.32,
  [
    capsule("radio", "osso", [-0.012, 0.04, 0], 0.012, 0.07, { atlasIds: ["po-pa-radio", "po-ll-allineamento"] }),
    capsule("ulna", "osso", [0.016, 0.038, -0.004], 0.008, 0.07, { atlasIds: ["po-pa-ulna"] }),
    sphere("scafoide", "osso", [-0.02, -0.01, 0.008], 0.011, { atlasIds: ["po-pa-scafoide", "po-ob-scafoide"], tint: "#f4ead8" }),
    sphere("semilunare", "osso", [0.002, -0.012, 0.006], 0.009, { atlasIds: ["po-ll-semilunare", "po-pa-carpo"] }),
    sphere("capitato", "osso", [0, -0.028, 0], 0.008, { atlasIds: ["po-pa-carpo"] }),
    sphere("trapezio", "osso", [-0.022, -0.03, 0.01], 0.008, { atlasIds: ["po-ob-trapezio"] }),
    sphere("uncinato", "osso", [0.016, -0.026, 0], 0.007, { atlasIds: ["po-pa-carpo"] }),
    capsule("meta", "osso", [0, -0.06, 0], 0.008, 0.04, { atlasIds: ["po-pa-campo"] }),
    box("rima-rc", "articolare", [-0.006, 0.0, 0.004], [0.03, 0.004, 0.02], { atlasIds: ["po-ll-allineamento"] }),
  ],
  [
    { atlasId: "po-pa-radio", at: [-0.012, 0.03, 0.012] },
    { atlasId: "po-pa-ulna", at: [0.016, 0.03, 0] },
    { atlasId: "po-pa-scafoide", at: [-0.02, -0.01, 0.014] },
    { atlasId: "po-pa-carpo", at: [0, -0.02, 0.01] },
    { atlasId: "po-pa-campo", at: [0, -0.05, 0.01] },
    { atlasId: "po-ll-allineamento", at: [-0.004, 0.01, 0.012] },
    { atlasId: "po-ll-semilunare", at: [0.002, -0.012, 0.012] },
    { atlasId: "po-ob-scafoide", at: [-0.02, -0.01, 0.016] },
    { atlasId: "po-ob-trapezio", at: [-0.022, -0.03, 0.014] },
  ],
);

const FEMORE = model(
  "femore",
  0.85,
  [
    sphere("testa-f", "osso", [0.02, 0.16, 0.02], 0.032, { atlasIds: ["fe-ap-testa", "fe-ll-collo"] }),
    capsule("collo", "osso", [0.01, 0.1, 0.01], 0.014, 0.06, { rot: [0, 0, 50], atlasIds: ["fe-ap-testa", "fe-ll-collo"] }),
    sphere("gt", "osso", [-0.03, 0.1, 0], 0.016, { atlasIds: ["fe-ap-trocanteri"] }),
    sphere("lt", "osso", [0.02, 0.06, -0.02], 0.01, { atlasIds: ["fe-ap-trocanteri"] }),
    capsule("shaft", "osso", [0, -0.06, 0], 0.016, 0.28, { atlasIds: ["fe-ap-diafisi", "fe-ll-corticali", "fe-ob-profilo"] }),
    box("ginocchio", "osso", [0, -0.22, 0], [0.06, 0.03, 0.05], { atlasIds: ["fe-ap-inclusione"] }),
  ],
  [
    { atlasId: "fe-ap-testa", at: [0.02, 0.16, 0.04] },
    { atlasId: "fe-ap-trocanteri", at: [-0.03, 0.1, 0.01] },
    { atlasId: "fe-ap-diafisi", at: [0, -0.04, 0.02] },
    { atlasId: "fe-ap-inclusione", at: [0, -0.2, 0.02] },
    { atlasId: "fe-ll-collo", at: [0.01, 0.12, 0.02] },
    { atlasId: "fe-ll-corticali", at: [0.02, -0.06, 0] },
    { atlasId: "fe-ob-profilo", at: [0.02, -0.02, 0.02] },
  ],
);

const PIEDE = model(
  "piede",
  0.42,
  [
    capsule("falangi", "osso", [0.01, 0.08, 0.02], 0.006, 0.05, { atlasIds: ["pi-ap-falangi"] }),
    capsule("meta-1", "osso", [-0.02, 0.02, 0.015], 0.006, 0.07, { atlasIds: ["pi-ap-metatarsi"] }),
    capsule("meta-5", "osso", [0.03, 0.01, 0.01], 0.006, 0.06, { atlasIds: ["pi-ap-metatarsi", "pi-ob-quinto"] }),
    sphere("cuboide", "osso", [0.03, -0.04, 0], 0.014, { atlasIds: ["pi-ob-cuboide", "pi-ap-tarso"] }),
    sphere("astragalo-p", "osso", [0, -0.02, 0.02], 0.016, { atlasIds: ["pi-ll-astragalo", "pi-ap-tarso"] }),
    sphere("calcagno-p", "osso", [0, -0.07, -0.01], 0.022, { atlasIds: ["pi-ll-calcagno"] }),
    box("campo-p", "articolare", [0, 0, 0.01], [0.08, 0.16, 0.004], { atlasIds: ["pi-ap-campo"], opacity: 0.18 }),
  ],
  [
    { atlasId: "pi-ap-falangi", at: [0.01, 0.09, 0.03] },
    { atlasId: "pi-ap-metatarsi", at: [0, 0.03, 0.02] },
    { atlasId: "pi-ap-tarso", at: [0.01, -0.03, 0.02] },
    { atlasId: "pi-ap-campo", at: [0, 0.02, 0.03] },
    { atlasId: "pi-ob-quinto", at: [0.035, 0.0, 0.015] },
    { atlasId: "pi-ob-cuboide", at: [0.03, -0.04, 0.01] },
    { atlasId: "pi-ll-astragalo", at: [0, -0.02, 0.03] },
    { atlasId: "pi-ll-calcagno", at: [0, -0.07, 0] },
  ],
);

const CAVIGLIA = model(
  "caviglia",
  0.38,
  [
    capsule("tibia", "osso", [0, 0.07, 0], 0.016, 0.1, { atlasIds: ["ca-ap-mortaio"] }),
    capsule("perone", "osso", [0.02, 0.06, -0.008], 0.008, 0.09, { atlasIds: ["ca-ap-malleoli"] }),
    sphere("mall-t", "osso", [-0.02, 0.01, 0.01], 0.01, { atlasIds: ["ca-ap-malleoli", "ca-ob-malleolo"] }),
    sphere("mall-f", "osso", [0.024, 0.0, -0.004], 0.009, { atlasIds: ["ca-ap-malleoli"] }),
    sphere("astragalo-c", "osso", [0, -0.02, 0.01], 0.016, { atlasIds: ["ca-ll-astragalo", "ca-ap-mortaio"] }),
    box("rima-c", "articolare", [0, 0.0, 0.012], [0.04, 0.006, 0.02], { atlasIds: ["ca-ap-rima"] }),
    sphere("calcagno-c", "osso", [0, -0.06, -0.01], 0.02, { atlasIds: ["ca-ll-calcagno"] }),
    sphere("seno", "articolare", [0.01, -0.03, 0.02], 0.008, { atlasIds: ["ca-ob-seno"], opacity: 0.35 }),
  ],
  [
    { atlasId: "ca-ap-mortaio", at: [0, 0.02, 0.02] },
    { atlasId: "ca-ap-malleoli", at: [-0.02, 0.01, 0.016] },
    { atlasId: "ca-ap-rima", at: [0, 0, 0.02] },
    { atlasId: "ca-ll-astragalo", at: [0, -0.02, 0.02] },
    { atlasId: "ca-ll-calcagno", at: [0, -0.06, 0] },
    { atlasId: "ca-ob-seno", at: [0.01, -0.03, 0.024] },
    { atlasId: "ca-ob-malleolo", at: [-0.02, 0.01, 0.02] },
  ],
);

export const ANATOMY_3D: Record<BodyDistrict, DistrictAnatomyModel> = {
  torace: TORACE,
  addome: ADDOME,
  rachide: RACHIDE,
  spalla: SPALLA,
  polso: POLSO,
  femore: FEMORE,
  piede: PIEDE,
  caviglia: CAVIGLIA,
};

export function districtAnatomy(district: BodyDistrict): DistrictAnatomyModel {
  return ANATOMY_3D[district];
}

/** Una o due frasi sulla geometria che la lastra sta registrando. */
export function describeProjectiveGeometry(input: {
  district: BodyDistrict;
  obliquityDeg: number;
  angleCC: number;
  angleML: number;
  dffCm: number;
}): string {
  const lines: string[] = [];
  if (Math.abs(input.obliquityDeg) > 8) {
    lines.push(`Rotazione di ${Math.round(input.obliquityDeg)}°: dissociazione e sovrapposizione delle strutture rispetto al piano del detettore.`);
  }
  if (Math.abs(input.angleCC) >= 1 || Math.abs(input.angleML) >= 1) {
    const axes: string[] = [];
    if (Math.abs(input.angleCC) >= 1) axes.push(`${Math.round(input.angleCC)}° cranio-caudale`);
    if (Math.abs(input.angleML) >= 1) axes.push(`${Math.round(input.angleML)}° medio-laterale`);
    lines.push(`Inclinazione fascio ${axes.join(" e ")}: variazione della proiezione lungo l'asse del detettore.`);
  }
  const lowSid = input.district === "torace" || input.district === "addome" || input.district === "rachide" ? input.dffCm < 150 : input.dffCm < 85;
  if (lowSid) {
    lines.push(`DFF ${Math.round(input.dffCm)} cm: aumento dell'ingrandimento geometrico e della penombra.`);
  }
  if (lines.length === 0) {
    return "Fascio perpendicolare al detettore e distretto sul piano: la lastra 2D coincide con la vista lungo il raggio centrale.";
  }
  return lines.slice(0, 2).join(" ");
}
