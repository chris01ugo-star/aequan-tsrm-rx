import { CLINICAL_KNOWLEDGE } from "@/data/clinicalKnowledgeBase";
import { FLASHCARDS, type Flashcard } from "@/data/flashcards";
import type { BodyDistrict, PillarId } from "@/types/rx";

const TAGS_BY_CODE: Record<string, string[]> = {
  ERR_LEGAL_ID_MISSING: ["identity"],
  ERR_LEGAL_RIS_SIDE: ["marker"],
  ERR_LEGAL_PREGNANCY: ["pregnancy"],
  ERR_LEGAL_METAL_ARTIFACT: ["metal"],
  ERR_LEGAL_MARKER_MISSING: ["marker"],
  ERR_QUAL_ROTATION: ["positioning"],
  ERR_QUAL_CLIPPING: ["collimation"],
  ERR_QUAL_MOTION_BLUR: ["motion"],
  ERR_QUAL_PROJECTION_MISMATCH: ["positioning", "dff"],
  ERR_DOSE_EI_OUT_OF_RANGE: ["kvp", "mas", "aec"],
  ERR_SAFETY_DOOR_OPEN: ["door"],
  ERR_DOSE_DRL_EXCEEDED: ["drl", "dff"],
  ERR_DOSE_POOR_COLLIMATION: ["collimation"],
  ERR_DOSE_IMPROPER_SHIELDING: ["collimation"],
  ERR_DOSE_UNNECESSARY_REPEATS: ["kvp", "mas"],
  ERR_DOSE_GRID_EXTREMITY: ["grid_cutoff"],
  ERR_DOSE_GRID_MISSING: ["grid_cutoff"],
  ERR_COMM_NO_BREATH_CMD: ["motion"],
  ERR_CRIT_ANATOMY_RECOG: ["positioning"],
  ERR_CRIT_REJECT_ANALYSIS: ["positioning", "collimation"],
  NOTE_CAST_TECHNIQUE: ["cast"],
};

const TAG_ORDER = [
  "identity",
  "pregnancy",
  "metal",
  "marker",
  "door",
  "drl",
  "grid_cutoff",
  "collimation",
  "motion",
  "positioning",
  "cast",
  "kvp",
  "mas",
  "aec",
  "dff",
];

const TAGS_BY_PILLAR: Record<PillarId, string[]> = {
  legal: ["identity", "pregnancy", "marker", "metal"],
  quality: ["positioning", "collimation", "motion"],
  dose: ["kvp", "mas", "drl", "grid_cutoff", "aec"],
  critical: ["positioning"],
  communication: ["motion"],
  time: [],
};

export function referenceLine(tag: string): string {
  const chunk = CLINICAL_KNOWLEDGE.find((item) => item.code === tag);
  return chunk ? chunk.reference : tag;
}

export function selectFlashcardsForSession(input: {
  district: BodyDistrict | "trasversale";
  codes: string[];
  weakPillars: PillarId[];
}): string[] {
  const codeTags = new Set<string>();
  for (const code of input.codes) {
    if (code.startsWith("OK_")) continue;
    for (const tag of TAGS_BY_CODE[code] ?? []) codeTags.add(tag);
  }
  const pillarTags = new Set<string>();
  for (const pillar of input.weakPillars) {
    for (const tag of TAGS_BY_PILLAR[pillar] ?? []) pillarTags.add(tag);
  }

  const eligible = (card: Flashcard) => card.district === input.district || card.district === "trasversale";
  const ranked = FLASHCARDS.map((card) => ({ card, score: scoreCard(card, input.district, codeTags, pillarTags) }))
    .filter((item) => item.score > 0 && eligible(item.card))
    .sort(
      (a, b) =>
        b.score - a.score ||
        formatRank(a.card.format) - formatRank(b.card.format) ||
        a.card.id.localeCompare(b.card.id),
    );

  const picked: Flashcard[] = [];
  const tags = [...codeTags].sort((a, b) => {
    const ia = TAG_ORDER.indexOf(a);
    const ib = TAG_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
  for (const tag of tags) {
    if (picked.length >= 6) break;
    const best = ranked.find((item) => item.card.errorTags.includes(tag) && !picked.some((card) => card.id === item.card.id));
    if (best) picked.push(best.card);
  }
  for (const item of ranked) {
    if (picked.length >= 6) break;
    if (!picked.some((card) => card.id === item.card.id)) picked.push(item.card);
  }

  if (picked.length < 3) {
    const fillers = FLASHCARDS.filter(
      (card) => card.district === input.district && !picked.some((item) => item.id === card.id),
    );
    for (const card of fillers) {
      if (picked.length >= 3) break;
      picked.push(card);
    }
  }
  if (picked.length < 3) {
    for (const card of FLASHCARDS) {
      if (picked.length >= 3) break;
      if (!picked.some((item) => item.id === card.id)) picked.push(card);
    }
  }
  return picked.slice(0, 6).map((card) => card.id);
}

function formatRank(format: Flashcard["format"]): number {
  if (format === "scenario") return 0;
  if (format === "criterio") return 1;
  if (format === "artefatto") return 2;
  return 3;
}

function scoreCard(card: Flashcard, district: BodyDistrict | "trasversale", codeTags: Set<string>, pillarTags: Set<string>): number {
  const codeHit = card.errorTags.some((tag) => codeTags.has(tag));
  const pillarHit = card.errorTags.some((tag) => pillarTags.has(tag));
  const sameDistrict = card.district === district;
  let score = 0;
  if (codeHit) score += 5;
  if (pillarHit) score += 1;
  if (sameDistrict) score += 2;
  if (codeHit && sameDistrict) score += 3;
  if (!sameDistrict && card.district !== "trasversale" && (codeHit || pillarHit)) score -= 1;
  return score;
}

export function sessionHasFaults(codes: string[], weakPillars: PillarId[]): boolean {
  return codes.some((code) => code.startsWith("ERR_") || code.startsWith("NOTE_")) || weakPillars.length > 0;
}
