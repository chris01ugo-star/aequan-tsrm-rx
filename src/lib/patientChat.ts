import type { BodyDistrict } from "@/types/rx";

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
  /** Assente nelle richieste precedenti: si legge come torace. */
  district?: BodyDistrict;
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
  if (tone === "frettoloso") return "Formulazione troppo sintetica: la richiesta può non essere compresa e la collaborazione ne risente.";
  if (tone === "empatico") return `Comunicazione adeguata e rispettosa. Argomenti clinici affrontati: ${covered} di ${MILESTONE_KEYS.length}.`;
  return `Formulazione comprensibile. Argomenti clinici affrontati: ${covered} di ${MILESTONE_KEYS.length}.`;
}

function male(profile: PatientProfile): boolean {
  return /^m/i.test(profile.sex.trim());
}

/**
 * Voce del paziente: lessico quotidiano, mai tecnico. Non suggerisce postura,
 * respiro o altre scelte che lo studente deve indicare.
 */
const EXAM_WORDS: Record<BodyDistrict, string> = {
  torace: "al torace",
  addome: "alla pancia",
  rachide: "alla schiena",
  spalla: "alla spalla",
  polso: "al polso",
  femore: "alla coscia",
  piede: "al piede",
  caviglia: "alla caviglia",
};

type CaseVoice = { opening: string; ability: string };

const DISTRICT_VOICE: Record<BodyDistrict, CaseVoice> = {
  torace: {
    opening: "Ho tosse e un po’ di dolore quando respiro a fondo.",
    ability: "Mi muovo da solo. Un po’ di dolore c’è, soprattutto quando respiro a fondo, ma la seguo.",
  },
  addome: {
    opening: "Ho un mal di pancia forte, mi è venuto all’improvviso.",
    ability: "Preferisco stare sdraiato, perché la pancia mi fa male. Per qualche secondo però resisto.",
  },
  rachide: {
    opening: "Ho mal di schiena da mesi, qui in basso.",
    ability: "Se sto in piedi a lungo la schiena mi fa male. Per il resto riesco a fare quello che mi chiede.",
  },
  spalla: {
    opening: "Sono caduto sulla spalla e mi fa male solo a sfiorarla.",
    ability: "Cammino bene, ma il braccio non riesco ad alzarlo: lo tengo attaccato al corpo perché fa male.",
  },
  polso: {
    opening: "Mi fa male qui quando muovo il polso.",
    ability: "Mi fa male quando lo giro, ma se lo appoggio riesco a non muoverlo.",
  },
  femore: {
    opening: "Mi fa molto male la coscia, dopo l’incidente non riesco ad appoggiare la gamba.",
    ability: "In piedi non ci riesco, la gamba non la appoggio. Se sto sdraiato il dolore si sopporta.",
  },
  piede: {
    opening: "Mi è caduto un peso sul piede e mi fa male davanti, verso le dita.",
    ability: "Cammino, ma zoppico: mi fa male la parte davanti del piede. Se lo appoggio piano riesco a non muoverlo.",
  },
  caviglia: {
    opening: "Ho preso una storta correndo e la caviglia si è gonfiata.",
    ability: "Sulla caviglia non riesco a caricare. Da seduto va meglio e riesco a non muoverla.",
  },
};

const CASE_VOICE: Record<string, CaseVoice> = {
  "RX-02": {
    opening: "Sono caduto dalla bici e mi fa male il fianco destro, qui sulle costole.",
    ability: "Cammino, ma ogni respiro mi dà una fitta. Fermo ci sto a fatica, facciamo in fretta se si può.",
  },
  "RX-03": {
    opening: "Ho questa tosse da tre settimane e non passa.",
    ability: "Nessun problema a muovermi, e dolore non ne ho. Mi dica lei.",
  },
  "RX-04": {
    opening: "Ho la tosse e un po’ di febbre. Mi scusi, ma se parla piano la seguo meglio.",
    ability: "In piedi mi stanco presto. Se mi spiega una cosa alla volta, ci provo.",
  },
  "RX-09": {
    opening: "Sono qui per il controllo del polso rotto, ho ancora il gesso.",
    ability: "Il polso è nel gesso e fa male solo se lo urto. Mi dia il tempo di appoggiarlo con calma.",
  },
};

function agree(text: string, profile: PatientProfile): string {
  if (male(profile)) return text;
  return text
    .replace(/\bsdraiato\b/g, "sdraiata")
    .replace(/\bseduto\b/g, "seduta")
    .replace(/\bcaduto\b/g, "caduta")
    .replace(/\bda solo\b/g, "da sola")
    .replace(/\bFermo\b/g, "Ferma");
}

function pregnancyReply(profile: PatientProfile, caseId: string): string {
  if (male(profile)) return "Sono un uomo: la gravidanza non mi riguarda.";
  if (profile.ageYears > 55) return "Alla mia età no, può stare tranquillo.";
  if (caseId === "RX-03") return "Non saprei dirglielo con certezza. Il ciclo è regolare, ma non posso escluderlo.";
  return "No, non sono incinta e non ho altri problemi, che io sappia.";
}

function replyFor(message: string, profile: PatientProfile, detected: PatientMilestones, caseId: string): string {
  const parts: string[] = [];
  const asked = flagsFrom(message);
  const where = EXAM_WORDS[profile.district ?? "torace"];
  const voice = CASE_VOICE[caseId] ?? DISTRICT_VOICE[profile.district ?? "torace"];
  if (detected.identityVerified && asked.identityVerified) {
    parts.push(`Sì, sono io: ${profile.pseudoId}, ${profile.ageYears} anni. È scritto anche sul braccialetto.`);
  }
  if (mentionsPriorStudies(message)) {
    parts.push(
      caseId === "RX-09"
        ? "Mi hanno fatto le lastre quando mi hanno messo il gesso, dovreste averle voi. Oggi non ho fogli con me."
        : `Una lastra ${where} l’ho fatta un paio d’anni fa, dovreste averla voi. Oggi non ho fogli con me.`,
    );
  }
  if (asked.pregnancyScreened) parts.push(pregnancyReply(profile, caseId));
  if (asked.mobilityAndPainChecked) parts.push(agree(voice.ability, profile));
  if (asked.metalAsked) {
    const metals = profile.hiddenMetals.length ? profile.hiddenMetals.join(", ").toLowerCase() : "una catenina e l’orologio";
    parts.push(`Sì, ho addosso: ${metals}. Se serve li tolgo.`);
  }
  if (asked.examExplained) parts.push(`Va bene, ho capito: mi fate una lastra ${where}. Mi dica come devo mettermi.`);
  if (asked.consentObtained) parts.push("Sì, sono d’accordo. Possiamo procedere.");
  if (asked.instructionsGiven) parts.push("Va bene, faccio come mi dice e poi non mi muovo.");
  if (parts.length === 0) return `Buongiorno. ${agree(voice.opening, profile)} Mi dica pure cosa le serve.`;
  return parts.slice(0, 3).join(" ");
}

export function localPatientResponse(request: PatientChatRequest): PatientChatResponse {
  const message = request.userMessage.trim();
  const detected = mergeMilestones(request.currentMilestones, flagsFrom(message));
  const tone = toneOf(message);
  return {
    reply: replyFor(message, request.patientProfile, detected, request.caseId),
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

function asDistrict(value: unknown): BodyDistrict | undefined {
  return typeof value === "string" && Object.keys(EXAM_WORDS).includes(value) ? (value as BodyDistrict) : undefined;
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
      district: asDistrict(profile.district),
      hiddenMetals: Array.isArray(profile.hiddenMetals) ? profile.hiddenMetals.map((item) => String(item).slice(0, 80)).slice(0, 8) : [],
    },
    history,
    userMessage,
    currentMilestones: current,
  };
}
