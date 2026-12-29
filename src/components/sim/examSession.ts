import { getAgeFromDob } from "@/lib/patientIdentity";
import type { BodyDistrict, CaseMetal, ChatPracticeSummary, ClinicalCase, MetalZone, PracticeRecord, QualityGrade, SimMode } from "@/types/rx";

export type StationId = 1 | 2 | 3 | 4;

export type Acceptance = {
  modality: "RX" | "TC" | "RM" | "MN" | null;
  district: "TORACE" | "GINOCCHIO" | "ADDOME" | "RACHIDE" | "SPALLA" | "POLSO" | "FEMORE" | "PIEDE" | "CAVIGLIA" | null;
  identity: boolean;
  documents: boolean;
  pregnancy: boolean;
  tolerance: boolean;
  necklace: boolean;
  buttons: boolean;
  watch: boolean;
  /** Id rimossi e riposti nel vassoio. I booleani sopra restano allineati. */
  removedMetals: string[];
  inspectedZones: MetalZone[];
  risMatch: "confirmed" | "mismatch" | null;
  sideChecked: "bilaterale" | "dx" | "sx" | null;
  consentObtained: boolean;
  pregnancyStatus: "na" | "excluded" | "possible" | "unknown" | null;
  protection: "collimation" | "contact" | "apron" | null;
  instruction: "posture" | "none" | null;
  itemAFailed: boolean;
  chatSummary?: ChatPracticeSummary;
};

export type QualityReview = {
  density: QualityGrade | null;
  contrast: QualityGrade | null;
  sharpness: QualityGrade | null;
  artifacts: QualityGrade | null;
  acceptable: boolean | null;
  bone: boolean;
  visceral: boolean;
  landmarks: boolean;
  vascular: boolean;
  pathology: string | null;
  quiz: "rule15" | "dff" | "grid" | "test" | null;
  correctiveAction?: string;
};

export const INITIAL_ACCEPTANCE: Acceptance = {
  modality: null,
  district: null,
  identity: false,
  documents: false,
  pregnancy: false,
  tolerance: false,
  necklace: false,
  buttons: false,
  watch: false,
  removedMetals: [],
  inspectedZones: [],
  risMatch: null,
  sideChecked: null,
  consentObtained: false,
  pregnancyStatus: null,
  protection: null,
  instruction: null,
  itemAFailed: false,
};

export const INITIAL_QUALITY: QualityReview = {
  density: null,
  contrast: null,
  sharpness: null,
  artifacts: null,
  acceptable: null,
  bone: false,
  visceral: false,
  landmarks: false,
  vascular: false,
  pathology: null,
  quiz: null,
};

const FALLBACK_METALS: CaseMetal[] = [
  { id: "necklace", label: "Catenina", zone: "neck", inField: true },
  { id: "buttons", label: "Bottoni metallici", zone: "clothing", inField: true },
  { id: "watch", label: "Orologio da polso", zone: "wrists", inField: true },
];

export function caseMetals(clinical?: ClinicalCase): CaseMetal[] {
  return clinical?.personalMetals?.length ? clinical.personalMetals : FALLBACK_METALS;
}

export function removedMetalIds(acceptance: Acceptance): Set<string> {
  const ids = new Set(acceptance.removedMetals);
  if (acceptance.necklace) ids.add("necklace");
  if (acceptance.buttons) ids.add("buttons");
  if (acceptance.watch) ids.add("watch");
  return ids;
}

export function unremovedFieldMetals(acceptance: Acceptance, clinical?: ClinicalCase): CaseMetal[] {
  const removed = removedMetalIds(acceptance);
  return caseMetals(clinical).filter((metal) => metal.inField && !removed.has(metal.id));
}

export function metalStillOn(acceptance: Acceptance, clinical?: ClinicalCase): boolean {
  return unremovedFieldMetals(acceptance, clinical).length > 0;
}

export function pregnancyApplicable(clinical: ClinicalCase): boolean {
  const age = getAgeFromDob(clinical.birthDate);
  return /^f/i.test(clinical.sex.trim()) && age >= 12 && age <= 55;
}

export function practiceRecord(acceptance: Acceptance): PracticeRecord {
  return {
    chat: acceptance.chatSummary,
    risMatch: acceptance.risMatch,
    sideChecked: acceptance.sideChecked,
    consentObtained: acceptance.consentObtained,
    pregnancyStatus: acceptance.pregnancyStatus,
    protection: acceptance.protection,
    inspectedZones: acceptance.inspectedZones,
    removedMetals: [...removedMetalIds(acceptance)],
  };
}

const LEGACY_REMOVED: Record<string, Partial<Acceptance>> = {
  necklace: { necklace: true },
  buttons: { buttons: true },
  watch: { watch: true },
};

export function withMetalRemoved(acceptance: Acceptance, id: string): Partial<Acceptance> {
  return withMetalsRemoved(acceptance, [id]);
}

/** Un solo aggiornamento: più oggetti tolti insieme, altrimenti l’ultimo id copre gli altri. */
export function withMetalsRemoved(acceptance: Acceptance, ids: string[]): Partial<Acceptance> {
  const removedMetals = [...new Set([...acceptance.removedMetals, ...ids])];
  const legacy = ids.reduce<Partial<Acceptance>>((patch, id) => ({ ...patch, ...(LEGACY_REMOVED[id] ?? {}) }), {});
  return {
    removedMetals,
    ...legacy,
    inspectedZones: ["neck", "chest", "clothing", "pockets", "wrists"],
  };
}

export function withMetalRestored(acceptance: Acceptance, id: string): Partial<Acceptance> {
  return {
    removedMetals: acceptance.removedMetals.filter((item) => item !== id),
    necklace: id === "necklace" ? false : acceptance.necklace,
    buttons: id === "buttons" ? false : acceptance.buttons,
    watch: id === "watch" ? false : acceptance.watch,
  };
}

export function expectedDistrict(clinical: { district?: BodyDistrict }): NonNullable<Acceptance["district"]> {
  switch (clinical.district) {
    case "addome":
      return "ADDOME";
    case "rachide":
      return "RACHIDE";
    case "spalla":
      return "SPALLA";
    case "polso":
      return "POLSO";
    case "femore":
      return "FEMORE";
    case "piede":
      return "PIEDE";
    case "caviglia":
      return "CAVIGLIA";
    default:
      return "TORACE";
  }
}

export function modalityRecognized(acceptance: Acceptance, expected: Acceptance["district"] = "TORACE"): boolean {
  return !acceptance.itemAFailed && acceptance.modality === "RX" && acceptance.district === expected;
}

export function guidedGap(acceptance: Acceptance, expected: Acceptance["district"] = "TORACE", clinical?: ClinicalCase): string | null {
  if (!acceptance.modality || !acceptance.district) return "Selezionare metodica e distretto";
  if (acceptance.modality !== "RX" || acceptance.district !== expected) return "Correggere metodica e distretto";
  if (!acceptance.identity) return "Confermare l'identità con il paziente";
  if (!acceptance.documents) return "Richiedere la documentazione precedente";
  if (!acceptance.tolerance) return "Valutare la collaborazione del paziente";
  if (!acceptance.risMatch) return "Verificare la richiesta RIS";
  if (!acceptance.sideChecked) return "Verificare il lato anatomico";
  if (!acceptance.consentObtained) return "Registrare informativa e consenso";
  if (!acceptance.pregnancyStatus) return "Registrare lo screening di gravidanza";
  if (metalStillOn(acceptance, clinical)) return "Rimuovere i metalli compresi nel fascio";
  if (!acceptance.protection) return "Registrare la misura di radioprotezione";
  if (!acceptance.instruction) return "Fornire le istruzioni preliminari";
  return null;
}

export function examGap(acceptance: Acceptance): string | null {
  if (!acceptance.modality || !acceptance.district) return "Selezionare metodica e distretto";
  if (!acceptance.risMatch) return "Verificare la richiesta RIS";
  if (!acceptance.sideChecked) return "Verificare il lato anatomico";
  if (!acceptance.consentObtained) return "Registrare informativa e consenso";
  if (!acceptance.pregnancyStatus) return "Registrare lo screening di gravidanza";
  if (!acceptance.protection) return "Registrare la misura di radioprotezione";
  return null;
}

const pacsTools = new Set<string>();

export function notePacsTool(id: string): void {
  pacsTools.add(id);
}

export function readPacsTools(): string[] {
  return [...pacsTools];
}

export function resetPacsTools(): void {
  pacsTools.clear();
}

export const MODE_LABEL: Record<SimMode, string> = {
  guided: "Modalità guidata",
  exam: "Modalità esame",
};
