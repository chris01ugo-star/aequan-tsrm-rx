import { getSql } from "@/lib/db";
import { IMAGE_ID, imageJson, imagesNotConfigured, imagesUnavailable } from "@/lib/imageApi";
import { isSameOrigin } from "@/lib/sameOriginJson";
import { isStorageConfigured, openObject } from "@/lib/storage";

/**
 * Byte di una lastra attiva, letti dal bucket lato server: il browser resta sulla stessa origine
 * e non vede URL, cartelle o nomi dell'archivio.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isSameOrigin(request)) return imageJson({ error: "Richiesta non valida" }, 403);
  if (!IMAGE_ID.test(id)) return imageJson({ error: "Richiesta non valida" }, 400);

  try {
    const sql = getSql();
    if (!sql || !isStorageConfigured()) return imagesNotConfigured();
    const rows = (await sql`SELECT storage_key FROM rx_images WHERE id = ${id}::uuid AND is_active`) as { storage_key: string }[];
    if (!rows[0]) return imageJson({ error: "Immagine non trovata" }, 404);
    const { body, bytes } = await openObject(rows[0].storage_key);
    const headers = new Headers({
      "Content-Type": "image/webp",
      "Cache-Control": "private, max-age=300",
      "X-Content-Type-Options": "nosniff",
    });
    if (bytes !== undefined) headers.set("Content-Length", String(bytes));
    return new Response(body, { headers });
  } catch (error) {
    return imagesUnavailable("images/file", error);
  }
}
