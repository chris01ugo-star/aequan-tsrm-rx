import type { DefectContext } from "@/lib/rejectAnalysis";
import { analyzeTechnique } from "@/lib/rxPhysics";
import { composeOsce, type ExamContext } from "@/lib/osceEvaluation";
import { buildGeometryEvidence, scoreAcquisition } from "@/lib/eval/acquisition";
import { officialItems } from "@/lib/eval/officialRubric";
import { OPEN_CONDUCT, presentArtifacts, scoreJustification, type RejectedExposure } from "@/lib/eval/review";
import type { Dosimetry, Evaluation, ExamConduct, ReviewDeclaration, ScoreSection, Technique } from "@/types/rx";

export { presentArtifacts, type RejectedExposure } from "@/lib/eval/review";

/**
 * Assembla il referto. Item A–G arrivano da `officialItems`.
 * I sei pilastri e i sei Never Event arrivano solo da `composeOsce`.
 * Le sezioni di acquisizione arrivano da `scoreAcquisition`: rubrica toracica,
 * oppure rubrica di distretto. L'Item D legge comunque kVp, griglia e fuoco
 * della rubrica toracica, come prima della separazione.
 */
export function evaluateExam(
  technique: Technique,
  shotCount: number,
  cumulativeDap: number,
  review: ReviewDeclaration,
  rejected: RejectedExposure[] = [],
  measured?: Dosimetry,
  conduct: ExamConduct = OPEN_CONDUCT,
  examContext: ExamContext = {},
): Evaluation {
  const analysis = analyzeTechnique(technique, {
    district: examContext.district,
    weightKg: examContext.weightKg,
    heightCm: examContext.heightCm,
    mobility: examContext.mobility,
    contextProfile: examContext.profile,
    cooperation: examContext.cooperation,
    requiresBreathHold: examContext.requiresBreathHold,
  });
  if (measured) analysis.dosimetry = measured;
  const chestExam = !examContext.district || examContext.district === "torace";
  const defectContext: DefectContext | undefined = chestExam
    ? undefined
    : {
        district: examContext.district,
        requiresGrid: examContext.requiresGrid,
        recommendedAEC: examContext.recommendedAEC,
      };
  const { dosimetry, faults } = analysis;
  const scored = scoreAcquisition(technique, analysis, shotCount, cumulativeDap, conduct, examContext, chestExam);

  const present = presentArtifacts(technique, analysis, chestExam
    ? undefined
    : {
        chest: false,
        breathHeld: conduct.practice?.breathCommandGiven,
        requiresGrid: examContext.requiresGrid,
      });
  const justification = scoreJustification(review, present, faults, rejected, defectContext);

  const artifacts: ScoreSection = {
    id: "artifacts",
    title: "Giustificazione Tecnica e Riconoscimento Artefatti",
    max: 5,
    score: justification.score,
    findings: justification.findings,
    lines: justification.lines,
  };

  const official = officialItems(conduct, {
    positioning: scored.positioning,
    dose: scored.dose,
    artifacts,
    kvpPoints: scored.kvp.points,
    gridPoints: scored.gridPoints,
    focalPoints: scored.focalPoints,
    kvpFindings: scored.kvp.findings,
    gridFindings: scored.gridFindings,
    imageFindings: scored.image.findings,
    cumulativeDap,
    dap: dosimetry.dapDGyCm2,
  });
  const errors = official.sections.flatMap((section) =>
    section.findings.filter((finding) => finding.level === "error"),
  );
  const sessionNotes = [
    conduct.practice?.breathCommandGiven === false ? "Comando vocale di apnea non registrato prima dello scatto." : "",
    conduct.practice?.projectionMismatch ? "La lastra usata non corrisponde alla proiezione impostata in sala." : "",
    conduct.practice?.shotCount && conduct.practice.shotCount > 1
      ? `Scatti in sessione: ${conduct.practice.shotCount}.`
      : "",
  ].filter(Boolean);
  const base =
    official.blocked
      ? `Criticità bloccante. ${official.blocking[0] ?? "Esito non superato."}`
      : errors.length === 0
        ? "Percorso consegnabile per questo quesito. L'addensamento basale destro resta il reperto da riconoscere e la dose sta entro i DRL."
        : `Errori principali: ${errors
            .slice(0, 3)
            .map((finding) => finding.text.replace(/\.$/, ""))
            .join(" · ")}.`;
  const summary = sessionNotes.length ? `${base} ${sessionNotes.join(" ")}` : base;

  const osce = composeOsce(technique, analysis, dosimetry, shotCount, cumulativeDap, conduct, examContext);
  return {
    sections: official.sections,
    total: official.total,
    max: 30,
    verdict: official.band,
    band: official.band,
    blocked: official.blocked,
    blocking: official.blocking,
    summary,
    geometryEvidence: buildGeometryEvidence(technique, analysis, rejected, chestExam ? undefined : examContext),
    practice: conduct.practice,
    ...osce,
  };
}
