/**
 * Procedural 256x256 PS2-quantized textures:
 * - Frog skin atlas (5 distinct spot/stripe patterns, warts, eye iris, webbing, belly)
 * - Sunlit woodland mossy forest floor tile texture
 * - Sunlit daytime pond water tile texture
 */

import {
  mulberry32,
  hash2,
  smoothstep,
  clamp,
  lerp,
  valueNoise2D,
  fbm,
  hexToRgb,
  BAYER4
} from "./state.js";

const FROG_PATTERN = (function () {
  const rand = mulberry32(20020814);
  const spots = [], warts = [], speckles = [];
  for (let i = 0; i < 40; i++) {
    spots.push({
      u: 0.325 + (rand() - 0.5) * 0.42,
      v: 0.16 + rand() * 0.78,
      rx: 0.015 + rand() * 0.025,
      ry: 0.020 + rand() * 0.036,
      dark: 0.48 + rand() * 0.44
    });
  }
  for (let i = 0; i < 95; i++) {
    warts.push({
      u: 0.325 + (rand() - 0.5) * 0.44,
      v: 0.20 + rand() * 0.74,
      r: 0.004 + rand() * 0.007
    });
  }
  for (let i = 0; i < 160; i++) {
    speckles.push({
      u: 0.325 + (rand() - 0.5) * 0.50,
      v: 0.08 + rand() * 0.88,
      r: 0.005 + rand() * 0.011,
      dark: 0.55 + rand() * 0.42
    });
  }
  return { spots, warts, speckles };
})();

let frogTexCanvas = null;

export function updateFrogTextureCanvas(params) {
  const W = 256, H = 256;
  if (!frogTexCanvas) {
    frogTexCanvas = document.createElement("canvas");
    frogTexCanvas.width = W;
    frogTexCanvas.height = H;
  }
  const ctx = frogTexCanvas.getContext("2d");
  const img = ctx.createImageData(W, H);
  const data = img.data;

  const [bR, bG, bB] = hexToRgb(params.bodyColor);
  const [sR, sG, sB] = hexToRgb(params.spotColor);
  const [vR, vG, vB] = hexToRgb(params.bellyColor);
  const [eR, eG, eB] = hexToRgb(params.eyeColor);
  const spotAmt = clamp(params.spotAmount, 0, 1);
  const pat = Math.round(clamp(params.patternStyle || 1, 1, 5));

  const { spots, warts, speckles } = FROG_PATTERN;

  for (let py = 0; py < H; py++) {
    const v = (py + 0.5) / H;
    for (let px = 0; px < W; px++) {
      const u = (px + 0.5) / W;
      let r = bR, g = bG, b = bB, gloss = 135;

      if (u < 0.65) {
        const signedSide = (u - 0.325) / 0.325;
        const dist = Math.abs(signedSide);

        const nLarge = fbm(u * 14.0 + 3.1, v * 14.0 + 1.7, 4);
        const nMed = fbm(u * 34.0 + 9.2, v * 34.0 + 4.4, 3);
        const nFine = fbm(u * 78.0, v * 78.0, 2);

        const shade = lerp(0.72, 1.24, nLarge) + (nMed - 0.5) * 0.28 + (nFine - 0.5) * 0.15;
        let dr = bR * shade, dg = bG * shade, db = bB * shade;

        const headBoost = clamp(1.0 - v * 2.5, 0, 1);
        dr += headBoost * 12; dg += headBoost * 16; db += headBoost * 8;

        // Subtle dorsolateral ridges
        const ridgeProfile = Math.exp(-Math.pow((dist - 0.30) / 0.055, 2))
          * clamp((v - 0.35) * 5.0, 0, 1) * clamp((0.94 - v) * 8.0, 0, 1);
        dr = lerp(dr, clamp(bR * 1.45 + 34, 0, 255), ridgeProfile * 0.40);
        dg = lerp(dg, clamp(bG * 1.35 + 24, 0, 255), ridgeProfile * 0.40);
        db = lerp(db, clamp(bB * 1.10 + 16, 0, 255), ridgeProfile * 0.36);

        // 5 DISTINCT SPOT / STRIPE PATTERNS
        if (dist < 0.68 && spotAmt > 0.01) {
          if (pat === 1) {
            // 1. LEOPARD: Classic organic ringed bullfrog blotches
            for (let s = 0; s < spots.length; s++) {
              const sp = spots[s];
              const du = (u - sp.u) / sp.rx, dv = (v - sp.v) / sp.ry;
              const d2 = du * du + dv * dv + (nMed - 0.5) * 0.65;
              if (d2 < 1.35) {
                if (d2 < 0.85) {
                  const f = smoothstep(clamp(1.0 - d2 / 0.85, 0, 1)) * sp.dark * spotAmt;
                  dr = lerp(dr, sR, f * 0.90); dg = lerp(dg, sG, f * 0.90); db = lerp(db, sB, f * 0.90);
                } else {
                  const rim = ((1.35 - d2) / 0.5) * spotAmt;
                  dr += rim * 10; dg += rim * 12; db += rim * 7;
                }
              }
            }
          } else if (pat === 2) {
            // 2. TIGER: Bold wavy transverse bars across back & flanks
            const phase = v * Math.PI * 10.5 + (nLarge - 0.5) * 3.4 + dist * 2.4;
            const bar = Math.sin(phase);
            const barMask = smoothstep(clamp((bar - 0.16) * 2.4, 0, 1)) * clamp((v - 0.08) * 10, 0, 1) * spotAmt;
            dr = lerp(dr, sR, barMask * 0.88);
            dg = lerp(dg, sG, barMask * 0.88);
            db = lerp(db, sB, barMask * 0.88);
          } else if (pat === 3) {
            // 3. DART: Bold high-contrast poison-dart frog reticulated ink patches
            const blot = fbm(u * 9.5 + 1.4, v * 11.5 + 2.8, 3);
            const patch = smoothstep(clamp((blot - 0.46) * 8.5, 0, 1)) * spotAmt;
            const edgeHi = Math.exp(-Math.pow((blot - 0.46) / 0.03, 2)) * spotAmt;
            dr = lerp(dr, sR, patch * 0.94) + edgeHi * 18;
            dg = lerp(dg, sG, patch * 0.94) + edgeHi * 20;
            db = lerp(db, sB, patch * 0.94) + edgeHi * 14;
          } else if (pat === 4) {
            // 4. RACING: Sleek longitudinal dorsal & flanking stripes from snout to rump
            const wobble = (nLarge - 0.5) * 0.05;
            const centerBand = Math.exp(-Math.pow((dist + wobble) / 0.075, 2));
            const sideBand = Math.exp(-Math.pow((dist - 0.34 + wobble) / 0.070, 2));
            const flankBand = Math.exp(-Math.pow((dist - 0.52 - wobble) / 0.045, 2));
            const mask = clamp(centerBand * 0.95 + sideBand * 0.90 + flankBand * 0.65, 0, 1)
              * clamp((v - 0.04) * 12, 0, 1) * spotAmt;
            dr = lerp(dr, sR, mask * 0.90);
            dg = lerp(dg, sG, mask * 0.90);
            db = lerp(db, sB, mask * 0.90);
          } else {
            // 5. SPECKLED: Dense mossy-frog multi-scale speckles & polka flecks
            for (let k = 0; k < speckles.length; k++) {
              const sp = speckles[k];
              const d2 = (u - sp.u) * (u - sp.u) + (v - sp.v) * (v - sp.v);
              const r2 = sp.r * sp.r;
              if (d2 < r2) {
                const f = smoothstep(1.0 - Math.sqrt(d2 / r2)) * sp.dark * spotAmt;
                dr = lerp(dr, sR, f * 0.92); dg = lerp(dg, sG, f * 0.92); db = lerp(db, sB, f * 0.92);
              }
            }
            const microFleck = smoothstep(clamp((nFine - 0.64) * 6.0, 0, 1)) * spotAmt;
            dr = lerp(dr, sR, microFleck * 0.65);
            dg = lerp(dg, sG, microFleck * 0.65);
            db = lerp(db, sB, microFleck * 0.65);
          }
        }

        // Granular warts
        for (let w = 0; w < warts.length; w++) {
          const wt = warts[w];
          const d2 = (u - wt.u) * (u - wt.u) + (v - wt.v) * (v - wt.v);
          if (d2 < wt.r * wt.r) {
            const k = 1.0 - Math.sqrt(d2 / (wt.r * wt.r));
            dr += k * 14; dg += k * 15; db += k * 8;
          }
        }

        // Loreal eye mask
        const maskBand = Math.exp(-Math.pow((dist - 0.43) / 0.072, 2))
          * clamp((v - 0.08) * 14, 0, 1) * clamp((0.46 - v) * 10, 0, 1) * (0.30 + 0.70 * spotAmt);
        dr = lerp(dr, sR, maskBand * 0.68); dg = lerp(dg, sG, maskBand * 0.68); db = lerp(db, sB, maskBand * 0.68);

        // Flush tympanum eardrum
        const tympD = Math.hypot((dist - 0.455) / 0.068, (v - 0.395) / 0.036);
        if (tympD < 1.25) {
          if (tympD < 0.88) {
            const inner = smoothstep(clamp(1.0 - tympD / 0.88, 0, 1));
            const centerDot = Math.exp(-tympD * tympD * 10.0);
            dr = lerp(dr, lerp(bR * 0.75, 76, 0.55) + centerDot * 22, inner * 0.75);
            dg = lerp(dg, lerp(bG * 0.68, 62, 0.55) + centerDot * 18, inner * 0.75);
            db = lerp(db, lerp(bB * 0.62, 36, 0.55) + centerDot * 10, inner * 0.75);
          } else {
            const ring = Math.exp(-Math.pow((tympD - 0.96) / 0.16, 2));
            dr = lerp(dr, sR, ring * 0.52); dg = lerp(dg, sG, ring * 0.52); db = lerp(db, sB, ring * 0.52);
          }
        }

        // Upper lip & mouth crease & nostrils
        const lipBand = Math.exp(-Math.pow((dist - 0.55) / 0.036, 2)) * clamp((v - 0.04) * 14, 0, 1) * clamp((0.42 - v) * 10, 0, 1);
        dr = lerp(dr, vR, lipBand * 0.52); dg = lerp(dg, vG, lipBand * 0.52); db = lerp(db, vB, lipBand * 0.52);

        const mouthLine = Math.exp(-Math.pow((dist - 0.605) / 0.015, 2)) * clamp((v - 0.025) * 28, 0, 1) * clamp((0.37 - v) * 14, 0, 1);
        dr = lerp(dr, 16, mouthLine * 0.88); dg = lerp(dg, 18, mouthLine * 0.88); db = lerp(db, 14, mouthLine * 0.88);

        const nostrilD = Math.hypot((dist - 0.22) * 2.2, (v - 0.115) * 5.0);
        if (nostrilD < 0.088) {
          const nk = smoothstep(1.0 - nostrilD / 0.088);
          dr = lerp(dr, 16, nk * 0.88); dg = lerp(dg, 18, nk * 0.88); db = lerp(db, 14, nk * 0.88);
        }

        // Flank-to-belly transition
        const bellyEdge = 0.57 + (nLarge - 0.5) * 0.12 + (nMed - 0.5) * 0.07;
        const bellyBlend = smoothstep(clamp((dist - bellyEdge) / 0.17, 0, 1));
        const bShade = lerp(0.86, 1.08, nLarge) + (nFine - 0.5) * 0.10;
        let br = vR * bShade, bg = vG * bShade, bb = vB * bShade;
        const flankMottle = smoothstep(clamp((0.88 - dist) / 0.25, 0, 1)) * smoothstep(clamp((nMed - 0.48) * 3.2, 0, 1));
        br = lerp(br, lerp(bR, sR, 0.4), flankMottle * 0.42);
        bg = lerp(bg, lerp(bG, sG, 0.4), flankMottle * 0.42);
        bb = lerp(bb, lerp(bB, sB, 0.4), flankMottle * 0.42);

        r = lerp(dr, br, bellyBlend); g = lerp(dg, bg, bellyBlend); b = lerp(db, bb, bellyBlend);
        gloss = lerp(165, 58, bellyBlend);

      } else if (v < 0.56) {
        // REGION 2: LIMBS (adapt leg pattern to match Pattern Style 1..5!)
        const uL = (u - 0.65) / 0.35, vL = v / 0.56;
        const underDist = Math.abs(uL - 0.5) * 2.0;
        const nL = fbm(uL * 9.0 + 2.3, vL * 16.0 + 5.1, 4);
        const nF = fbm(uL * 32.0, vL * 48.0, 2);
        const shade = lerp(0.74, 1.20, nL) + (nF - 0.5) * 0.20;
        let lr = bR * shade, lg = bG * shade, lb = bB * shade;

        const topMask = 1.0 - smoothstep(clamp((underDist - 0.58) / 0.34, 0, 1));
        let legMark = 0;
        if (pat === 1 || pat === 2) {
          const freq = pat === 2 ? 10.5 : 7.5;
          const bandWave = Math.sin(vL * Math.PI * freq + (nL - 0.5) * 2.2);
          legMark = smoothstep(clamp((bandWave - 0.18) * 2.3, 0, 1));
        } else if (pat === 3) {
          legMark = smoothstep(clamp((nL - 0.48) * 7.5, 0, 1));
        } else if (pat === 4) {
          legMark = Math.exp(-Math.pow((uL - 0.5) / 0.14, 2));
        } else {
          legMark = smoothstep(clamp((nF - 0.56) * 5.5, 0, 1));
        }
        const bandMask = legMark * topMask * (0.15 + 0.85 * spotAmt);
        lr = lerp(lr, sR, bandMask * 0.85); lg = lerp(lg, sG, bandMask * 0.85); lb = lerp(lb, sB, bandMask * 0.85);

        const underBlend = smoothstep(clamp((underDist - 0.60) / 0.32, 0, 1));
        lr = lerp(lr, vR * lerp(0.84, 1.0, nL), underBlend * 0.68);
        lg = lerp(lg, vG * lerp(0.84, 1.0, nL), underBlend * 0.68);
        lb = lerp(lb, vB * lerp(0.84, 1.0, nL), underBlend * 0.68);

        const tipTint = smoothstep(clamp((vL - 0.86) / 0.14, 0, 1));
        r = lerp(lr, lerp(bR, vR, 0.45), tipTint * 0.38);
        g = lerp(lg, lerp(bG, vG, 0.45), tipTint * 0.38);
        b = lerp(lb, lerp(bB, vB, 0.45), tipTint * 0.38);
        gloss = lerp(148, 68, underBlend);

      } else if (u < 0.825) {
        const uW = (u - 0.65) / 0.175, vW = (v - 0.56) / 0.44;
        const nW = fbm(uW * 10.0, vW * 10.0, 3);
        const veins = Math.abs(Math.sin((uW * 5.0 + nW * 0.7) * Math.PI));
        r = lerp(bR, vR, 0.25) * 0.82 * lerp(0.82, 1.15, nW) - (1 - veins) * 10;
        g = lerp(bG, vG, 0.25) * 0.82 * lerp(0.82, 1.15, nW) - (1 - veins) * 12;
        b = lerp(bB, vB, 0.25) * 0.82 * lerp(0.82, 1.15, nW) - (1 - veins) * 8;
        gloss = 105;

      } else {
        const ex = ((u - 0.825) / 0.175 - 0.5) * 2.0;
        const ey = ((v - 0.56) / 0.44 - 0.5) * 2.0;
        const rad = Math.hypot(ex, ey), ang = Math.atan2(ey, ex);
        const pupilD = Math.hypot(ex / 0.52, ey / 0.245);
        const nEye = valueNoise2D(Math.cos(ang) * 5.5 + 3.0, Math.sin(ang) * 5.5 + rad * 7.0);
        if (pupilD < 1.0) {
          const edge = smoothstep(clamp((pupilD - 0.82) / 0.18, 0, 1));
          r = lerp(6, 20, edge); g = lerp(8, 22, edge); b = lerp(10, 18, edge); gloss = 255;
        } else if (rad < 0.84) {
          const k = lerp(0.68, 1.14, clamp(0.55 - ey * 0.65, 0, 1) * 0.72 + nEye * 0.28);
          let ir = eR * k, ig = eG * k, ib = eB * k;
          const fineSpec = (valueNoise2D(ex * 18.0 + 4.0, ey * 18.0 + 9.0) - 0.5) * 26;
          ir += fineSpec; ig += fineSpec * 0.85; ib += fineSpec * 0.45;
          const innerRing = Math.exp(-Math.pow((pupilD - 1.09) / 0.14, 2));
          ir = lerp(ir, Math.min(255, eR * 1.25 + 45), innerRing * 0.55);
          ig = lerp(ig, Math.min(255, eG * 1.25 + 35), innerRing * 0.52);
          ib = lerp(ib, Math.min(255, eB * 1.20 + 25), innerRing * 0.42);
          const limbus = smoothstep(clamp((rad - 0.68) / 0.16, 0, 1));
          r = lerp(ir, 22, limbus * 0.88); g = lerp(ig, 24, limbus * 0.88); b = lerp(ib, 16, limbus * 0.88); gloss = 252;
        } else {
          r = 24; g = 30; b = 18; gloss = 215;
        }
      }

      const dither = (BAYER4[py & 3][px & 3] / 16.0 - 0.5) * 6.0;
      const idx = (py * W + px) * 4;
      data[idx]     = clamp(Math.round((r + dither) / 6) * 6, 0, 255);
      data[idx + 1] = clamp(Math.round((g + dither) / 5) * 5, 0, 255);
      data[idx + 2] = clamp(Math.round((b + dither) / 6) * 6, 0, 255);
      data[idx + 3] = clamp(Math.round(gloss), 0, 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  return frogTexCanvas;
}

function createTileNoise(u, v, period, sx, sy) {
  const x = u * period, y = v * period;
  const x0 = Math.floor(x) % period, y0 = Math.floor(y) % period;
  const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
  const xf = smoothstep(x - Math.floor(x)), yf = smoothstep(y - Math.floor(y));
  return (hash2(x0 + sx, y0 + sy) * (1 - xf) + hash2(x1 + sx, y0 + sy) * xf) * (1 - yf)
       + (hash2(x0 + sx, y1 + sy) * (1 - xf) + hash2(x1 + sx, y1 + sy) * xf) * yf;
}

// Brighter sunlit woodland mossy Forest Floor Texture
export function createForestFloorTexture() {
  const W = 256, H = 256;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d"), img = ctx.createImageData(W, H), data = img.data;
  const rand = mulberry32(90412);
  const leaves = [];
  for (let i = 0; i < 68; i++) {
    leaves.push({
      u: rand(), v: rand(), ang: rand() * Math.PI * 2,
      len: 0.025 + rand() * 0.032, wid: 0.011 + rand() * 0.014,
      col: rand() > 0.45 ? [146, 98, 48] : [116, 78, 40]
    });
  }
  for (let py = 0; py < H; py++) {
    const v = py / H;
    for (let px = 0; px < W; px++) {
      const u = px / W;
      const n1 = createTileNoise(u, v, 8, 17, 31), n2 = createTileNoise(u, v, 24, 17, 31), n3 = createTileNoise(u, v, 64, 17, 31);
      // Warm sunlit woodland soil & lush bright moss
      let r = lerp(66, 98, n1) + (n2 - 0.5) * 22 + (n3 - 0.5) * 16;
      let g = lerp(54, 80, n1) + (n2 - 0.5) * 18 + (n3 - 0.5) * 14;
      let b = lerp(38, 54, n1) + (n2 - 0.5) * 12 + (n3 - 0.5) * 10;
      const mossMask = smoothstep(clamp((n1 * 0.65 + n2 * 0.35 - 0.44) * 3.8, 0, 1));
      r = lerp(r, 72 + n3 * 28, mossMask * 0.85);
      g = lerp(g, 112 + n3 * 40, mossMask * 0.88);
      b = lerp(b, 46 + n3 * 18, mossMask * 0.82);

      for (let i = 0; i < leaves.length; i++) {
        const lf = leaves[i];
        let du = u - lf.u; if (du > 0.5) du -= 1; if (du < -0.5) du += 1;
        let dv = v - lf.v; if (dv > 0.5) dv -= 1; if (dv < -0.5) dv += 1;
        if (Math.abs(du) < 0.06 && Math.abs(dv) < 0.06) {
          const ca = Math.cos(lf.ang), sa = Math.sin(lf.ang);
          const lx = (du * ca + dv * sa) / lf.len, ly = (-du * sa + dv * ca) / lf.wid;
          if (lx * lx + ly * ly < 1.0) {
            const sh = 0.82 + (1.0 - Math.abs(ly)) * 0.28;
            r = lf.col[0] * sh; g = lf.col[1] * sh; b = lf.col[2] * sh;
          }
        }
      }
      const dither = (BAYER4[py & 3][px & 3] / 16.0 - 0.5) * 6.0;
      const idx = (py * W + px) * 4;
      data[idx]     = clamp(Math.round((r + dither) / 6) * 6, 0, 255);
      data[idx + 1] = clamp(Math.round((g + dither) / 5) * 5, 0, 255);
      data[idx + 2] = clamp(Math.round((b + dither) / 6) * 6, 0, 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Brighter sunlit daytime Pond Water Texture
export function createPondWaterTexture() {
  const W = 256, H = 256;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d"), img = ctx.createImageData(W, H), data = img.data;
  for (let py = 0; py < H; py++) {
    const v = py / H;
    for (let px = 0; px < W; px++) {
      const u = px / W;
      const n1 = createTileNoise(u, v, 6, 53, 97), n2 = createTileNoise(u, v, 16, 53, 97), n3 = createTileNoise(u, v, 32, 53, 97);
      const wave = Math.sin((u * 6 + n1 * 1.8) * Math.PI * 2) * 0.5 + 0.5;
      const glint = Math.pow(clamp(wave * n2 * 1.45, 0, 1), 2.8);
      const dither = (BAYER4[py & 3][px & 3] / 16.0 - 0.5) * 6.0;
      const idx = (py * W + px) * 4;
      data[idx]     = clamp(Math.round((46 + n1 * 32 + glint * 62 + dither) / 6) * 6, 0, 255);
      data[idx + 1] = clamp(Math.round((108 + n1 * 42 + n3 * 16 + glint * 72 + dither) / 5) * 5, 0, 255);
      data[idx + 2] = clamp(Math.round((122 + n1 * 40 + n3 * 16 + glint * 66 + dither) / 6) * 6, 0, 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}
