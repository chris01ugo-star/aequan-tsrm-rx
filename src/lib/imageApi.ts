import "server-only";

/** Formato di rx_images.id. */
export const IMAGE_ID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const NO_STORE = { "Cache-Control": "no-store" };

export function imageJson(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: NO_STORE });
}

export function imagesNotConfigured(): Response {
  return imageJson({ error: "Archivio immagini non configurato in questo ambiente" }, 503);
}

/** Nel log soltanto il tipo di errore: il messaggio può contenere la stringa di connessione. */
export function imagesUnavailable(route: string, error: unknown): Response {
  const code = error instanceof Error && "code" in error ? String(error.code) : null;
  console.error(`[${route}] errore:`, { name: error instanceof Error ? error.name : "sconosciuto", code });
  return imageJson({ error: "Archivio immagini temporaneamente non disponibile" }, 503);
}
