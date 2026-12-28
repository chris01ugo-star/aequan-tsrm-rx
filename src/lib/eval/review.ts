import { formatNum } from "@/lib/number";
import { defectsOf, rejectLabel, type DefectContext } from "@/lib/rejectAnalysis";
import { EI_TARGET } from "@/lib/rxPhysics";
import type { Analysis, ArtifactClaim, ExamConduct, Finding, RejectReason, ReviewDeclaration, ScoreLine, Technique } from "@/types/rx";

export type RejectedExposure = {
  technique: Technique;
  reason: RejectReason;
};

export function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

export function clampScore(value: number, max: number): number {
  return round1(Math.min(max, Math.max(0, value)));
}

/** Fascia di punteggio sul rapporto dose/DRL. La usano sia il torace sia gli altri distretti. */
export function drlBand(ratio: number, max: number): number {
  if (ratio <= 1) return max;
  if (ratio <= 1.35) return max * 0.62;
  if (ratio <= 2) return max * 0.28;
  return 0;
}

export function signed(value: number, digits: number): string {
  const text = formatNum(value, digits);
  return value > 0 ? `+${text}` : text;
}

export function exposurePoints(ei: number, di: number, generic = false): { points: number; findings: Finding[] } {
  const index = `DI ${signed(di, 1)} (IEC 62494-1), EI ${formatNum(ei, 0)} su target ${EI_TARGET}`;
  if (di >= -1 && di <= 1) {
    return {
      points: 3,
      findings: [
        {
          level: "ok",
          text: generic
            ? `${index}: banda ottimale −1 … +1. Fluenza al detettore coerente con il valore di riferimento del distretto.`
            : `${index}: banda ottimale −1 … +1. Fluenza al detettore compatibile con un torace digitale.`,
        },
      ],
    };
  }
  if (di < -3) {
    return {
      points: 0.3,
      findings: [
        {
          level: "error",
          text: generic
            ? `${index}: sottoesposizione. Il rumore quantico maschera il dettaglio di questo distretto.`
            : `${index}: sottoesposizione. Il rumore quantico maschera la trama vascolare e gli addensamenti tenui.`,
        },
      ],
    };
  }
  if (di > 3) {
    return {
      points: 0.3,
      findings: [
        {
          level: "error",
          text: generic
            ? `${index}: dose creep. La fluenza supera il target del distretto senza guadagno diagnostico.`
            : `${index}: dose creep. La fluenza supera il target senza guadagno diagnostico e i campi polmonari tendono a chiudersi.`,
        },
      ],
    };
  }
  if (di < -1) {
    return {
      points: 1.6,
      findings: [
        {
          level: "warn",
          text: `${index}: sotto la banda ottimale, ancora sopra la soglia di sottoesposizione (−3).`,
        },
      ],
    };
  }
  return {
    points: 1.6,
    findings: [
      {
        level: "warn",
        text: `${index}: sopra la banda ottimale, ancora sotto la soglia di dose creep (+3).`,
      },
    ],
  };
}

const CLAIM_LABEL: Record<Exclude<ArtifactClaim, "none">, string> = {
  noise: "Rumore quantico",
  scatter: "Radiazione diffusa non controllata",
  motion: "Artefatto cinetico",
  heart: "Ingrandimento cardiaco geometrico",
  clip: "Taglio anatomico da collimazione",
  penetration: "Penetrazione insufficiente",
};

export function presentArtifacts(
  technique: Technique,
  analysis: Analysis,
  options?: { chest?: boolean; breathHeld?: boolean; requiresGrid?: boolean },
): Exclude<ArtifactClaim, "none">[] {
  if (options?.chest === false) {
    const present: Exclude<ArtifactClaim, "none">[] = [];
    if (analysis.dosimetry.di < -3 || analysis.dosimetry.di > 3) present.push("noise");
    if (options.breathHeld === false) present.push("motion");
    if (options.requiresGrid === true && technique.gridMode === "none") present.push("scatter");
    if (options.requiresGrid === false && technique.gridMode !== "none") present.push("scatter");
    return present;
  }
  const present: Exclude<ArtifactClaim, "none">[] = [];
  const { faults, geometry, collimation } = analysis;
  if (faults.includes("noise") || faults.includes("underexposure")) present.push("noise");
  if (faults.includes("scatter")) present.push("scatter");
  if (faults.includes("motion")) present.push("motion");
  if (geometry.beam === "AP" || geometry.heartMag >= 1.15) present.push("heart");
  const clipped =
    collimation.clipsApices || collimation.clipsBases || collimation.clipsLateral;
  if (clipped) present.push("clip");
  if (faults.includes("underpenetration") || technique.kvp < 96) present.push("penetration");
  return present;
}

export function scoreJustification(
  review: ReviewDeclaration,
  present: Exclude<ArtifactClaim, "none">[],
  faults: Analysis["faults"],
  rejected: RejectedExposure[] = [],
  defectContext?: DefectContext,
): { score: number; findings: Finding[]; lines: ScoreLine[] } {
  const lines: ScoreLine[] = [];
  const claimed = review.claims.filter((claim): claim is Exclude<ArtifactClaim, "none"> => claim !== "none");
  const saidNone = review.claims.includes("none") && claimed.length === 0;
  const findings: Finding[] = [];
  let points = 5;
  const actual = new Set(present);

  if (saidNone && present.length === 0) {
    findings.push({
      level: "ok",
      text: "Immagine dichiarata priva di artefatti rilevanti: il giudizio è confermato dalle misure sull'esposizione consegnata.",
    });
  } else if (saidNone && present.length > 0) {
    points -= 2.4;
    findings.push({
      level: "error",
      text: `Dichiarata l'assenza di artefatti, ma l'immagine consegnata presenta: ${present.map((item) => CLAIM_LABEL[item]).join(", ")}.`,
    });
  } else {
    for (const item of present) {
      if (claimed.includes(item)) {
        findings.push({
          level: "ok",
          text: `${CLAIM_LABEL[item]}: riconosciuto in modo coerente con l'immagine consegnata.`,
        });
      } else {
        points -= 1.05;
        findings.push({
          level: "error",
          text: `${CLAIM_LABEL[item]} è presente nell'immagine consegnata e non è stato dichiarato nella valutazione.`,
        });
      }
    }
    for (const item of claimed) {
      if (!actual.has(item)) {
        points -= 0.7;
        findings.push({
          level: "warn",
          text: `${CLAIM_LABEL[item]} è stato dichiarato, ma non corrisponde a un difetto misurato su questa esposizione.`,
        });
      }
    }
  }

  const severe =
    present.length >= 2 ||
    faults.includes("burn") ||
    faults.includes("underpenetration") ||
    faults.includes("motion");
  if (review.adequate && (severe || present.length > 0)) {
    points -= 1.1;
    findings.push({
      level: "error",
      text: "L'immagine è stata giudicata diagnosticamente adeguata, ma i difetti tecnici compromettono il quesito.",
    });
  } else if (!review.adequate && present.length > 0) {
    points += 0.35;
    findings.push({
      level: "ok",
      text: "Giudizio corretto: l'immagine non è adeguata al quesito e i difetti sono stati riconosciuti.",
    });
  } else if (review.adequate && present.length === 0 && !faults.includes("burn")) {
    findings.push({
      level: "ok",
      text: "Giudizio di adeguatezza coerente con un'immagine priva degli artefatti valutati.",
    });
  } else if (!review.adequate && present.length === 0) {
    points -= 0.8;
    findings.push({
      level: "warn",
      text: "L'immagine è stata scartata come non adeguata, ma non presenta gli artefatti valutati.",
    });
  }

  if (findings.length === 0) {
    findings.push({
      level: "ok",
      text: "La valutazione dichiarata è coerente con l'immagine consegnata.",
    });
  }

  for (const item of rejected) {
    const defects = defectsOf(item.technique, defectContext);
    const coherent = defects.includes(item.reason);
    if (coherent) {
      findings.push({
        level: "ok",
        text: `Analisi degli scarti: «${rejectLabel(item.reason)}» corrisponde a un difetto misurato sull'esposizione scartata.`,
      });
    } else {
      points -= 0.7;
      findings.push({
        level: "error",
        text: `Analisi degli scarti: «${rejectLabel(item.reason)}» non corrisponde ai difetti di quell'esposizione${
          defects.length ? ` (presenti: ${defects.map(rejectLabel).join(", ")})` : ""
        }.`,
      });
    }
  }

  lines.push({
    label: "Coerenza tra valutazione e immagine",
    points: clampScore(points, 5),
    max: 5,
  });
  return { score: clampScore(points, 5), findings, lines };
}

export const OPEN_CONDUCT: ExamConduct = {
  mode: "guided",
  modalityOk: true,
  identityConfirmed: true,
  pregnancyHandled: true,
  metalsCleared: true,
  deliveredWithMetal: false,
  metalRecognized: false,
  instructionGiven: true,
  routineContactShield: false,
  acceptable: true,
  pathologyOk: true,
  anatomyChecks: 4,
  quizOk: true,
  qualityCoherent: true,
};
