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
    return `DI ${signed}: sovraesposizione, rischio di saturazione dei tessuti molli periferici. Il contrasto utile si riduce e la dose aumenta; corticale e trabecolatura restano valutabili.`;
  }
  if (di < -3) {
    return `DI ${di.toFixed(1)}: sottoesposizione. La fluenza al detettore è ridotta: aumenta il rumore quantico e i dettagli a basso contrasto risultano mascherati.`;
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
    return `In assenza di griglia la radiazione diffusa aumenta di ${(scatterUp * 100).toFixed(0)} punti percentuali: ${concerned(entries, "griglia")} è la struttura che perde contrasto per prima.`;
  }
  if (cutoffUp > 0.15) {
    return `Il grid cutoff aumenta a ${current.gridCutoff.toFixed(2)}: l'attenuazione periferica del fascio primario rende ${concerned(entries, "griglia")} non uniforme.`;
  }
  if (technique.respiration === "LIBERO" && motionUp > 0.8) {
    return `Il respiro libero introduce un artefatto cinetico: ${concerned(entries, "respiro")} presenta margini sdoppiati e il criterio di correttezza non è valutabile.`;
  }
  if (kvpDelta >= 20) {
    return `+${kvpDelta} kVp riduce la quota fotoelettrica dell'interazione e quindi il contrasto. ${concerned(entries, "kVp")} risulta meno definito, anche con EI adeguato.`;
  }
  if (kvpDelta <= -20) {
    return `${Math.abs(kvpDelta)} kVp in meno aumentano il contrasto ma riducono penetrazione e fluenza. ${concerned(entries, "kVp")} appare più contrastato, con incremento del rumore; il compenso con i mAs aumenta la dose.`;
  }
  if (ugUp > 0.08 || Math.abs(technique.dff - baselineTechnique.dff) >= 40) {
    return `La DFF a ${technique.dff} cm porta la penombra Ug a ${current.ugMm.toFixed(2)} mm. ${concerned(entries, "DFF")} perde definizione dei margini.`;
  }
  if (Math.abs(technique.patientRotationDeg - baselineTechnique.patientRotationDeg) >= 8) {
    return `L'obliquità passa da ${baselineTechnique.patientRotationDeg}° a ${technique.patientRotationDeg}°: ${concerned(entries, "rotazione")} non rispetta più la proiezione di partenza.`;
  }
  if (weightHint && current.ei < baseline.ei - 30) {
    return `A parità di esposizione l'aumento dello spessore del paziente riduce l'EI a ${Math.round(current.ei)}. ${concerned(entries, "griglia")} resta riconoscibile, ma mascherata dal rumore quantico.`;
  }
  if (current.dap > baseline.dap * 1.25) {
    return `Il DAP passa da ${baseline.dap.toFixed(2)} a ${current.dap.toFixed(2)} dGy·cm². L'incremento di dose non comporta un miglioramento proporzionale di ${concerned(entries, "kVp")}.`;
  }
  return `EI ${Math.round(current.ei)}, DI ${current.di.toFixed(1)}. ${concerned(entries, "kVp")} resta valutabile finché radiazione diffusa, penombra e movimento non si discostano dall'acquisizione di partenza.`;
}
