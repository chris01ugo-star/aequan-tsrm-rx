export type JsonRead = { ok: true; value: unknown } | { ok: false; status: 400 | 403 };

/** Esclude le richieste avviate da altri siti. Non sostituisce un controllo di accesso. */
export function isSameOrigin(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  return !site || site === "same-origin" || site === "none";
}

/** Lettura JSON di una POST, solo dalla stessa origine e con un tetto di byte. */
export async function readSameOriginJson(request: Request, maxBytes: number): Promise<JsonRead> {
  if (!isSameOrigin(request)) return { ok: false, status: 403 };
  const reader = request.body?.getReader();
  if (!reader) return { ok: false, status: 400 };
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return { ok: false, status: 400 };
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    return { ok: true, value: JSON.parse(new TextDecoder().decode(bytes)) as unknown };
  } catch {
    return { ok: false, status: 400 };
  }
}
