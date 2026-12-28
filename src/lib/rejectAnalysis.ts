import { analyzeTechnique } from "@/lib/rxPhysics";
import type { BodyDistrict, RejectReason, Technique } from "@/types/rx";

export type DefectContext = {
  district?: BodyDistrict;
  requiresGrid?: boolean;
  recommendedAEC?: boolean;
};

export const REJECT_OPTIONS: { id: RejectReason; label: string }[] = [
  { id: "posizionamento", label: "Posizionamento o rotazione" },
  { id: "centratura", label: "Centratura o taglio anatomico" },
  { id: "esposizione", label: "Esposizione inadeguata (DI fuori intervallo)" },
  { id: "cinetico", label: "Artefatto cinetico" },
  { id: "griglia", label: "Errore di griglia o grid cutoff" },
  { id: "scapole", label: "Scapole sovrapposte ai campi polmonari" },
  { id: "aec", label: "Selezione errata delle camere AEC" },
];

/** Difetti realmente presenti su uno scatto, usati per giudicare il rifiuto. */
export function defectsOf(technique: Technique, context?: DefectContext): RejectReason[] {
  const analysis = analyzeTechnique(technique, { district: context?.district });
  const found: RejectReason[] = [];
  const districtExam = Boolean(context?.district && context.district !== "torace");
  const rotated = Math.abs(technique.patientRotationDeg) > (districtExam ? 8 : 3);
  const wrongProjection = districtExam ? false : technique.projection !== "PA" || technique.decubitus === "SUPINO";
  if (rotated || wrongProjection) found.push("posizionamento");
  const clipped =
    analysis.collimation.clipsApices ||
    analysis.collimation.clipsBases ||
    analysis.collimation.clipsLateral;
  if (clipped || Math.abs(technique.centeringOffsetXCm) > 3 || Math.abs(technique.centeringOffsetYCm) > 3) {
    found.push("centratura");
  }
  if (Math.abs(analysis.dosimetry.di) > 1) found.push("esposizione");
  if ((context?.district && context.district !== "torace" ? false : technique.respiration === "LIBERO") || analysis.faults.includes("motion")) found.push("cinetico");
  const gridWrong = districtExam
    ? context?.requiresGrid === true
      ? technique.gridMode === "none" || analysis.geometry.gridCutoff > 0.2
      : context?.requiresGrid === false
        ? technique.gridMode !== "none"
        : analysis.geometry.gridCutoff > 0.2
    : analysis.geometry.gridCutoff > 0.2 || (technique.gridMode === "none" && technique.kvp > 85);
  if (gridWrong) found.push("griglia");
  if (!districtExam && !technique.shouldersRolledForward && analysis.geometry.beam !== "LL") found.push("scapole");
  const chambers = technique.aecChambers;
  const centerOnly =
    technique.exposureMode === "aec" && chambers.center && !chambers.left && !chambers.right;
  if (!districtExam && centerOnly) found.push("aec");
  if (districtExam && context?.recommendedAEC === false && technique.exposureMode === "aec") found.push("aec");
  return found;
}

export function rejectLabel(reason: RejectReason): string {
  return REJECT_OPTIONS.find((item) => item.id === reason)?.label ?? reason;
}
