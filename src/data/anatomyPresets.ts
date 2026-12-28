import type { BodyDistrict, GridMode } from "@/types/rx";

/**
 * Calibrazione nominale di un distretto.
 * I valori servono al motore 2D per kVp relativi, EI/DI, DAP, ESD e Bucky factor.
 * `drlDapGyCm2` è il DRL in gray·cm²; in sala il DAP si legge in dGy·cm² (×10).
 * I range `ready*` guidano i chip della sala. Il box `anatomy*` è l'inclusione, non il torace.
 */
export type AnatomyPreset = {
  id: string;
  name: string;
  refKv: number;
  refMas: number;
  refSidCm: number;
  gridMode: GridMode;
  drlDapGyCm2: number;
  thicknessCm: number;
  /** DFF che accende il chip geometria. */
  readySidCm: [number, number];
  readyCollWCm: [number, number];
  readyCollHCm: [number, number];
  readyRotationDeg: number;
  readyCenterCm: number;
  /** Larghezza e altezza del volume da includere, nel piano oggetto, in cm. */
  anatomyWCm: number;
  anatomyHCm: number;
  custom?: boolean;
};

export const ANATOMY_PRESETS: AnatomyPreset[] = [
  {
    id: "chest-pa",
    name: "Torace PA",
    refKv: 120,
    refMas: 2.5,
    refSidCm: 180,
    gridMode: "focused_180",
    drlDapGyCm2: 0.15,
    thicknessCm: 22,
    readySidCm: [170, 200],
    readyCollWCm: [30, 43],
    readyCollHCm: [32, 43],
    readyRotationDeg: 3,
    readyCenterCm: 2,
    anatomyWCm: 32,
    anatomyHCm: 26,
  },
  {
    id: "abdomen",
    name: "Addome Diretto",
    refKv: 80,
    refMas: 25,
    refSidCm: 110,
    gridMode: "focused_100",
    drlDapGyCm2: 2,
    thicknessCm: 24,
    readySidCm: [110, 115],
    readyCollWCm: [35, 43],
    readyCollHCm: [40, 43],
    readyRotationDeg: 6,
    readyCenterCm: 2,
    anatomyWCm: 32,
    anatomyHCm: 38,
  },
  {
    id: "lumbar",
    name: "Colonna Lombare",
    refKv: 82,
    refMas: 32,
    refSidCm: 110,
    gridMode: "focused_100",
    drlDapGyCm2: 1.5,
    thicknessCm: 26,
    readySidCm: [110, 115],
    readyCollWCm: [18, 30],
    readyCollHCm: [30, 43],
    readyRotationDeg: 6,
    readyCenterCm: 2,
    anatomyWCm: 16,
    anatomyHCm: 28,
  },
  {
    id: "shoulder",
    name: "Spalla",
    refKv: 68,
    refMas: 12,
    refSidCm: 110,
    gridMode: "focused_100",
    drlDapGyCm2: 0.05,
    thicknessCm: 12,
    readySidCm: [110, 115],
    readyCollWCm: [18, 28],
    readyCollHCm: [18, 28],
    readyRotationDeg: 6,
    readyCenterCm: 2,
    anatomyWCm: 15,
    anatomyHCm: 15,
  },
  {
    id: "hand",
    name: "Mano / Polso",
    refKv: 52,
    refMas: 2,
    refSidCm: 105,
    gridMode: "none",
    drlDapGyCm2: 0.05,
    thicknessCm: 4,
    readySidCm: [100, 110],
    readyCollWCm: [8, 16],
    readyCollHCm: [10, 18],
    readyRotationDeg: 6,
    readyCenterCm: 2,
    anatomyWCm: 9,
    anatomyHCm: 11,
  },
  {
    id: "femur",
    name: "Femore",
    refKv: 74,
    refMas: 18,
    refSidCm: 110,
    gridMode: "focused_100",
    drlDapGyCm2: 0.12,
    thicknessCm: 16,
    readySidCm: [110, 115],
    readyCollWCm: [15, 24],
    readyCollHCm: [30, 43],
    readyRotationDeg: 6,
    readyCenterCm: 2,
    anatomyWCm: 12,
    anatomyHCm: 28,
  },
  {
    id: "foot",
    name: "Piede",
    refKv: 55,
    refMas: 3.5,
    refSidCm: 105,
    gridMode: "none",
    drlDapGyCm2: 0.012,
    thicknessCm: 5,
    readySidCm: [100, 110],
    readyCollWCm: [12, 20],
    readyCollHCm: [18, 28],
    readyRotationDeg: 6,
    readyCenterCm: 2,
    anatomyWCm: 10,
    anatomyHCm: 16,
  },
  {
    id: "ankle",
    name: "Caviglia",
    refKv: 58,
    refMas: 4.5,
    refSidCm: 105,
    gridMode: "none",
    drlDapGyCm2: 0.015,
    thicknessCm: 6,
    readySidCm: [100, 110],
    readyCollWCm: [10, 18],
    readyCollHCm: [16, 28],
    readyRotationDeg: 6,
    readyCenterCm: 2,
    anatomyWCm: 8,
    anatomyHCm: 14,
  },
  {
    id: "knee",
    name: "Ginocchio AP/LL",
    refKv: 62,
    refMas: 6,
    refSidCm: 110,
    gridMode: "none",
    drlDapGyCm2: 0.2,
    thicknessCm: 12,
    readySidCm: [100, 115],
    readyCollWCm: [12, 24],
    readyCollHCm: [16, 30],
    readyRotationDeg: 6,
    readyCenterCm: 2,
    anatomyWCm: 12,
    anatomyHCm: 16,
  },
  {
    id: "custom",
    name: "Personalizzato",
    refKv: 70,
    refMas: 8,
    refSidCm: 110,
    gridMode: "none",
    drlDapGyCm2: 0.15,
    thicknessCm: 16,
    readySidCm: [100, 120],
    readyCollWCm: [12, 43],
    readyCollHCm: [12, 43],
    readyRotationDeg: 8,
    readyCenterCm: 3,
    anatomyWCm: 16,
    anatomyHCm: 20,
    custom: true,
  },
];

export function presetById(id: string): AnatomyPreset {
  return ANATOMY_PRESETS.find((item) => item.id === id) ?? ANATOMY_PRESETS[0];
}

export function presetForDistrict(district?: BodyDistrict): AnatomyPreset {
  if (district === "addome") return presetById("abdomen");
  if (district === "rachide") return presetById("lumbar");
  if (district === "spalla") return presetById("shoulder");
  if (district === "polso") return presetById("hand");
  if (district === "femore") return presetById("femur");
  if (district === "piede") return presetById("foot");
  if (district === "caviglia") return presetById("ankle");
  return presetById("chest-pa");
}

/**
 * Griglia di riferimento. `requiresGrid` del caso prevale sul preset; la focale resta
 * quella del preset (180 cm allo stativo per il torace, 100 cm per gli altri distretti spessi).
 */
export function referenceGridMode(source?: { district?: BodyDistrict; requiresGrid?: boolean }): GridMode {
  const preset = presetForDistrict(source?.district).gridMode;
  if (source?.requiresGrid === false) return "none";
  if (source?.requiresGrid === true && preset === "none") return "focused_100";
  return preset;
}

/** DRL del preset in dGy·cm², l'unità mostrata in console. */
export function presetDrlDGyCm2(preset: AnatomyPreset): number {
  return preset.drlDapGyCm2 * 10;
}

export type DistrictGuide = {
  chest: boolean;
  sidCm: [number, number];
  collWCm: [number, number];
  collHCm: [number, number];
  rotationDeg: number;
  centerCm: number;
  refSidCm: number;
  respiration: "INSP" | "ESP" | "ANY";
  decubitus: "ORTOSTATISMO" | "SUPINO" | "ANY";
};

type GuideSource = {
  district?: BodyDistrict;
  targetSidCm?: [number, number];
  targetCollW?: [number, number];
  targetCollH?: [number, number];
  breathTarget?: "INSP" | "ESP" | "STILL";
};

/** Range dei chip di sala. I target del caso, se ci sono, vincono sul preset. */
export function districtGuide(clinical?: GuideSource | null): DistrictGuide {
  const chest = !clinical?.district || clinical.district === "torace";
  const preset = presetForDistrict(clinical?.district);
  const district = clinical?.district;
  const decubitus: DistrictGuide["decubitus"] = chest
    ? "ORTOSTATISMO"
    : district === "spalla"
      ? "ORTOSTATISMO"
      : district === "addome" || district === "rachide" || district === "femore"
        ? "SUPINO"
        : "ANY";
  const respiration: DistrictGuide["respiration"] = chest
    ? "INSP"
    : clinical?.breathTarget === "ESP"
      ? "ESP"
      : clinical?.breathTarget === "INSP"
        ? "INSP"
        : "ANY";
  const sid = clinical?.targetSidCm ?? preset.readySidCm;
  const mid = (sid[0] + sid[1]) / 2;
  return {
    chest,
    sidCm: sid,
    collWCm: clinical?.targetCollW ?? preset.readyCollWCm,
    collHCm: clinical?.targetCollH ?? preset.readyCollHCm,
    rotationDeg: preset.readyRotationDeg,
    centerCm: preset.readyCenterCm,
    refSidCm: Math.round(mid / 5) * 5,
    respiration,
    decubitus,
  };
}
