/** Prove della pulizia dei bordi della lastra: `npm run images:test`. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { clearWhiteFrame } from "@/lib/imageStore";

const W = 200;
const H = 240;

function plate(paint: (x: number, y: number) => number | null, base = 90): Uint8Array {
  const raw = new Uint8Array(W * H).fill(base);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) raw[y * W + x] = paint(x, y) ?? base;
  }
  return raw;
}

test("una protesi che esce dal bordo inferiore resta chiara", () => {
  const metal = (x: number, y: number) => x >= 60 && x < 100 && y >= 180;
  for (const value of [230, 255]) {
    const raw = plate((x, y) => (metal(x, y) ? value : null));
    clearWhiteFrame(raw, W, H);
    for (let y = 180; y < H; y += 1) {
      for (let x = 60; x < 100; x += 1) assert.equal(raw[y * W + x], value, `${value} in ${x},${y}`);
    }
  }
});

test("il collare chiaro del file diventa nero e l'anatomia non cambia", () => {
  const raw = plate((x, y) => (Math.min(x, y, W - 1 - x, H - 1 - y) < 5 ? 252 : null));
  clearWhiteFrame(raw, W, H);
  assert.equal(raw[0], 0);
  assert.equal(raw[120 * W + 2], 0);
  assert.equal(raw[(H - 2) * W + 100], 0);
  assert.equal(raw[120 * W + 100], 90);
});

test("l'area bianca esterna al campo, che parte da un angolo, diventa nera", () => {
  const raw = plate((x, y) => (x + y < 120 ? 228 : null), 20);
  clearWhiteFrame(raw, W, H);
  assert.equal(raw[30 * W + 30], 0);
  assert.ok(raw.every((value) => value < 200));
  assert.equal(raw[200 * W + 150], 20);
});
