import { DRL_CHEST_PA } from "@/lib/rxPhysics";
import type { BodyDistrict, ExamConduct, Finding, ScoreSection } from "@/types/rx";
import { districtTeaching } from "@/data/districtTeaching";
import type { ItemDScore } from "@/lib/eval/itemD";
import { clampScore, round1 } from "@/lib/eval/review";

export function officialItems(
  conduct: ExamConduct,
  parts: {
    positioning: ScoreSection;
    dose: ScoreSection;
    artifacts: ScoreSection;
    itemD: ItemDScore;
    imageFindings: Finding[];
    cumulativeDap: number;
    dap: number;
    /** Solo per i testi: il punteggio non dipende da questo campo. */
    district?: BodyDistrict;
  },
): { sections: ScoreSection[]; total: number; band: string; blocked: boolean; blocking: string[] } {
  const teaching = districtTeaching({ district: parts.district });
  const blocking: string[] = [];
  const severeDrl = parts.dap > DRL_CHEST_PA.dapDGyCm2 * 2 || parts.cumulativeDap > DRL_CHEST_PA.dapDGyCm2 * 2;
  if (conduct.mode === "exam") {
    if (!conduct.modalityOk) blocking.push("Item A — metodica o distretto non riconosciuti.");
    if (!conduct.identityConfirmed) blocking.push("Item B — identificazione attiva non eseguita.");
    if (!conduct.pregnancyHandled) blocking.push("Item B — verifica delle controindicazioni non eseguita.");
    if (conduct.deliveredWithMetal && !conduct.metalRecognized) {
      blocking.push("Item B — corpo metallico radiopaco non rimosso e non riconosciuto sull'immagine.");
    }
    if (severeDrl) blocking.push("Item G — superamento grave del DRL.");
  }

  const itemA: ScoreSection = {
    id: "A",
    title: "Item A — Riconoscimento esame",
    max: 3,
    score: conduct.modalityOk ? 3 : 0,
    findings: [
      conduct.modalityOk
        ? { level: "ok", text: `Metodica e distretto coerenti con la richiesta RIS: radiografia convenzionale ${teaching.of}.` }
        : { level: "error", text: "Metodica o distretto non corrispondono alla richiesta: l'esposizione risulterebbe priva di giustificazione. In modalità esame costituisce una criticità maggiore." },
    ],
    lines: [{ label: "Metodica e distretto", points: conduct.modalityOk ? 3 : 0, max: 3 }],
  };

  const identity = conduct.identityConfirmed ? 1 : 0;
  const pregnancy = conduct.pregnancyHandled ? 1 : 0;
  const metals = conduct.metalsCleared ? 1.5 : 0;
  const voice = conduct.instructionGiven ? 0.5 : 0;
  const itemB: ScoreSection = {
    id: "B",
    title: "Item B — Indicazioni, identificazione e preparazione",
    max: 4,
    score: clampScore(identity + pregnancy + metals + voice, 4),
    findings: [
      conduct.identityConfirmed
        ? { level: "ok", text: "Identificazione attiva eseguita: dati dichiarati dal paziente e confrontati con braccialetto e richiesta." }
        : { level: "error", text: "Identificazione attiva non eseguita: nome e data di nascita non confermati dal paziente." },
      conduct.pregnancyHandled
        ? { level: "ok", text: "Controindicazioni verificate in modo coerente con il profilo anagrafico." }
        : { level: "error", text: "Verifica dello stato di gravidanza o di altre controindicazioni non eseguita." },
      conduct.metalsCleared
        ? { level: "ok", text: "Oggetti metallici compresi nel fascio rimossi prima dell'esposizione consegnata." }
        : { level: "error", text: `Oggetto metallico nel campo dell'immagine consegnata: l'artefatto radiopaco può sovrapporsi a ${teaching.overlap}.` },
    ],
    lines: [
      { label: "Identificazione attiva", points: identity, max: 1 },
      { label: "Controindicazioni", points: pregnancy, max: 1 },
      { label: "Rimozione metalli", points: metals, max: 1.5 },
      { label: "Istruzione al paziente", points: voice, max: 0.5 },
    ],
  };

  const itemC: ScoreSection = {
    id: "C",
    title: "Item C — Posizionamento, centratura e collimazione",
    max: 6,
    score: clampScore(parts.positioning.score * (6 / 8), 6),
    findings: parts.positioning.findings,
    lines: parts.positioning.lines.map((line) => ({
      ...line,
      points: round1(line.points * (6 / 8)),
      max: round1(line.max * (6 / 8)),
    })),
  };

  const { kvp, grid, focal } = parts.itemD;
  const dRaw = kvp.points + grid.points + focal.points;
  const dFindings = [...kvp.findings, ...grid.findings, ...focal.findings];
  const itemD: ScoreSection = {
    id: "D",
    title: "Item D — Apparecchiature e parametri espositivi",
    max: 5,
    score: clampScore(dRaw * (5 / 6), 5),
    findings: [...dFindings, ...parts.imageFindings.filter((finding) => !dFindings.includes(finding)).slice(0, 1)],
    lines: [
      { label: "kVp", points: round1(kvp.points * (5 / 6)), max: round1(3.5 * (5 / 6)) },
      { label: "Griglia", points: round1(grid.points * (5 / 6)), max: round1(1.5 * (5 / 6)) },
      { label: "Macchia focale", points: round1(focal.points * (5 / 6)), max: round1(5 / 6) },
    ],
  };

  const itemE: ScoreSection = {
    id: "E",
    title: "Item E — Valutazione critica e analisi degli scarti",
    max: 4,
    score: clampScore(parts.artifacts.score * (2 / 5) + (conduct.qualityCoherent ? 1 : 0.3) + (conduct.acceptable === true ? 1 : 0.4), 4),
    findings: parts.artifacts.findings,
    lines: [
      { label: "Analisi degli scarti", points: round1(parts.artifacts.score * (2 / 5)), max: 2 },
      { label: "Giudizio di qualità", points: conduct.qualityCoherent ? 1 : 0.3, max: 1 },
      { label: "Accettabilità diagnostica", points: conduct.acceptable === true ? 1 : 0.4, max: 1 },
    ],
  };

  const anatomy = Math.min(4, conduct.anatomyChecks) * 0.4;
  const itemF: ScoreSection = {
    id: "F",
    title: "Item F — Anatomia radiologica",
    max: 4,
    score: clampScore(anatomy + (conduct.pathologyOk ? 2.4 : 0), 4),
    findings: [
      conduct.pathologyOk
        ? { level: "ok", text: "Quadro radiologico selezionato coerente con quello atteso per il caso." }
        : { level: "error", text: "Il quadro radiologico selezionato non corrisponde a quello atteso per il caso: riesaminare l'immagine con finestratura adeguata." },
    ],
    lines: [
      { label: "Strutture verificate", points: round1(anatomy), max: 1.6 },
      { label: "Quadro patologico", points: conduct.pathologyOk ? 2.4 : 0, max: 2.4 },
    ],
  };

  const gDose = parts.dose.score * (2.2 / 7);
  const gQuiz = conduct.quizOk ? 1 : 0;
  const gShield = conduct.routineContactShield ? 0.15 : 0.5;
  const itemG: ScoreSection = {
    id: "G",
    title: "Item G — Radioprotezione, sicurezza sala e invio PACS",
    max: 4,
    score: clampScore(gDose + gQuiz + gShield + 0.3, 4),
    findings: [
      ...parts.dose.findings.slice(0, 2),
      conduct.quizOk
        ? { level: "ok", text: "Quesito di radioprotezione risolto correttamente." }
        : { level: "error", text: "Quesito di radioprotezione non risolto correttamente (D.Lgs. 101/2020, principio di ottimizzazione)." },
      conduct.routineContactShield
        ? { level: "warn", text: "Schermatura a contatto nel campo, non indicata di routine secondo il consenso SIRM/AIFM/EFOMP: può coprire l'anatomia e alterare la risposta dell'AEC." }
        : conduct.practice?.protection === "apron"
          ? { level: "ok", text: "Camice piombato esterno al campo, senza schermatura nel fascio primario." }
          : { level: "ok", text: "Ottimizzazione tramite collimazione, senza schermatura a contatto di routine." },
      { level: "ok", text: "Esposizione eseguita a porta schermata chiusa e immagine archiviata nel PACS." },
    ],
    lines: [
      { label: "Dose e DRL", points: round1(gDose), max: 2.2 },
      { label: "Quesito D.Lgs. 101/2020", points: gQuiz, max: 1 },
      { label: "Protezione del paziente", points: gShield, max: 0.5 },
      { label: "Interlock e PACS", points: 0.3, max: 0.3 },
    ],
  };

  const sections = [itemA, itemB, itemC, itemD, itemE, itemF, itemG];
  const raw = round1(sections.reduce((sum, section) => sum + section.score, 0));
  const blocked = blocking.length > 0;
  const total = blocked ? Math.min(raw, 17) : raw;
  return { sections, total, band: officialBand(total, blocked), blocked, blocking };
}

function officialBand(total: number, blocked: boolean): string {
  if (blocked || total < 18) return "1–17 · Non superato";
  if (total >= 29.5) return "30L · Eccellenza";
  if (total >= 28) return "Fascia 28–30";
  if (total >= 25) return "Fascia 25–27";
  if (total >= 22) return "Fascia 22–24";
  return "Fascia 18–21";
}
