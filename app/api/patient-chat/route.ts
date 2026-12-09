import { localPatientResponse, parsePatientRequest } from "@/lib/patientChat";
import { readSameOriginJson } from "@/lib/sameOriginJson";

/** Risposta locale del paziente. Nessuna chiamata a servizi esterni. */
export async function POST(request: Request) {
  const raw = await readSameOriginJson(request, 24_000);
  if (!raw.ok) return Response.json({ error: "Richiesta non valida" }, { status: raw.status });
  const parsed = parsePatientRequest(raw.value);
  if (!parsed) return Response.json({ error: "Richiesta non valida" }, { status: 400 });
  return Response.json(localPatientResponse(parsed));
}
