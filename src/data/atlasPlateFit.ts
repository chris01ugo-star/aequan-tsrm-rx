import { presetForDistrict } from "@/data/anatomyPresets";
import { plateAspect } from "@/data/atlasShapes";
import type { AtlasProjection } from "@/data/radiologicalAtlas";
import type { BodyDistrict, Technique } from "@/types/rx";

/** Matrice SVG dallo spazio immagine (0..100) al frame quadrato del viewer. */
export type AtlasFit = {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
};

const FIELD_CM = 43;

/**
 * Stessa geometria del motore lastre (`universalRxEngine`) e, sul torace,
 * dello spostamento di centratura del DRR. Le sagome restano sull'osso
 * quando cambiano DFF, rotazione, centratura e angoli del tubo.
 */
export function atlasFitMatrix(
  district: BodyDistrict,
  projection: AtlasProjection,
  technique: Pick<
    Technique,
    "dff" | "patientRotationDeg" | "centeringOffsetXCm" | "centeringOffsetYCm" | "tubeAngulationCCDeg" | "tubeAngulationMLDeg"
  >,
): AtlasFit {
  const chest = district === "torace";
  const aspect = plateAspect(district, projection);
  const preset = presetForDistrict(district);
  const oid = Math.max(1.2, preset.thicknessCm * 0.45);
  const mag = technique.dff / Math.max(8, technique.dff - oid);
  const magRef = preset.refSidCm / Math.max(8, preset.refSidCm - preset.thicknessCm * 0.45);
  const scale = chest ? 1 : mag / Math.max(0.35, magRef);
  const rot = ((technique.patientRotationDeg * (chest ? 1 : 0.35)) * Math.PI) / 180;
  const shiftX = technique.centeringOffsetXCm / FIELD_CM;
  const shiftY = -technique.centeringOffsetYCm / FIELD_CM;
  const shearX = chest ? 0 : technique.tubeAngulationMLDeg * 0.004;
  const shearY = chest ? 0 : -technique.tubeAngulationCCDeg * 0.004;

  const map = (iu: number, iv: number) => {
    const uvx = iu;
    const uvy = 1 - iv;
    const preX = aspect >= 1 ? uvx : (uvx - 0.5) * aspect + 0.5;
    const preY = aspect >= 1 ? (uvy - 0.5) / aspect + 0.5 : uvy;
    let px = (preX - 0.5 + shiftX) * scale;
    let py = (preY - 0.5 + shiftY) * scale;
    const x1 = px;
    const y1 = py;
    py = y1 - shearY * x1;
    px = x1 - shearX * py;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const rx = c * px + s * py;
    const ry = -s * px + c * py;
    return { x: rx + 0.5, y: 1 - (ry + 0.5) };
  };

  const p00 = map(0, 0);
  const p10 = map(1, 0);
  const p01 = map(0, 1);
  return {
    a: p10.x - p00.x,
    b: p10.y - p00.y,
    c: p01.x - p00.x,
    d: p01.y - p00.y,
    e: p00.x * 100,
    f: p00.y * 100,
  };
}

export function atlasFitTransform(fit: AtlasFit): string {
  const n = (value: number) => value.toFixed(4);
  return `matrix(${n(fit.a)} ${n(fit.b)} ${n(fit.c)} ${n(fit.d)} ${n(fit.e)} ${n(fit.f)})`;
}

/** Punto 0..1 dell'immagine → punto 0..1 del frame. */
export function atlasFramePoint(fit: AtlasFit, x: number, y: number): { x: number; y: number } {
  const px = x * 100;
  const py = y * 100;
  return {
    x: (fit.a * px + fit.c * py + fit.e) / 100,
    y: (fit.b * px + fit.d * py + fit.f) / 100,
  };
}
