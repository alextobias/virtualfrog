/**
 * Matrix math utilities and WebGL PS2 renderer:
 * - 6 GLSL shader programs (frog Gouraud/spec/rig, scrolling ground/water ripples,
 *   environment props, soft contact shadow, skybox backdrop, 4x4 Bayer 240p post pass)
 * - 240p offscreen framebuffer with nearest-neighbor upscaling
 * - Geometry & texture upload helpers
 */

import { smoothstep, clamp, lerp } from "./state.js";
import { updateFrogTextureCanvas, createForestFloorTexture, createPondWaterTexture } from "./textures.js";
import { buildFrogMesh } from "./frogMesh.js";
import { ENV_PALETTES, buildForestChunkMesh, buildLilyChunkMesh } from "./environments.js";

export function mat4Perspective(fovRad, aspect, near, far, offsetNDCX) {
  const f = 1.0 / Math.tan(fovRad * 0.5), nf = 1.0 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    -(offsetNDCX || 0), 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0
  ]);
}

export function mat4LookAt(eye, target, up) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  const zl = Math.hypot(zx, zy, zz) || 1; zx /= zl; zy /= zl; zz /= zl;
  let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
  const xl = Math.hypot(xx, xy, xz) || 1; xx /= xl; xy /= xl; xz /= xl;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  return new Float32Array([
    xx, yx, zx, 0,
    xy, yy, zy, 0,
    xz, yz, zz, 0,
    -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
    -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
    -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
    1
  ]);
}

export function createPs2Renderer(canvas, initialState) {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, preserveDrawingBuffer: true });
  if (!gl) return null;

  function compileShader(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }

  function createProgram(vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compileShader(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }

  const frogProg = createProgram(
    `attribute vec3 aPos; attribute vec3 aNormal; attribute vec2 aUV; attribute vec4 aRig;
     uniform mat4 uProj; uniform mat4 uView; uniform float uTime; uniform vec3 uFrogPos;
     uniform float uFrogPitch; uniform vec2 uSquash; uniform float uCroakAmt; uniform float uHindKick; uniform float uForeReach;
     uniform float uAmbientBoost;
     varying vec2 vUV; varying vec3 vNormal; varying vec3 vWorldPos; varying vec3 vGouraud;
     void main() {
       vec3 pos = aPos; vec3 N = normalize(aNormal);
       float idleBreath = pow(max(0.0, sin(uTime * 2.9) * 0.5 + 0.5), 1.8) * 0.032;
       float croakVib = uCroakAmt * (0.145 + sin(uTime * 52.0) * 0.022);
       pos += N * (idleBreath + croakVib) * aRig.x;
       pos.y -= uCroakAmt * 0.085 * aRig.y;
       pos.y += sin(uTime * 1.45) * 0.004 * smoothstep(0.25, 0.75, aPos.y);
       if (uHindKick > 0.001 && aRig.z > 0.001) {
         float k = uHindKick * aRig.z; pos.z -= k * 0.92; pos.y -= k * 0.24 * smoothstep(0.3, 1.0, aRig.z); pos.x *= 1.0 - k * 0.14;
       }
       if (uForeReach > 0.001 && aRig.w > 0.001) { float f = uForeReach * aRig.w; pos.z += f * 0.24; pos.y += f * 0.12; }
       pos.x *= uSquash.x; pos.z *= uSquash.x; pos.y *= uSquash.y;
       float cp = cos(uFrogPitch), sp = sin(uFrogPitch);
       vec3 rel = pos - vec3(0.0, 0.38, 0.0);
       pos = vec3(rel.x, rel.y * cp - rel.z * sp + 0.38, rel.y * sp + rel.z * cp);
       N = normalize(vec3(N.x, N.y * cp - N.z * sp, N.y * sp + N.z * cp));
       vec3 worldPos = pos + uFrogPos;
       vec3 amb = mix(vec3(0.20, 0.22, 0.24), vec3(0.38, 0.42, 0.36), N.y * 0.5 + 0.5) * uAmbientBoost;
       vGouraud = amb + vec3(0.98,0.96,0.88)*max(dot(N,normalize(vec3(0.55,0.82,0.62))),0.0)*0.90
                      + vec3(0.48,0.60,0.68)*max(dot(N,normalize(vec3(-0.72,0.28,-0.48))),0.0)*0.40
                      + vec3(0.30,0.32,0.26)*max(dot(N,normalize(vec3(0.10,-0.95,0.20))),0.0)*0.26;
       vUV = aUV; vNormal = N; vWorldPos = worldPos;
       gl_Position = uProj * uView * vec4(worldPos, 1.0);
     }`,
    `precision mediump float;
     uniform sampler2D uTex; uniform vec3 uCamPos; uniform vec3 uFogCol; uniform float uFogDensity; uniform float uFrogBaseY;
     varying vec2 vUV; varying vec3 vNormal; varying vec3 vWorldPos; varying vec3 vGouraud;
     void main() {
       vec4 tex = texture2D(uTex, vUV); vec3 N = normalize(vNormal); vec3 V = normalize(uCamPos - vWorldPos);
       float gloss = tex.a; vec3 H1 = normalize(normalize(vec3(0.55,0.82,0.62)) + V);
       float spec = pow(max(dot(N, H1), 0.0), mix(10.0, 58.0, gloss)) * gloss * 0.55;
       float rim = pow(1.0 - max(dot(N, V), 0.0), 3.2) * (0.10 + gloss * 0.16);
       float groundAO = mix(0.72, 1.0, smoothstep(0.0, 0.22, max(0.0, vWorldPos.y - uFrogBaseY)));
       vec3 col = tex.rgb * vGouraud * groundAO + vec3(0.96,0.98,0.92)*spec + vec3(0.54,0.68,0.62)*rim;
       if (uFogDensity > 0.001) { col = mix(col, uFogCol, clamp((length(uCamPos - vWorldPos) - 5.8) * uFogDensity, 0.0, 0.85)); }
       gl_FragColor = vec4(col, 1.0);
     }`
  );

  const groundProg = createProgram(
    `attribute vec3 aPos; attribute vec2 aUV; uniform mat4 uProj; uniform mat4 uView; uniform vec2 uCenterXZ;
     varying vec2 vWorldXZ; varying vec3 vWorldPos;
     void main() { vec3 wp = vec3(aPos.x + uCenterXZ.x, aPos.y, aPos.z + uCenterXZ.y); vWorldPos = wp; vWorldXZ = wp.xz; gl_Position = uProj * uView * vec4(wp, 1.0); }`,
    `precision mediump float;
     uniform sampler2D uTex; uniform vec3 uCamPos; uniform vec3 uFogCol; uniform float uTileScale;
     uniform float uIsWater; uniform float uTime; uniform vec2 uRippleXZ; uniform float uRippleAge;
     varying vec2 vWorldXZ; varying vec3 vWorldPos;
     void main() {
       vec2 uv = vWorldXZ * uTileScale;
       if (uIsWater > 0.5) uv += vec2(sin(vWorldXZ.y * 0.7 + uTime * 0.9) * 0.02, uTime * 0.035);
       vec3 col = texture2D(uTex, uv).rgb;
       if (uIsWater > 0.5) {
         float rDist = length(vWorldXZ - uRippleXZ);
         float idleRing = smoothstep(0.08, 0.0, abs(rDist - (1.42 + mod(uTime * 0.35, 0.45)))) * 0.20;
         float splashR = uRippleAge * 2.8, splashFade = clamp(1.0 - uRippleAge * 0.85, 0.0, 1.0);
         float splash = smoothstep(0.14, 0.0, abs(rDist - splashR)) * splashFade * 0.58
                      + smoothstep(0.12, 0.0, abs(rDist - max(0.0, splashR - 0.32))) * splashFade * 0.34;
         col += vec3(0.68, 0.84, 0.86) * (idleRing + splash);
       }
       gl_FragColor = vec4(mix(col, uFogCol, smoothstep(4.5, 13.5, length(uCamPos - vWorldPos))), 1.0);
     }`
  );

  const propProg = createProgram(
    `attribute vec3 aPos; attribute vec3 aNormal; attribute vec3 aColor;
     uniform mat4 uProj; uniform mat4 uView; uniform vec3 uOffset; uniform float uBobAmp; uniform float uTime;
     varying vec3 vCol; varying vec3 vWorldPos;
     void main() {
       vec3 wp = aPos + uOffset;
       if (uBobAmp > 0.001) wp.y += sin(uTime * 1.9 + wp.x * 0.8 + wp.z * 0.7) * uBobAmp;
       vec3 N = normalize(aNormal);
       vec3 light = vec3(0.44,0.48,0.46) + vec3(0.92,0.90,0.82)*max(dot(N,normalize(vec3(0.55,0.82,0.62))),0.0)*0.78
                  + vec3(0.42,0.54,0.60)*max(dot(N,normalize(vec3(-0.65,0.35,-0.50))),0.0)*0.30;
       vCol = aColor * light; vWorldPos = wp; gl_Position = uProj * uView * vec4(wp, 1.0);
     }`,
    `precision mediump float; uniform vec3 uCamPos; uniform vec3 uFogCol; varying vec3 vCol; varying vec3 vWorldPos;
     void main() { gl_FragColor = vec4(mix(vCol, uFogCol, smoothstep(4.5, 13.5, length(uCamPos - vWorldPos))), 1.0); }`
  );

  const shadowProg = createProgram(
    `attribute vec3 aPos; attribute vec2 aUV; uniform mat4 uProj; uniform mat4 uView; uniform vec3 uShadowPos; uniform float uShadowScale;
     varying vec2 vUV; void main() { vUV = aUV; gl_Position = uProj * uView * vec4(aPos.x*uShadowScale+uShadowPos.x, uShadowPos.y, aPos.z*uShadowScale+uShadowPos.z, 1.0); }`,
    `precision mediump float; uniform float uOpacity; varying vec2 vUV;
     void main() {
       vec2 p = vUV * 2.0 - 1.0;
       float alpha = (smoothstep(0.72, 0.10, length(p * vec2(1.05, 1.08))) * 0.50 + smoothstep(1.00, 0.18, length(p * vec2(0.88, 0.96))) * 0.30) * uOpacity;
       if (alpha < 0.01) discard;
       gl_FragColor = vec4(0.02, 0.03, 0.02, alpha);
     }`
  );

  const bgProg = createProgram(
    `attribute vec2 aPos; varying vec2 vUV; void main() { vUV = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.999, 1.0); }`,
    `precision mediump float; uniform vec3 uBgCenter; uniform vec3 uBgEdge; uniform float uHorizonMode; varying vec2 vUV;
     void main() {
       float t = uHorizonMode > 0.5 ? smoothstep(0.60, 0.98, vUV.y) : pow(clamp(length((vUV - vec2(0.5, 0.45)) * vec2(1.15, 1.0)) * 1.15, 0.0, 1.0), 2.0);
       gl_FragColor = vec4(mix(uBgCenter, uBgEdge, t), 1.0);
     }`
  );

  const postProg = createProgram(
    `attribute vec2 aPos; varying vec2 vUV; void main() { vUV = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`,
    `precision mediump float; uniform sampler2D uScene; uniform vec2 uInternalRes; varying vec2 vUV;
     float bayer4(vec2 p) {
       int x = int(mod(p.x, 4.0)), y = int(mod(p.y, 4.0)), idx = y * 4 + x;
       if (idx==0) return 0.0/16.0; if (idx==1) return 8.0/16.0; if (idx==2) return 2.0/16.0; if (idx==3) return 10.0/16.0;
       if (idx==4) return 12.0/16.0; if (idx==5) return 4.0/16.0; if (idx==6) return 14.0/16.0; if (idx==7) return 6.0/16.0;
       if (idx==8) return 3.0/16.0; if (idx==9) return 11.0/16.0; if (idx==10) return 1.0/16.0; if (idx==11) return 9.0/16.0;
       if (idx==12) return 15.0/16.0; if (idx==13) return 7.0/16.0; if (idx==14) return 13.0/16.0; return 5.0/16.0;
     }
     void main() {
       vec2 px = floor(vUV * uInternalRes);
       vec3 col = clamp(texture2D(uScene, (px + 0.5) / uInternalRes).rgb + (bayer4(px) - 0.5) / 28.0, 0.0, 1.0);
       gl_FragColor = vec4(floor(col.r*31.0+0.5)/31.0, floor(col.g*39.0+0.5)/39.0, floor(col.b*31.0+0.5)/31.0, 1.0);
     }`
  );

  function makeBuf(target, data, usage) {
    const b = gl.createBuffer();
    gl.bindBuffer(target, b);
    gl.bufferData(target, data, usage || gl.STATIC_DRAW);
    return b;
  }

  function uploadTexture(tex, source, repeat) {
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  }

  const posBuf = gl.createBuffer(), normBuf = gl.createBuffer(), uvBuf = gl.createBuffer(), rigBuf = gl.createBuffer(), idxBuf = gl.createBuffer();
  let frogIndexCount = 0;

  function rebuildFrogGeometry(frogState) {
    const m = buildFrogMesh(frogState);
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf); gl.bufferData(gl.ARRAY_BUFFER, m.positions, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf); gl.bufferData(gl.ARRAY_BUFFER, m.normals, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf); gl.bufferData(gl.ARRAY_BUFFER, m.uvs, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, rigBuf); gl.bufferData(gl.ARRAY_BUFFER, m.rigs, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.indices, gl.DYNAMIC_DRAW);
    frogIndexCount = m.indices.length;
  }

  const frogTex = gl.createTexture();
  function rebuildFrogTexture(frogState) {
    uploadTexture(frogTex, updateFrogTextureCanvas(frogState), false);
  }

  rebuildFrogGeometry(initialState);
  rebuildFrogTexture(initialState);

  const forestTex = gl.createTexture(); uploadTexture(forestTex, createForestFloorTexture(), true);
  const pondTex = gl.createTexture(); uploadTexture(pondTex, createPondWaterTexture(), true);

  const groundPosBuf = makeBuf(gl.ARRAY_BUFFER, new Float32Array([-16,0,-16, 16,0,-16, -16,0,16, 16,0,16]));
  const groundUVBuf = makeBuf(gl.ARRAY_BUFFER, new Float32Array([0,0, 1,0, 0,1, 1,1]));

  function uploadPropMesh(m) {
    return {
      pos: makeBuf(gl.ARRAY_BUFFER, m.positions),
      norm: makeBuf(gl.ARRAY_BUFFER, m.normals),
      col: makeBuf(gl.ARRAY_BUFFER, m.colors),
      idx: makeBuf(gl.ELEMENT_ARRAY_BUFFER, m.indices),
      count: m.indices.length
    };
  }

  const forestProps = uploadPropMesh(buildForestChunkMesh());
  const lilyProps = uploadPropMesh(buildLilyChunkMesh());
  const shadowPosBuf = makeBuf(gl.ARRAY_BUFFER, new Float32Array([-1.45,0,-1.20, 1.45,0,-1.20, -1.45,0,1.25, 1.45,0,1.25]));
  const shadowUVBuf = makeBuf(gl.ARRAY_BUFFER, new Float32Array([0,0, 1,0, 0,1, 1,1]));
  const fsQuadBuf = makeBuf(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]));

  const fbo = gl.createFramebuffer(), fboTex = gl.createTexture(), fboDepth = gl.createRenderbuffer();
  let internalW = 360, internalH = 240;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = Math.max(1, canvas.clientWidth), ch = Math.max(1, canvas.clientHeight);
    canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr);
    internalH = 240; internalW = Math.max(160, Math.round(internalH * (cw / ch)));
    gl.bindTexture(gl.TEXTURE_2D, fboTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, internalW, internalH, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindRenderbuffer(gl.RENDERBUFFER, fboDepth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, internalW, internalH);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fboTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, fboDepth);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  resize();

  function drawProps(propMesh, zOffset, bobAmp, proj, view, camPos, fogCol, time) {
    gl.useProgram(propProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(propProg, "uProj"), false, proj);
    gl.uniformMatrix4fv(gl.getUniformLocation(propProg, "uView"), false, view);
    gl.uniform3f(gl.getUniformLocation(propProg, "uOffset"), 0, 0, zOffset);
    gl.uniform1f(gl.getUniformLocation(propProg, "uBobAmp"), bobAmp);
    gl.uniform1f(gl.getUniformLocation(propProg, "uTime"), time);
    gl.uniform3fv(gl.getUniformLocation(propProg, "uCamPos"), camPos);
    gl.uniform3fv(gl.getUniformLocation(propProg, "uFogCol"), fogCol);
    const pLoc = gl.getAttribLocation(propProg, "aPos"); gl.bindBuffer(gl.ARRAY_BUFFER, propMesh.pos); gl.enableVertexAttribArray(pLoc); gl.vertexAttribPointer(pLoc, 3, gl.FLOAT, false, 0, 0);
    const nLoc = gl.getAttribLocation(propProg, "aNormal"); gl.bindBuffer(gl.ARRAY_BUFFER, propMesh.norm); gl.enableVertexAttribArray(nLoc); gl.vertexAttribPointer(nLoc, 3, gl.FLOAT, false, 0, 0);
    const cLoc = gl.getAttribLocation(propProg, "aColor"); gl.bindBuffer(gl.ARRAY_BUFFER, propMesh.col); gl.enableVertexAttribArray(cLoc); gl.vertexAttribPointer(cLoc, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, propMesh.idx); gl.drawElements(gl.TRIANGLES, propMesh.count, gl.UNSIGNED_SHORT, 0);
    gl.disableVertexAttribArray(pLoc); gl.disableVertexAttribArray(nLoc); gl.disableVertexAttribArray(cLoc);
  }

  function renderFrame(frame) {
    const {
      state, time, baseY, frogPos, frogPitch, squashXZ, squashY,
      croakAmt, hindKick, foreReach, rippleXZ, rippleAge,
      camPos, camTrack, offsetNDCX
    } = frame;

    const proj = mat4Perspective((38 * Math.PI) / 180, internalW / internalH, 0.1, 35.0, offsetNDCX);
    const view = mat4LookAt(camPos, camTrack, [0, 1, 0]);
    const envPal = ENV_PALETTES[state.environment];

    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, internalW, internalH); gl.clear(gl.DEPTH_BUFFER_BIT);

    // 1A. Backdrop / Skybox Gradient
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.useProgram(bgProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, fsQuadBuf);
    const bgPosLoc = gl.getAttribLocation(bgProg, "aPos"); gl.enableVertexAttribArray(bgPosLoc); gl.vertexAttribPointer(bgPosLoc, 2, gl.FLOAT, false, 0, 0);
    gl.uniform3fv(gl.getUniformLocation(bgProg, "uBgCenter"), envPal.bgCenter);
    gl.uniform3fv(gl.getUniformLocation(bgProg, "uBgEdge"), envPal.bgEdge);
    gl.uniform1f(gl.getUniformLocation(bgProg, "uHorizonMode"), envPal.horizon);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disableVertexAttribArray(bgPosLoc);

    // 1B. Outdoor Environment Ground / Water & Props
    if (state.environment === "forest" || state.environment === "lilypads") {
      const isWater = state.environment === "lilypads";
      gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.useProgram(groundProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(groundProg, "uProj"), false, proj);
      gl.uniformMatrix4fv(gl.getUniformLocation(groundProg, "uView"), false, view);
      gl.uniform2f(gl.getUniformLocation(groundProg, "uCenterXZ"), frogPos[0], frogPos[2]);
      gl.uniform3fv(gl.getUniformLocation(groundProg, "uCamPos"), camPos);
      gl.uniform3fv(gl.getUniformLocation(groundProg, "uFogCol"), envPal.fog);
      gl.uniform1f(gl.getUniformLocation(groundProg, "uTileScale"), isWater ? 0.22 : 0.34);
      gl.uniform1f(gl.getUniformLocation(groundProg, "uIsWater"), isWater ? 1.0 : 0.0);
      gl.uniform1f(gl.getUniformLocation(groundProg, "uTime"), time);
      gl.uniform2f(gl.getUniformLocation(groundProg, "uRippleXZ"), rippleXZ[0], rippleXZ[1]);
      gl.uniform1f(gl.getUniformLocation(groundProg, "uRippleAge"), rippleAge);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, isWater ? pondTex : forestTex);
      gl.uniform1i(gl.getUniformLocation(groundProg, "uTex"), 0);
      const gpLoc = gl.getAttribLocation(groundProg, "aPos"); gl.bindBuffer(gl.ARRAY_BUFFER, groundPosBuf); gl.enableVertexAttribArray(gpLoc); gl.vertexAttribPointer(gpLoc, 3, gl.FLOAT, false, 0, 0);
      const guLoc = gl.getAttribLocation(groundProg, "aUV"); gl.bindBuffer(gl.ARRAY_BUFFER, groundUVBuf); gl.enableVertexAttribArray(guLoc); gl.vertexAttribPointer(guLoc, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disableVertexAttribArray(gpLoc); gl.disableVertexAttribArray(guLoc);

      const chunkSpan = isWater ? 8.4 : 6.6, baseChunk = Math.round(frogPos[2] / chunkSpan);
      const activeProps = isWater ? lilyProps : forestProps, bobAmp = isWater ? 0.014 : 0.0;
      for (let ci = baseChunk - 2; ci <= baseChunk + 2; ci++) drawProps(activeProps, ci * chunkSpan, bobAmp, proj, view, camPos, envPal.fog, time);
    }

    // 1C. Contact Shadow
    const hopHeight = Math.max(0, frogPos[1] - baseY) + Math.max(0, (state.stanceHeight - 1.0) * 0.28);
    const shadowVis = smoothstep(clamp((camPos[1] - 0.02) / 0.28, 0, 1)) * clamp(1.0 - hopHeight * 0.38, 0.24, 1.0);
    if (shadowVis > 0.01) {
      gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(shadowProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(shadowProg, "uProj"), false, proj);
      gl.uniformMatrix4fv(gl.getUniformLocation(shadowProg, "uView"), false, view);
      gl.uniform3f(gl.getUniformLocation(shadowProg, "uShadowPos"), frogPos[0], state.environment === "lilypads" ? 0.036 : 0.006, frogPos[2]);
      gl.uniform1f(gl.getUniformLocation(shadowProg, "uShadowScale"), lerp(0.75, 1.55, clamp((state.bodySize - 0.45) / 1.55, 0, 1)) * clamp(1.0 - hopHeight * 0.22, 0.55, 1.0));
      gl.uniform1f(gl.getUniformLocation(shadowProg, "uOpacity"), shadowVis);
      const spLoc = gl.getAttribLocation(shadowProg, "aPos"); gl.bindBuffer(gl.ARRAY_BUFFER, shadowPosBuf); gl.enableVertexAttribArray(spLoc); gl.vertexAttribPointer(spLoc, 3, gl.FLOAT, false, 0, 0);
      const suLoc = gl.getAttribLocation(shadowProg, "aUV"); gl.bindBuffer(gl.ARRAY_BUFFER, shadowUVBuf); gl.enableVertexAttribArray(suLoc); gl.vertexAttribPointer(suLoc, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disableVertexAttribArray(spLoc); gl.disableVertexAttribArray(suLoc); gl.disable(gl.BLEND); gl.depthMask(true);
    }

    // 1D. Frog Mesh
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.useProgram(frogProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(frogProg, "uProj"), false, proj);
    gl.uniformMatrix4fv(gl.getUniformLocation(frogProg, "uView"), false, view);
    gl.uniform3fv(gl.getUniformLocation(frogProg, "uCamPos"), camPos);
    gl.uniform1f(gl.getUniformLocation(frogProg, "uTime"), time);
    gl.uniform3fv(gl.getUniformLocation(frogProg, "uFrogPos"), frogPos);
    gl.uniform1f(gl.getUniformLocation(frogProg, "uFrogPitch"), frogPitch);
    gl.uniform2f(gl.getUniformLocation(frogProg, "uSquash"), squashXZ, squashY);
    gl.uniform1f(gl.getUniformLocation(frogProg, "uCroakAmt"), croakAmt);
    gl.uniform1f(gl.getUniformLocation(frogProg, "uHindKick"), hindKick);
    gl.uniform1f(gl.getUniformLocation(frogProg, "uForeReach"), foreReach);
    gl.uniform1f(gl.getUniformLocation(frogProg, "uAmbientBoost"), envPal.ambBoost);
    gl.uniform3fv(gl.getUniformLocation(frogProg, "uFogCol"), envPal.fog);
    gl.uniform1f(gl.getUniformLocation(frogProg, "uFogDensity"), envPal.fogD);
    gl.uniform1f(gl.getUniformLocation(frogProg, "uFrogBaseY"), frogPos[1]);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, frogTex); gl.uniform1i(gl.getUniformLocation(frogProg, "uTex"), 0);
    const aPos = gl.getAttribLocation(frogProg, "aPos"); gl.bindBuffer(gl.ARRAY_BUFFER, posBuf); gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 0, 0);
    const aNormal = gl.getAttribLocation(frogProg, "aNormal"); gl.bindBuffer(gl.ARRAY_BUFFER, normBuf); gl.enableVertexAttribArray(aNormal); gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 0, 0);
    const aUV = gl.getAttribLocation(frogProg, "aUV"); gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf); gl.enableVertexAttribArray(aUV); gl.vertexAttribPointer(aUV, 2, gl.FLOAT, false, 0, 0);
    const aRig = gl.getAttribLocation(frogProg, "aRig"); gl.bindBuffer(gl.ARRAY_BUFFER, rigBuf); gl.enableVertexAttribArray(aRig); gl.vertexAttribPointer(aRig, 4, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.drawElements(gl.TRIANGLES, frogIndexCount, gl.UNSIGNED_SHORT, 0);
    gl.disableVertexAttribArray(aPos); gl.disableVertexAttribArray(aNormal); gl.disableVertexAttribArray(aUV); gl.disableVertexAttribArray(aRig);

    // PASS 2: Blit 240p framebuffer with 4x4 Bayer dithering
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, canvas.width, canvas.height);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.useProgram(postProg);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, fboTex); gl.uniform1i(gl.getUniformLocation(postProg, "uScene"), 0);
    gl.uniform2f(gl.getUniformLocation(postProg, "uInternalRes"), internalW, internalH);
    const pPos = gl.getAttribLocation(postProg, "aPos"); gl.bindBuffer(gl.ARRAY_BUFFER, fsQuadBuf); gl.enableVertexAttribArray(pPos); gl.vertexAttribPointer(pPos, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disableVertexAttribArray(pPos);
  }

  return {
    resize,
    rebuildFrogGeometry,
    rebuildFrogTexture,
    renderFrame
  };
}
