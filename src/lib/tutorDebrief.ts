import { PROFILE_LABEL } from "@/lib/osceEvaluation";
import type { ContextProfileId, KnowledgeCitation, NeverEvent, PillarScore } from "@/types/rx";

export type TutorDebrief = {
  summary: string;
  strengths: string[];
  priorityImprovements: string[];
  clinicalTakeaway: string;
  source: "ai" | "deterministic";
};

export type TutorRequest = {
  caseTitle: string;
  contextProfile: ContextProfileId;
  grade30: number;
  overallScore100: number;
  passed: boolean;
  vademecumBand: string;
  pillars: PillarScore[];
  neverEvents: NeverEvent[];
  citations: KnowledgeCitation[];
  telemetry: {
    projection: string;
    kvp: number;
    mas: number;
    sid: number;
    di: number;
    dap: number;
    shots: number;
    breathHeld: boolean | null;
    foreignMetal: boolean | null;
  };
};

export function deterministicDebrief(input: TutorRequest): TutorDebrief {
  const profile = PROFILE_LABEL[input.contextProfile] ?? "Ambulatoriale Standard";
  const ranked = [...input.pillars].sort((a, b) => b.score - a.score);
  const strong = ranked.slice(0, 2);
  const weak = [...input.pillars].sort((a, b) => a.score - b.score).slice(0, 2);
  const gate = input.neverEvents.length
    ? `Prova non superata per criticità maggiore: ${input.neverEvents.map((event) => event.title).join("; ")}.`
    : input.passed
      ? "Nessuna criticità maggiore rilevata. L'esito deriva dal punteggio ponderato dei sei pilastri."
      : "Il punteggio ponderato è inferiore alla soglia di 18/30.";
  const summary = [
    `Profilo ${profile}. Voto tecnico ${input.grade30.toFixed(1).replace(".", ",")}/30 (${input.overallScore100}/100). Esito: ${input.vademecumBand}.`,
    gate,
    weak[0]
      ? `L'area con il punteggio inferiore è ${weak[0].shortLabel} (${weak[0].score}/100): ${weak[0].keyFindings[0] ?? "rilievo non specificato."}`
      : "",
    `Immagine consegnata: proiezione ${input.telemetry.projection}, ${input.telemetry.kvp} kVp, ${input.telemetry.mas} mAs, DFF ${input.telemetry.sid} cm, DI ${input.telemetry.di.toFixed(1).replace(".", ",")}, esposizioni: ${input.telemetry.shots}.`,
  ]
    .filter(Boolean)
    .join(" ");
  const strengths = strong.map(
    (pillar) => `${pillar.shortLabel}, ${pillar.score}/100. ${pillar.keyFindings[0] ?? "Condotta coerente con il profilo del caso."}`,
  );
  const fromCitations = input.citations
    .filter((item) => item.code.startsWith("ERR_"))
    .slice(0, 3)
    .map((item) => `${item.correctiveAction} (${item.reference}).`);
  const priorityImprovements =
    fromCitations.length > 0
      ? fromCitations
      : weak.map((pillar) => `Consolidare l'area ${pillar.shortLabel}: ${pillar.keyFindings[0] ?? pillar.label}`);
  const clinicalTakeaway = input.neverEvents[0]
    ? `${input.neverEvents[0].title}: ${input.neverEvents[0].reference}. Il punteggio tecnico resta consultabile, ma non compensa l'evento.`
    : `Nel profilo ${profile} qualità dell'immagine e condotta vanno valutate congiuntamente: posizionamento, collimazione e comando vocale determinano inclusione anatomica, DAP e artefatti cinetici, i parametri di esposizione determinano DI, contrasto e rumore.`;
  return {
    summary,
    strengths: strengths.slice(0, 2),
    priorityImprovements: priorityImprovements.slice(0, 3),
    clinicalTakeaway,
    source: "deterministic",
  };
}
