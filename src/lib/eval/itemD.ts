import { referenceGridMode } from "@/data/anatomyPresets";
import { districtTeaching, referenceKvp } from "@/data/districtTeaching";
import { formatNum } from "@/lib/number";
import type { ExamContext } from "@/lib/osceEvaluation";
import type { Dosimetry, Finding, GeometryFactors, Technique } from "@/types/rx";

type Scored = { points: number; findings: Finding[] };

export type ItemDScore = { kvp: Scored; grid: Scored; focal: Scored };

/** Oltre questa severità l'attenuazione periferica è visibile e penalizzata. */
const CUTOFF_LIMIT = 0.2;

/**
 * Item D: kVp, griglia e macchia focale sui riferimenti del caso attivo.
 * I valori arrivano da `cases.ts`; dove il caso non li riporta, dal preset del distretto.
 */
export function scoreItemD(
  technique: Technique,
  geometry: Pick<GeometryFactors, "gridCutoff" | "gridCutoffAsymmetry">,
  dosimetry: Pick<Dosimetry, "buckyFactor">,
  context: ExamContext,
): ItemDScore {
  return {
    kvp: kvpScore(technique.kvp, context),
    grid: gridScore(technique, geometry, dosimetry, context),
    focal: focalScore(technique, context),
  };
}

function one(points: number, level: Finding["level"], text: string): Scored {
  return { points, findings: [{ level, text }] };
}

/**
 * Le fasce sono proporzionali agli estremi dell'intervallo. Per il torace (110–125)
 * coincidono con 104–129 (accettabile), 96 (insufficiente) e 134 (eccessivo).
 */
function kvpScore(kvp: number, context: ExamContext): Scored {
  const [low, high] = referenceKvp(context);
  const teaching = districtTeaching(context);
  const value = `kVp ${formatNum(kvp, 0)}`;
  const reference = `riferimento ${formatNum(low, 0)}–${formatNum(high, 0)} kVp`;
  if (kvp >= low && kvp <= high) {
    return one(3.5, "ok", `${value}, compreso nel ${reference}: penetrazione e contrasto adeguati allo spessore ${teaching.of}.`);
  }
  const effect = kvp < low ? teaching.lowKvp : teaching.highKvp;
  const side = kvp < low ? "inferiore" : "superiore";
  if (kvp >= (low * 104) / 110 && kvp <= (high * 129) / 125) {
    return one(2.6, "warn", `${value}, di poco ${side} al ${reference}. Con uno scostamento maggiore ${effect}.`);
  }
  if (kvp < (low * 96) / 110) return one(0.4, "error", `${value}, insufficiente rispetto al ${reference}: ${effect}.`);
  if (kvp > (high * 134) / 125) return one(0.3, "error", `${value}, eccessivo rispetto al ${reference}: ${effect}.`);
  return one(1.4, "warn", `${value}, ${side} al ${reference}: ${effect}.`);
}

function gridScore(
  technique: Technique,
  geometry: Pick<GeometryFactors, "gridCutoff" | "gridCutoffAsymmetry">,
  dosimetry: Pick<Dosimetry, "buckyFactor">,
  context: ExamContext,
): Scored {
  const reference = referenceGridMode(context);
  const teaching = districtTeaching(context);
  const chest = !context.district || context.district === "torace";
  const dff = `DFF ${formatNum(technique.dff, 0)} cm`;

  if (technique.gridMode === "none") {
    if (reference === "none") return one(1.5, "ok", "Esposizione fuori griglia, appropriata allo spessore ridotto del distretto.");
    if (chest && technique.kvp <= 85) {
      return one(0.8, "warn", "Griglia assente: a bassa tensione la radiazione diffusa è minore, ma il torace PA dell'adulto richiede una griglia focalizzata.");
    }
    return one(0.2, "error", `Griglia assente: ${teaching.grid}.`);
  }
  if (reference === "none") {
    return one(0.2, "error", `Griglia inserita su un distretto da esporre fuori griglia: ${teaching.grid}.`);
  }

  const focal = technique.gridMode === "focused_180" ? 180 : 100;
  if (geometry.gridCutoff > CUTOFF_LIMIT) {
    const cause =
      geometry.gridCutoffAsymmetry !== 0
        ? "disallineamento trasversale del raggio rispetto alle lamelle"
        : `griglia focalizzata a ${focal} cm impiegata a ${dff}`;
    return one(
      0.25,
      "error",
      `Grid cutoff (fattore ${formatNum(geometry.gridCutoff, 2)}): ${cause}. Le lamelle assorbono radiazione primaria ai bordi e l'immagine perde uniformità.`,
    );
  }
  const inFocus = technique.gridMode === "focused_180" ? technique.dff >= 160 : technique.dff <= 125;
  if (technique.gridMode === reference && inFocus) {
    return one(
      1.5,
      "ok",
      `Griglia focalizzata a ${focal} cm, Bucky ×${formatNum(dosimetry.buckyFactor, 0)}, coerente con ${dff}: radiazione diffusa ridotta, grid cutoff assente.`,
    );
  }
  if (technique.gridMode === reference) {
    return one(1, "warn", `Griglia focalizzata a ${focal} cm senza cutoff evidente, ma ${dff} è al limite dell'intervallo focale.`);
  }
  return one(
    0.9,
    "warn",
    `Griglia focalizzata a ${focal} cm senza cutoff a ${dff}, ma diversa da quella di riferimento per il distretto (focale ${reference === "focused_180" ? 180 : 100} cm).`,
  );
}

function focalScore(technique: Technique, context: ExamContext): Scored {
  const teaching = districtTeaching(context);
  const fine = technique.focal === "FINE";
  if (context.recommendedFocus === "grosso") {
    return fine
      ? one(0.8, "warn", "Macchia focale fine: dettaglio elevato, ma il carico termico richiesto dallo spessore del distretto prolunga il tempo di esposizione e il rischio di artefatto cinetico.")
      : one(1, "ok", "Macchia focale grossa, coerente con il carico termico richiesto dallo spessore del distretto.");
  }
  if (fine) return one(1, "ok", "Macchia focale fine: penombra geometrica contenuta.");
  if (technique.dff >= 170) {
    return one(0.6, "warn", "Macchia focale grossa: la DFF elevata contiene la penombra, ma il riferimento è la macchia focale fine.");
  }
  return one(0.3, "error", `Macchia focale grossa a DFF ridotta (Ug = f · OID / SOD): ${teaching.focus}.`);
}
