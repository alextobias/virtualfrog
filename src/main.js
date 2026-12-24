/**
 * Application entrypoint:
 * Wires the PS2 WebGL renderer, orbit/zoom/touch camera controls,
 * hop/croak/speech animations, Materia-UI callbacks, and requestAnimationFrame loop.
 */

import { INITIAL_ENV, state, smoothstep, clamp, lerp } from "./state.js";
import { CROAK_LABELS, playFrogCroak, speakFrogName, playHopSound } from "./audio.js";
import { createPs2Renderer } from "./renderer.js";
import { initUI, showCroakToast } from "./ui.js";

function init() {
  const canvas = document.getElementById("frog-canvas");
  const renderer = createPs2Renderer(canvas, state);
  if (!renderer) {
    document.body.innerHTML = "<p style='padding:24px;color:#ccc;'>WebGL is required.</p>";
    return;
  }

  window.addEventListener("resize", () => renderer.resize());

  // ===========================================================================
  // CAMERA & SIMULATION STATE
  // ===========================================================================
  const DEFAULT_YAW = 0.68, DEFAULT_PITCH = 0.34, DEFAULT_DIST = 3.70;
  let yaw = DEFAULT_YAW, pitch = DEFAULT_PITCH, dist = DEFAULT_DIST, targetDist = DEFAULT_DIST;
  let velYaw = 0, velPitch = 0, isDragging = false, lastX = 0, lastY = 0, pinchStartDist = 0, pinchStartZoom = DEFAULT_DIST;
  const frogPos = [0, 0, 0], camTrack = [0, 0.40, 0.06];
  let frogPitch = 0, squashXZ = 1, squashY = 1, hindKick = 0, foreReach = 0;
  let croakAnim = { active: false, t: 0, dur: 0.65, syllables: 1 };
  let hopAnim = { active: false, t: 0, dur: 0.64, startZ: 0, targetZ: 0, peakH: 1.05, landed: false };
  let rippleXZ = [0, 0], rippleAge = 5.0, meshDirty = false, texDirty = false;

  function triggerCroak() {
    const { kind, dur } = playFrogCroak(state.croakType);
    croakAnim = { active: true, t: 0, dur, syllables: kind === "treefrog" || kind === "peeper" ? 2 : 1 };
    showCroakToast(CROAK_LABELS[kind] || "*RIBBIT!*");
  }

  function triggerSayName() {
    const res = speakFrogName(state.name);
    croakAnim = { active: true, t: 0, dur: res.totalDur, syllables: Math.max(1, res.syllables), envelope: res.envelope || null };
    showCroakToast('"' + res.text.toUpperCase() + '!"');
  }

  function triggerHop() {
    if (hopAnim.active && hopAnim.t < hopAnim.dur * 0.84) return;
    const stride = state.environment === "lilypads" ? 2.8 : (1.85 + 0.45 * state.legLength);
    hopAnim = {
      active: true, t: 0, dur: 0.64,
      startZ: frogPos[2], targetZ: frogPos[2] + stride,
      peakH: 0.92 + 0.24 * state.legLength, landed: false
    };
    playHopSound(false);
  }

  function resetCamera() {
    yaw = DEFAULT_YAW; pitch = DEFAULT_PITCH; targetDist = DEFAULT_DIST; velYaw = 0; velPitch = 0;
  }

  function handleEnvironmentChange(env) {
    if (env === "lilypads") {
      frogPos[2] = Math.round(frogPos[2] / 2.8) * 2.8;
      rippleXZ = [frogPos[0], frogPos[2]];
      rippleAge = 0;
      pitch = Math.max(pitch, 0.14);
    } else if (env === "forest") {
      pitch = Math.max(pitch, 0.08);
    }
  }

  // ===========================================================================
  // POINTER / TOUCH / KEYBOARD CONTROLS
  // ===========================================================================
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    isDragging = true; lastX = e.clientX; lastY = e.clientY; velYaw = 0; velPitch = 0;
    canvas.classList.add("dragging"); canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!isDragging) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY; lastX = e.clientX; lastY = e.clientY;
    velYaw = -dx * 0.0085; velPitch = dy * 0.0085; yaw += velYaw;
    pitch = clamp(pitch + velPitch, state.environment === "void" ? -1.32 : 0.05, 1.44);
  });
  function endDrag(e) {
    if (!isDragging) return; isDragging = false; canvas.classList.remove("dragging");
    if (e && canvas.hasPointerCapture && canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
  }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    targetDist = clamp(targetDist + e.deltaY * 0.0025, 2.05, 7.6);
  }, { passive: false });
  canvas.addEventListener("dblclick", resetCamera);
  canvas.addEventListener("touchstart", (e) => {
    if (e.touches.length === 2) {
      isDragging = false;
      pinchStartDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      pinchStartZoom = targetDist;
    }
  }, { passive: true });
  canvas.addEventListener("touchmove", (e) => {
    if (e.touches.length === 2 && pinchStartDist > 0) {
      const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
      targetDist = clamp(pinchStartZoom * (pinchStartDist / d), 2.05, 7.6);
    }
  }, { passive: true });
  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" && document.activeElement !== document.getElementById("frog-name-input")) {
      e.preventDefault();
      triggerHop();
    }
  });

  // ===========================================================================
  // UI INITIALIZATION (RANDOM START ENVIRONMENT)
  // ===========================================================================
  const { leftDock, setEnvironment } = initUI({
    onMeshDirty: () => { meshDirty = true; },
    onTexDirty: () => { texDirty = true; },
    onCroak: triggerCroak,
    onSayName: triggerSayName,
    onHop: triggerHop,
    onEnvironmentChange: handleEnvironmentChange,
    onResetCamera: resetCamera
  });
  setEnvironment(INITIAL_ENV, true);

  // ===========================================================================
  // MAIN RENDER LOOP
  // ===========================================================================
  let lastNow = performance.now();
  function render(nowMs) {
    const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastNow) * 0.001));
    lastNow = nowMs;
    const time = nowMs * 0.001;

    if (meshDirty) { renderer.rebuildFrogGeometry(state); meshDirty = false; }
    if (texDirty) { renderer.rebuildFrogTexture(state); texDirty = false; }

    let croakAmt = 0;
    if (croakAnim.active) {
      croakAnim.t += dt;
      const u = croakAnim.t / croakAnim.dur;
      if (u >= 1.0) {
        croakAnim.active = false;
      } else if (croakAnim.envelope && croakAnim.envelope.length > 1) {
        const pos = clamp(u, 0, 0.999) * (croakAnim.envelope.length - 1);
        const i0 = Math.floor(pos), i1 = Math.min(croakAnim.envelope.length - 1, i0 + 1);
        croakAmt = lerp(croakAnim.envelope[i0], croakAnim.envelope[i1], pos - i0);
      } else {
        const sylWave = Math.abs(Math.sin(u * Math.PI * croakAnim.syllables));
        const env = u < 0.12 ? smoothstep(u / 0.12) : smoothstep(1.0 - (u - 0.12) / 0.88);
        croakAmt = env * (0.35 + 0.65 * sylWave);
      }
    }

    const baseY = state.environment === "lilypads" ? 0.024 : 0.0;
    if (hopAnim.active) {
      hopAnim.t += dt; const u = clamp(hopAnim.t / hopAnim.dur, 0, 1);
      if (u < 0.18) {
        const sc = Math.sin((u / 0.18) * Math.PI * 0.5);
        squashY = 1.0 - 0.22 * sc; squashXZ = 1.0 + 0.12 * sc; frogPitch = 0.10 * sc; hindKick = 0; foreReach = 0; frogPos[1] = baseY;
      } else if (u < 0.82) {
        const f = (u - 0.18) / 0.64, arc = Math.sin(f * Math.PI);
        frogPos[2] = lerp(hopAnim.startZ, hopAnim.targetZ, f * 0.88 + smoothstep(f) * 0.12);
        frogPos[1] = baseY + 4.0 * f * (1.0 - f) * hopAnim.peakH;
        frogPitch = lerp(-0.56, 0.34, f); hindKick = Math.pow(arc, 0.75); foreReach = arc;
        squashY = 1.0 + 0.11 * arc; squashXZ = 1.0 - 0.06 * arc;
      } else {
        if (!hopAnim.landed) { hopAnim.landed = true; frogPos[2] = hopAnim.targetZ; rippleXZ = [frogPos[0], frogPos[2]]; rippleAge = 0; playHopSound(true); }
        const l = (u - 0.82) / 0.18, sq = Math.sin(l * Math.PI);
        frogPos[1] = baseY; squashY = 1.0 - 0.19 * sq; squashXZ = 1.0 + 0.11 * sq; frogPitch = 0.14 * (1.0 - l); hindKick = 0; foreReach = 0;
      }
      if (u >= 1.0) { hopAnim.active = false; frogPos[1] = baseY; frogPos[2] = hopAnim.targetZ; frogPitch = 0; squashY = 1; squashXZ = 1; hindKick = 0; foreReach = 0; }
    } else {
      frogPos[1] = baseY + (state.environment === "lilypads" ? Math.sin(time * 1.9 + frogPos[2] * 0.7) * 0.014 : 0);
      frogPitch = 0; squashY = 1; squashXZ = 1; hindKick = 0; foreReach = 0;
    }
    rippleAge += dt;

    if (!isDragging) {
      yaw += velYaw; pitch = clamp(pitch + velPitch, state.environment === "void" ? -1.32 : 0.05, 1.44);
      velYaw *= 0.90; velPitch *= 0.90;
      if (Math.abs(velYaw) < 0.0001) velYaw = 0; if (Math.abs(velPitch) < 0.0001) velPitch = 0;
    }
    dist += (targetDist - dist) * 0.14;

    const trackRate = 1.0 - Math.exp(-dt * 8.5);
    const standCamLift = Math.max(0, (state.stanceHeight - 1.0) * 0.26);
    const goalY = 0.40 + (frogPos[1] - baseY) * 0.45 + (state.bodySize - 1.0) * 0.10 + standCamLift;
    camTrack[0] += (frogPos[0] - camTrack[0]) * trackRate;
    camTrack[1] += (goalY - camTrack[1]) * trackRate;
    camTrack[2] += (frogPos[2] + 0.06 - camTrack[2]) * trackRate;

    const cosP = Math.cos(pitch);
    const camPos = [
      camTrack[0] + Math.sin(yaw) * cosP * dist,
      camTrack[1] + Math.sin(pitch) * dist,
      camTrack[2] + Math.cos(yaw) * cosP * dist
    ];
    const cw = Math.max(1, canvas.clientWidth);
    const offsetNDCX = (!leftDock.classList.contains("collapsed") && cw >= 740) ? Math.min(0.22, 125 / cw * 2.0) : 0.0;

    renderer.renderFrame({
      state, time, baseY, frogPos, frogPitch, squashXZ, squashY,
      croakAmt, hindKick, foreReach, rippleXZ, rippleAge,
      camPos, camTrack, offsetNDCX
    });

    requestAnimationFrame(render);
  }

  requestAnimationFrame(render);
}

init();
