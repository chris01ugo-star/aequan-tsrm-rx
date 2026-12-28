import { retrieveKnowledgeForEvaluation } from "@/data/clinicalKnowledgeBase";
import { DRL_CHEST_PA } from "@/lib/rxPhysics";
import type {
  Analysis,
  BodyDistrict,
  ContextProfileId,
  Dosimetry,
  Evaluation,
  ExamConduct,
  NeverEvent,
  PillarId,
  PillarScore,
  PillarStatus,
  PracticeRecord,
  Technique,
} from "@/types/rx";

export type ExamContext = {
  durationSec?: number;
  doorClosed?: boolean;
  profile?: ContextProfileId;
  pregnancyScreeningRequired?: boolean;
  district?: BodyDistrict;
  requiresGrid?: boolean;
  recommendedAEC?: boolean;
  recommendedFocus?: "fine" | "grosso";
  requiresBreathHold?: boolean;
  breathTarget?: "INSP" | "ESP" | "STILL";
  targetKvpRange?: [number, number];
  targetMasRange?: [number, number];
  targetSidCm?: [number, number];
  targetCollW?: [number, number];
  targetCollH?: [number, number];
  drlDap?: number;
  drlEsd?: number;
  recommendedStation?: "stativo" | "tavolo";
  castTechnique?: boolean;
  weightKg?: number;
  heightCm?: number;
  mobility?: string;
  cooperation?: "collaborante" | "scarsa";
};

type Weights = Record<PillarId, number>;

const WEIGHTS: Record<ContextProfileId, Weights> = {
  ambulatoriale_standard: { legal: 18, quality: 25, dose: 22, critical: 15, communication: 12, time: 8 },
  urgenza_trauma: { legal: 16, quality: 18, dose: 16, critical: 14, communication: 18, time: 18 },
  alta_sensibilita: { legal: 28, quality: 14, dose: 26, critical: 12, communication: 12, time: 8 },
  paziente_fragile: { legal: 16, quality: 16, dose: 14, critical: 20, communication: 22, time: 12 },
};

const ROTATION_TOLERANCE: Record<ContextProfileId, number> = {
  ambulatoriale_standard: 3,
  urgenza_trauma: 8,
  alta_sensibilita: 4,
  paziente_fragile: 6,
};

const TIME_WINDOW: Record<ContextProfileId, { low: number; high: number; rush: number }> = {
  ambulatoriale_standard: { low: 420, high: 1200, rush: 180 },
  urgenza_trauma: { low: 180, high: 600, rush: 90 },
  alta_sensibilita: { low: 480, high: 1500, rush: 300 },
  paziente_fragile: { low: 540, high: 1600, rush: 360 },
};

const LABELS: Record<PillarId, { label: string; shortLabel: string }> = {
  legal: { label: "Tutela legale, sicurezza e gestione del rischio", shortLabel: "Tutela legale" },
  quality: { label: "Qualità diagnostica contestualizzata", shortLabel: "Qualità" },
  dose: { label: "Ottimizzazione della dose (ALARA)", shortLabel: "Dose ALARA" },
  critical: { label: "Ragionamento critico e analisi degli scarti", shortLabel: "Ragionamento critico" },
  communication: { label: "Comunicazione, relazione e presa in carico", shortLabel: "Comunicazione" },
  time: { label: "Appropriatezza temporale e fluidità", shortLabel: "Tempo" },
};

const ORDER: PillarId[] = ["legal", "quality", "dose", "critical", "communication", "time"];

export const PROFILE_LABEL: Record<ContextProfileId, string> = {
  ambulatoriale_standard: "Ambulatoriale standard",
  urgenza_trauma: "Urgenza, trauma, paziente dolente",
  alta_sensibilita: "Età fertile, elevata attenzione radioprotezionistica",
  paziente_fragile: "Paziente fragile, collaborazione ridotta",
};

function clamp100(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function statusOf(score: number): PillarStatus {
  if (score >= 80) return "ottimo";
  if (score >= 60) return "adeguato";
  return "critico";
}

function bandOf(grade: number, passed: boolean): string {
  if (!passed || grade < 18) return "1–17 · Non superato";
  if (grade >= 29.5) return "30L · Eccellenza";
  if (grade >= 28) return "Fascia 28–30";
  if (grade >= 25) return "Fascia 25–27";
  if (grade >= 22) return "Fascia 22–24";
  return "Fascia 18–21";
}

export function evaluationFromArchive(session: {
  score: number;
  max: number;
  practice?: PracticeRecord;
  evaluation?: Evaluation;
}): Evaluation {
  if (session.evaluation) {
    const snapshot = session.practice?.finalSnapshotDataUrl ?? session.evaluation.practice?.finalSnapshotDataUrl;
    const practice = session.practice
      ? { ...session.evaluation.practice, ...session.practice, finalSnapshotDataUrl: snapshot }
      : session.evaluation.practice;
    return { ...session.evaluation, practice };
  }
  const max = session.max > 0 ? session.max : 30;
  const ratio = Math.max(0, Math.min(1, session.score / max));
  const score = Math.round(ratio * 100);
  const weights = WEIGHTS.ambulatoriale_standard;
  const pillars: PillarScore[] = ORDER.map((id) => ({
    id,
    label: LABELS[id].label,
    shortLabel: LABELS[id].shortLabel,
    score,
    weight: weights[id],
    status: statusOf(score),
    keyFindings: ["Sessione precedente al referto a sei pilastri: il voto Item A–G è quello archiviato."],
  }));
  const passed = session.score >= 18;
  return {
    sections: [],
    total: session.score,
    max: 30,
    verdict: passed ? "Sessione archiviata" : "1–17 · Non superato",
    band: passed ? "Sessione archiviata" : "1–17 · Non superato",
    blocked: !passed,
    blocking: [],
    summary: "Sessione salvata prima del referto a sei pilastri. Il voto Item A–G resta quello archiviato.",
    geometryEvidence: [],
    practice: session.practice,
    pillars,
    overallScore100: score,
    grade30: session.score,
    vademecumBand: passed ? "Sessione archiviata" : "1–17 · Non superato",
    passed,
    contextProfile: "ambulatoriale_standard",
    neverEvents: [],
    triggeredCodes: [],
    citations: [],
  };
}

export function composeOsce(
  technique: Technique,
  analysis: Analysis,
  dosimetry: Dosimetry,
  shotCount: number,
  cumulativeDap: number,
  conduct: ExamConduct,
  examContext: ExamContext = {},
) {
  const profile: ContextProfileId = examContext.profile ?? "ambulatoriale_standard";
  const practice = conduct.practice;
  const codes: string[] = [];
  const chat = practice?.chat;
  const milestones = chat?.milestones ?? {};
  const milestoneHits = Object.values(milestones).filter(Boolean).length;
  const rotationLimit = ROTATION_TOLERANCE[profile];
  const rotation = Math.abs(technique.patientRotationDeg);
  const clips = analysis.collimation.clipsApices || analysis.collimation.clipsBases || analysis.collimation.clipsLateral;
  const wide = technique.collW >= 42 && technique.collH >= 42;
  const di = dosimetry.di;
  const drlLimit = examContext.drlDap ?? DRL_CHEST_PA.dapDGyCm2;
  const drlRatio = Math.max(dosimetry.dapDGyCm2, cumulativeDap) / drlLimit;
  const breathOk = practice?.breathCommandGiven === true;
  const breathMissing = practice?.breathCommandGiven === false;
  const laterals = technique.aecChambers.left && technique.aecChambers.right && !technique.aecChambers.center;

  const neverEvents: NeverEvent[] = [];
  if (!conduct.identityConfirmed) {
    neverEvents.push({
      code: "ERR_LEGAL_ID_MISSING",
      title: "Identificazione attiva mancante",
      description: "Nome e data di nascita non sono stati confermati dal paziente prima dell'esame.",
      reference: "D.Lgs. 101/2020, artt. 157-159; Raccomandazione Ministeriale n. 3",
    });
  }
  if (practice?.risMatch !== "confirmed" || !practice?.sideChecked) {
    neverEvents.push({
      code: "ERR_LEGAL_RIS_SIDE",
      title: "Richiesta RIS o lato non confermati",
      description: "La corrispondenza della richiesta o il lato anatomico non risultano verificati.",
      reference: "Raccomandazione Ministeriale n. 3 - Lato/Paziente corretto",
    });
  }
  if (examContext.pregnancyScreeningRequired && practice?.pregnancyStatus !== "excluded" && practice?.pregnancyStatus !== "possible") {
    neverEvents.push({
      code: "ERR_LEGAL_PREGNANCY",
      title: "Screening gravidanza omesso",
      description: "Il profilo richiede lo stato di gravidanza e la registrazione è assente o non applicabile.",
      reference: "D.Lgs. 101/2020, artt. 157-159",
    });
  }
  if (conduct.deliveredWithMetal) {
    neverEvents.push({
      code: "ERR_LEGAL_METAL_ARTIFACT",
      title: "Metallo radiopaco nel fascio",
      description: "Un oggetto metallico non rimosso è rimasto nel campo dell'immagine consegnata.",
      reference: "EUR 16260; DM 746/1994",
    });
  }
  if (drlRatio > 1.5) {
    neverEvents.push({
      code: "ERR_DOSE_DRL_EXCEEDED",
      title: "Superamento grave del DRL",
      description: examContext.drlDap
        ? "Il DAP dell'esposizione o il cumulativo supera il 150% del DRL del distretto."
        : "Il DAP dell'esposizione o il cumulativo supera il 150% del DRL del torace.",
      reference: "D.Lgs. 101/2020, artt. 157-159",
    });
  }
  if (examContext.doorClosed === false) {
    neverEvents.push({
      code: "ERR_SAFETY_DOOR_OPEN",
      title: "Esposizione a porta aperta",
      description: "L'erogazione è stata registrata con l'interlock della porta piombata aperto.",
      reference: "D.Lgs. 101/2020, artt. 157-159",
    });
  }

  let legal = 0;
  const legalNotes: string[] = [];
  legal += conduct.identityConfirmed ? 20 : 0;
  legalNotes.push(conduct.identityConfirmed ? "Identità confermata con il paziente." : "Identificazione attiva non eseguita: rischio di esposizione della persona errata.");
  legal += practice?.risMatch === "confirmed" ? 15 : 0;
  legal += practice?.sideChecked ? 12 : 0;
  legalNotes.push(practice?.risMatch === "confirmed" && practice.sideChecked ? "Richiesta e lato verificati." : "Corrispondenza della richiesta o lateralità non verificate.");
  legal += practice?.consentObtained ? 13 : 0;
  if (examContext.pregnancyScreeningRequired) {
    legal += practice?.pregnancyStatus === "excluded" || practice?.pregnancyStatus === "possible" ? 20 : 0;
    legalNotes.push(
      practice?.pregnancyStatus === "excluded" || practice?.pregnancyStatus === "possible"
        ? "Screening gravidanza registrato."
        : "Screening di gravidanza richiesto e non registrato.",
    );
  } else {
    legal += conduct.pregnancyHandled || practice?.pregnancyStatus === "na" || practice?.pregnancyStatus === "excluded" ? 15 : 6;
  }
  legal += examContext.doorClosed === false ? 0 : 10;
  legal += conduct.metalsCleared ? 15 : 0;
  if (technique.markerSide === "none") {
    legal -= 8;
    codes.push("ERR_LEGAL_MARKER_MISSING");
    legalNotes.push("Marker di lateralità assente nel campo: il lato anatomico non è documentato.");
  } else {
    legalNotes.push(`Marker ${technique.markerSide} presente nel campo.`);
  }
  if (!conduct.identityConfirmed) codes.push("ERR_LEGAL_ID_MISSING");
  if (practice?.risMatch !== "confirmed" || !practice?.sideChecked) codes.push("ERR_LEGAL_RIS_SIDE");
  if (examContext.pregnancyScreeningRequired && practice?.pregnancyStatus !== "excluded" && practice?.pregnancyStatus !== "possible") {
    codes.push("ERR_LEGAL_PREGNANCY");
  }
  if (conduct.deliveredWithMetal) codes.push("ERR_LEGAL_METAL_ARTIFACT");

  let quality = 78;
  const qualityNotes: string[] = [];
  if (rotation > rotationLimit) {
    quality -= 22;
    codes.push("ERR_QUAL_ROTATION");
    qualityNotes.push(`Rotazione di ${rotation}°, oltre la tolleranza di ${rotationLimit}° del profilo: simmetria e rapporti di sovrapposizione risultano alterati.`);
  } else {
    qualityNotes.push(`Rotazione entro la tolleranza di ${rotationLimit}°: rapporti anatomici conservati.`);
  }
  if (clips) {
    quality -= 20;
    codes.push("ERR_QUAL_CLIPPING");
    qualityNotes.push("Taglio anatomico: il campo esclude reperi necessari alla risposta al quesito.");
  } else {
    qualityNotes.push("Inclusione anatomica conservata.");
  }
  if (breathMissing) {
    quality -= 18;
    codes.push("ERR_QUAL_MOTION_BLUR");
    qualityNotes.push(
      examContext.requiresBreathHold === false
        ? "Esposizione senza comando di immobilità: artefatto cinetico con perdita di nitidezza delle corticali."
        : "Esposizione senza comando di apnea: artefatto cinetico con perdita di nitidezza dei margini.",
    );
  }
  if (practice?.projectionMismatch) {
    quality -= 16;
    codes.push("ERR_QUAL_PROJECTION_MISMATCH");
    qualityNotes.push("L'immagine acquisita non corrisponde alla proiezione impostata.");
  }
  if (dosimetry.gridCutoff > 0.2) {
    quality -= 14;
    qualityNotes.push("Grid cutoff periferico: attenuazione non uniforme del fascio primario.");
  }
  const kvpWindow = examContext.targetKvpRange;
  if (kvpWindow) {
    if (technique.kvp < kvpWindow[0] - 4 || technique.kvp > kvpWindow[1] + 6) quality -= 8;
  } else if (technique.kvp < 100 || technique.kvp > 130) quality -= 8;
  if (examContext.castTechnique) codes.push("NOTE_CAST_TECHNIQUE");
  if (shotCount === 1 && !clips && !breathMissing && rotation <= rotationLimit) codes.push("OK_DIAGNOSTIC_FIRST_SHOT");

  let dose = 76;
  const doseNotes: string[] = [];
  if (Math.abs(di) <= 1) doseNotes.push(`DI ${di.toFixed(1).replace(".", ",")}, compreso tra −1 e +1: fluenza al detettore prossima al valore di riferimento.`);
  else if (Math.abs(di) <= 3) {
    dose -= 12;
    doseNotes.push(`DI ${di.toFixed(1).replace(".", ",")}, esterno all'intervallo −1 … +1: ${di > 0 ? "fluenza e dose eccedenti il valore necessario" : "incremento del rumore quantico"}.`);
  } else {
    dose -= 28;
    codes.push("ERR_DOSE_EI_OUT_OF_RANGE");
    doseNotes.push(`DI ${di.toFixed(1).replace(".", ",")}, oltre ±3 (IEC 62494-1): ${di > 0 ? "sovraesposizione con dose creep" : "sottoesposizione con rumore quantico elevato"}.`);
  }
  if (drlRatio > 1) {
    dose -= drlRatio > 1.5 ? 30 : 14;
    codes.push("ERR_DOSE_DRL_EXCEEDED");
    doseNotes.push(`DAP pari al ${Math.round(drlRatio * 100)}% del DRL: rivedere campo, parametri di esposizione e ripetizioni.`);
  } else {
    doseNotes.push("DAP entro il DRL.");
  }
  if (wide) {
    dose -= 12;
    codes.push("ERR_DOSE_POOR_COLLIMATION");
  }
  if (conduct.routineContactShield || practice?.protection === "contact") {
    dose -= 10;
    codes.push("ERR_DOSE_IMPROPER_SHIELDING");
    doseNotes.push("Schermatura a contatto nel campo, non indicata di routine.");
  }
  if (shotCount > 1) {
    dose -= profile === "urgenza_trauma" ? 16 : 8;
    codes.push("ERR_DOSE_UNNECESSARY_REPEATS");
  }
  if (examContext.requiresGrid === false) {
    if (technique.gridMode !== "none") {
      dose -= 12;
      codes.push("ERR_DOSE_GRID_EXTREMITY");
      doseNotes.push("Griglia su un'estremità: incremento di dose senza guadagno di contrasto.");
    } else doseNotes.push("Esposizione fuori griglia, appropriata allo spessore ridotto.");
    if (examContext.recommendedFocus === "fine" && technique.focal !== "FINE") {
      dose -= 6;
      doseNotes.push("Macchia focale grossa su un'estremità: la penombra riduce la definizione delle corticali.");
    } else if (examContext.recommendedFocus === "fine") doseNotes.push("Macchia focale fine: penombra contenuta.");
    if (examContext.recommendedAEC === false && technique.exposureMode === "aec") {
      dose -= 8;
      doseNotes.push("AEC non indicata: camere non coperte in modo uniforme e terminazione inattendibile.");
    } else if (technique.exposureMode === "manual") doseNotes.push("Controllo manuale dell'esposizione.");
  } else if (examContext.requiresGrid === true) {
    if (technique.gridMode === "none") {
      dose -= 12;
      codes.push("ERR_DOSE_GRID_MISSING");
      doseNotes.push("Griglia omessa: la radiazione diffusa riduce il contrasto su questo spessore.");
    } else if (dosimetry.gridCutoff <= 0.2) doseNotes.push("Griglia inserita: radiazione diffusa ridotta e contrasto recuperato.");
    if (technique.exposureMode === "aec" && !laterals && examContext.recommendedAEC === undefined) dose -= 8;
  } else {
    if (technique.exposureMode === "aec" && !laterals) dose -= 8;
    if (technique.gridMode === "none") dose -= 8;
  }
  if (Math.abs(di) <= 1 && drlRatio <= 1 && !wide && shotCount === 1) codes.push("OK_ALARA_OPTIMAL");

  let critical = 40;
  const criticalNotes: string[] = [];
  critical += conduct.qualityCoherent ? 18 : 4;
  critical += conduct.acceptable === true ? 16 : 4;
  critical += Math.min(16, conduct.anatomyChecks * 4);
  critical += conduct.pathologyOk ? 18 : 0;
  critical += conduct.quizOk ? 12 : 0;
  const tools = practice?.pacsTools?.length ?? 0;
  critical += Math.min(8, tools * 2);
  if (shotCount > 1) {
    const reasons = practice?.rejectReasons?.length ?? 0;
    if (reasons >= shotCount - 1) {
      criticalNotes.push("Analisi degli scarti compilata per le esposizioni non consegnate.");
    } else {
      critical -= 18;
      codes.push("ERR_CRIT_REJECT_ANALYSIS");
      criticalNotes.push("Motivazione assente per almeno uno scarto.");
    }
  } else {
    criticalNotes.push("Esposizione singola: analisi degli scarti non richiesta.");
  }
  if (!conduct.pathologyOk) {
    codes.push("ERR_CRIT_ANATOMY_RECOG");
    criticalNotes.push("Il quadro radiologico selezionato non corrisponde a quello atteso per il caso.");
  } else {
    criticalNotes.push("Quadro radiologico riconosciuto correttamente.");
  }
  if (tools > 0) criticalNotes.push(`Strumenti PACS impiegati: ${tools}.`);

  let communication = 35;
  const commNotes: string[] = [];
  communication += Math.min(25, milestoneHits * 4);
  communication += conduct.instructionGiven ? 12 : 0;
  communication += practice?.consentObtained ? 8 : 0;
  if (chat?.tone === "empatico") communication += 12;
  else if (chat?.tone === "frettoloso") {
    communication -= 12;
    codes.push("ERR_COMM_EMPATHY_LOW");
  }
  if ((chat?.clarityScore ?? 0) >= 70) communication += 10;
  else if (chat && (chat.clarityScore ?? 0) < 40) {
    communication -= 8;
    codes.push("ERR_COMM_EMPATHY_LOW");
  }
  if (breathOk) communication += 14;
  else if (breathMissing) {
    communication -= 10;
    codes.push("ERR_COMM_NO_BREATH_CMD");
  }
  if (!conduct.instructionGiven && !milestones.examExplained && !milestones.instructionsGiven) {
    codes.push("ERR_COMM_NO_EXPLANATION");
    commNotes.push("Istruzioni su postura, immobilità e comando respiratorio non fornite.");
  } else {
    commNotes.push("Istruzioni su posizione o comando respiratorio fornite.");
  }
  commNotes.push(breathOk ? "Comando vocale impartito prima dell'esposizione." : "Comando vocale non attivo al momento dell'esposizione.");
  commNotes.push(
    chat
      ? `Colloquio: ${chat.turns} scambi, tono ${chat.tone ?? "non valutato"}.`
      : "Colloquio non registrato.",
  );
  if (breathOk && (chat?.tone === "empatico" || (chat?.clarityScore ?? 0) >= 70) && milestoneHits >= 4) {
    codes.push("OK_COMMUNICATION_HIGH");
  }

  const duration = examContext.durationSec;
  let time = 72;
  const timeNotes: string[] = [];
  const window = TIME_WINDOW[profile];
  if (duration === undefined) {
    timeNotes.push("Tempo netto non disponibile: valutazione neutra.");
  } else if (duration < window.rush && (profile === "alta_sensibilita" || profile === "paziente_fragile")) {
    time = 38;
    codes.push("ERR_TIME_INAPPROPRIATE_PACE");
    timeNotes.push("Tempo di esecuzione troppo breve per un profilo che richiede verifiche estese.");
  } else if (duration > window.high && profile === "urgenza_trauma") {
    time = 42;
    codes.push("ERR_TIME_INAPPROPRIATE_PACE");
    timeNotes.push("Tempo superiore all'intervallo previsto per l'urgenza.");
  } else if (duration >= window.low && duration <= window.high) {
    time = 90;
    timeNotes.push("Tempo netto compreso nell'intervallo previsto dal profilo.");
  } else if (duration < window.low) {
    time = profile === "urgenza_trauma" ? 84 : 58;
    if (profile !== "urgenza_trauma") codes.push("ERR_TIME_INAPPROPRIATE_PACE");
    timeNotes.push("Tempo inferiore all'intervallo previsto dal profilo.");
  } else {
    time = 55;
    codes.push("ERR_TIME_INAPPROPRIATE_PACE");
    timeNotes.push("Tempo superiore all'intervallo previsto dal profilo.");
  }
  if (shotCount > 1 && profile === "urgenza_trauma") {
    time -= 18;
    timeNotes.push("In urgenza le ripetizioni prolungano tempi e dolore.");
  } else if (shotCount === 1) {
    time += 8;
    timeNotes.push("Nessuna ripetizione.");
  }

  const scores: Record<PillarId, { score: number; notes: string[] }> = {
    legal: { score: clamp100(legal), notes: legalNotes },
    quality: { score: clamp100(quality), notes: qualityNotes },
    dose: { score: clamp100(dose), notes: doseNotes },
    critical: { score: clamp100(critical), notes: criticalNotes },
    communication: { score: clamp100(communication), notes: commNotes },
    time: { score: clamp100(time), notes: timeNotes },
  };

  const weights = WEIGHTS[profile];
  const pillars: PillarScore[] = ORDER.map((id) => ({
    id,
    label: LABELS[id].label,
    shortLabel: LABELS[id].shortLabel,
    score: scores[id].score,
    weight: weights[id],
    status: statusOf(scores[id].score),
    keyFindings: scores[id].notes.filter(Boolean).slice(0, 3),
  }));
  const overallScore100 = clamp100(pillars.reduce((sum, pillar) => sum + (pillar.score * pillar.weight) / 100, 0));
  const grade30 = Math.round((overallScore100 / 100) * 30 * 10) / 10;
  const triggeredCodes = [...new Set([...codes, ...neverEvents.map((event) => event.code)])];
  const passed = neverEvents.length === 0 && grade30 >= 18;
  return {
    pillars,
    overallScore100,
    grade30,
    vademecumBand: bandOf(grade30, passed),
    passed,
    contextProfile: profile,
    neverEvents,
    triggeredCodes,
    citations: retrieveKnowledgeForEvaluation(triggeredCodes),
  };
}
