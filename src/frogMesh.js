/**
 * Parametric 3D frog mesh & geometry builder.
 * Generates torso, eye turrets & eyeballs, hind legs with webbed toes,
 * forelegs with front toes, rig weights (breathing, jaw, hind kick, fore reach),
 * and welded smooth vertex normals driven by body & stance sliders.
 */

import { smoothstep, clamp, lerp } from "./state.js";

export function buildFrogMesh(p) {
  const positions = [], uvs = [], rigs = [], indices = [];
  const bs = p.bodySize, sh = p.stanceHeight, ms = p.mouthSize, es = p.eyeSize;
  const al = p.armLength, hs = p.handSize, ll = p.legLength, ls = p.legSize;

  function scaleCurve(val, min, max, outMin, out1, outMax) {
    return val >= 1.0
      ? lerp(out1, outMax, clamp((val - 1.0) / (max - 1.0), 0, 1))
      : lerp(outMin, out1, clamp((val - min) / (1.0 - min), 0, 1));
  }

  // Ground clearance / standing height!
  // sh < 1 flattens down to a sploot; sh > 1 lifts the entire frog high onto tall legs!
  const standLift = sh >= 1.0 ? (sh - 1.0) * 0.46 : (sh - 1.0) * 0.24;
  const bellyLift = Math.max(0, (bs - 1.0) * 0.14) + standLift;
  const frontArmLift = (al - 1.0) * 0.13;

  function pushVert(x, y, z, u, v, r0, r1, r2, r3) {
    const idx = positions.length / 3;
    positions.push(x, y, z); uvs.push(u, v); rigs.push(r0 || 0, r1 || 0, r2 || 0, r3 || 0);
    return idx;
  }
  function addTri(a, b, c, flip) {
    if (flip) indices.push(a, c, b);
    else indices.push(a, b, c);
  }

  function addLoftedLimb(rawPts, segs, mirrorX, uvBounds, domeStart, domeEnd, squashBottom) {
    const { u0, u1, v0, v1 } = uvBounds;
    const pts = rawPts.map((pt) => ({ p: pt.p.slice(), rx: pt.rx, ry: pt.ry, v: pt.v, rig: pt.rig || [0, 0, 0, 0] }));
    if (domeStart && pts.length >= 2) {
      const p0 = pts[0], p1 = pts[1];
      let dx = p0.p[0] - p1.p[0], dy = p0.p[1] - p1.p[1], dz = p0.p[2] - p1.p[2];
      const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
      const rAvg = (p0.rx + p0.ry) * 0.5;
      pts.unshift(
        { p: [p0.p[0] + dx * rAvg * 0.80, p0.p[1] + dy * rAvg * 0.80, p0.p[2] + dz * rAvg * 0.80], rx: p0.rx * 0.42, ry: p0.ry * 0.42, v: p0.v, rig: p0.rig },
        { p: [p0.p[0] + dx * rAvg * 0.45, p0.p[1] + dy * rAvg * 0.45, p0.p[2] + dz * rAvg * 0.45], rx: p0.rx * 0.78, ry: p0.ry * 0.78, v: p0.v, rig: p0.rig }
      );
    }
    if (domeEnd && pts.length >= 2) {
      const pe = pts[pts.length - 1], pp = pts[pts.length - 2];
      let dx = pe.p[0] - pp.p[0], dy = pe.p[1] - pp.p[1], dz = pe.p[2] - pp.p[2];
      const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
      const rAvg = (pe.rx + pe.ry) * 0.5;
      pts.push(
        { p: [pe.p[0] + dx * rAvg * 0.45, pe.p[1] + dy * rAvg * 0.45, pe.p[2] + dz * rAvg * 0.45], rx: pe.rx * 0.78, ry: pe.ry * 0.78, v: pe.v, rig: pe.rig },
        { p: [pe.p[0] + dx * rAvg * 0.80, pe.p[1] + dy * rAvg * 0.80, pe.p[2] + dz * rAvg * 0.80], rx: pe.rx * 0.42, ry: pe.ry * 0.42, v: pe.v, rig: pe.rig }
      );
    }
    const nRings = pts.length, ringStarts = [], tangents = [];
    for (let i = 0; i < nRings; i++) {
      const prev = pts[Math.max(0, i - 1)].p, next = pts[Math.min(nRings - 1, i + 1)].p;
      let tx = next[0] - prev[0], ty = next[1] - prev[1], tz = next[2] - prev[2];
      const tl = Math.hypot(tx, ty, tz) || 1;
      tangents.push([tx / tl, ty / tl, tz / tl]);
    }
    let refUp = Math.abs(tangents[0][1]) > 0.92 ? [0, 0, 1] : [0, 1, 0], prevR = null;
    for (let i = 0; i < nRings; i++) {
      const T = tangents[i];
      let rx, ry, rz;
      if (!prevR) { rx = refUp[1] * T[2] - refUp[2] * T[1]; ry = refUp[2] * T[0] - refUp[0] * T[2]; rz = refUp[0] * T[1] - refUp[1] * T[0]; }
      else { const dot = prevR[0] * T[0] + prevR[1] * T[1] + prevR[2] * T[2]; rx = prevR[0] - dot * T[0]; ry = prevR[1] - dot * T[1]; rz = prevR[2] - dot * T[2]; }
      const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl; prevR = [rx, ry, rz];
      const ux = T[1] * rz - T[2] * ry, uy = T[2] * rx - T[0] * rz, uz = T[0] * ry - T[1] * rx;
      const pt = pts[i], vCoord = lerp(v0, v1, pt.v), rg = pt.rig;
      ringStarts.push(positions.length / 3);
      for (let j = 0; j <= segs; j++) {
        const frac = j / segs, ang = frac * Math.PI * 2.0, ca = Math.cos(ang), sa = Math.sin(ang);
        let vx = pt.p[0] + ca * pt.rx * rx + sa * pt.ry * ux;
        let vy = pt.p[1] + ca * pt.rx * ry + sa * pt.ry * uy;
        let vz = pt.p[2] + ca * pt.rx * rz + sa * pt.ry * uz;
        if (squashBottom && vy < 0.006) vy = 0.006;
        if (mirrorX) vx = -vx;
        pushVert(vx, vy, vz, lerp(u0, u1, frac), vCoord, rg[0], rg[1], rg[2], rg[3]);
      }
    }
    for (let i = 0; i < nRings - 1; i++) {
      const r0 = ringStarts[i], r1 = ringStarts[i + 1];
      for (let j = 0; j < segs; j++) { addTri(r0 + j, r0 + j + 1, r1 + j, mirrorX); addTri(r0 + j + 1, r1 + j + 1, r1 + j, mirrorX); }
    }
    if (domeStart) {
      const pt0 = pts[0], T0 = tangents[0], r0 = (pt0.rx + pt0.ry) * 0.35, rg = pt0.rig;
      let cx = pt0.p[0] - T0[0] * r0, cy = pt0.p[1] - T0[1] * r0, cz = pt0.p[2] - T0[2] * r0;
      if (squashBottom && cy < 0.006) cy = 0.006; if (mirrorX) cx = -cx;
      const center = pushVert(cx, cy, cz, (u0 + u1) * 0.5, v0, rg[0], rg[1], rg[2], rg[3]);
      const ring0 = ringStarts[0];
      for (let j = 0; j < segs; j++) addTri(center, ring0 + j + 1, ring0 + j, mirrorX);
    }
    if (domeEnd) {
      const pte = pts[nRings - 1], Te = tangents[nRings - 1], re = (pte.rx + pte.ry) * 0.35, rg = pte.rig;
      let cx = pte.p[0] + Te[0] * re, cy = pte.p[1] + Te[1] * re, cz = pte.p[2] + Te[2] * re;
      if (squashBottom && cy < 0.006) cy = 0.006; if (mirrorX) cx = -cx;
      const center = pushVert(cx, cy, cz, (u0 + u1) * 0.5, v1, rg[0], rg[1], rg[2], rg[3]);
      const ringE = ringStarts[nRings - 1];
      for (let j = 0; j < segs; j++) addTri(center, ringE + j, ringE + j + 1, mirrorX);
    }
  }

  const baseStations = [
    [0.00,  1.15, 0.49, 0.030, 0.028, 0.022, 0.0, 0.000, 0.00],
    [0.04,  1.08, 0.49, 0.185, 0.088, 0.072, 0.0, 0.018, 0.00],
    [0.10,  0.97, 0.51, 0.305, 0.140, 0.112, 0.0, 0.028, 0.08],
    [0.18,  0.82, 0.53, 0.405, 0.192, 0.158, 0.0, 0.030, 0.25],
    [0.27,  0.65, 0.55, 0.478, 0.242, 0.208, 0.1, 0.026, 0.72],
    [0.36,  0.46, 0.54, 0.500, 0.252, 0.258, 0.2, 0.014, 1.00],
    [0.44,  0.28, 0.52, 0.495, 0.268, 0.288, 0.5, 0.000, 0.80],
    [0.53,  0.09, 0.50, 0.545, 0.312, 0.305, 0.8, 0.000, 0.44],
    [0.62, -0.10, 0.47, 0.610, 0.352, 0.335, 1.0, 0.000, 0.25],
    [0.71, -0.28, 0.44, 0.625, 0.365, 0.345, 1.0, 0.000, 0.15],
    [0.79, -0.46, 0.40, 0.585, 0.375, 0.320, 0.9, 0.000, 0.08],
    [0.86, -0.63, 0.34, 0.515, 0.310, 0.265, 0.5, 0.000, 0.00],
    [0.92, -0.78, 0.27, 0.405, 0.225, 0.195, 0.2, 0.000, 0.00],
    [0.97, -0.90, 0.20, 0.255, 0.135, 0.115, 0.0, 0.000, 0.00],
    [1.00, -0.96, 0.17, 0.085, 0.055, 0.045, 0.0, 0.000, 0.00]
  ];

  // Vertical squash & lateral spread when splooting low (sh < 1)
  const splootT = sh < 1.0 ? clamp((sh - 0.10) / 0.90, 0, 1) : 1.0;
  const splootY = lerp(0.55, 1.0, splootT);
  const splootX = lerp(1.24, 1.0, splootT);

  const torsoStations = baseStations.map(([t, z0, yC0, rx0, ryT0, ryB0, ridge, jaw0, breath]) => {
    const trunkW = smoothstep(clamp((t - 0.18) / 0.35, 0, 1));
    const headW = 1.0 - smoothstep(clamp((t - 0.05) / 0.40, 0, 1));
    const bodyScale = lerp(lerp(1.0, bs, 0.58), bs, trunkW);
    return [
      t,
      z0 * lerp(1.0, bs, 0.38) + (ms - 1.0) * 0.19 * headW,
      Math.max(0.07, yC0 * splootY + bellyLift + frontArmLift * (1.0 - t)),
      rx0 * bodyScale * lerp(1.0, ms, headW * 0.58) * splootX,
      ryT0 * bodyScale * splootY * lerp(1.0, ms, headW * 0.18),
      ryB0 * bodyScale * splootY * lerp(1.0, ms, headW * 0.36),
      ridge, jaw0 * ms, breath
    ];
  });

  const torsoSegs = 16, torsoRings = [];
  for (let i = 0; i < torsoStations.length; i++) {
    const [t, z, yC, rx, ryT, ryB, ridgeAmt, jawIndent, breathAmt] = torsoStations[i];
    torsoRings.push(positions.length / 3);
    for (let j = 0; j <= torsoSegs; j++) {
      const theta = (j / torsoSegs - 0.5) * Math.PI * 2.0;
      const c = Math.cos(theta), s = Math.sin(theta), absTheta = Math.abs(theta);
      let yLocal = c * (c >= 0 ? ryT : ryB), xLocal = s * rx;
      if (ridgeAmt > 0 && c > 0) {
        const ridge = Math.exp(-Math.pow((absTheta - 0.68) / 0.22, 2));
        yLocal += ridge * 0.024 * ridgeAmt - Math.exp(-Math.pow(absTheta / 0.22, 2)) * 0.010 * ridgeAmt;
        xLocal += Math.sign(s) * ridge * 0.018 * ridgeAmt;
      }
      if (c < -0.55 && t > 0.55 && t < 0.92) yLocal = lerp(yLocal, -ryB * 0.84, smoothstep((-c - 0.55) / 0.45) * 0.55);
      if (jawIndent > 0) {
        xLocal -= Math.sign(s) * Math.exp(-Math.pow((absTheta - 1.88) / 0.22, 2)) * jawIndent;
        xLocal += Math.sign(s) * Math.exp(-Math.pow((absTheta - 1.56) / 0.24, 2)) * jawIndent * 0.68;
      }
      if (t >= 0.15 && t <= 0.38) {
        const brow = Math.exp(-Math.pow((t - 0.265) / 0.075, 2)) * Math.exp(-Math.pow((absTheta - 0.56) / 0.30, 2));
        yLocal += brow * 0.068 * scaleCurve(es, 0.15, 4.00, 0.55, 0.87, 1.65);
        xLocal += Math.sign(s) * brow * 0.025;
      }
      const vBreath = (breathAmt > 0 && c < 0.15) ? breathAmt * smoothstep(clamp((-c + 0.15) / 1.15, 0, 1)) : 0;
      const vJaw = (t < 0.34 && absTheta > 1.82) ? smoothstep(clamp((0.34 - t) / 0.30, 0, 1)) * smoothstep(clamp((absTheta - 1.82) / 0.65, 0, 1)) : 0;
      pushVert(xLocal, Math.max(0.014, yC + yLocal), z, 0.325 + (theta / Math.PI) * 0.318, lerp(0.015, 0.985, t), vBreath, vJaw, 0, 0);
    }
  }
  for (let i = 0; i < torsoStations.length - 1; i++) {
    const r0 = torsoRings[i], r1 = torsoRings[i + 1];
    for (let j = 0; j < torsoSegs; j++) { addTri(r0 + j, r0 + j + 1, r1 + j, false); addTri(r0 + j + 1, r1 + j + 1, r1 + j, false); }
  }
  const s0 = torsoStations[0], sL = torsoStations[torsoStations.length - 1];
  const snoutC = pushVert(0, s0[2], s0[1] + 0.018, 0.325, 0.008, 0, 0, 0, 0);
  for (let j = 0; j < torsoSegs; j++) addTri(snoutC, torsoRings[0] + j + 1, torsoRings[0] + j, false);
  const rumpC = pushVert(0, sL[2], sL[1] - 0.018, 0.325, 0.992, 0, 0, 0, 0);
  const rLast = torsoRings[torsoStations.length - 1];
  for (let j = 0; j < torsoSegs; j++) addTri(rumpC, rLast + j, rLast + j + 1, false);

  // EYES
  const eyeStation = torsoStations[4];
  function addEyeAssembly(side) {
    const ex = side * (eyeStation[3] * 0.575);
    const ey = eyeStation[2] + eyeStation[4] * 0.94 + (es - 1.0) * 0.068;
    const ez = eyeStation[1] + 0.015;
    const tLat = 7, tLon = 12, baseIdx = positions.length / 3;
    for (let i = 0; i <= tLat; i++) {
      const fracI = i / tLat, phi = fracI * Math.PI * 0.88;
      const skirtFlare = Math.pow(clamp((fracI - 0.55) / 0.45, 0, 1), 1.6) * 0.055 * es;
      for (let j = 0; j <= tLon; j++) {
        const th = (j / tLon) * Math.PI * 2.0;
        let lx = Math.sin(phi) * Math.cos(th) * (0.148 * es + skirtFlare);
        let ly = Math.cos(phi) * 0.132 * es - skirtFlare * 0.35;
        let lz = Math.sin(phi) * Math.sin(th) * (0.172 * es + skirtFlare * 0.8);
        const outDir = lx * side * 0.80 + lz * 0.52;
        if (outDir > 0.025 * es && Math.abs(ly) < 0.095 * es) { const pull = (outDir - 0.025 * es) * 0.58; lx -= side * pull * 0.72; lz -= pull * 0.44; }
        if (ly > 0.05 * es && outDir > 0.0) { lx += side * 0.018 * es; lz += 0.012 * es; }
        pushVert(ex + lx, ey + ly, ez + lz, 0.325 + side * (0.14 + Math.cos(th) * 0.035), 0.265 + Math.sin(th) * 0.035, 0, 0, 0, 0);
      }
    }
    const stride = tLon + 1;
    for (let i = 0; i < tLat; i++) for (let j = 0; j < tLon; j++) { const a = baseIdx + i * stride + j; addTri(a, a + 1, a + stride, false); addTri(a + 1, a + stride + 1, a + stride, false); }

    const aimX = side * 0.78, aimY = 0.18, aimZ = 0.58, aimL = Math.hypot(aimX, aimY, aimZ);
    const fX = aimX / aimL, fY = aimY / aimL, fZ = aimZ / aimL;
    let rX = fZ, rZ = -fX; const rL = Math.hypot(rX, rZ) || 1; rX /= rL; rZ /= rL;
    const uX = fY * rZ, uY = fZ * rX - fX * rZ, uZ = -fY * rX;
    const bx = ex + fX * 0.034 * es, by = ey + fY * 0.020 * es + 0.008 * es, bz = ez + fZ * 0.034 * es, eyeR = 0.110 * es;
    const eLat = 8, eLon = 12, eyeBase = positions.length / 3;
    for (let i = 0; i <= eLat; i++) {
      const alpha = (i / eLat) * Math.PI, ca = Math.cos(alpha), sa = Math.sin(alpha);
      for (let j = 0; j <= eLon; j++) {
        const beta = (j / eLon) * Math.PI * 2.0, cb = Math.cos(beta), sb = Math.sin(beta);
        const nx = fX * ca + (rX * cb + uX * sb) * sa, ny = fY * ca + (uY * sb) * sa, nz = fZ * ca + (rZ * cb + uZ * sb) * sa;
        const projR = Math.min(alpha / (Math.PI * 0.50), 0.98);
        pushVert(bx + nx * eyeR, by + ny * eyeR, bz + nz * eyeR, 0.9125 + cb * projR * 0.082, 0.78 - sb * projR * 0.205, 0, 0, 0, 0);
      }
    }
    const eStride = eLon + 1;
    for (let i = 0; i < eLat; i++) for (let j = 0; j < eLon; j++) { const a = eyeBase + i * eStride + j; addTri(a, a + eStride, a + 1, false); addTri(a + 1, a + eStride, a + eStride + 1, false); }
  }
  addEyeAssembly(1); addEyeAssembly(-1);

  // HIND LEGS (unfold cleanly downward when Stance Height rises so webbed feet stay planted on y = 0!)
  const limbUV = { u0: 0.66, u1: 0.99, v0: 0.01, v1: 0.54 }, toeUV = { u0: 0.68, u1: 0.97, v0: 0.36, v1: 0.55 };
  const hipStation = torsoStations[11];
  const hipBaseX = hipStation[3] * 0.36;
  const hipBaseY = Math.max(0.14, hipStation[2] - 0.06);
  const hipBaseZ = hipStation[1];
  const bodyOutX = (bs - 1.0) * 0.26;
  const tallFactor = Math.max(0, standLift);

  const kneeX = Math.max(hipBaseX + 0.20, 0.74 + bodyOutX + (ll - 1.0) * 0.16 - tallFactor * 0.14);
  const kneeY = Math.max(0.18, 0.40 * splootY + Math.max(0, (bs - 1.0) * 0.12) + standLift * 0.92 + (ll - 1.0) * 0.11);
  const kneeZ = hipBaseZ + 0.61 * ll - tallFactor * 0.12;

  const ankleX = Math.max(hipBaseX + 0.12, 0.53 + bodyOutX * 0.78 + (ll - 1.0) * 0.06);
  const ankleY = Math.max(0.075, 0.11 * scaleCurve(ls, 0.15, 3.80, 0.65, 0.94, 1.45) + tallFactor * 0.48);
  const ankleZ = hipBaseZ - 0.15 - (ll - 1.0) * 0.22 + tallFactor * 0.14;

  const footX = ankleX + 0.27 * scaleCurve(ll, 0.15, 3.60, 0.52, 0.91, 1.55);
  const footZ = ankleZ + 0.62 * ll;

  function addHindLeg(mirrorX) {
    addLoftedLimb([
      { p: [hipBaseX, hipBaseY, hipBaseZ], rx: 0.16 * ls, ry: 0.16 * ls, v: 0.00, rig: [0,0,0.00,0] },
      { p: [lerp(hipBaseX, kneeX, 0.34), lerp(hipBaseY, kneeY, 0.28), lerp(hipBaseZ, kneeZ, 0.22)], rx: 0.22 * ls, ry: 0.21 * ls, v: 0.22, rig: [0,0,0.12,0] },
      { p: [lerp(hipBaseX, kneeX, 0.66), lerp(hipBaseY, kneeY, 0.62), lerp(hipBaseZ, kneeZ, 0.52)], rx: 0.23 * ls, ry: 0.21 * ls, v: 0.52, rig: [0,0,0.28,0] },
      { p: [lerp(hipBaseX, kneeX, 0.90), lerp(hipBaseY, kneeY, 0.92), lerp(hipBaseZ, kneeZ, 0.82)], rx: 0.20 * ls, ry: 0.18 * ls, v: 0.80, rig: [0,0,0.42,0] },
      { p: [kneeX, kneeY, kneeZ], rx: 0.15 * ls, ry: 0.14 * ls, v: 1.00, rig: [0,0,0.50,0] }
    ], 10, mirrorX, limbUV, true, true, false);

    addLoftedLimb([
      { p: [kneeX - 0.01, kneeY - 0.02, kneeZ - 0.03], rx: 0.145 * ls, ry: 0.135 * ls, v: 0.00, rig: [0,0,0.50,0] },
      { p: [lerp(kneeX, ankleX, 0.18) + 0.04, lerp(kneeY, ankleY, 0.26), lerp(kneeZ, ankleZ, 0.28)], rx: 0.168 * ls, ry: 0.148 * ls, v: 0.28, rig: [0,0,0.62,0] },
      { p: [lerp(kneeX, ankleX, 0.50) + 0.03, lerp(kneeY, ankleY, 0.56), lerp(kneeZ, ankleZ, 0.58)], rx: 0.148 * ls, ry: 0.128 * ls, v: 0.58, rig: [0,0,0.74,0] },
      { p: [lerp(kneeX, ankleX, 0.82), lerp(kneeY, ankleY, 0.84), lerp(kneeZ, ankleZ, 0.84)], rx: 0.110 * ls, ry: 0.098 * ls, v: 0.84, rig: [0,0,0.84,0] },
      { p: [ankleX, ankleY, ankleZ], rx: 0.088 * ls, ry: 0.078 * ls, v: 1.00, rig: [0,0,0.90,0] }
    ], 10, mirrorX, limbUV, true, true, true);

    const footScale = scaleCurve(ls, 0.15, 3.80, 0.42, 0.97, 2.25);
    addLoftedLimb([
      { p: [ankleX + 0.01, Math.max(0.068, ankleY - 0.012), ankleZ + 0.02], rx: 0.082 * ls, ry: 0.068 * ls, v: 0.00, rig: [0,0,0.90,0] },
      { p: [lerp(ankleX, footX, 0.36), lerp(ankleY, 0.042, 0.42), lerp(ankleZ, footZ, 0.34)], rx: 0.080 * ls, ry: 0.052 * ls, v: 0.34, rig: [0,0,0.94,0] },
      { p: [lerp(ankleX, footX, 0.72), lerp(ankleY, 0.040, 0.82), lerp(ankleZ, footZ, 0.68)], rx: 0.090 * footScale, ry: 0.044 * footScale, v: 0.70, rig: [0,0,0.98,0] },
      { p: [footX, 0.040, footZ], rx: 0.112 * footScale, ry: 0.040 * footScale, v: 1.00, rig: [0,0,1.00,0] }
    ], 8, mirrorX, limbUV, true, true, true);

    const toeLenScale = scaleCurve(ll, 0.15, 3.60, 0.45, 0.96, 1.95) * scaleCurve(ls, 0.15, 3.80, 0.58, 0.97, 1.70);
    const hindToeOffsets = [
      [-0.08, 0.02, -0.13, 0.15, -0.16, 0.29, 0.032], [-0.03, 0.04, -0.01, 0.23, 0.01, 0.45, 0.034],
      [ 0.02, 0.04,  0.11, 0.27,  0.21, 0.53, 0.036], [ 0.06, 0.01,  0.21, 0.17, 0.36, 0.34, 0.033],
      [ 0.07,-0.04,  0.21, 0.04,  0.35, 0.10, 0.029]
    ];
    const webPts = [];
    for (let t = 0; t < hindToeOffsets.length; t++) {
      const [obx, obz, omx, omz, otx, otz, r0] = hindToeOffsets[t];
      const bx = footX + obx * footScale, bz = footZ + obz * footScale;
      const mx = footX + omx * toeLenScale, mz = footZ + omz * toeLenScale;
      const tx = footX + otx * toeLenScale, tz = footZ + otz * toeLenScale, r = r0 * footScale;
      addLoftedLimb([
        { p: [bx, 0.036, bz], rx: r * 1.18, ry: r * 0.85, v: 0.00, rig: [0,0,1,0] },
        { p: [mx, 0.030, mz], rx: r * 0.92, ry: r * 0.74, v: 0.48, rig: [0,0,1,0] },
        { p: [lerp(mx, tx, 0.76), 0.024, lerp(mz, tz, 0.76)], rx: r * 0.74, ry: r * 0.60, v: 0.82, rig: [0,0,1,0] },
        { p: [tx, 0.024, tz], rx: r * 0.98, ry: r * 0.70, v: 1.00, rig: [0,0,1,0] }
      ], 6, mirrorX, toeUV, true, true, true);
      webPts.push({ base: [bx, 0.022, bz], outer: [lerp(bx, tx, 0.64), 0.018, lerp(bz, tz, 0.64)] });
    }
    for (let t = 0; t < webPts.length - 1; t++) {
      const A = webPts[t], B = webPts[t + 1];
      const bMidX = (A.base[0] + B.base[0]) * 0.5, bMidZ = (A.base[2] + B.base[2]) * 0.5;
      const oMidX = lerp((A.outer[0] + B.outer[0]) * 0.5, bMidX, 0.22), oMidZ = lerp((A.outer[2] + B.outer[2]) * 0.5, bMidZ, 0.22);
      const xB = mirrorX ? -bMidX : bMidX, xA = mirrorX ? -A.outer[0] : A.outer[0], xOM = mirrorX ? -oMidX : oMidX, xB2 = mirrorX ? -B.outer[0] : B.outer[0];
      const v0 = pushVert(xB, 0.022, bMidZ, 0.73, 0.59, 0,0,1,0), v1 = pushVert(xA, 0.018, A.outer[2], 0.67, 0.94, 0,0,1,0), v2 = pushVert(xOM, 0.016, oMidZ, 0.73, 0.88, 0,0,1,0), v3 = pushVert(xB2, 0.018, B.outer[2], 0.80, 0.94, 0,0,1,0);
      addTri(v0, v2, v1, mirrorX); addTri(v0, v3, v2, mirrorX);
      const u0 = pushVert(xB, 0.016, bMidZ, 0.73, 0.59, 0,0,1,0), u1 = pushVert(xA, 0.013, A.outer[2], 0.67, 0.94, 0,0,1,0), u2 = pushVert(xOM, 0.012, oMidZ, 0.73, 0.88, 0,0,1,0), u3 = pushVert(xB2, 0.013, B.outer[2], 0.80, 0.94, 0,0,1,0);
      addTri(u0, u1, u2, mirrorX); addTri(u0, u2, u3, mirrorX);
    }
  }
  addHindLeg(false); addHindLeg(true);

  // FORELEGS (push straight down as supporting legs when Stance Height rises!)
  const shStation = torsoStations[6];
  const shX = shStation[3] * 0.44;
  const shY = Math.max(0.18, shStation[2] - 0.08);
  const shZ = shStation[1] - 0.06;

  const elbowSpread = scaleCurve(sh, 0.10, 3.80, 1.24, 1.03, 0.66);
  const elbowX = shX + (0.43 + bodyOutX * 0.65) * scaleCurve(al, 0.15, 3.60, 0.45, 0.93, 1.95) * elbowSpread;
  const elbowY = Math.max(0.10, lerp(0.06, shY, 0.58));
  const elbowZ = shZ - 0.10 * al + tallFactor * 0.08;

  const palmX = Math.max(shX + 0.08, 0.46 + bodyOutX * 0.55 + (al - 1.0) * 0.14 - tallFactor * 0.06);
  const palmZ = shZ + 0.31 * al + (ms - 1.0) * 0.05;

  function addForeLeg(mirrorX) {
    const armThick = scaleCurve(bs, 0.20, 3.40, 0.52, 0.96, 1.70);
    addLoftedLimb([
      { p: [shX, shY, shZ], rx: 0.115 * armThick, ry: 0.115 * armThick, v: 0.00, rig: [0,0,0,0.00] },
      { p: [lerp(shX, elbowX, 0.48), lerp(shY, elbowY, 0.26), lerp(shZ, elbowZ, 0.38)], rx: 0.112 * armThick, ry: 0.108 * armThick, v: 0.18, rig: [0,0,0,0.18] },
      { p: [lerp(shX, elbowX, 0.85), lerp(shY, elbowY, 0.66), lerp(shZ, elbowZ, 0.82)], rx: 0.104 * armThick, ry: 0.098 * armThick, v: 0.36, rig: [0,0,0,0.36] },
      { p: [elbowX, elbowY, elbowZ], rx: 0.104 * armThick, ry: 0.098 * armThick, v: 0.48, rig: [0,0,0,0.50] },
      { p: [lerp(elbowX, palmX, 0.18), lerp(elbowY, 0.042, 0.30), lerp(elbowZ, palmZ, 0.22)], rx: 0.102 * armThick, ry: 0.092 * armThick, v: 0.62, rig: [0,0,0,0.68] },
      { p: [lerp(elbowX, palmX, 0.56), lerp(elbowY, 0.042, 0.66), lerp(elbowZ, palmZ, 0.58)], rx: 0.090 * armThick, ry: 0.078 * armThick, v: 0.78, rig: [0,0,0,0.84] },
      { p: [lerp(elbowX, palmX, 0.88), lerp(elbowY, 0.056, 0.90), lerp(elbowZ, palmZ, 0.86)], rx: 0.078 * scaleCurve(hs, 0.15, 4.00, 0.50, 0.98, 2.00), ry: 0.055, v: 0.90, rig: [0,0,0,0.95] },
      { p: [palmX, 0.040, palmZ], rx: 0.102 * hs, ry: 0.040 * scaleCurve(hs, 0.15, 4.00, 0.48, 0.94, 1.80), v: 1.00, rig: [0,0,0,1.00] }
    ], 9, mirrorX, limbUV, true, true, true);

    const frontToeOffsets = [
      [-0.07, 0.00, -0.15, 0.04, -0.22, 0.09, 0.030], [-0.03, 0.03, -0.05, 0.14, -0.07, 0.25, 0.031],
      [ 0.03, 0.03,  0.06, 0.15,  0.10, 0.29, 0.032], [ 0.07,-0.01,  0.15, 0.07,  0.22, 0.15, 0.029]
    ];
    for (let t = 0; t < frontToeOffsets.length; t++) {
      const [obx, obz, omx, omz, otx, otz, r0] = frontToeOffsets[t];
      const bx = palmX + obx * hs, bz = palmZ + obz * hs, mx = palmX + omx * hs, mz = palmZ + omz * hs, tx = palmX + otx * hs, tz = palmZ + otz * hs;
      const r = r0 * scaleCurve(hs, 0.15, 4.00, 0.42, 0.95, 2.15);
      addLoftedLimb([
        { p: [bx, 0.034, bz], rx: r * 1.15, ry: r * 0.82, v: 0.00, rig: [0,0,0,1] },
        { p: [mx, 0.028, mz], rx: r * 0.90, ry: r * 0.72, v: 0.50, rig: [0,0,0,1] },
        { p: [lerp(mx, tx, 0.76), 0.022, lerp(mz, tz, 0.76)], rx: r * 0.74, ry: r * 0.60, v: 0.82, rig: [0,0,0,1] },
        { p: [tx, 0.023, tz], rx: r * 0.98, ry: r * 0.70, v: 1.00, rig: [0,0,0,1] }
      ], 6, mirrorX, toeUV, true, true, true);
    }
  }
  addForeLeg(false); addForeLeg(true);

  const normals = new Float32Array(positions.length);
  for (let i = 0; i < indices.length; i += 3) {
    const i0 = indices[i] * 3, i1 = indices[i + 1] * 3, i2 = indices[i + 2] * 3;
    const ax = positions[i0], ay = positions[i0 + 1], az = positions[i0 + 2];
    const e1x = positions[i1] - ax, e1y = positions[i1 + 1] - ay, e1z = positions[i1 + 2] - az;
    const e2x = positions[i2] - ax, e2y = positions[i2 + 1] - ay, e2z = positions[i2 + 2] - az;
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    normals[i0] += nx; normals[i0 + 1] += ny; normals[i0 + 2] += nz;
    normals[i1] += nx; normals[i1 + 1] += ny; normals[i1 + 2] += nz;
    normals[i2] += nx; normals[i2 + 1] += ny; normals[i2 + 2] += nz;
  }
  const posMap = new Map();
  for (let i = 0; i < positions.length; i += 3) {
    const key = Math.round(positions[i] * 2000) + "," + Math.round(positions[i + 1] * 2000) + "," + Math.round(positions[i + 2] * 2000);
    let acc = posMap.get(key); if (!acc) { acc = [0, 0, 0]; posMap.set(key, acc); }
    acc[0] += normals[i]; acc[1] += normals[i + 1]; acc[2] += normals[i + 2];
  }
  for (let i = 0; i < positions.length; i += 3) {
    const key = Math.round(positions[i] * 2000) + "," + Math.round(positions[i + 1] * 2000) + "," + Math.round(positions[i + 2] * 2000);
    const acc = posMap.get(key), len = Math.hypot(acc[0], acc[1], acc[2]) || 1;
    normals[i] = acc[0] / len; normals[i + 1] = acc[1] / len; normals[i + 2] = acc[2] / len;
  }
  return {
    positions: new Float32Array(positions),
    normals,
    uvs: new Float32Array(uvs),
    rigs: new Float32Array(rigs),
    indices: new Uint16Array(indices)
  };
}
