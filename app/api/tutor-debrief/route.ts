import { deterministicDebrief, type TutorRequest } from "@/lib/tutorDebrief";
import { readSameOriginJson } from "@/lib/sameOriginJson";
import type { KnowledgeCitation, NeverEvent, PillarScore } from "@/types/rx";

const EMPTY: TutorRequest = {
  caseTitle: "Sessione",
  contextProfile: "ambulatoriale_standard",
  grade30: 0,
  overallScore100: 0,
  passed: false,
  vademecumBand: "1–17 · Non superato",
  pillars: [],
  neverEvents: [],
  citations: [],
  telemetry: { projection: "—", kvp: 0, mas: 0, sid: 0, di: 0, dap: 0, shots: 0, breathHeld: null, foreignMetal: null },
};

function text(value: unknown, max: number): string {
  return typeof value === "string" ? value.slice(0, max) : "";
}

function num(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** Tiene solo i campi usati dal debrief, con lunghezze e conteggi limitati. */
function boundedRequest(value: unknown): TutorRequest | null {
  if (!value || typeof value !== "object") return null;
  const body = value as Partial<TutorRequest>;
  if (typeof body.caseTitle !== "string" || !Array.isArray(body.pillars) || typeof body.grade30 !== "number") return null;
  const pillars = body.pillars.slice(0, 8).map((item) => {
    const pillar = item as Partial<PillarScore>;
    return {
      ...pillar,
      id: text(pillar.id, 40),
      label: text(pillar.label, 80),
      shortLabel: text(pillar.shortLabel, 40),
      score: num(pillar.score),
      weight: num(pillar.weight),
      keyFindings: Array.isArray(pillar.keyFindings) ? pillar.keyFindings.map((finding) => text(finding, 240)).slice(0, 4) : [],
    } as PillarScore;
  });
  const neverEvents = Array.isArray(body.neverEvents)
    ? body.neverEvents.slice(0, 8).map((item) => {
        const event = item as Partial<NeverEvent>;
        return { ...event, title: text(event.title, 160), reference: text(event.reference, 160) } as NeverEvent;
      })
    : [];
  const citations = Array.isArray(body.citations)
    ? body.citations.slice(0, 8).map((item) => {
        const citation = item as Partial<KnowledgeCitation>;
        return {
          ...citation,
          code: text(citation.code, 40),
          reference: text(citation.reference, 160),
          correctiveAction: text(citation.correctiveAction, 240),
        } as KnowledgeCitation;
      })
    : [];
  const telemetry = body.telemetry ?? EMPTY.telemetry;
  return {
    caseTitle: text(body.caseTitle, 120),
    contextProfile: body.contextProfile ?? EMPTY.contextProfile,
    grade30: num(body.grade30),
    overallScore100: num(body.overallScore100),
    passed: body.passed === true,
    vademecumBand: text(body.vademecumBand, 80),
    pillars,
    neverEvents,
    citations,
    telemetry: {
      projection: text(telemetry.projection, 40),
      kvp: num(telemetry.kvp),
      mas: num(telemetry.mas),
      sid: num(telemetry.sid),
      di: num(telemetry.di),
      dap: num(telemetry.dap),
      shots: num(telemetry.shots),
      breathHeld: typeof telemetry.breathHeld === "boolean" ? telemetry.breathHeld : null,
      foreignMetal: typeof telemetry.foreignMetal === "boolean" ? telemetry.foreignMetal : null,
    },
  };
}

/** Debriefing calcolato in locale. Nessuna chiamata a servizi esterni. */
export async function POST(request: Request) {
  const raw = await readSameOriginJson(request, 48_000);
  if (!raw.ok) return Response.json({ error: "Richiesta non valida" }, { status: raw.status });
  const parsed = boundedRequest(raw.value);
  return Response.json(deterministicDebrief(parsed ?? EMPTY));
}
