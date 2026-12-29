import { localPatientResponse, parsePatientRequest, type FallbackReason } from "@/lib/patientChat";
import { openAiKey, openAiPatientReply } from "@/lib/patientChatOpenAi";
import { clientIp, createRateLimiter } from "@/lib/rateLimit";
import { readSameOriginJson } from "@/lib/sameOriginJson";

const WINDOW_MS = 10 * 60_000;
/** Per sessione di pagina. */
const perSession = createRateLimiter(25, WINDOW_MS);
/** Per indirizzo: un'aula condivide spesso lo stesso IP, ma cambiare sessione non deve azzerare il limite. */
const perAddress = createRateLimiter(400, WINDOW_MS);

function withinLimits(request: Request, sessionId: string): boolean {
  const ip = clientIp(request);
  const session = `${ip}|${sessionId}`;
  if (!perSession.allows(session) || !perAddress.allows(ip)) return false;
  perSession.record(session);
  perAddress.record(ip);
  return true;
}

/**
 * Risposta del paziente. OpenAI fornisce soltanto il testo; verifiche, tono e chiarezza
 * provengono sempre dal motore locale, che copre anche chiave assente, limite, timeout ed errori.
 */
export async function POST(request: Request) {
  const raw = await readSameOriginJson(request, 24_000);
  if (!raw.ok) return Response.json({ error: "Richiesta non valida" }, { status: raw.status });
  const parsed = parsePatientRequest(raw.value);
  if (!parsed) return Response.json({ error: "Richiesta non valida" }, { status: 400 });

  const local = localPatientResponse(parsed);
  // Nel log soltanto motivo e stato HTTP: mai chiave, messaggi o dati del caso.
  const fallback = (fallbackReason: FallbackReason, status: number | null = null) => {
    console.warn("[patient-chat] fallback:", { fallbackReason, status });
    return Response.json({ ...local, fallbackReason });
  };

  const apiKey = openAiKey();
  if (!apiKey) return fallback("missing_key");
  if (!withinLimits(request, parsed.sessionId)) return fallback("rate_limited");
  const result = await openAiPatientReply(parsed, apiKey, request.signal);
  if (!result.ok) return fallback(result.fallbackReason, result.status);
  return Response.json({ ...local, reply: result.reply, source: "openai" });
}
