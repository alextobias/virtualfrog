/**
 * Materia-UI controls wiring:
 * - Collapsible left dock & 3-tab inspector (Body, Voice, World)
 * - Nameplate & action buttons (Croak, Hop, Say Name)
 * - Body, pattern, and voice sliders; color pickers & species presets
 * - Environment selector & camera reset
 */

import {
  DEFAULT_BODY,
  DEFAULT_VOICE,
  state,
  PATTERN_NAMES,
  BODY_SLIDER_DEFS,
  VOICE_SLIDER_DEFS,
  COLOR_PRESETS,
  clamp,
  lerp
} from "./state.js";
import { playUiBlip } from "./audio.js";

export function initUI({
  onMeshDirty,
  onTexDirty,
  onCroak,
  onSayName,
  onHop,
  onEnvironmentChange,
  onResetCamera
}) {
  const leftDock = document.getElementById("left-dock");
  const toggleDockBtn = document.getElementById("toggle-dock-btn");
  toggleDockBtn.addEventListener("click", () => {
    const collapsed = leftDock.classList.toggle("collapsed");
    toggleDockBtn.textContent = collapsed ? "MENU" : "HIDE";
    toggleDockBtn.setAttribute("aria-expanded", String(!collapsed));
    playUiBlip(collapsed ? 520 : 720, 0.055);
  });

  const nameInput = document.getElementById("frog-name-input");
  const badgeName = document.getElementById("badge-frog-name");
  nameInput.addEventListener("input", () => {
    state.name = nameInput.value.trim() || "Jeremy";
    badgeName.textContent = state.name.toUpperCase();
  });

  document.getElementById("croak-btn").addEventListener("click", onCroak);
  document.getElementById("hop-btn").addEventListener("click", onHop);
  document.getElementById("voice-test-croak-btn").addEventListener("click", onCroak);
  document.getElementById("voice-test-say-btn").addEventListener("click", onSayName);

  document.getElementById("croak-select").addEventListener("change", (e) => {
    state.croakType = e.target.value;
    playUiBlip(660, 0.05);
  });
  document.getElementById("voice-mode-select").addEventListener("change", (e) => {
    state.voiceMode = e.target.value;
    playUiBlip(680, 0.05);
  });

  const tabBtns = document.querySelectorAll(".mako-tabs-tab");
  const tabPanes = {
    body: document.getElementById("pane-body"),
    voice: document.getElementById("pane-voice"),
    world: document.getElementById("pane-world")
  };
  tabBtns.forEach((btn) => btn.addEventListener("click", () => {
    const target = btn.dataset.tab;
    tabBtns.forEach((b) => {
      const active = b.dataset.tab === target;
      if (active) b.setAttribute("data-selected", "true");
      else b.removeAttribute("data-selected");
      b.setAttribute("aria-selected", String(active));
    });
    Object.keys(tabPanes).forEach((k) => tabPanes[k].setAttribute("data-active", String(k === target)));
    endSliderDrag();
    endColorPick();
    playUiBlip(740, 0.045);
  }));

  const inspectorBody = leftDock.querySelector(".inspector-body");
  let isSliderDragging = false;
  let isColorPicking = false;
  function syncPreviewDim() {
    leftDock.classList.toggle("preview-dimmed", isSliderDragging || isColorPicking);
  }
  function setSliderDragging(active) {
    if (isSliderDragging === active) return;
    isSliderDragging = active;
    syncPreviewDim();
  }
  function setColorPicking(active) {
    if (isColorPicking === active) return;
    isColorPicking = active;
    syncPreviewDim();
  }
  function endSliderDrag() {
    setSliderDragging(false);
  }
  function endColorPick() {
    setColorPicking(false);
  }
  window.addEventListener("pointerup", endSliderDrag);
  window.addEventListener("pointercancel", endSliderDrag);
  window.addEventListener("touchend", endSliderDrag, { passive: true });
  window.addEventListener("touchcancel", endSliderDrag, { passive: true });
  window.addEventListener("blur", endSliderDrag);
  document.addEventListener("pointerdown", (e) => {
    if (isColorPicking && !e.target?.closest?.(".color-picker-btn")) {
      endColorPick();
    }
  }, true);
  if (inspectorBody) {
    inspectorBody.addEventListener("scroll", () => {
      endSliderDrag();
      endColorPick();
    }, { passive: true });
  }

  const sliderControls = {};
  function createMakoSlider(parent, def, formatVal, onChange, { dimOnDrag = false } = {}) {
    const wrap = document.createElement("div"); wrap.className = "slider-field";
    const head = document.createElement("div"); head.className = "slider-head";
    const lbl = document.createElement("label"); lbl.className = "mako-label"; lbl.textContent = def.label; lbl.htmlFor = "slider-" + def.key;
    const valSpan = document.createElement("span"); valSpan.className = "mako-num";
    head.appendChild(lbl); head.appendChild(valSpan);
    const rangeWrap = document.createElement("div"); rangeWrap.className = "mako-range-wrap";
    const input = document.createElement("input");
    input.id = "slider-" + def.key; input.className = "mako-range-input"; input.type = "range";
    input.min = String(def.min); input.max = String(def.max); input.step = String(def.step); input.value = String(state[def.key]);
    const track = document.createElement("div"); track.className = "mako-slider-track";
    const fill = document.createElement("div"); fill.className = "mako-range-fill";
    const thumb = document.createElement("div"); thumb.className = "mako-slider-thumb mako-range-thumb";
    track.appendChild(fill); track.appendChild(thumb);
    rangeWrap.appendChild(input); rangeWrap.appendChild(track);
    wrap.appendChild(head); wrap.appendChild(rangeWrap); parent.appendChild(wrap);
    function syncVisual(v) {
      const pct = ((v - def.min) / (def.max - def.min)) * 100;
      fill.style.width = pct + "%"; thumb.style.left = pct + "%"; valSpan.textContent = formatVal(v); input.value = String(v);
    }
    if (dimOnDrag) {
      input.addEventListener("pointerdown", () => setSliderDragging(true));
      input.addEventListener("touchstart", () => setSliderDragging(true), { passive: true });
      input.addEventListener("change", endSliderDrag);
    }
    input.addEventListener("input", () => { const v = parseFloat(input.value); state[def.key] = v; syncVisual(v); onChange(v); });
    syncVisual(state[def.key]); sliderControls[def.key] = syncVisual;
  }

  // Body Sliders
  const slidersContainer = document.getElementById("sliders-container");
  BODY_SLIDER_DEFS.forEach((def) => createMakoSlider(slidersContainer, def, (v) => v.toFixed(2) + "x", onMeshDirty, { dimOnDrag: true }));

  // Pattern Sliders (Style 1..5 + Spot Intensity)
  const patternContainer = document.getElementById("pattern-sliders-container");
  createMakoSlider(
    patternContainer,
    { key: "patternStyle", label: "PATTERN STYLE", min: 1, max: 5, step: 1 },
    (v) => PATTERN_NAMES[Math.round(v)] || "Leopard",
    onTexDirty,
    { dimOnDrag: true }
  );
  createMakoSlider(
    patternContainer,
    { key: "spotAmount", label: "PATTERN STRENGTH", min: 0.0, max: 1.0, step: 0.02 },
    (v) => Math.round(v * 100) + "%",
    onTexDirty,
    { dimOnDrag: true }
  );

  // Voice Sliders
  const voiceSlidersContainer = document.getElementById("voice-sliders-container");
  VOICE_SLIDER_DEFS.forEach((def) => createMakoSlider(voiceSlidersContainer, def, def.fmt, () => {}));

  document.getElementById("reset-body-btn").addEventListener("click", () => {
    Object.keys(DEFAULT_BODY).forEach((k) => { state[k] = DEFAULT_BODY[k]; if (sliderControls[k]) sliderControls[k](state[k]); });
    onMeshDirty(); playUiBlip(580, 0.05);
  });
  document.getElementById("randomize-body-btn").addEventListener("click", () => {
    BODY_SLIDER_DEFS.forEach((d) => {
      const lo = lerp(d.min, 1.0, 0.20), hi = lerp(1.0, d.max, 0.80);
      const v = Math.round((lo + Math.random() * (hi - lo)) / d.step) * d.step;
      state[d.key] = clamp(v, d.min, d.max);
      if (sliderControls[d.key]) sliderControls[d.key](state[d.key]);
    });
    onMeshDirty(); playUiBlip(820, 0.055);
  });
  document.getElementById("reset-voice-btn").addEventListener("click", () => {
    Object.keys(DEFAULT_VOICE).forEach((k) => { state[k] = DEFAULT_VOICE[k]; if (sliderControls[k]) sliderControls[k](state[k]); });
    playUiBlip(580, 0.05);
  });

  // Color pickers
  ["bodyColor", "spotColor", "bellyColor", "eyeColor"].forEach((key) => {
    const inp = document.getElementById("color-" + key);
    const sw = document.getElementById("swatch-" + key);
    const hx = document.getElementById("hex-" + key);
    inp.addEventListener("click", () => setColorPicking(true));
    inp.addEventListener("input", () => {
      setColorPicking(true);
      state[key] = inp.value;
      sw.style.background = inp.value;
      hx.textContent = inp.value.toUpperCase();
      onTexDirty();
    });
    inp.addEventListener("change", endColorPick);
    inp.addEventListener("cancel", endColorPick);
    inp.addEventListener("blur", endColorPick);
  });

  const presetsEl = document.getElementById("color-presets");
  COLOR_PRESETS.forEach((pr) => {
    const btn = document.createElement("button"); btn.type = "button"; btn.className = "preset-btn";
    btn.innerHTML = `<span class="preset-dot" style="background:${pr.bodyColor};box-shadow:inset -3px -3px 0 ${pr.spotColor};"></span><span>${pr.name}</span>`;
    btn.addEventListener("click", () => {
      ["bodyColor", "spotColor", "bellyColor", "eyeColor"].forEach((key) => {
        state[key] = pr[key];
        document.getElementById("color-" + key).value = pr[key];
        document.getElementById("swatch-" + key).style.background = pr[key];
        document.getElementById("hex-" + key).textContent = pr[key].toUpperCase();
      });
      state.spotAmount = pr.spotAmount; if (sliderControls.spotAmount) sliderControls.spotAmount(state.spotAmount);
      state.patternStyle = pr.patternStyle; if (sliderControls.patternStyle) sliderControls.patternStyle(state.patternStyle);
      onTexDirty(); playUiBlip(760, 0.05);
    });
    presetsEl.appendChild(btn);
  });

  // Environment selector
  const envBtns = document.querySelectorAll("#env-list .mako-list-item");
  function setEnvironment(env, silent) {
    state.environment = env;
    envBtns.forEach((b) => {
      const sel = b.dataset.env === env;
      if (sel) b.setAttribute("data-selected", "true");
      else b.removeAttribute("data-selected");
      b.setAttribute("aria-checked", String(sel));
    });
    onEnvironmentChange(env);
    if (!silent) playUiBlip(700, 0.055);
  }
  envBtns.forEach((btn) => btn.addEventListener("click", () => setEnvironment(btn.dataset.env, false)));

  document.getElementById("reset-cam-btn").addEventListener("click", () => {
    onResetCamera();
    playUiBlip(560, 0.045);
  });

  return { leftDock, setEnvironment };
}
