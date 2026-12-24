/** Deterministic helpers: every animated value is a pure function of frame. */
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const remap = (v: number, a: number, b: number, c: number, d: number) =>
  lerp(c, d, clamp((v - a) / (b - a), 0, 1));
export const pulse = (frame: number, start: number, end: number, fade = 6) =>
  smoothstep(start, start + fade, frame) * (1 - smoothstep(end - fade, end, frame));

/** Stable hash-based random value. Never call Math.random() inside frame rendering. */
export const hash01 = (seed: number, index: number) => {
  let x = (seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0;
  x ^= x >>> 16; x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15; x = Math.imul(x, 0x846ca68b); x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
};

export const secondsToFrames = (seconds: number, fps: number) => Math.round(seconds * fps);
