/**
 * Terminazione AEC sulle lastre fotografiche. Ogni camera integra la radiazione che la raggiunge:
 * sull'aria la soglia arriva prima (sottoesposizione), su osso denso o metallo arriva dopo (sovraesposizione).
 */
import type { AecChambers } from "@/types/rx";

/** Lato del recettore, in cm, coperto dalla matrice di trasmissione. */
const FIELD_CM = 43;
const CHAMBER_W_CM = 6.2;
const CHAMBER_H_CM = 10.4;
/** La lastra è un'immagine già compressa per la visualizzazione: l'esponente ne riespande il contrasto. */
const CONTRAST_EXPANSION = 2.5;
/** Oltre questa trasmissione il pixel è aria diretta. */
const AIR_TRANSMISSION = 0.97;
const MIN_LOAD = 0.1;
const MAX_LOAD = 8;

/** Centri delle camere rispetto al centro del recettore, in cm (y verso il basso). */
const CHAMBER_CENTERS: Record<keyof AecChambers, { x: number; y: number }> = {
  right: { x: -9, y: 3 },
  center: { x: 0, y: 7.5 },
  left: { x: 9, y: 3 },
};
const CHAMBER_KEYS: (keyof AecChambers)[] = ["center", "right", "left"];

type Reading = { signal: number; covered: number };

function readChamber(transmission: Float32Array<ArrayBufferLike>, size: number, key: keyof AecChambers): Reading {
  const { x: xCm, y: yCm } = CHAMBER_CENTERS[key];
  const cx = (0.5 + xCm / FIELD_CM) * size;
  const cy = (0.5 + yCm / FIELD_CM) * size;
  const hw = ((CHAMBER_W_CM / FIELD_CM) * size) / 2;
  const hh = ((CHAMBER_H_CM / FIELD_CM) * size) / 2;
  let signal = 0;
  let covered = 0;
  let n = 0;
  for (let y = Math.round(cy - hh); y < cy + hh; y += 2) {
    for (let x = Math.round(cx - hw); x < cx + hw; x += 2) {
      const value = Math.min(1, Math.max(0, transmission[y * size + x]));
      signal += value ** CONTRAST_EXPANSION;
      if (value < AIR_TRANSMISSION) covered += 1;
      n += 1;
    }
  }
  return { signal: signal / n, covered: covered / n };
}

/**
 * Rapporto tra i mAs erogati e quelli che portano il DI a zero.
 * `reference` è la stessa lastra centrata: la taratura usa la camera centrale oppure, se l'anatomia non la
 * copre per almeno metà, la camera più coperta. Senza camere selezionate vale 1 (l'esposizione è inibita a monte).
 */
export function aecLoad(
  transmission: Float32Array<ArrayBufferLike>,
  reference: Float32Array<ArrayBufferLike>,
  size: number,
  chambers: AecChambers,
): number {
  const selected = CHAMBER_KEYS.filter((key) => chambers[key]);
  if (selected.length === 0) return 1;
  const signal = selected.reduce((sum, key) => sum + readChamber(transmission, size, key).signal, 0) / selected.length;
  const [center, ...laterals] = CHAMBER_KEYS.map((key) => readChamber(reference, size, key));
  const calibration =
    center.covered >= 0.5 ? center : laterals.reduce((best, item) => (item.covered > best.covered ? item : best), center);
  return Math.min(MAX_LOAD, Math.max(MIN_LOAD, calibration.signal / Math.max(signal, 1e-6)));
}
