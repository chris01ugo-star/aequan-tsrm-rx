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

/** Il catalogo completo rivela la soluzione: in produzione serve la variabile IMAGES_GUIDED_CATALOG=1. */
function guidedAllowed(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.IMAGES_GUIDED_CATALOG?.trim() === "1";
}

/**
 * Senza `mode=guided` serve `caseCode` e si ottengono soltanto le lastre di quel caso, con la proiezione:
 * è l'unico dato necessario a scegliere la lastra e il client conosce già le proiezioni previste dal caso.
 * Cartella, anno, appello, modalità e distretto possono rivelare la soluzione: compaiono, e filtrano
 * (`folder` con sottocartelle, `year`, `session`, `modality`), soltanto con `mode=guided`, se abilitata.
 * Negli altri casi quei filtri sono ignorati: anche l'esito di un filtro è un indizio.
 * Nome originale, chiave di archivio e metadata non sono mai restituiti.
 */
export async function GET(request: Request) {
  if (!isSameOrigin(request)) return imageJson({ error: "Richiesta non valida" }, 403);
  const params = new URL(request.url).searchParams;
  const guided = params.get("mode") === "guided" && guidedAllowed();
  const caseCode = params.get("caseCode")?.trim() || null;
  const hint = (name: string) => (guided && params.get(name)?.normalize("NFC").trim()) || null;
  const folder = hint("folder")?.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "") || null;
  const session = hint("session")?.toLowerCase() ?? null;
  const modality = hint("modality")?.toUpperCase() ?? null;
  const year = hint("year");
  if (
    [caseCode, session, modality].some((value) => value && value.length > 40) ||
    (folder && folder.length > 500) ||
    (year && !/^[1-9]$/.test(year)) ||
    (!guided && !caseCode)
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
        projection: row.projection,
        width: row.width,
        height: row.height,
        mimeType: row.mime_type,
        ...(guided
          ? {
              caseCode: row.case_code,
              folder: row.folder_path,
              year: row.year,
              session: row.session,
              modality: row.modality,
              district: row.district,
            }
          : {}),
      })),
    });
  } catch (error) {
    return imagesUnavailable("images", error);
  }
}
