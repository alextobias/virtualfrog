/**
 * Low-poly PS2 environment props (sunlit Forest Floor & daytime Lily Pads)
 * and world skybox / fog / ambient lighting palette definitions.
 */

import { mulberry32, hash2, smoothstep, clamp, lerp } from "./state.js";

export const ENV_PALETTES = {
  void:     { bgCenter: [0.185, 0.205, 0.190], bgEdge: [0.068, 0.078, 0.072], fog: [0.09, 0.10, 0.09], fogD: 0.0,   horizon: 0.0, ambBoost: 1.0  },
  forest:   { bgCenter: [0.55,  0.64,  0.53],  bgEdge: [0.34,  0.50,  0.48],  fog: [0.55, 0.64, 0.53], fogD: 0.065, horizon: 1.0, ambBoost: 1.38 },
  lilypads: { bgCenter: [0.64,  0.78,  0.84],  bgEdge: [0.34,  0.58,  0.82],  fog: [0.64, 0.78, 0.84], fogD: 0.060, horizon: 1.0, ambBoost: 1.42 }
};

export function createPropBuilder() {
  const pos = [], norm = [], col = [], idx = [];
  function push(x, y, z, nx, ny, nz, r, g, b) {
    const i = pos.length / 3;
    pos.push(x, y, z); norm.push(nx, ny, nz); col.push(r, g, b);
    return i;
  }
  function tri(a, b, c) { idx.push(a, b, c); }

  return {
    addRock(cx, cz, rx, ry, rz, seed) {
      const rand = mulberry32(seed), rings = 4, segs = 7, base = pos.length / 3;
      for (let i = 0; i <= rings; i++) {
        const phi = (i / rings) * Math.PI;
        for (let j = 0; j <= segs; j++) {
          const th = (j / segs) * Math.PI * 2, jitter = 0.78 + hash2(j % segs + seed, i * 13 + seed) * 0.42;
          const nx = Math.sin(phi) * Math.cos(th), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(th);
          const moss = smoothstep(clamp((ny - 0.25) / 0.55, 0, 1)), k = 0.88 + rand() * 0.2;
          push(cx + nx * rx * jitter, Math.max(-0.04, ny * ry * jitter + ry * 0.45), cz + nz * rz * jitter, nx, ny, nz,
            lerp(0.42, 0.30, moss) * k, lerp(0.41, 0.52, moss) * k, lerp(0.37, 0.22, moss) * k);
        }
      }
      const st = segs + 1;
      for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) { const a = base + i * st + j; tri(a, a + 1, a + st); tri(a + 1, a + st + 1, a + st); }
    },
    addMushroom(cx, cz, scale, capRGB) {
      const segs = 7, stemH = 0.22 * scale, stemR = 0.045 * scale, capR = 0.16 * scale, capH = 0.11 * scale, sBase = pos.length / 3;
      for (let i = 0; i <= 1; i++) for (let j = 0; j <= segs; j++) {
        const a = (j / segs) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), r = i === 0 ? stemR * 1.15 : stemR * 0.85;
        push(cx + ca * r, i * stemH, cz + sa * r, ca, 0.1, sa, 0.86, 0.80, 0.66);
      }
      const st = segs + 1;
      for (let j = 0; j < segs; j++) { tri(sBase + j, sBase + j + 1, sBase + st + j); tri(sBase + j + 1, sBase + st + j + 1, sBase + st + j); }
      const topIdx = push(cx, stemH + capH, cz, 0, 1, 0, capRGB[0] * 1.15, capRGB[1] * 1.15, capRGB[2] * 1.15);
      const rimStart = pos.length / 3;
      for (let j = 0; j <= segs; j++) {
        const a = (j / segs) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), sp = (j % 2 === 0) ? 0.22 : 0;
        push(cx + ca * capR, stemH - 0.01 * scale, cz + sa * capR, ca * 0.7, 0.7, sa * 0.7, lerp(capRGB[0], 0.95, sp), lerp(capRGB[1], 0.92, sp), lerp(capRGB[2], 0.82, sp));
      }
      for (let j = 0; j < segs; j++) tri(topIdx, rimStart + j + 1, rimStart + j);
    },
    addFernTuft(cx, cz, scale, seed) {
      const rand = mulberry32(seed);
      for (let b = 0; b < 5; b++) {
        const ang = (b / 5) * Math.PI * 2 + rand() * 0.5, ca = Math.cos(ang), sa = Math.sin(ang), px = -sa, pz = ca;
        const len = (0.35 + rand() * 0.25) * scale, h = (0.28 + rand() * 0.20) * scale, w = 0.075 * scale;
        const v0 = push(cx - px * w * 0.5, 0, cz - pz * w * 0.5, 0, 1, 0, 0.22, 0.38, 0.16);
        const v1 = push(cx + px * w * 0.5, 0, cz + pz * w * 0.5, 0, 1, 0, 0.22, 0.38, 0.16);
        const v2 = push(cx + ca * len * 0.55 - px * w, h * 0.85, cz + sa * len * 0.55 - pz * w, 0, 1, 0, 0.32, 0.56, 0.22);
        const v3 = push(cx + ca * len * 0.55 + px * w, h * 0.85, cz + sa * len * 0.55 + pz * w, 0, 1, 0, 0.32, 0.56, 0.22);
        const v4 = push(cx + ca * len, h * 0.52, cz + sa * len, 0, 1, 0, 0.44, 0.66, 0.28);
        tri(v0, v1, v2); tri(v1, v3, v2); tri(v2, v3, v4);
        tri(v0, v2, v1); tri(v1, v2, v3); tri(v2, v4, v3);
      }
    },
    addLilyPad(cx, cz, radius, rot, hasFlower) {
      const segs = 13, notchAngle = 0.46, yTop = 0.024, yRim = 0.012;
      const cIdx = push(cx, yTop + 0.008, cz, 0, 1, 0, 0.26, 0.54, 0.22);
      const ring = [], skirt = [];
      for (let i = 0; i <= segs; i++) {
        const frac = i / segs, a = rot + notchAngle * 0.5 + frac * (Math.PI * 2 - notchAngle), ca = Math.cos(a), sa = Math.sin(a);
        const edgeR = radius * (0.95 + Math.sin(frac * Math.PI * 6) * 0.035), vein = (i % 2 === 0) ? 0.08 : 0;
        ring.push(push(cx + ca * edgeR, yTop, cz + sa * edgeR, ca * 0.15, 0.98, sa * 0.15, 0.30 + vein, 0.60 + vein * 1.1, 0.24 + vein * 0.5));
        skirt.push(push(cx + ca * radius * 0.99, yRim - 0.02, cz + sa * radius * 0.99, ca, -0.1, sa, 0.18, 0.36, 0.16));
      }
      for (let i = 0; i < segs; i++) {
        tri(cIdx, ring[i + 1], ring[i]);
        tri(ring[i], ring[i + 1], skirt[i]); tri(ring[i + 1], skirt[i + 1], skirt[i]);
      }
      if (hasFlower) {
        const fx = cx + Math.cos(rot + 2.4) * radius * 0.28, fz = cz + Math.sin(rot + 2.4) * radius * 0.28;
        for (let layer = 0; layer < 2; layer++) {
          const pLen = layer === 0 ? 0.24 : 0.17, pH = layer === 0 ? 0.12 : 0.18, pW = layer === 0 ? 0.09 : 0.07;
          for (let k = 0; k < 7; k++) {
            const a = layer * 0.45 + (k / 7) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), px = -sa, pz = ca;
            const b0 = push(fx - px * pW * 0.4, yTop + 0.01, fz - pz * pW * 0.4, 0, 1, 0, 0.96, 0.86, 0.72);
            const b1 = push(fx + px * pW * 0.4, yTop + 0.01, fz + pz * pW * 0.4, 0, 1, 0, 0.96, 0.86, 0.72);
            const tip = push(fx + ca * pLen, yTop + pH, fz + sa * pLen, ca * 0.4, 0.9, sa * 0.4, layer ? 0.98 : 0.92, layer ? 0.78 : 0.60, layer ? 0.84 : 0.72);
            tri(b0, b1, tip); tri(b0, tip, b1);
          }
        }
        const gc = push(fx, yTop + 0.11, fz, 0, 1, 0, 0.98, 0.86, 0.28), gRing = [];
        for (let k = 0; k <= 6; k++) { const a = (k / 6) * Math.PI * 2; gRing.push(push(fx + Math.cos(a) * 0.055, yTop + 0.05, fz + Math.sin(a) * 0.055, Math.cos(a), 0.7, Math.sin(a), 0.92, 0.72, 0.20)); }
        for (let k = 0; k < 6; k++) tri(gc, gRing[k + 1], gRing[k]);
      }
    },
    addReedCluster(cx, cz, seed) {
      const rand = mulberry32(seed);
      for (let i = 0; i < 3; i++) {
        const rx = cx + (rand() - 0.5) * 0.45, rz = cz + (rand() - 0.5) * 0.45, h = 1.2 + rand() * 0.8;
        const tiltX = (rand() - 0.5) * 0.22, tiltZ = (rand() - 0.5) * 0.22;
        const v0 = push(rx - 0.028, -0.05, rz, 0, 0, 1, 0.20, 0.38, 0.18), v1 = push(rx + 0.028, -0.05, rz, 0, 0, 1, 0.20, 0.38, 0.18), v2 = push(rx + tiltX, h, rz + tiltZ, 0, 0, 1, 0.32, 0.56, 0.24);
        tri(v0, v1, v2); tri(v0, v2, v1);
        if (i === 0) {
          const hy = h * 0.72, hx = rx + tiltX * 0.72, hz = rz + tiltZ * 0.72;
          const c0 = push(hx - 0.055, hy, hz, 0, 0.4, 1, 0.42, 0.26, 0.15), c1 = push(hx + 0.055, hy, hz, 0, 0.4, 1, 0.42, 0.26, 0.15);
          const c2 = push(hx + 0.05, hy + 0.24, hz, 0, 0.4, 1, 0.50, 0.32, 0.18), c3 = push(hx - 0.05, hy + 0.24, hz, 0, 0.4, 1, 0.50, 0.32, 0.18);
          tri(c0, c1, c2); tri(c0, c2, c3); tri(c0, c2, c1); tri(c0, c3, c2);
        }
      }
    },
    build() {
      return {
        positions: new Float32Array(pos),
        normals: new Float32Array(norm),
        colors: new Float32Array(col),
        indices: new Uint16Array(idx)
      };
    }
  };
}

export function buildForestChunkMesh() {
  const b = createPropBuilder();
  [
    [-2.2, -1.8, 0.58, 0.34, 0.48, 101], [2.4, -0.6, 0.65, 0.38, 0.52, 102],
    [-2.7,  1.6, 0.72, 0.44, 0.56, 103], [2.1,  2.4, 0.52, 0.28, 0.44, 104],
    [-4.2,  0.2, 0.85, 0.52, 0.74, 105], [4.1, -2.1, 0.90, 0.54, 0.72, 106]
  ].forEach((r) => b.addRock(...r));
  [
    [-1.65, -1.25, 1.05, [0.82, 0.30, 0.20]], [-1.48, -1.05, 0.68, [0.86, 0.36, 0.24]],
    [ 1.75,  0.60, 0.95, [0.82, 0.56, 0.26]], [ 1.92,  0.76, 0.62, [0.78, 0.52, 0.24]],
    [-1.85,  2.15, 0.88, [0.84, 0.32, 0.22]], [ 2.35, -1.95, 1.12, [0.78, 0.42, 0.22]]
  ].forEach((m) => b.addMushroom(...m));
  [
    [-1.65, -2.5, 1.15, 201], [ 1.65, -1.4, 1.05, 202],
    [-1.85,  0.3, 1.25, 203], [ 1.75,  1.6, 1.10, 204],
    [-3.20, -0.8, 1.45, 205], [ 3.15,  0.4, 1.35, 206],
    [-2.90,  2.8, 1.20, 207], [ 2.80, -2.8, 1.30, 208]
  ].forEach((f) => b.addFernTuft(...f));
  return b.build();
}

export function buildLilyChunkMesh() {
  const b = createPropBuilder();
  b.addLilyPad(0.0, -2.8, 1.42, 2.85, false);
  b.addLilyPad(0.0,  0.0, 1.45, 3.35, false);
  b.addLilyPad(0.0,  2.8, 1.42, 2.65, false);
  b.addLilyPad(-2.75, -2.0, 0.96, 1.20, true);
  b.addLilyPad( 2.85, -1.0, 1.02, 3.80, false);
  b.addLilyPad(-2.65,  1.4, 0.92, 5.10, false);
  b.addLilyPad( 2.75,  2.2, 1.00, 0.95, true);
  b.addLilyPad(-4.45, -0.2, 1.02, 2.75, false);
  b.addLilyPad( 4.35, -2.9, 0.92, 4.50, false);
  b.addLilyPad(-4.25,  3.1, 0.86, 1.85, true);
  b.addLilyPad( 4.30,  0.8, 0.98, 5.60, false);
  b.addReedCluster(-5.1, -2.8, 301); b.addReedCluster(5.3, -1.4, 302);
  b.addReedCluster(-5.3,  2.2, 303); b.addReedCluster(5.0,  3.0, 304);
  return b.build();
}
