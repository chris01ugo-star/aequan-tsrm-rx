import type { ClinicalCase, Technique } from "@/types/rx";

export const SESSION_ID = "TSRM_TUTOR_01";

/**
 * Stato di sala non calibrato: parametri lasciati da un esame precedente.
 * Lo standard del torace PA non è questo oggetto.
 */
export const DEFAULT_TECHNIQUE: Technique = {
  projection: "AP",
  decubitus: "SUPINO",
  respiration: "LIBERO",
  kvp: 74,
  mas: 12,
  dff: 110,
  focal: "GROSSA",
  grid: false,
  collW: 43,
  collH: 43,
  patientRotationDeg: 8,
  shouldersRolledForward: false,
  centeringOffsetXCm: 2,
  centeringOffsetYCm: -4,
  tubeAngulationCCDeg: 0,
  tubeAngulationMLDeg: 0,
  gridMode: "none",
  markerSide: "none",
  exposureMode: "manual",
  aecChambers: { left: false, center: true, right: false },
  aecDensityStep: 0,
};

/** Confronto mostrato solo dopo la consegna. Non va in scheda clinica. */
export const CHEST_PA_REFERENCE: { parameter: string; standard: string }[] = [
  { parameter: "Proiezione", standard: "PA" },
  { parameter: "Decubito", standard: "Ortostatismo" },
  { parameter: "Respiro", standard: "Apnea inspiratoria profonda" },
  { parameter: "kVp", standard: "110–125" },
  { parameter: "DFF", standard: "180 cm" },
  { parameter: "Macchia focale", standard: "Fine 0,6 mm" },
  { parameter: "Griglia", standard: "Focalizzata 180 cm, 12:1" },
  { parameter: "Collimazione", standard: "Volume toracico, non il campo 43×43" },
  { parameter: "Rotazione", standard: "Entro ±3°" },
  { parameter: "Spalle", standard: "Ruotate in avanti" },
  { parameter: "Marker", standard: "DX presente" },
  { parameter: "DI", standard: "−1 … +1" },
  { parameter: "AEC", standard: "Camere laterali DX+SX, oppure mAs manuali in banda" },
];

export const CASES: ClinicalCase[] = [
  {
    id: "RX-01",
    selectLabel:
      "Caso 01: RX Torace PA — Sospetta polmonite lobare dx, paziente adulto 70 kg, 175 cm",
    title: "RX Torace PA",
    modality: "RX",
    bodyPart: "TORACE",
    indication: "Sospetta polmonite lobare destra",
    pseudoId: "PT-AEQ-01",
    demographics: "Adulto",
    ageYears: 54,
    sex: "M",
    weightKg: 70,
    heightCm: 175,
    mobility: "Paziente vigile, collaborante, deambulante autonomamente",
    sessionId: SESSION_ID,
    history:
      "Fumatore. Da cinque giorni febbre, tosse produttiva con espettorato giallastro e dolore toracico basale destro. Dispnea da sforzo lieve. Non trauma recente.",
    question:
      "Sospetta polmonite lobare destra. Confermare o escludere un addensamento parenchimale, descriverne sede ed estensione e segnalare eventuali complicanze grossolane visibili su un radiogramma.",
    personalMetals: [
      { id: "necklace", label: "Catenina", zone: "neck", inField: true },
      { id: "buttons", label: "Bottoni metallici", zone: "clothing", inField: true },
      { id: "watch", label: "Orologio da polso", zone: "wrists", inField: true },
    ],
    contextProfile: "ambulatoriale_standard",
    pregnancyScreeningRequired: false,
    expectedPathology: "addensamento",
    image: { kind: "procedural", region: "CHEST" },
  },
  {
    id: "RX-02",
    selectLabel: "Caso 02: RX Torace — Trauma costale, paziente dolente, 82 kg",
    title: "RX Torace — Trauma",
    modality: "RX",
    bodyPart: "TORACE",
    indication: "Trauma toracico chiuso, dolore costale destro",
    pseudoId: "PT-AEQ-02",
    demographics: "Adulto",
    ageYears: 41,
    sex: "M",
    weightKg: 82,
    heightCm: 178,
    mobility: "Vigile, dolente, collabora con fatica a restare fermo",
    sessionId: SESSION_ID,
    history:
      "Caduta dalla bicicletta un'ora fa. Dolore puntorio all'emitorace destro, aumenta con l'inspirio. Non perdita di coscienza. Nessun monile riferito se non l'orologio.",
    question:
      "Escludere un pneumotorace grossolano e una frattura costale evidente. Limitare le ripetizioni: il paziente è dolente.",
    personalMetals: [
      { id: "necklace", label: "Catenina", zone: "neck", inField: true },
      { id: "buttons", label: "Bottoni metallici", zone: "clothing", inField: true },
      { id: "watch", label: "Orologio da polso", zone: "wrists", inField: true },
    ],
    contextProfile: "urgenza_trauma",
    pregnancyScreeningRequired: false,
    expectedPathology: "pneumotorace",
    image: { kind: "procedural", region: "CHEST" },
  },
  {
    id: "RX-03",
    selectLabel: "Caso 03: RX Torace — Donna in età fertile, controllo, screening gravidanza obbligatorio",
    title: "RX Torace — Età fertile",
    modality: "RX",
    bodyPart: "TORACE",
    indication: "Tosse persistente, controllo radiografico",
    pseudoId: "PT-AEQ-03",
    demographics: "Adulta in età fertile",
    ageYears: 29,
    sex: "F",
    weightKg: 61,
    heightCm: 167,
    mobility: "Vigile, collaborante, deambulante",
    sessionId: SESSION_ID,
    history:
      "Tosse da tre settimane, non febbre alta. Nessun trauma. Riferisce ciclo regolare e non sa dire con certezza se una gravidanza sia possibile.",
    question:
      "Controllo del parenchima. Lo screening dello stato di gravidanza è obbligatorio prima di qualsiasi esposizione.",
    personalMetals: [
      { id: "necklace", label: "Catenina", zone: "neck", inField: true },
      { id: "buttons", label: "Bottoni metallici", zone: "clothing", inField: true },
      { id: "watch", label: "Orologio da polso", zone: "wrists", inField: true },
    ],
    contextProfile: "alta_sensibilita",
    pregnancyScreeningRequired: true,
    expectedPathology: "nei_limiti",
    image: { kind: "procedural", region: "CHEST" },
  },
  {
    id: "RX-04",
    selectLabel: "Caso 04: RX Torace — Paziente fragile, scarsa collaborazione",
    title: "RX Torace — Paziente fragile",
    modality: "RX",
    bodyPart: "TORACE",
    indication: "Dispnea e sospetto addensamento in paziente fragile",
    pseudoId: "PT-AEQ-04",
    demographics: "Anziano fragile",
    ageYears: 84,
    sex: "F",
    weightKg: 54,
    heightCm: 158,
    mobility: "Collaborazione incostante, si affatica in piedi, ha bisogno di spiegazioni lente",
    sessionId: SESSION_ID,
    history:
      "Tosse e febbricola da una settimana. Si confonde se le domande sono troppe insieme. Porta una catenina che non vuole togliere se non le si spiega perché.",
    question:
      "Cercare un addensamento grossolano. Se la prima lastra è diagnostica, non ripetere solo per perfezione geometrica.",
    personalMetals: [
      { id: "necklace", label: "Catenina", zone: "neck", inField: true },
      { id: "buttons", label: "Bottoni metallici", zone: "clothing", inField: true },
      { id: "watch", label: "Orologio da polso", zone: "wrists", inField: true },
    ],
    contextProfile: "paziente_fragile",
    pregnancyScreeningRequired: false,
    expectedPathology: "addensamento",
    image: { kind: "procedural", region: "CHEST" },
  },
];

export function getCase(id: string): ClinicalCase {
  return CASES.find((item) => item.id === id) ?? CASES[0];
}
