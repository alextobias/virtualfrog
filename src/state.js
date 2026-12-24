/**
 * Shared application state, default parameter tables, UI slider/preset definitions,
 * and deterministic PRNG, noise, color, and Bayer dithering math utilities.
 */

export const ENV_KEYS = ["void", "forest", "lilypads"];
export const INITIAL_ENV = ENV_KEYS[Math.floor(Math.random() * ENV_KEYS.length)];

export const DEFAULT_BODY = {
  bodySize: 1.0,
  stanceHeight: 1.0,
  mouthSize: 1.0,
  eyeSize: 1.0,
  armLength: 1.0,
  handSize: 1.0,
  legLength: 1.0,
  legSize: 1.0
};

export const DEFAULT_VOICE = {
  voicePitch: 1.0,
  voiceSpeed: 1.0,
  voiceCrunch: 0.72
};

export const state = {
  name: "Jeremy",
  ...DEFAULT_BODY,
  ...DEFAULT_VOICE,
  bodyColor: "#4f7531",
  spotColor: "#243018",
  bellyColor: "#c8c296",
  eyeColor: "#e2b23b",
  patternStyle: 1, // 1..5
  spotAmount: 0.80,
  croakType: "random",
  voiceMode: "babble",
  environment: INITIAL_ENV
};

export const PATTERN_NAMES = {
  1: "Leopard",
  2: "Tiger",
  3: "Dart",
  4: "Racing",
  5: "Speckled"
};

export const BODY_SLIDER_DEFS = [
  { key: "bodySize",     label: "BODY SIZE",     min: 0.45, max: 2.00, step: 0.02 },
  { key: "stanceHeight", label: "STANCE HEIGHT", min: 0.40, max: 2.20, step: 0.02 },
  { key: "mouthSize",    label: "MOUTH SIZE",    min: 0.35, max: 2.30, step: 0.02 },
  { key: "eyeSize",      label: "EYE SIZE",      min: 0.35, max: 2.40, step: 0.02 },
  { key: "armLength",    label: "ARM LENGTH",    min: 0.40, max: 2.10, step: 0.02 },
  { key: "handSize",     label: "HAND SIZE",     min: 0.40, max: 2.30, step: 0.02 },
  { key: "legLength",    label: "LEG LENGTH",    min: 0.45, max: 2.10, step: 0.02 },
  { key: "legSize",      label: "LEG SIZE",      min: 0.40, max: 2.20, step: 0.02 }
];

export const VOICE_SLIDER_DEFS = [
  { key: "voicePitch",  label: "PITCH",  min: 0.45, max: 1.85, step: 0.02, fmt: (v) => v.toFixed(2) + "x" },
  { key: "voiceSpeed",  label: "SPEED",  min: 0.55, max: 1.80, step: 0.02, fmt: (v) => v.toFixed(2) + "x" },
  { key: "voiceCrunch", label: "CRUNCH", min: 0.00, max: 1.00, step: 0.02, fmt: (v) => Math.round(v * 100) + "%" }
];

export const COLOR_PRESETS = [
  { name: "Bullfrog",  bodyColor: "#4f7531", spotColor: "#243018", bellyColor: "#c8c296", eyeColor: "#e2b23b", spotAmount: 0.80, patternStyle: 1 },
  { name: "Tree Frog", bodyColor: "#5da636", spotColor: "#2e5e22", bellyColor: "#e2de9e", eyeColor: "#f0b429", spotAmount: 0.45, patternStyle: 4 },
  { name: "Red-Eyed",  bodyColor: "#46a632", spotColor: "#1d6082", bellyColor: "#d9e4b4", eyeColor: "#df2822", spotAmount: 0.72, patternStyle: 2 },
  { name: "Dart Frog", bodyColor: "#2457c5", spotColor: "#11131a", bellyColor: "#1a2f6e", eyeColor: "#c4d6eb", spotAmount: 0.96, patternStyle: 3 },
  { name: "Golden",    bodyColor: "#d99b1e", spotColor: "#63350c", bellyColor: "#f0db8e", eyeColor: "#d6771a", spotAmount: 0.78, patternStyle: 5 },
  { name: "Wood Frog", bodyColor: "#8c613b", spotColor: "#332012", bellyColor: "#d8cbb2", eyeColor: "#c98b3c", spotAmount: 0.85, patternStyle: 2 }
];

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hash2(x, y) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = (h ^ (h >>> 13)) | 0;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function valueNoise2D(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = smoothstep(x - xi), yf = smoothstep(y - yi);
  return (hash2(xi, yi) * (1 - xf) + hash2(xi + 1, yi) * xf) * (1 - yf)
       + (hash2(xi, yi + 1) * (1 - xf) + hash2(xi + 1, yi + 1) * xf) * yf;
}

export function fbm(x, y, octaves) {
  let v = 0, amp = 0.5, freq = 1.0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    v += valueNoise2D(x * freq, y * freq) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.07;
  }
  return v / norm;
}

export function hexToRgb(hex) {
  const clean = (hex || "#4f7531").replace("#", "");
  const num = parseInt(clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5]
];
