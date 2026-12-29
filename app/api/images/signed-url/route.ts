import { getSql } from "@/lib/db";
import { imageJson, imagesNotConfigured, imagesUnavailable } from "@/lib/imageApi";
import { isSameOrigin } from "@/lib/sameOriginJson";
import { createSignedImageUrl, isStorageConfigured } from "@/lib/storage";

const EXPIRES_IN = 900;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** URL temporaneo di una lastra attiva. Il client indica l'id; la chiave di archivio si legge dal database. */
export async function GET(request: Request) {
  if (!isSameOrigin(request)) return imageJson({ error: "Richiesta non valida" }, 403);
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!UUID.test(id)) return imageJson({ error: "Richiesta non valida" }, 400);

  try {
    const sql = getSql();
    if (!sql || !isStorageConfigured()) return imagesNotConfigured();
    const rows = (await sql`SELECT storage_key FROM rx_images WHERE id = ${id}::uuid AND is_active`) as { storage_key: string }[];
    if (!rows[0]) return imageJson({ error: "Immagine non trovata" }, 404);
    return imageJson({ url: await createSignedImageUrl(rows[0].storage_key, EXPIRES_IN), expiresIn: EXPIRES_IN });
  } catch (error) {
    return imagesUnavailable("images/signed-url", error);
  }
}
