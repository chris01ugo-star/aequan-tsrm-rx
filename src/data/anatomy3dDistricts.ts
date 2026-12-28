import { RADIOLOGICAL_ATLAS, type AtlasProjection } from "@/data/radiologicalAtlas";
import type { BodyDistrict, Projection } from "@/types/rx";

/**
 * Catalogo dei modelli Z-Anatomy in `/models/anatomy/<distretto>.glb`.
 * I nomi coincidono con le mesh del manifest. +Y craniale, +Z anteriore, metri.
 */

export type AnatomyLayerGroup = "bone" | "organ" | "muscle";
export type BreathRole = "lung" | "cage" | "diaphragm";
export type OrganTint = "lung" | "heart" | "liver" | "spleen" | "gut" | "airway" | "other";

export type DistrictAnatomyModel = {
  district: BodyDistrict;
  glbUrl: string;
  /** Distanza iniziale della camera, in metri, prima del fit sul bounding box. */
  orbitRadius: number;
};

const ORBIT: Record<BodyDistrict, number> = {
  torace: 0.85,
  addome: 0.72,
  rachide: 0.55,
  spalla: 0.42,
  polso: 0.22,
  femore: 0.78,
  piede: 0.28,
  caviglia: 0.26,
};

const GROUPS: Record<BodyDistrict, AnatomyLayerGroup[]> = {
  torace: ["bone", "organ", "muscle"],
  addome: ["bone", "organ", "muscle"],
  rachide: ["bone"],
  spalla: ["bone"],
  polso: ["bone"],
  femore: ["bone"],
  piede: ["bone"],
  caviglia: ["bone"],
};

export const LAYER_GROUP_LABEL: Record<AnatomyLayerGroup, string> = {
  bone: "Ossa",
  organ: "Organi",
  muscle: "Muscoli",
};

const NC_TERMS = [
  "kidney",
  "renal",
  "cochlea",
  "vestibul",
  "semicircular",
  "malleus",
  "incus",
  "stapes",
  "tympanic",
  "inner ear",
  "brain",
  "cerebr",
  "gyrus",
  "sulcus",
  "white matter",
  "fornix",
  "hippocampus",
  "amygdal",
  "putamen",
  "thalamus",
  "cerebell",
];

const ORDINAL = ["", "First", "Second", "Third", "Fourth", "Fifth", "Sixth", "Seventh", "Eighth", "Ninth", "Tenth", "Eleventh", "Twelfth"] as const;
const ORDINAL_F: Record<string, string> = {
  first: "prima",
  second: "seconda",
  third: "terza",
  fourth: "quarta",
  fifth: "quinta",
  sixth: "sesta",
  seventh: "settima",
  eighth: "ottava",
  ninth: "nona",
  tenth: "decima",
  eleventh: "undicesima",
  twelfth: "dodicesima",
};
const ORDINAL_M: Record<string, string> = {
  first: "Primo",
  second: "Secondo",
  third: "Terzo",
  fourth: "Quarto",
  fifth: "Quinto",
  sixth: "Sesto",
  seventh: "Settimo",
  eighth: "Ottavo",
  ninth: "Nono",
  tenth: "Decimo",
  eleventh: "Undicesimo",
  twelfth: "Dodicesimo",
};

const IT: Record<string, string> = {
  "Body of sternum": "Corpo dello sterno",
  "Manubrium of sternum": "Manubrio dello sterno",
  "Xiphoid process": "Processo xifoideo",
  Clavicle: "Clavicola",
  Scapula: "Scapola",
  Humerus: "Omero",
  Radius: "Radio",
  Ulna: "Ulna",
  Femur: "Femore",
  Patella: "Rotula",
  Tibia: "Tibia",
  Fibula: "Fibula",
  "Hip bone": "Osso dell'anca",
  Sacrum: "Sacro",
  Coccyx: "Coccige",
  Diaphragm: "Diaframma",
  "Psoas major": "Muscolo psoas",
  Trachea: "Trachea",
  "Pulmonary trunk": "Tronco polmonare",
  "Right atrium": "Atrio destro",
  "Left atrium": "Atrio sinistro",
  "Right ventricle": "Ventricolo destro",
  "Left ventricle": "Ventricolo sinistro",
  "Superior lobe of right lung": "Lobo superiore polmone dx",
  "Superior lobe of left lung": "Lobo superiore polmone sx",
  "Middle lobe of right lung": "Lobo medio polmone dx",
  "Inferior lobe of right lung": "Lobo inferiore polmone dx",
  "Inferior lobe of left lung": "Lobo inferiore polmone sx",
  Stomach: "Stomaco",
  Duodenum: "Duodeno",
  "Ascending colon": "Colon ascendente",
  "Transverse colon": "Colon trasverso",
  "Descending colon": "Colon discendente",
  "Sigmoid colon": "Colon sigmoideo",
  Spleen: "Milza",
  "Glenoid labrum": "Labbro glenoideo",
  "Scaphoid bone": "Osso scafoide",
  "Lunate bone": "Osso semilunare",
  "Triquetrum bone": "Osso piramidale",
  "Pisiform bone": "Osso pisiforme",
  "Trapezium bone": "Osso trapezio",
  "Trapezoid bone": "Osso trapezoide",
  "Capitate bone": "Osso capitato",
  "Hamate bone": "Osso uncinato",
  Talus: "Astragalo",
  Calcaneus: "Calcagno",
  "Navicular bone": "Osso navicolare",
  "Cuboid bone": "Osso cuboide",
  "Medial cuneiform bone": "Cuneiforme mediale",
  "Intermediate cuneiform bone": "Cuneiforme intermedio",
  "Lateral cuneiform bone": "Cuneiforme laterale",
  "Posterior segment of liver (I)": "Segmento I del fegato",
  "Left posterior lateral segment of liver (II)": "Segmento II del fegato",
  "Left anterior lateral segment of liver (III)": "Segmento III del fegato",
  "Left medial segment of liver (IV)": "Segmento IV del fegato",
  "Anterior medial segment of liver (V)": "Segmento V del fegato",
  "Anterior lateral segment of liver (VI)": "Segmento VI del fegato",
  "Posterior lateral segment of liver (VII)": "Segmento VII del fegato",
  "Posterior medial segment of liver (VIII)": "Segmento VIII del fegato",
};

const CHAMBERS = ["Right atrium", "Left atrium", "Right ventricle", "Left ventricle"] as const;
const HIPS = ["Hip bone.r", "Hip bone.l"] as const;
const PSOAS = ["Psoas major.r", "Psoas major.l"] as const;
const GUT = ["Stomach", "Duodenum", "Ascending colon", "Transverse colon", "Descending colon", "Sigmoid colon"] as const;
const LIVER = [
  "Posterior segment of liver (I)",
  "Left posterior lateral segment of liver (II)",
  "Left anterior lateral segment of liver (III)",
  "Left medial segment of liver (IV)",
  "Anterior medial segment of liver (V)",
  "Anterior lateral segment of liver (VI)",
  "Posterior lateral segment of liver (VII)",
  "Posterior medial segment of liver (VIII)",
] as const;
const CARPALS = [
  "Scaphoid bone.r",
  "Lunate bone.r",
  "Triquetrum bone.r",
  "Pisiform bone.r",
  "Trapezium bone.r",
  "Trapezoid bone.r",
  "Capitate bone.r",
  "Hamate bone.r",
] as const;
const TARSUS = [
  "Talus.r",
  "Calcaneus.r",
  "Navicular bone.r",
  "Cuboid bone.r",
  "Medial cuneiform bone.r",
  "Intermediate cuneiform bone.r",
  "Lateral cuneiform bone.r",
] as const;

function range(from: number, to: number): number[] {
  const values: number[] = [];
  for (let i = from; i <= to; i += 1) values.push(i);
  return values;
}

function ribPair(level: number): string[] {
  return [`${ORDINAL[level]} rib.r`, `${ORDINAL[level]} rib.l`];
}

function ribs(from: number, to: number): string[] {
  return range(from, to).flatMap(ribPair);
}

function vertebrae(prefix: "T" | "L", from: number, to: number): string[] {
  return range(from, to).map((level) => `Vertebra ${prefix}${level}`);
}

function metacarpals(): string[] {
  return range(1, 5).map((level) => `${ORDINAL[level]} metacarpal bone.r`);
}

function metatarsals(): string[] {
  return range(1, 5).map((level) => `${ORDINAL[level]} metatarsal bone.r`);
}

function footPhalanges(): string[] {
  const toes = ["first", "second", "third", "fourth", "fifth"];
  const kinds = ["Proximal", "Middle", "Distal"];
  const names: string[] = [];
  for (const kind of kinds) {
    for (const toe of toes) {
      if (kind === "Middle" && toe === "first") continue;
      names.push(`${kind} phalanx of ${toe} finger of foot.r`);
    }
  }
  return names;
}

const LUMBAR_DISCS = ["T12-L1", "L1-L2", "L2-L3", "L3-L4", "L4-L5", "L5-S1"].map((pair) => `Intervertebral disc ${pair}`);
const FOOT = [...TARSUS, ...metatarsals(), ...footPhalanges()];

/** Repere 2D → mesh reali del GLB. */
export const ATLAS_MESHES: Record<string, readonly string[]> = {
  "tx-pa-apici": ["Superior lobe of right lung", "Superior lobe of left lung"],
  "tx-pa-clavicole": ["Clavicle.r", "Clavicle.l"],
  "tx-pa-scapole": ["Scapula.r", "Scapula.l"],
  "tx-pa-mediastino": ["Pulmonary trunk", "Trachea", ...CHAMBERS],
  "tx-pa-cuore": [...CHAMBERS],
  "tx-pa-diaframma": ["Diaphragm"],
  "tx-pa-seni": ["Inferior lobe of right lung", "Inferior lobe of left lung", "Diaphragm", ...ribs(9, 12)],
  "tx-ll-sterno": ["Manubrium of sternum", "Body of sternum", "Xiphoid process"],
  "tx-ll-colonna": vertebrae("T", 1, 12),
  "tx-ll-seni": ["Inferior lobe of right lung", "Inferior lobe of left lung", "Diaphragm", ...ribs(9, 12)],
  "tx-ll-cuore": [...CHAMBERS],

  "add-ap-diaframma": ["Diaphragm"],
  "add-ap-gas": [...GUT],
  "add-ap-psoas": [...PSOAS],
  "add-ap-creste": [...HIPS],
  "add-ap-sinfisi": [...HIPS],
  "add-ll-aria": ["Diaphragm", ...LIVER],
  "add-ll-livelli": [...GUT],

  "ra-ap-peduncoli": vertebrae("L", 1, 5),
  "ra-ap-corpi": ["Vertebra T12", ...vertebrae("L", 1, 5)],
  "ra-ap-trasversi": vertebrae("L", 1, 5),
  "ra-ap-creste": [...HIPS],
  "ra-ll-dischi": LUMBAR_DISCS,
  "ra-ll-forami": vertebrae("L", 1, 5),
  "ra-ll-sacro": ["Sacrum", "Coccyx"],

  "sp-ap-testa": ["Humerus.r"],
  "sp-ap-clavicola": ["Clavicle.r"],
  "sp-ap-spazio": ["Glenoid labrum.r", "Humerus.r", "Scapula.r"],
  "sp-ap-acromion": ["Scapula.r"],
  "sp-ob-glena": ["Glenoid labrum.r", "Scapula.r"],
  "sp-ob-testa": ["Humerus.r"],

  "po-pa-radio": ["Radius.r"],
  "po-pa-ulna": ["Ulna.r"],
  "po-pa-scafoide": ["Scaphoid bone.r"],
  "po-pa-carpo": [...CARPALS],
  "po-pa-campo": ["Radius.r", "Ulna.r", ...CARPALS, ...metacarpals()],
  "po-ll-allineamento": ["Radius.r", "Lunate bone.r", "Capitate bone.r"],
  "po-ll-semilunare": ["Lunate bone.r"],
  "po-ob-scafoide": ["Scaphoid bone.r"],
  "po-ob-trapezio": ["Trapezium bone.r"],

  "fe-ap-testa": ["Femur.r", "Hip bone.r"],
  "fe-ap-trocanteri": ["Femur.r"],
  "fe-ap-diafisi": ["Femur.r"],
  "fe-ap-inclusione": ["Femur.r", "Hip bone.r", "Patella.r"],
  "fe-ll-collo": ["Femur.r", "Hip bone.r"],
  "fe-ll-corticali": ["Femur.r"],
  "fe-ob-profilo": ["Femur.r"],

  "pi-ap-falangi": footPhalanges(),
  "pi-ap-metatarsi": metatarsals(),
  "pi-ap-tarso": [...TARSUS],
  "pi-ap-campo": FOOT,
  "pi-ob-quinto": ["Fifth metatarsal bone.r"],
  "pi-ob-cuboide": ["Cuboid bone.r"],
  "pi-ll-astragalo": ["Talus.r"],
  "pi-ll-calcagno": ["Calcaneus.r"],

  "ca-ap-mortaio": ["Tibia.r", "Fibula.r", "Talus.r"],
  "ca-ap-malleoli": ["Tibia.r", "Fibula.r"],
  "ca-ap-rima": ["Tibia.r", "Talus.r"],
  "ca-ll-astragalo": ["Talus.r"],
  "ca-ll-calcagno": ["Calcaneus.r"],
  "ca-ob-seno": ["Talus.r", "Calcaneus.r"],
  "ca-ob-malleolo": ["Fibula.r"],
};

const ATLAS_RANK: Record<string, number> = {
  "tx-pa-mediastino": 3,
  "tx-pa-seni": 4,
  "tx-ll-seni": 4,
  "add-ap-sinfisi": 2,
  "add-ap-gas": 3,
  "add-ll-livelli": 3,
  "add-ll-aria": 3,
  "ra-ap-corpi": 2,
  "ra-ap-trasversi": 2,
  "ra-ll-forami": 2,
  "sp-ap-spazio": 2,
  "po-pa-carpo": 4,
  "po-pa-campo": 5,
  "fe-ap-inclusione": 5,
  "fe-ap-diafisi": 0,
  "fe-ap-trocanteri": 2,
  "fe-ll-collo": 0,
  "fe-ll-corticali": 2,
  "fe-ob-profilo": 2,
  "pi-ap-campo": 5,
};

export function districtAnatomy(district: BodyDistrict): DistrictAnatomyModel {
  return { district, glbUrl: `/models/anatomy/${district}.glb`, orbitRadius: ORBIT[district] };
}

export function districtLayerGroups(district: BodyDistrict): AnatomyLayerGroup[] {
  return GROUPS[district];
}

export function meshesForAtlas(id: string): readonly string[] {
  return ATLAS_MESHES[id] ?? [];
}

export function atlasViewOf(projection: Projection, obliquityDeg: number): AtlasProjection {
  if (Math.abs(obliquityDeg) >= 10) return "OBLIQUA";
  if (projection === "LL") return "LL";
  if (projection === "AP") return "AP";
  return "PA";
}

/** Repere 2D più specifico che contiene questa mesh, nella proiezione corrente. */
export function atlasIdForMesh(district: BodyDistrict, meshName: string, projection: Projection, obliquityDeg: number): string | null {
  const view = atlasViewOf(projection, obliquityDeg);
  const matches = RADIOLOGICAL_ATLAS.filter((entry) => entry.district === district && ATLAS_MESHES[entry.id]?.includes(meshName));
  if (matches.length === 0) return null;
  const sameView = matches.filter((entry) => entry.projection === view);
  const pool = sameView.length > 0 ? sameView : matches;
  pool.sort((a, b) => {
    const rank = (ATLAS_RANK[a.id] ?? 1) - (ATLAS_RANK[b.id] ?? 1);
    if (rank !== 0) return rank;
    return (ATLAS_MESHES[a.id]?.length ?? 0) - (ATLAS_MESHES[b.id]?.length ?? 0);
  });
  return pool[0]?.id ?? null;
}

export function isNcName(name: string): boolean {
  const lower = name.toLowerCase();
  return NC_TERMS.some((term) => lower.includes(term));
}

export function layerGroup(layer: string): AnatomyLayerGroup | null {
  if (layer === "bone" || layer === "cartilage") return "bone";
  if (layer === "organ" || layer === "vessel") return "organ";
  if (layer === "muscle") return "muscle";
  return null;
}

export function layerLabel(layer: string): string {
  if (layer === "bone") return "Osso";
  if (layer === "cartilage") return "Cartilagine";
  if (layer === "organ") return "Organo";
  if (layer === "muscle") return "Muscolo";
  if (layer === "vessel") return "Vaso";
  return "Struttura";
}

export function breathRole(name: string): BreathRole | null {
  const lower = name.toLowerCase();
  if (lower.includes("lobe of") && lower.includes("lung")) return "lung";
  if (lower === "diaphragm") return "diaphragm";
  if (lower.includes("rib") || lower.includes("sternum") || lower.includes("xiphoid") || lower.includes("manubrium")) return "cage";
  return null;
}

export function organTint(name: string): OrganTint {
  const lower = name.toLowerCase();
  if (lower.includes("lung")) return "lung";
  if (lower.includes("atrium") || lower.includes("ventricle") || lower.includes("pulmonary")) return "heart";
  if (lower.includes("liver")) return "liver";
  if (lower.includes("spleen")) return "spleen";
  if (lower.includes("stomach") || lower.includes("colon") || lower.includes("duodenum")) return "gut";
  if (lower.includes("trachea") || lower.includes("bronch")) return "airway";
  return "other";
}

const SIDELESS = new Set([
  "Scaphoid bone",
  "Lunate bone",
  "Triquetrum bone",
  "Pisiform bone",
  "Trapezium bone",
  "Trapezoid bone",
  "Capitate bone",
  "Hamate bone",
  "Talus",
  "Calcaneus",
  "Navicular bone",
  "Cuboid bone",
  "Medial cuneiform bone",
  "Intermediate cuneiform bone",
  "Lateral cuneiform bone",
]);

export function translateAnatomicalName(rawName: string): string {
  const side = rawName.endsWith(".r") ? "dx" : rawName.endsWith(".l") ? "sx" : null;
  const base = rawName.replace(/\.(r|l)$/, "");
  const known = IT[base];
  const phrase = known ?? patternedItalian(base);
  const unilateral = SIDELESS.has(base) || /metacarpal bone$|metatarsal bone$|phalanx of /i.test(base);
  if (!side || unilateral || phrase.includes(" dx") || phrase.includes(" sx")) return phrase;
  return `${phrase} ${side}`;
}

export function internationalAnatomicalName(rawName: string): string {
  const side = rawName.endsWith(".r") ? "right" : rawName.endsWith(".l") ? "left" : null;
  const base = rawName.replace(/\.(r|l)$/, "");
  return side ? `${base} (${side})` : base;
}

function patternedItalian(base: string): string {
  if (/^Vertebra [CTL]\d+$/.test(base)) return base;
  const disc = base.match(/^Intervertebral disc (.+)$/);
  if (disc) return `Disco intervertebrale ${disc[1]}`;
  const cartilage = base.match(/^Costal cartilage of (first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth) rib$/i);
  if (cartilage) return `Cartilagine costale della ${ORDINAL_F[cartilage[1].toLowerCase()]} costa`;
  const rib = base.match(/^(First|Second|Third|Fourth|Fifth|Sixth|Seventh|Eighth|Ninth|Tenth|Eleventh|Twelfth) rib$/);
  if (rib) {
    const word = ORDINAL_F[rib[1].toLowerCase()];
    return `${word.charAt(0).toUpperCase()}${word.slice(1)} costa`;
  }
  const phalanx = base.match(/^(Proximal|Middle|Distal) phalanx of (first|second|third|fourth|fifth) finger of foot$/i);
  if (phalanx) {
    const kind = phalanx[1].toLowerCase() === "proximal" ? "prossimale" : phalanx[1].toLowerCase() === "middle" ? "media" : "distale";
    const toe = phalanx[2].toLowerCase();
    const which = toe === "first" ? "dell'alluce" : toe === "second" ? "del secondo dito" : toe === "third" ? "del terzo dito" : toe === "fourth" ? "del quarto dito" : "del quinto dito";
    return `Falange ${kind} ${which}`;
  }
  const metacarpal = base.match(/^(First|Second|Third|Fourth|Fifth) metacarpal bone$/);
  if (metacarpal) return `${ORDINAL_M[metacarpal[1].toLowerCase()]} metacarpo`;
  const metatarsal = base.match(/^(First|Second|Third|Fourth|Fifth) metatarsal bone$/);
  if (metatarsal) return `${ORDINAL_M[metatarsal[1].toLowerCase()]} metatarso`;
  return base;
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
    return "Fascio perpendicolare al detettore e distretto sul piano: l’immagine 2D coincide con la vista lungo il raggio centrale.";
  }
  return lines.slice(0, 2).join(" ");
}
