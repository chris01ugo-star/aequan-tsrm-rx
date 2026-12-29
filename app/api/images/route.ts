import { getSql } from "@/lib/db";
import { imageJson, imagesNotConfigured, imagesUnavailable } from "@/lib/imageApi";
import { isSameOrigin } from "@/lib/sameOriginJson";

type ImageRow = {
  id: string;
  case_code: string | null;
  folder_path: string;
  district: string | null;
  projection: string | null;
  mime_type: string;
  width: number | null;
  height: number | null;
};

/**
 * Metadati delle lastre attive, con filtro facoltativo `folder` (sottocartelle incluse) o `caseCode`.
 * Cartella, distretto e proiezione possono rivelare la soluzione: compaiono soltanto con `mode=guided`.
 * Nome originale e chiave di archivio non sono mai restituiti.
 */
export async function GET(request: Request) {
  if (!isSameOrigin(request)) return imageJson({ error: "Richiesta non valida" }, 403);
  const params = new URL(request.url).searchParams;
  const guided = params.get("mode") === "guided";
  const caseCode = params.get("caseCode")?.trim() || null;
  const folder = params.get("folder")?.normalize("NFC").replace(/\\/g, "/").replace(/^\/+|\/+$/g, "") || null;
  if ((caseCode?.length ?? 0) > 40 || (folder?.length ?? 0) > 500) return imageJson({ error: "Richiesta non valida" }, 400);

  try {
    const sql = getSql();
    if (!sql) return imagesNotConfigured();
    // Fuori dalla modalità guidata l'ordine segue l'id casuale, per non riflettere le cartelle.
    const rows = (await sql`
      SELECT id, case_code, folder_path, district, projection, mime_type, width, height
      FROM rx_images
      WHERE is_active
        AND (${caseCode}::text IS NULL OR case_code = ${caseCode}::text)
        AND (${folder}::text IS NULL OR folder_path = ${folder}::text OR starts_with(folder_path, ${folder}::text || '/'))
      ORDER BY CASE WHEN ${guided}::boolean THEN folder_path END, id
    `) as ImageRow[];
    return imageJson({
      images: rows.map((row) => ({
        id: row.id,
        caseCode: row.case_code,
        mimeType: row.mime_type,
        width: row.width,
        height: row.height,
        ...(guided ? { folder: row.folder_path, district: row.district, projection: row.projection } : {}),
      })),
    });
  } catch (error) {
    return imagesUnavailable("images", error);
  }
}
