import { getSql } from "@/lib/db";
import { imageJson, imagesNotConfigured, imagesUnavailable } from "@/lib/imageApi";
import { isSameOrigin } from "@/lib/sameOriginJson";

type ImageRow = {
  id: string;
  case_code: string | null;
  folder_path: string;
  year: number | null;
  session: string | null;
  modality: string | null;
  district: string | null;
  projection: string | null;
  mime_type: string;
  width: number | null;
  height: number | null;
};

/**
 * Metadati delle lastre attive, con filtro facoltativo `caseCode`.
 * Cartella, anno, appello, modalità, distretto e proiezione possono rivelare la soluzione: compaiono, e
 * filtrano (`folder` con sottocartelle, `year`, `session`, `modality`), soltanto con `mode=guided`.
 * In ogni altro caso, esame compreso, quei filtri sono ignorati: anche l'esito di un filtro è un indizio.
 * Nome originale, chiave di archivio e metadata non sono mai restituiti.
 */
export async function GET(request: Request) {
  if (!isSameOrigin(request)) return imageJson({ error: "Richiesta non valida" }, 403);
  const params = new URL(request.url).searchParams;
  const guided = params.get("mode") === "guided";
  const caseCode = params.get("caseCode")?.trim() || null;
  const hint = (name: string) => (guided && params.get(name)?.normalize("NFC").trim()) || null;
  const folder = hint("folder")?.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "") || null;
  const session = hint("session")?.toLowerCase() ?? null;
  const modality = hint("modality")?.toUpperCase() ?? null;
  const year = hint("year");
  if (
    [caseCode, session, modality].some((value) => value && value.length > 40) ||
    (folder && folder.length > 500) ||
    (year && !/^[1-9]$/.test(year))
  ) {
    return imageJson({ error: "Richiesta non valida" }, 400);
  }

  try {
    const sql = getSql();
    if (!sql) return imagesNotConfigured();
    // Fuori dalla modalità guidata l'ordine segue l'id casuale, per non riflettere le cartelle.
    const rows = (await sql`
      SELECT id, case_code, folder_path, year, session, modality, district, projection, mime_type, width, height
      FROM rx_images
      WHERE is_active
        AND (${caseCode}::text IS NULL OR case_code = ${caseCode}::text)
        AND (${folder}::text IS NULL OR folder_path = ${folder}::text OR starts_with(folder_path, ${folder}::text || '/'))
        AND (${year}::smallint IS NULL OR year = ${year}::smallint)
        AND (${session}::text IS NULL OR session = ${session}::text)
        AND (${modality}::text IS NULL OR modality = ${modality}::text)
      ORDER BY CASE WHEN ${guided}::boolean THEN folder_path END, id
    `) as ImageRow[];
    return imageJson({
      images: rows.map((row) => ({
        id: row.id,
        caseCode: row.case_code,
        mimeType: row.mime_type,
        width: row.width,
        height: row.height,
        ...(guided
          ? {
              folder: row.folder_path,
              year: row.year,
              session: row.session,
              modality: row.modality,
              district: row.district,
              projection: row.projection,
            }
          : {}),
      })),
    });
  } catch (error) {
    return imagesUnavailable("images", error);
  }
}
