/** Oggetti ancora addosso, impostati subito prima del rendering. Vuoto = nessun artefatto extra. */
let unremovedIds: string[] = [];

export function setUnremovedMetals(ids: string[]): void {
  unremovedIds = [...ids];
}

/** Artefatti radiopachi degli oggetti non rimossi. Senza elenco esplicito resta la catenina storica. */
export function stampUnremovedMetal(
  pixels: Float32Array,
  shutter: Uint8Array,
  width: number,
  height: number,
): void {
  const ids = unremovedIds.length ? unremovedIds : ["necklace"];
  for (const id of ids) stampOne(id, pixels, shutter, width, height);
}

function stampOne(
  id: string,
  pixels: Float32Array,
  shutter: Uint8Array,
  width: number,
  height: number,
): void {
  if (id === "buttons") {
    stampDots(pixels, shutter, width, height, 0.5, 0.42, 0.16, 5);
    return;
  }
  if (id === "watch") {
    stampDisc(pixels, shutter, width, height, 0.22, 0.62, 0.028);
    return;
  }
  if (id === "bra") {
    stampArc(pixels, shutter, width, height, 0.38, 0.34);
    stampArc(pixels, shutter, width, height, 0.62, 0.34);
    return;
  }
  if (id === "belt") {
    stampBar(pixels, shutter, width, height, 0.78);
    return;
  }
  if (id !== "necklace") {
    stampDisc(pixels, shutter, width, height, 0.5, 0.3, 0.02);
    return;
  }
  const cx = width * 0.5;
  const cy = height * 0.2;
  const scale = Math.min(width, height);
  const y0 = Math.max(0, Math.floor(cy - scale * 0.08));
  const y1 = Math.min(height, Math.ceil(cy + scale * 0.1));
  const x0 = Math.max(0, Math.floor(cx - scale * 0.16));
  const x1 = Math.min(width, Math.ceil(cx + scale * 0.16));
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = y * width + x;
      if (!shutter[i]) continue;
      const dx = (x - cx) / scale;
      const dy = (y - cy) / scale;
      const wave = dy - 0.012 * Math.sin(dx * 48);
      const chain = Math.abs(wave) < 0.007 && Math.abs(dx) < 0.13;
      const bead = ((dx * 14) % 1 + 1) % 1;
      const link = chain && bead > 0.35;
      const pendant = dx * dx * 1.4 + (dy - 0.028) * (dy - 0.028) < 0.00028;
      if (link || pendant) pixels[i] = 3980;
    }
  }
}

function stampDots(
  pixels: Float32Array,
  shutter: Uint8Array,
  width: number,
  height: number,
  fx: number,
  fy: number,
  span: number,
  count: number,
): void {
  for (let n = 0; n < count; n += 1) {
    stampDisc(pixels, shutter, width, height, fx, fy - span / 2 + (span * n) / Math.max(1, count - 1), 0.012);
  }
}

function stampDisc(
  pixels: Float32Array,
  shutter: Uint8Array,
  width: number,
  height: number,
  fx: number,
  fy: number,
  radius: number,
): void {
  const scale = Math.min(width, height);
  const cx = width * fx;
  const cy = height * fy;
  const r = scale * radius;
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(width, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r));
  const y1 = Math.min(height, Math.ceil(cy + r));
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = y * width + x;
      if (!shutter[i]) continue;
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) pixels[i] = 3980;
    }
  }
}

function stampArc(
  pixels: Float32Array,
  shutter: Uint8Array,
  width: number,
  height: number,
  fx: number,
  fy: number,
): void {
  const scale = Math.min(width, height);
  const cx = width * fx;
  const cy = height * fy;
  const r = scale * 0.06;
  const x0 = Math.max(0, Math.floor(cx - r));
  const x1 = Math.min(width, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r * 0.4));
  const y1 = Math.min(height, Math.ceil(cy + r));
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = y * width + x;
      if (!shutter[i]) continue;
      const d = Math.hypot(x - cx, y - cy);
      if (Math.abs(d - r) < scale * 0.004 && y > cy) pixels[i] = 3980;
    }
  }
}

function stampBar(
  pixels: Float32Array,
  shutter: Uint8Array,
  width: number,
  height: number,
  fy: number,
): void {
  const scale = Math.min(width, height);
  const cy = height * fy;
  const half = scale * 0.16;
  const thick = Math.max(1, scale * 0.006);
  const x0 = Math.max(0, Math.floor(width * 0.5 - half));
  const x1 = Math.min(width, Math.ceil(width * 0.5 + half));
  const y0 = Math.max(0, Math.floor(cy - thick));
  const y1 = Math.min(height, Math.ceil(cy + thick));
  for (let y = y0; y < y1; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const i = y * width + x;
      if (shutter[i]) pixels[i] = 3980;
    }
  }
  stampDisc(pixels, shutter, width, height, 0.5, fy, 0.018);
}
