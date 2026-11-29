import { deterministicDebrief, type TutorRequest } from "@/lib/tutorDebrief";

const SYSTEM = `Sei un tutor senior TSRM. Ricevi una valutazione già calcolata e non modificabile.
Non cambiare il voto, la fascia, il superamento né i never event.
Spiega in italiano chiaro il nesso tra i gesti in sala o in consolle e la lastra.
Cita i riferimenti normativi presenti nel contesto, senza inventarne altri.
Rispondi solo con JSON:
{
  "summary": "3-4 frasi",
  "strengths": ["punto", "punto"],
  "priorityImprovements": ["azione", "azione"],
  "clinicalTakeaway": "una frase",
  "source": "ai"
}`;

function isTutorRequest(value: unknown): value is TutorRequest {
  if (!value || typeof value !== "object") return false;
  const body = value as Partial<TutorRequest>;
  return typeof body.caseTitle === "string" && Array.isArray(body.pillars) && typeof body.grade30 === "number";
}

async function fromOpenAI(input: TutorRequest): Promise<unknown | null> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return null;
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.3,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM },
        {
          role: "user",
          content: `Voto blindato ${input.grade30}/30, ${input.overallScore100}/100, superato=${input.passed}, fascia ${input.vademecumBand}. Non modificarlo.\n${JSON.stringify(input)}`,
        },
      ],
    }),
  });
  if (!response.ok) return null;
  const payload = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) return null;
  try {
    return JSON.parse(content) as unknown;
  } catch {
    return null;
  }
}

function asDebrief(value: unknown, fallback: ReturnType<typeof deterministicDebrief>) {
  if (!value || typeof value !== "object") return fallback;
  const row = value as Partial<ReturnType<typeof deterministicDebrief>>;
  if (typeof row.summary !== "string" || !Array.isArray(row.strengths) || !Array.isArray(row.priorityImprovements)) {
    return fallback;
  }
  return {
    summary: row.summary,
    strengths: row.strengths.filter((item) => typeof item === "string").slice(0, 2),
    priorityImprovements: row.priorityImprovements.filter((item) => typeof item === "string").slice(0, 3),
    clinicalTakeaway: typeof row.clinicalTakeaway === "string" ? row.clinicalTakeaway : fallback.clinicalTakeaway,
    source: "ai" as const,
  };
}

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    raw = null;
  }
  if (!isTutorRequest(raw)) {
    return Response.json(
      deterministicDebrief({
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
      }),
    );
  }
  const fallback = deterministicDebrief(raw);
  try {
    const ai = await fromOpenAI(raw);
    return Response.json(ai ? asDebrief(ai, fallback) : fallback);
  } catch {
    return Response.json(fallback);
  }
}
