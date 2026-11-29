import { coercePatientResponse, localPatientResponse, parsePatientRequest, type PatientChatRequest } from "@/lib/patientChat";

const SYSTEM = `Sei il paziente reale di una simulazione di radiologia, non il docente e non il TSRM.
Rispondi in italiano, in prima persona, in 1-3 frasi naturali e brevi.
Resta coerente con età, sesso, quesito clinico, dolore, capacità di stare in piedi e oggetti metallici indicati nel profilo.
Ammetti i metalli solo se ti vengono chiesti. Non inventare patologie diverse dal profilo.
Non suggerire mai parametri tecnici (kV, mAs, distanza, griglia, marker, collimazione): non sei il tutor.
Restituisci soltanto un oggetto JSON con questa forma:
{
  "reply": "risposta del paziente",
  "detectedMilestones": {
    "identityVerified": false,
    "examExplained": false,
    "pregnancyScreened": false,
    "consentObtained": false,
    "mobilityAndPainChecked": false,
    "metalAsked": false,
    "instructionsGiven": false
  },
  "communicationFeedback": {
    "tone": "empatico",
    "clarityScore": 0,
    "briefNote": "nota interna brevissima per il tutor, non detta al paziente"
  }
}
detectedMilestones è lo stato cumulativo: un tema resta true se lo era già o se il messaggio dello studente lo copre. Non rimettere mai true a false.
tone è solo "empatico", "neutro" o "frettoloso". clarityScore è un intero da 0 a 100.`;

function transcript(request: PatientChatRequest): string {
  const profile = request.patientProfile;
  const past = request.history.map((turn) => `${turn.role === "user" ? "TSRM" : "Paziente"}: ${turn.text}`).join("\n");
  return [
    `Caso ${request.caseId}.`,
    `Paziente ${profile.pseudoId}, ${profile.ageYears} anni, sesso ${profile.sex}, ${profile.weightKg} kg, ${profile.heightCm} cm.`,
    `Indicazione: ${profile.indication}.`,
    `Mobilità: ${profile.mobility}.`,
    `Anamnesi: ${profile.history}.`,
    `Quesito: ${profile.question}.`,
    `Oggetti metallici addosso, da ammettere solo se chiesti: ${profile.hiddenMetals.join(", ") || "nessuno"}.`,
    `Milestone già raggiunte: ${JSON.stringify(request.currentMilestones)}.`,
    past ? `Conversazione già avvenuta:\n${past}` : "Nessun messaggio precedente.",
    `Nuovo messaggio del TSRM: ${request.userMessage}`,
  ].join("\n");
}

async function fromOpenAI(request: PatientChatRequest): Promise<unknown | null> {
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
      temperature: 0.4,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: transcript(request) },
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

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return Response.json({ error: "Richiesta non valida" }, { status: 400 });
  }
  const parsed = parsePatientRequest(raw);
  if (!parsed) return Response.json({ error: "Richiesta non valida" }, { status: 400 });

  try {
    const model = await fromOpenAI(parsed);
    return Response.json(model ? coercePatientResponse(model, parsed) : localPatientResponse(parsed));
  } catch {
    return Response.json(localPatientResponse(parsed));
  }
}
