import { CASES } from "@/data/cases";
import { birthDateSpoken, getAgeFromDob, patientFullName } from "@/lib/patientIdentity";
import type { BodyDistrict, ClinicalCase } from "@/types/rx";

/** Limiti condivisi tra modulo di chat e route: oltre questi valori la richiesta non è valida o viene troncata. */
export const MAX_MESSAGE_CHARS = 500;
export const MAX_HISTORY_TURNS = 12;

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
  fullName: string;
  /** Data di nascita come la pronuncia il paziente, con articolo. */
  birthDate: string;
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

/** Corpo della POST: il profilo del paziente non viaggia, il server lo legge dal caso. */
export type PatientChatPayload = Omit<PatientChatRequest, "patientProfile"> & {
  /** Identificativo casuale della pagina aperta, usato soltanto per il limite di richieste. */
  sessionId?: string;
};

export type PatientReplySource = "openai" | "local";

/** Motivo per cui il server ha usato il motore locale. */
export type FallbackReason =
  | "missing_key"
  | "rate_limited"
  | "timeout"
  | "openai_http_error"
  | "openai_network_error"
  | "filtered_technical_term"
  | "empty_reply";

export type PatientChatResponse = {
  reply: string;
  /** Origine del solo testo: verifiche, tono e chiarezza sono sempre deterministici. */
  source: PatientReplySource;
  /** Presente soltanto quando `source` vale `local`. */
  fallbackReason?: FallbackReason;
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
      /nome|cognome|nascita|quando (è|e|e') nat[oa]|identit|braccialett|anagraf|generalit|si chiama|chiami|chi è|chi e\b|è lei|e lei\b|lei è|suoi dati|dati personali|conferm\w*\s+(chi|l.?ident)/i.test(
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

/** Riferisce il dato richiesto; a una domanda generica sull'identità risponde con entrambi. */
function identityReply(message: string, profile: PatientProfile): string {
  const name = /nome|chiam|chi è|chi e\b/i.test(message);
  const birth = /nascita|nat[oa]\b/i.test(message);
  const born = `${male(profile) ? "nato" : "nata"} ${profile.birthDate}`;
  if (name && !birth) return `Mi chiamo ${profile.fullName}.`;
  if (birth && !name) return `Sono ${born}.`;
  return `Mi chiamo ${profile.fullName}, sono ${born}.`;
}

function pregnancyReply(profile: PatientProfile, caseId: string): string {
  if (male(profile)) return "Sono un uomo: la gravidanza non mi riguarda.";
  if (profile.ageYears > 55) return "Alla mia età no, può stare tranquillo.";
  if (caseId === "RX-03") return "Non saprei dirglielo con certezza. Il ciclo è regolare, ma non posso escluderlo.";
  return "No, non sono incinta e non ho altri problemi, che io sappia.";
}

function priorStudiesReply(district: BodyDistrict | undefined, caseId: string): string {
  if (caseId === "RX-09") return "Mi hanno fatto le lastre quando mi hanno messo il gesso, dovreste averle voi. Oggi non ho fogli con me.";
  return `Una lastra ${EXAM_WORDS[district ?? "torace"]} l’ho fatta un paio d’anni fa, dovreste averla voi. Oggi non ho fogli con me.`;
}

function voiceOf(profile: PatientProfile, caseId: string): CaseVoice {
  return CASE_VOICE[caseId] ?? DISTRICT_VOICE[profile.district ?? "torace"];
}

/** Risposte di riferimento del caso: il motore locale e il modello raccontano la stessa storia. */
export function patientFacts(profile: PatientProfile, caseId: string) {
  const voice = voiceOf(profile, caseId);
  return {
    where: EXAM_WORDS[profile.district ?? "torace"],
    opening: agree(voice.opening, profile),
    ability: agree(voice.ability, profile),
    priorStudies: priorStudiesReply(profile.district, caseId),
    pregnancy: pregnancyReply(profile, caseId),
  };
}

export function patientProfileOf(clinical: ClinicalCase): PatientProfile {
  return {
    fullName: patientFullName(clinical),
    birthDate: birthDateSpoken(clinical),
    ageYears: getAgeFromDob(clinical.birthDate),
    sex: clinical.sex,
    weightKg: clinical.weightKg,
    heightCm: clinical.heightCm,
    mobility: clinical.mobility,
    history: clinical.history,
    question: clinical.question,
    indication: clinical.indication,
    district: clinical.district,
    hiddenMetals: (clinical.personalMetals ?? []).map((metal) => metal.label),
  };
}

function replyFor(message: string, profile: PatientProfile, detected: PatientMilestones, caseId: string): string {
  const parts: string[] = [];
  const asked = flagsFrom(message);
  const facts = patientFacts(profile, caseId);
  if (detected.identityVerified && asked.identityVerified) {
    parts.push(identityReply(message, profile));
  }
  if (mentionsPriorStudies(message)) parts.push(facts.priorStudies);
  if (asked.pregnancyScreened) parts.push(facts.pregnancy);
  if (asked.mobilityAndPainChecked) parts.push(facts.ability);
  if (asked.metalAsked) {
    const metals = profile.hiddenMetals.length ? profile.hiddenMetals.join(", ").toLowerCase() : "una catenina e l’orologio";
    parts.push(`Sì, ho addosso: ${metals}. Se serve li tolgo.`);
  }
  if (asked.examExplained) parts.push(`Va bene, ho capito: mi fate una lastra ${facts.where}. Mi dica come devo mettermi.`);
  if (asked.consentObtained) parts.push("Sì, sono d’accordo. Possiamo procedere.");
  if (asked.instructionsGiven) parts.push("Va bene, faccio come mi dice e poi non mi muovo.");
  if (parts.length === 0) return `Buongiorno. ${facts.opening} Mi dica pure cosa le serve.`;
  return parts.slice(0, 3).join(" ");
}

export function localPatientResponse(request: PatientChatRequest): PatientChatResponse {
  const message = request.userMessage.trim();
  const detected = mergeMilestones(request.currentMilestones, flagsFrom(message));
  const tone = toneOf(message);
  return {
    reply: replyFor(message, request.patientProfile, detected, request.caseId),
    source: "local",
    detectedMilestones: detected,
    communicationFeedback: {
      tone,
      clarityScore: clarityOf(message, tone),
      briefNote: noteFor(tone, detected),
    },
  };
}

/** Valida il corpo della POST. Il caso deve esistere e il profilo proviene dal catalogo, mai dal client. */
export function parsePatientRequest(raw: unknown): (PatientChatRequest & { sessionId: string }) | null {
  if (!raw || typeof raw !== "object") return null;
  const body = raw as Partial<Record<keyof PatientChatPayload, unknown>>;
  if (typeof body.caseId !== "string" || typeof body.userMessage !== "string") return null;
  const clinical = CASES.find((item) => item.id === body.caseId);
  const userMessage = body.userMessage.trim();
  if (!clinical || !userMessage || userMessage.length > MAX_MESSAGE_CHARS) return null;
  const history = Array.isArray(body.history) ? recentTurns(body.history.filter(isTurn)) : [];
  const currentMilestones = { ...EMPTY_MILESTONES };
  if (body.currentMilestones && typeof body.currentMilestones === "object") {
    const incoming = body.currentMilestones as Partial<Record<keyof PatientMilestones, unknown>>;
    for (const key of MILESTONE_KEYS) currentMilestones[key] = incoming[key] === true;
  }
  return {
    caseId: clinical.id,
    patientProfile: patientProfileOf(clinical),
    history,
    userMessage,
    currentMilestones,
    sessionId: typeof body.sessionId === "string" && /^[\w-]{8,64}$/.test(body.sessionId) ? body.sessionId : "",
  };
}

function isTurn(value: unknown): value is PatientTurn {
  if (!value || typeof value !== "object") return false;
  const turn = value as Partial<Record<keyof PatientTurn, unknown>>;
  return (turn.role === "user" || turn.role === "patient") && typeof turn.text === "string";
}

function recentTurns(turns: PatientTurn[]): PatientTurn[] {
  return turns.slice(-MAX_HISTORY_TURNS).map((turn) => ({ role: turn.role, text: turn.text.slice(0, MAX_MESSAGE_CHARS) }));
}

/** Oltre il limite del server (12 s): un server che non risponde non deve bloccare il colloquio. */
const CLIENT_TIMEOUT_MS = 15_000;
let chatSessionId = "";

export type PatientReplyOutcome = {
  /** `null` se la route non ha risposto: il chiamante usa la risposta locale. */
  reply: string | null;
  source: PatientReplySource;
  /** Motivo del server, oppure `route_<stato HTTP>` o `route_unreachable` se la route non ha risposto. */
  fallbackReason?: string;
};

/** Chiede al server il testo della risposta. Non genera mai eccezioni. */
export async function fetchPatientReply(payload: PatientChatPayload, signal: AbortSignal): Promise<PatientReplyOutcome> {
  chatSessionId ||= `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, CLIENT_TIMEOUT_MS);
  signal.addEventListener("abort", abort);
  try {
    const response = await fetch("/api/patient-chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, history: recentTurns(payload.history), sessionId: chatSessionId }),
      signal: controller.signal,
    });
    if (!response.ok) return { reply: null, source: "local", fallbackReason: `route_${response.status}` };
    const data = (await response.json()) as Partial<PatientChatResponse> | null;
    if (typeof data?.reply !== "string" || !data.reply.trim()) return { reply: null, source: "local", fallbackReason: "route_unreachable" };
    return { reply: data.reply, source: data.source === "openai" ? "openai" : "local", fallbackReason: data.fallbackReason };
  } catch {
    return { reply: null, source: "local", fallbackReason: "route_unreachable" };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}
