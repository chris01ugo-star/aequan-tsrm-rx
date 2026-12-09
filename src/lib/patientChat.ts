export type PatientMilestones = {
  identityVerified: boolean;
  examExplained: boolean;
  pregnancyScreened: boolean;
  consentObtained: boolean;
  mobilityAndPainChecked: boolean;
  metalAsked: boolean;
  instructionsGiven: boolean;
};

export type PatientTone = "empatico" | "neutro" | "frettoloso";

export type PatientProfile = {
  pseudoId: string;
  ageYears: number;
  sex: string;
  weightKg: number;
  heightCm: number;
  mobility: string;
  history: string;
  question: string;
  indication: string;
  hiddenMetals: string[];
};

export type PatientTurn = { role: "user" | "patient"; text: string };

export type PatientChatRequest = {
  caseId: string;
  patientProfile: PatientProfile;
  history: PatientTurn[];
  userMessage: string;
  currentMilestones: PatientMilestones;
};

export type PatientChatResponse = {
  reply: string;
  detectedMilestones: PatientMilestones;
  communicationFeedback: {
    tone: PatientTone;
    clarityScore: number;
    briefNote: string;
  };
};

export const EMPTY_MILESTONES: PatientMilestones = {
  identityVerified: false,
  examExplained: false,
  pregnancyScreened: false,
  consentObtained: false,
  mobilityAndPainChecked: false,
  metalAsked: false,
  instructionsGiven: false,
};

const MILESTONE_KEYS = Object.keys(EMPTY_MILESTONES) as (keyof PatientMilestones)[];

export function mentionsPriorStudies(text: string): boolean {
  return /precedent|documentaz|documenti|archiv|lastre|refert|cartella|con sé|con se\b|portat[oi]|altri esami|già fatt|esami?\s+(fatt|precedent|vecch)|radiograf\w*\s+(vecch|precedent|di\s+\w+\s+ann)/i.test(
    text,
  );
}

function flagsFrom(text: string): PatientMilestones {
  return {
    identityVerified:
      /nome|cognome|nascita|identit|braccialett|anagraf|generalit|si chiama|chiami|chi è|chi e\b|è lei|e lei\b|lei è|suoi dati|dati personali|conferm\w*\s+(chi|l.?ident)/i.test(
        text,
      ),
    examExplained: /radiograf|raggi|in cosa consiste|cosa (faremo|facciamo|succede)|le spiego l.?esame|l.?esame (è|e\b|di|del)/i.test(text),
    pregnancyScreened: /gravidanz|incinta|controindic|mestruaz/i.test(text),
    consentObtained: /consenso|autoriz|d'accordo|possiamo procedere|le va bene/i.test(text),
    mobilityAndPainChecked: /in piedi|ortostat|respiro|apnea|dolore|collabor|cammin|deambul|tratten|mobilit|stare fermo/i.test(text),
    metalAsked: /metall|collana|catenina|gioiell|orolog|botton|piercing|cerniera|protesi|fermaglio/i.test(text),
    instructionsGiven: /spall|mento|inspir|apnea|fermo|gomiti|mani sui fianchi|antivers/i.test(text),
  };
}

export function mergeMilestones(current: PatientMilestones, ...layers: PatientMilestones[]): PatientMilestones {
  const next = { ...current };
  for (const layer of layers) {
    for (const key of MILESTONE_KEYS) next[key] = next[key] || Boolean(layer[key]);
  }
  return next;
}

function toneOf(text: string): PatientTone {
  if (/sbrigat|muoviti|veloce|dai\b/i.test(text) || text.trim().length < 14) return "frettoloso";
  if (/per favore|grazie|mi scusi|buongiorno|come sta|la capisco|tranquill|con calma/i.test(text)) return "empatico";
  return "neutro";
}

function clarityOf(text: string, tone: PatientTone): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  let score = 58;
  if (/[?]/.test(text) || words >= 6) score += 18;
  if (words >= 10) score += 8;
  if (tone === "empatico") score += 8;
  if (tone === "frettoloso") score -= 22;
  if (words < 3) score -= 20;
  return Math.max(0, Math.min(100, score));
}

function noteFor(tone: PatientTone, milestones: PatientMilestones): string {
  const covered = MILESTONE_KEYS.filter((key) => milestones[key]).length;
  if (tone === "frettoloso") return "Frase troppo rapida: il paziente fatica a capire cosa le viene chiesto.";
  if (tone === "empatico") return `Tono rispettoso. Temi clinici toccati finora: ${covered} di ${MILESTONE_KEYS.length}.`;
  return `Domanda comprensibile. Temi clinici toccati finora: ${covered} di ${MILESTONE_KEYS.length}.`;
}

function male(profile: PatientProfile): boolean {
  return /^m/i.test(profile.sex.trim());
}

function replyFor(message: string, profile: PatientProfile, detected: PatientMilestones): string {
  const parts: string[] = [];
  if (detected.identityVerified && flagsFrom(message).identityVerified) {
    parts.push(`Sì, sono io: ${profile.pseudoId}, ${profile.ageYears} anni. I dati sul braccialetto coincidono.`);
  }
  if (mentionsPriorStudies(message)) {
    parts.push("Una radiografia del torace di due anni fa è già in archivio. Oggi non ho fogli con me.");
  }
  if (flagsFrom(message).pregnancyScreened) {
    parts.push(male(profile) ? "Sono un uomo: la gravidanza non mi riguarda." : "No, non sono in gravidanza e non ho altre controindicazioni che io sappia.");
  }
  if (flagsFrom(message).mobilityAndPainChecked) {
    const stands = /deambul|in piedi|collabor/i.test(profile.mobility);
    parts.push(
      stands
        ? "Riesco a stare in piedi. Il dolore c’è, ma trattengo il respiro per qualche secondo."
        : "In piedi faccio fatica. Il dolore c’è e il respiro lo trattengo solo per poco.",
    );
  }
  if (flagsFrom(message).metalAsked) {
    const metals = profile.hiddenMetals.length ? profile.hiddenMetals.join(", ") : "una catenina e l’orologio";
    parts.push(`Sì: ho addosso ${metals}. Se serve li tolgo.`);
  }
  if (flagsFrom(message).examExplained) {
    parts.push("Va bene, ho capito che è una radiografia del torace. Mi dica come devo mettermi.");
  }
  if (flagsFrom(message).consentObtained) {
    parts.push("Sì, sono d’accordo. Possiamo procedere.");
  }
  if (flagsFrom(message).instructionsGiven) {
    parts.push("D’accordo: spalle in avanti, respiro profondo e resto fermo quando me lo dice.");
  }
  if (parts.length === 0) {
    return "Buongiorno. Ho tosse e un po’ di dolore quando respiro a fondo. Mi dica pure cosa le serve.";
  }
  return parts.slice(0, 3).join(" ");
}

export function localPatientResponse(request: PatientChatRequest): PatientChatResponse {
  const message = request.userMessage.trim();
  const detected = mergeMilestones(request.currentMilestones, flagsFrom(message));
  const tone = toneOf(message);
  return {
    reply: replyFor(message, request.patientProfile, detected),
    detectedMilestones: detected,
    communicationFeedback: {
      tone,
      clarityScore: clarityOf(message, tone),
      briefNote: noteFor(tone, detected),
    },
  };
}

function asBool(value: unknown): boolean {
  return value === true;
}

export function coercePatientResponse(raw: unknown, request: PatientChatRequest): PatientChatResponse {
  const local = localPatientResponse(request);
  if (!raw || typeof raw !== "object") return local;
  const body = raw as {
    reply?: unknown;
    detectedMilestones?: Partial<Record<keyof PatientMilestones, unknown>>;
    communicationFeedback?: { tone?: unknown; clarityScore?: unknown; briefNote?: unknown };
  };
  const fromModel = { ...EMPTY_MILESTONES };
  for (const key of MILESTONE_KEYS) fromModel[key] = asBool(body.detectedMilestones?.[key]);
  const tone = body.communicationFeedback?.tone;
  const score = Number(body.communicationFeedback?.clarityScore);
  const note = typeof body.communicationFeedback?.briefNote === "string" ? body.communicationFeedback.briefNote.trim() : "";
  const reply = typeof body.reply === "string" ? body.reply.replace(/\s+/g, " ").trim() : "";
  return {
    reply: reply || local.reply,
    detectedMilestones: mergeMilestones(request.currentMilestones, local.detectedMilestones, fromModel),
    communicationFeedback: {
      tone: tone === "empatico" || tone === "neutro" || tone === "frettoloso" ? tone : local.communicationFeedback.tone,
      clarityScore: Number.isFinite(score) ? Math.max(0, Math.min(100, Math.round(score))) : local.communicationFeedback.clarityScore,
      briefNote: (note || local.communicationFeedback.briefNote).slice(0, 160),
    },
  };
}

export function parsePatientRequest(raw: unknown): PatientChatRequest | null {
  if (!raw || typeof raw !== "object") return null;
  const body = raw as Partial<PatientChatRequest>;
  if (typeof body.caseId !== "string" || typeof body.userMessage !== "string") return null;
  const profile = body.patientProfile;
  if (!profile || typeof profile !== "object") return null;
  if (typeof profile.pseudoId !== "string" || typeof profile.sex !== "string") return null;
  const history = Array.isArray(body.history)
    ? body.history
        .filter((turn): turn is PatientTurn => Boolean(turn) && (turn.role === "user" || turn.role === "patient") && typeof turn.text === "string")
        .slice(-16)
        .map((turn) => ({ role: turn.role, text: turn.text.slice(0, 600) }))
    : [];
  const current = { ...EMPTY_MILESTONES };
  const incoming = body.currentMilestones;
  if (incoming && typeof incoming === "object") {
    for (const key of MILESTONE_KEYS) current[key] = incoming[key] === true;
  }
  const userMessage = body.userMessage.trim().slice(0, 600);
  if (!userMessage) return null;
  return {
    caseId: body.caseId.slice(0, 40),
    patientProfile: {
      pseudoId: String(profile.pseudoId).slice(0, 40),
      ageYears: Number(profile.ageYears) || 0,
      sex: String(profile.sex).slice(0, 16),
      weightKg: Number(profile.weightKg) || 0,
      heightCm: Number(profile.heightCm) || 0,
      mobility: String(profile.mobility ?? "").slice(0, 240),
      history: String(profile.history ?? "").slice(0, 800),
      question: String(profile.question ?? "").slice(0, 800),
      indication: String(profile.indication ?? "").slice(0, 240),
      hiddenMetals: Array.isArray(profile.hiddenMetals) ? profile.hiddenMetals.map((item) => String(item).slice(0, 80)).slice(0, 8) : [],
    },
    history,
    userMessage,
    currentMilestones: current,
  };
}
