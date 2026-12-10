import { atlasEntries, atlasProjectionOf, type AtlasEntry } from "@/data/radiologicalAtlas";
import type { ExposurePhysics } from "@/lib/rxPhysics";
import type { BodyDistrict, Dosimetry, Technique } from "@/types/rx";

export type StudyTelemetry = {
  ei: number;
  di: number;
  dap: number;
  scatter: number;
  gridCutoff: number;
  ugMm: number;
  motionPx: number;
};

export function telemetryOf(dosimetry: Dosimetry, physics: ExposurePhysics): StudyTelemetry {
  return {
    ei: dosimetry.ei,
    di: dosimetry.di,
    dap: dosimetry.dapDGyCm2,
    scatter: physics.scatterMix,
    gridCutoff: physics.gridCutoff,
    ugMm: physics.ugMm,
    motionPx: physics.motionPx,
  };
}

function exposureReadout(di: number): string | null {
  if (di > 3) {
    const signed = `+${di.toFixed(1)}`;
    return `DI ${signed}: sovraesposizione, rischio di saturazione dei tessuti molli periferici. Il contrasto cala e la lastra si scurisce un poco; corticale e trabecolatura restano visibili.`;
  }
  if (di < -3) {
    return `DI ${di.toFixed(1)}: sottoesposizione. Sale il rumore quantico e la lastra diventa più chiara e slavata, senza schermo bianco.`;
  }
  return null;
}

function concerned(entries: AtlasEntry[], sensitivity: string): string {
  const hit = entries.find((item) => item.artifactSensitivity === sensitivity);
  return hit?.label ?? entries[0]?.label ?? "la struttura in esame";
}

/** Una o due frasi legate al delta fisico più grande, senza leggere il voto OSCE. */
export function describeParameterEffect(
  baselineTechnique: Technique,
  technique: Technique,
  baseline: StudyTelemetry,
  current: StudyTelemetry,
  district: BodyDistrict,
): string {
  const exposure = exposureReadout(current.di);
  if (exposure) return exposure;
  const entries = atlasEntries(district, atlasProjectionOf(technique));
  const scatterUp = current.scatter - baseline.scatter;
  const cutoffUp = current.gridCutoff - baseline.gridCutoff;
  const motionUp = current.motionPx - baseline.motionPx;
  const ugUp = current.ugMm - baseline.ugMm;
  const kvpDelta = technique.kvp - baselineTechnique.kvp;
  const weightHint = Math.abs(current.ei - baseline.ei) > 40 && Math.abs(kvpDelta) < 8 && technique.mas === baselineTechnique.mas;

  if (technique.gridMode === "none" && baselineTechnique.gridMode !== "none" && scatterUp > 0.04) {
    return `Senza griglia lo scatter sale di ${(scatterUp * 100).toFixed(0)} punti percentuali: ${concerned(entries, "griglia")} perde contrasto prima delle altre strutture.`;
  }
  if (cutoffUp > 0.15) {
    return `Il grid cutoff sale a ${current.gridCutoff.toFixed(2)}: i bordi si spengono e ${concerned(entries, "griglia")} non è più uniforme.`;
  }
  if (technique.respiration === "LIBERO" && motionUp > 0.8) {
    return `Il respiro libero alza il motion blur: ${concerned(entries, "respiro")} si sdoppia e il criterio proiettivo non è più giudicabile.`;
  }
  if (kvpDelta >= 20) {
    return `+${kvpDelta} kVp appiattisce il contrasto fotoelettrico. ${concerned(entries, "kVp")} si legge meno, anche se l'EI può restare accettabile.`;
  }
  if (kvpDelta <= -20) {
    return `${Math.abs(kvpDelta)} kVp in meno alzano il contrasto e, se i mAs non calano, anche la dose. ${concerned(entries, "kVp")} diventa più marcato e il resto più rumoroso.`;
  }
  if (ugUp > 0.08 || Math.abs(technique.dff - baselineTechnique.dff) >= 40) {
    return `La DFF a ${technique.dff} cm porta la penombra Ug a ${current.ugMm.toFixed(2)} mm. ${concerned(entries, "DFF")} perde il margine corticale.`;
  }
  if (Math.abs(technique.patientRotationDeg - baselineTechnique.patientRotationDeg) >= 8) {
    return `L'obliquità passa da ${baselineTechnique.patientRotationDeg}° a ${technique.patientRotationDeg}°: ${concerned(entries, "rotazione")} non è più nella proiezione di partenza.`;
  }
  if (weightHint && current.ei < baseline.ei - 30) {
    return `A parità di esposizione l'habitus più spesso abbassa l'EI a ${Math.round(current.ei)}. ${concerned(entries, "griglia")} resta, ma coperta dal rumore.`;
  }
  if (current.dap > baseline.dap * 1.25) {
    return `Il DAP passa da ${baseline.dap.toFixed(2)} a ${current.dap.toFixed(2)} dGy·cm². La lastra è più fluente, senza un guadagno automatico su ${concerned(entries, "kVp")}.`;
  }
  return `EI ${Math.round(current.ei)}, DI ${current.di.toFixed(1)}. ${concerned(entries, "kVp")} resta leggibile finché scatter, penombra e mosso non si discostano dallo scatto di partenza.`;
}
