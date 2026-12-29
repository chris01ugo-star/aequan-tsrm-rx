/** Prove della terminazione AEC sulle lastre: `npm run images:test`. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { aecLoad } from "@/lib/aec";
import { deviationIndex, EI_TARGET } from "@/lib/rxPhysics";

const SIZE = 256;
const AIR = 1;
const TISSUE = Math.exp(-0.6);
const METAL = Math.exp(-1.85);
const CENTER = { left: false, center: true, right: false };
const LEFT = { left: true, center: false, right: false };

/** Tessuto uniforme tra `from` e `to` (cm dal centro), aria all'esterno; `inside` sostituisce il tessuto. */
function patient(from: number, to: number, inside = TISSUE): Float32Array {
  const out = new Float32Array(SIZE * SIZE).fill(AIR);
  for (let i = 0; i < out.length; i += 1) {
    const x = ((i % SIZE) / SIZE - 0.5) * 43;
    if (x >= from && x <= to) out[i] = inside;
  }
  return out;
}

const di = (load: number) => deviationIndex(load * EI_TARGET);
const centered = patient(-6, 6);

test("a camera coperta il DI è zero", () => {
  assert.ok(Math.abs(di(aecLoad(centered, centered, SIZE, CENTER))) < 0.01);
});

test("l'aria anticipa la terminazione e sottoespone", () => {
  assert.ok(di(aecLoad(centered, centered, SIZE, LEFT)) < -3, "camera laterale su aria");
  const partial = di(aecLoad(patient(0, 12), centered, SIZE, CENTER));
  assert.ok(partial < -1 && partial > di(aecLoad(patient(8, 20), centered, SIZE, CENTER)), "decentramento progressivo");
});

test("osso denso e metallo ritardano la terminazione e sovraespongono", () => {
  assert.ok(di(aecLoad(patient(-6, 6, METAL), centered, SIZE, CENTER)) > 3);
});

test("se la camera centrale cade su aria anche nella lastra centrata, la taratura usa quella coperta", () => {
  const offAxis = patient(5, 14);
  assert.ok(di(aecLoad(offAxis, offAxis, SIZE, CENTER)) < -3);
  assert.ok(Math.abs(di(aecLoad(offAxis, offAxis, SIZE, LEFT))) < 0.01);
});
