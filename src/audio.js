/**
 * Web Audio SFX & PS1/PS2 Frog Speech Synthesizer.
 * Provides UI blips, 5 species frog croak synthesizers, hop/splash SFX,
 * Frog Babble formant PCM synthesis (default), and Crunchy Frog SAM synthesis.
 */

import { state, mulberry32, clamp, lerp } from "./state.js";

let audioCtx = null;

export function getAudioCtx() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) audioCtx = new AC();
  }
  if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
  return audioCtx;
}

function makeBitcrushCurve(crunchAmt) {
  const n = 256;
  const curve = new Float32Array(n);
  // 0% crunch = gentle soft clip, 100% crunch = gritty 3-bit stepped PS1/PS2 staircase!
  const steps = Math.round(lerp(48, 5, crunchAmt));
  const drive = lerp(1.1, 3.6, crunchAmt);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    const driven = Math.tanh(x * drive);
    curve[i] = crunchAmt > 0.05 ? Math.round(driven * steps) / steps : driven;
  }
  return curve;
}

export function createVoiceBus(ctx, masterVol) {
  const input = ctx.createGain();
  input.gain.value = 1.0;

  const shaper = ctx.createWaveShaper();
  shaper.curve = makeBitcrushCurve(state.voiceCrunch);
  shaper.oversample = "none";

  // Crunchy retro low-pass edge (like 11kHz/16kHz PS1-PS2 ADPCM audio)
  const retroLp = ctx.createBiquadFilter();
  retroLp.type = "lowpass";
  retroLp.frequency.value = lerp(7500, 2600, state.voiceCrunch);
  retroLp.Q.value = lerp(0.7, 2.2, state.voiceCrunch);

  const master = ctx.createGain();
  master.gain.value = masterVol;

  const delay = ctx.createDelay(0.4);
  delay.delayTime.value = state.environment === "lilypads" ? 0.14 : 0.08;
  const wet = ctx.createGain();
  wet.gain.value = state.environment === "void" ? 0.08 : 0.22;
  const wetLp = ctx.createBiquadFilter();
  wetLp.type = "lowpass";
  wetLp.frequency.value = 1400;

  input.connect(shaper);
  shaper.connect(retroLp);
  retroLp.connect(master);
  master.connect(ctx.destination);
  master.connect(delay);
  delay.connect(wetLp);
  wetLp.connect(wet);
  wet.connect(ctx.destination);
  return input;
}

export function playUiBlip(freq, dur) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(freq * 1.18, now + dur);
  gain.gain.setValueAtTime(0.04, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
  osc.connect(gain); gain.connect(ctx.destination);
  osc.start(now); osc.stop(now + dur + 0.01);
}

let lastRandomCroak = -1;
const CROAK_KEYS = ["bullfrog", "treefrog", "peeper", "chorus", "toad"];

export const CROAK_LABELS = {
  bullfrog: "*JUG-O-RUM!*",
  treefrog: "*RIB-BIT!*",
  peeper: "*PEEP-PEEP!*",
  chorus: "*KRRRR-CROAK!*",
  toad: "*BRRRRRR!*"
};

export function playFrogCroak(requestedType) {
  let kind = requestedType;
  if (kind === "random") {
    let idx = Math.floor(Math.random() * CROAK_KEYS.length);
    if (idx === lastRandomCroak) idx = (idx + 1) % CROAK_KEYS.length;
    lastRandomCroak = idx;
    kind = CROAK_KEYS[idx];
  }

  const ctx = getAudioCtx();
  const bodyPitch = clamp(1.0 / Math.pow(state.bodySize, 0.42), 0.72, 1.38);
  const pitchMul = clamp(bodyPitch * state.voicePitch, 0.35, 2.35);
  const durMul = clamp(1.0 / state.voiceSpeed, 0.45, 2.0);

  if (ctx) {
    const now = ctx.currentTime;
    const bus = createVoiceBus(ctx, 0.46);

    function formantPair(src, f1, q1, g1, f2, q2, g2, out) {
      const bp1 = ctx.createBiquadFilter(); bp1.type = "bandpass"; bp1.frequency.value = clamp(f1, 80, 5000); bp1.Q.value = q1;
      const gn1 = ctx.createGain(); gn1.gain.value = g1;
      const bp2 = ctx.createBiquadFilter(); bp2.type = "bandpass"; bp2.frequency.value = clamp(f2, 120, 6000); bp2.Q.value = q2;
      const gn2 = ctx.createGain(); gn2.gain.value = g2;
      src.connect(bp1); bp1.connect(gn1); gn1.connect(out);
      src.connect(bp2); bp2.connect(gn2); gn2.connect(out);
    }

    if (kind === "bullfrog") {
      const d = 0.62 * durMul;
      const osc = ctx.createOscillator(); osc.type = "sawtooth";
      osc.frequency.setValueAtTime(118 * pitchMul, now);
      osc.frequency.exponentialRampToValueAtTime(84 * pitchMul, now + d * 0.30);
      osc.frequency.linearRampToValueAtTime(98 * pitchMul, now + d * 0.68);
      osc.frequency.exponentialRampToValueAtTime(74 * pitchMul, now + d);
      const lfo = ctx.createOscillator(), lfoG = ctx.createGain();
      lfo.frequency.value = 26 * state.voiceSpeed; lfoG.gain.value = 18 * pitchMul;
      lfo.connect(lfoG); lfoG.connect(osc.frequency);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, now); env.gain.linearRampToValueAtTime(0.95, now + 0.05 * durMul);
      env.gain.setValueAtTime(0.85, now + d * 0.58); env.gain.exponentialRampToValueAtTime(0.001, now + d);
      formantPair(osc, 230 * pitchMul, 3.8, 1.4, 620 * pitchMul, 3.2, 0.75, env);
      env.connect(bus);
      osc.start(now); lfo.start(now); osc.stop(now + d + 0.03); lfo.stop(now + d + 0.03);
    } else if (kind === "treefrog") {
      [{ t0: 0.00, dur: 0.11, fStart: 255, fEnd: 430, fPeak: 920 },
       { t0: 0.15, dur: 0.14, fStart: 300, fEnd: 610, fPeak: 1180 }].forEach((sy) => {
        const t = now + sy.t0 * durMul;
        const d = sy.dur * durMul;
        const osc = ctx.createOscillator(); osc.type = "sawtooth";
        osc.frequency.setValueAtTime(sy.fStart * pitchMul, t);
        osc.frequency.exponentialRampToValueAtTime(sy.fEnd * pitchMul, t + d);
        const amOsc = ctx.createOscillator(), amGain = ctx.createGain();
        amOsc.frequency.value = 46 * state.voiceSpeed; amGain.gain.value = 0.45;
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.001, t); env.gain.linearRampToValueAtTime(0.78, t + 0.018 * durMul);
        env.gain.exponentialRampToValueAtTime(0.001, t + d);
        amOsc.connect(amGain); amGain.connect(env.gain);
        formantPair(osc, sy.fPeak * pitchMul, 4.5, 1.15, sy.fPeak * 2.0 * pitchMul, 3.8, 0.55, env);
        env.connect(bus);
        osc.start(t); amOsc.start(t); osc.stop(t + d + 0.02); amOsc.stop(t + d + 0.02);
      });
    } else if (kind === "peeper") {
      [0.0, 0.22].forEach((offset, idx) => {
        const t = now + offset * durMul, d = 0.15 * durMul;
        const osc = ctx.createOscillator(); osc.type = "triangle";
        const base = (idx === 0 ? 1900 : 2060) * clamp(pitchMul, 0.55, 1.55);
        osc.frequency.setValueAtTime(base, t);
        osc.frequency.exponentialRampToValueAtTime(base * 1.24, t + d * 0.85);
        const env = ctx.createGain();
        env.gain.setValueAtTime(0.001, t); env.gain.linearRampToValueAtTime(0.45, t + 0.014 * durMul);
        env.gain.exponentialRampToValueAtTime(0.001, t + d);
        const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = base * 1.12; bp.Q.value = 2.4;
        osc.connect(bp); bp.connect(env); env.connect(bus);
        osc.start(t); osc.stop(t + d + 0.02);
      });
    } else if (kind === "chorus") {
      const d = 0.48 * durMul;
      const osc = ctx.createOscillator(); osc.type = "sawtooth";
      osc.frequency.setValueAtTime(165 * pitchMul, now);
      osc.frequency.linearRampToValueAtTime(235 * pitchMul, now + d * 0.88);
      const pulseLfo = ctx.createOscillator(); pulseLfo.type = "square";
      pulseLfo.frequency.setValueAtTime(21 * state.voiceSpeed, now);
      pulseLfo.frequency.linearRampToValueAtTime(29 * state.voiceSpeed, now + d);
      const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.55;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, now); env.gain.linearRampToValueAtTime(0.65, now + 0.03 * durMul);
      env.gain.setValueAtTime(0.58, now + d * 0.72); env.gain.exponentialRampToValueAtTime(0.001, now + d);
      pulseLfo.connect(lfoGain); lfoGain.connect(env.gain);
      formantPair(osc, 760 * pitchMul, 5.2, 1.25, 1640 * pitchMul, 4.2, 0.7, env);
      env.connect(bus);
      osc.start(now); pulseLfo.start(now); osc.stop(now + d + 0.03); pulseLfo.stop(now + d + 0.03);
    } else {
      const d = 0.64 * durMul;
      const osc = ctx.createOscillator(); osc.type = "sawtooth";
      osc.frequency.setValueAtTime(430 * pitchMul, now);
      osc.frequency.linearRampToValueAtTime(455 * pitchMul, now + d * 0.4);
      osc.frequency.linearRampToValueAtTime(415 * pitchMul, now + d);
      const trill = ctx.createOscillator(), trillG = ctx.createGain();
      trill.frequency.value = 28 * state.voiceSpeed; trillG.gain.value = 0.38;
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.001, now); env.gain.linearRampToValueAtTime(0.58, now + 0.04 * durMul);
      env.gain.setValueAtTime(0.52, now + d * 0.72); env.gain.exponentialRampToValueAtTime(0.001, now + d);
      trill.connect(trillG); trillG.connect(env.gain);
      formantPair(osc, 510 * pitchMul, 3.2, 1.0, 1280 * pitchMul, 3.5, 0.45, env);
      env.connect(bus);
      osc.start(now); trill.start(now); osc.stop(now + d + 0.03); trill.stop(now + d + 0.03);
    }
  }
  return { kind, dur: (kind === "peeper" ? 0.38 : 0.66) * durMul };
}

// Parse any frog name into rough phonetic syllables with vowel formant targets (F1, F2)
export function parseNameSyllables(text) {
  const clean = (text || "Jeremy").toLowerCase().replace(/[^a-z\s'-]/g, "").trim() || "jeremy";
  const chunks = clean.match(/[^aeiouy]*[aeiouy]+(?:[^aeiouy](?![aeiouy]))*/g) || [clean];
  const vowelFormants = {
    a: [760, 1280],
    e: [520, 1980],
    i: [320, 2320],
    y: [350, 2220],
    o: [470, 920],
    u: [350, 760]
  };
  return chunks.slice(0, 8).map((syl, i) => {
    const vMatch = syl.match(/[aeiouy]/);
    const vChar = vMatch ? vMatch[0] : "e";
    const [f1, f2] = vowelFormants[vChar] || [520, 1650];
    const hasFric = /[szfvhjc]/.test(syl[0] || "");
    const hasPlosive = /[pbtdkg]/.test(syl[0] || "");
    return { syl, f1, f2, hasFric, hasPlosive, stressed: i === 0 };
  });
}

let activeSpeechSource = null;

// Shared PS1/PS2 animal crunch post-processor:
// optional wet vocal-sac rumble carrier + sample-rate decimation + stepped bitcrush + 48-bin lip-sync envelope
export function applyPs2FrogCrunch(raw, sampleRate, crunchAmt, pitchMul, speed, addThroatRumble) {
  const len = raw.length;
  const envBins = 48;
  const envelope = new Float32Array(envBins);
  const binSize = Math.max(1, Math.floor(len / envBins));
  let maxRms = 0.01;
  for (let b = 0; b < envBins; b++) {
    let sum = 0;
    const start = b * binSize;
    const end = Math.min(len, start + binSize);
    for (let i = start; i < end; i++) sum += raw[i] * raw[i];
    const rms = Math.sqrt(sum / Math.max(1, end - start));
    envelope[b] = rms;
    if (rms > maxRms) maxRms = rms;
  }
  for (let b = 0; b < envBins; b++) envelope[b] = clamp(envelope[b] / maxRms, 0, 1);

  const processed = new Float32Array(len);
  // Sample-rate decimation: 22.05kHz (0%) -> ~7.35kHz (72% default) -> ~4.4kHz (100% ultra-crunchy PS1/PS2!)
  const decimateStep = 1 + Math.floor(crunchAmt * 3.8);
  const qSteps = Math.round(lerp(56, 7, crunchAmt));
  const trillHz = lerp(22, 34, crunchAmt) * speed;
  const rumbleHz = clamp(92 * pitchMul, 48, 195);
  // Warm amphibian low-pass coefficient to tame shrill digital aliasing while keeping chunky crunch
  const lpCut = lerp(4200, 1850, crunchAmt);
  const lpAlpha = clamp((2 * Math.PI * lpCut / sampleRate) / (1 + (2 * Math.PI * lpCut / sampleRate)), 0.08, 0.92);

  let held = 0;
  let envFollow = 0;
  let lpState = 0;
  let rumblePhase = 0;
  let peak = 0.01;

  for (let i = 0; i < len; i++) {
    const s = raw[i];
    const absS = Math.abs(s);
    envFollow += (absS - envFollow) * (absS > envFollow ? 0.018 : 0.0045);

    let mixed = s;
    if (addThroatRumble) {
      // Organic wet frog vocal-sac pulse + croak trill AM fused onto SAM vowels
      const t = i / sampleRate;
      const trill = 0.5 + 0.5 * Math.sin(2 * Math.PI * trillHz * t + 0.45 * Math.sin(2 * Math.PI * 6.5 * t));
      const amDepth = lerp(0.18, 0.46, crunchAmt);
      const am = 1.0 - amDepth * (1.0 - trill);

      // Pitch-modulated frog throat buzz following local vocal energy
      rumblePhase += (rumbleHz * (0.94 + 0.14 * trill)) / sampleRate;
      if (rumblePhase >= 1) rumblePhase -= 1;
      const throatPulse = (rumblePhase < 0.28 ? 1.0 : -0.42) * (0.55 + 0.45 * trill);
      mixed = mixed * am + throatPulse * envFollow * lerp(0.32, 0.58, crunchAmt);
    }

    // Authentic zero-order-hold PS1/PS2 sample-rate decimation + bit stepping
    if (i % decimateStep === 0) {
      let v = Math.tanh(mixed * lerp(1.15, 2.15, crunchAmt));
      if (crunchAmt > 0.04) v = Math.round(v * qSteps) / qSteps;
      held = v;
    }

    // Gentle warm amphibian smoothing to keep crunch earthy & animal rather than harsh metallic fizz
    lpState += lpAlpha * (held - lpState);
    const out = lerp(held, lpState, 0.58);
    processed[i] = out;
    const a = Math.abs(out);
    if (a > peak) peak = a;
  }

  const norm = 0.88 / peak;
  for (let i = 0; i < len; i++) processed[i] *= norm;

  return { pcm: processed, envelope };
}

export function speakFrogName(rawName) {
  const text = (rawName || "Jeremy").trim() || "Jeremy";
  const speed = state.voiceSpeed;
  const bodyPitch = clamp(1.0 / Math.pow(state.bodySize, 0.42), 0.72, 1.38);
  const pitchMul = clamp(bodyPitch * state.voicePitch, 0.38, 2.20);
  const ctx = getAudioCtx();

  // Stop any overlapping previous speech utterance
  if (activeSpeechSource) {
    try { activeSpeechSource.stop(); } catch {}
    activeSpeechSource = null;
  }

  const sampleRate = 22050;

  // MODE 1 (optional): Client-Side SAM (Software Automatic Mouth) tuned for earthy animal frog vocals
  if (state.voiceMode === "sam" && typeof window.SamJs === "function" && ctx) {
    const samText = text.replace(/[^a-zA-Z0-9\s'-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 32) || "Jeremy";
    // SAM pitch & speed are inverted (higher number = deeper pitch / slower speed).
    // Keep throat & mouth in lower hollow animal range (~80-124), avoiding SAM's 150-200 "alien/robot" range!
    const samPitch = clamp(Math.round(114 / pitchMul), 36, 178);
    const samSpeed = clamp(Math.round(86 / speed), 40, 155);
    const samThroat = clamp(Math.round(104 - (state.bodySize - 1.0) * 18), 72, 130);
    const samMouth = clamp(Math.round(102 - (state.mouthSize - 1.0) * 14), 76, 128);

    let rawBuf = null;
    try {
      const sam = new window.SamJs({
        pitch: samPitch,
        speed: samSpeed,
        throat: samThroat,
        mouth: samMouth
      });
      rawBuf = sam.buf32(samText);
    } catch {
      rawBuf = null;
    }

    if (rawBuf && rawBuf.length > 64) {
      const totalDur = rawBuf.length / sampleRate;
      const { pcm, envelope } = applyPs2FrogCrunch(rawBuf, sampleRate, state.voiceCrunch, pitchMul, speed, true);

      const audioBuf = ctx.createBuffer(1, pcm.length, sampleRate);
      audioBuf.getChannelData(0).set(pcm);

      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = audioBuf;
      activeSpeechSource = src;

      // Deep resonant bullfrog throat cavity + warm PS2 animal low-pass (cuts metallic synth buzz)
      const throatPeak = ctx.createBiquadFilter();
      throatPeak.type = "peaking";
      throatPeak.frequency.value = clamp(390 * Math.pow(pitchMul, 0.35), 180, 880);
      throatPeak.Q.value = 2.1;
      throatPeak.gain.value = 7.5;

      const animalLp = ctx.createBiquadFilter();
      animalLp.type = "lowpass";
      animalLp.frequency.value = lerp(2900, 1700, state.voiceCrunch);
      animalLp.Q.value = 1.4;

      const bus = createVoiceBus(ctx, 0.72);
      src.connect(throatPeak);
      throatPeak.connect(animalLp);
      animalLp.connect(bus);

      src.start(now);
      src.onended = () => { if (activeSpeechSource === src) activeSpeechSource = null; };

      return { text, totalDur, syllables: 1, envelope };
    }
  }

  // DEFAULT MODE: Crunchy Animal / PS2 Frog Babble PCM Synthesizer
  const syllables = parseNameSyllables(text);
  const sylDurBase = 0.155 / speed;
  const gapDur = 0.022 / speed;
  const sylDurs = syllables.map((sy, idx) => {
    const isLast = idx === syllables.length - 1;
    return sylDurBase * (isLast ? 1.38 : (sy.stressed ? 1.04 : 0.88));
  });
  const totalDur = Math.max(
    0.30,
    sylDurs.reduce((acc, d) => acc + d, 0) + Math.max(0, syllables.length - 1) * gapDur + 0.04
  );

  if (ctx) {
    const totalSamples = Math.max(512, Math.floor(totalDur * sampleRate));
    const raw = new Float32Array(totalSamples);

    // Deterministic per-name PRNG so each name keeps a consistent animal cadence
    let nameSeed = 2166136261;
    for (let i = 0; i < text.length; i++) {
      nameSeed ^= text.charCodeAt(i);
      nameSeed = Math.imul(nameSeed, 16777619);
    }
    const rng = mulberry32(nameSeed >>> 0);

    // Scale animal vocal tract with frog body & mouth proportions
    const fShift = clamp(Math.pow(pitchMul, 0.38) * 0.84 * (1.06 - (state.mouthSize - 1.0) * 0.12), 0.52, 1.38);
    let cursorSample = Math.floor(0.012 * sampleRate);

    syllables.forEach((sy, idx) => {
      const isLast = idx === syllables.length - 1;
      const dur = sylDurs[idx];
      const nSamp = Math.max(128, Math.floor(dur * sampleRate));
      const baseF0 = (sy.stressed ? 132 : 112) * pitchMul * (0.94 + rng() * 0.12);
      const f1Target = clamp(sy.f1 * fShift, 180, 1450);
      const f2Target = clamp(sy.f2 * fShift, 420, 2600);
      const f1Coeff = 2 * Math.sin(Math.PI * f1Target / sampleRate);
      const f2Coeff = 2 * Math.sin(Math.PI * f2Target / sampleRate);
      const q1 = 0.28; // rich bullfrog throat cavity resonance
      const q2 = 0.34; // vowel articulation resonance
      const croakRate = (20 + rng() * 11 + state.voiceCrunch * 9) * speed;

      // Two stable Chamberlin State-Variable Filters (bandpass formant resonators)
      let low1 = 0, band1 = 0;
      let low2 = 0, band2 = 0;
      let glotPhase = 0;
      let subPhase = 0;
      let clickNoiseLp = 0;

      for (let i = 0; i < nSamp; i++) {
        const outIdx = cursorSample + i;
        if (outIdx >= totalSamples) break;

        const u = i / nSamp; // 0..1 within syllable
        const t = i / sampleRate;

        // Amphibian ribbit pitch arc: quick upward gulp on start, bullfrog dip on tail
        let pitchArc;
        if (isLast) {
          pitchArc = u < 0.25 ? lerp(0.92, 1.12, u / 0.25) : lerp(1.12, 0.70, (u - 0.25) / 0.75);
        } else if (sy.stressed) {
          pitchArc = u < 0.35 ? lerp(0.84, 1.24, u / 0.35) : lerp(1.24, 0.96, (u - 0.35) / 0.65);
        } else {
          pitchArc = lerp(0.90, 1.10, Math.sin(u * Math.PI));
        }

        // Bumpy wet vocal-sac rattle (organic frog croak pulses)
        const trillWave = 0.5 + 0.5 * Math.sin(2 * Math.PI * croakRate * t + 0.6 * Math.sin(2 * Math.PI * 7.2 * t));
        const instF0 = clamp(baseF0 * pitchArc * (0.94 + 0.13 * trillWave), 42, 640);

        glotPhase += instF0 / sampleRate;
        if (glotPhase >= 1) glotPhase -= 1;
        subPhase += (instF0 * 0.5) / sampleRate;
        if (subPhase >= 1) subPhase -= 1;

        // Asymmetric frog glottal pulse + gritty sub-octave throat growl
        const glot = (glotPhase < 0.24 ? (1.0 - glotPhase / 0.24) : -0.34 * (1.0 - glotPhase));
        const saw = 2 * glotPhase - 1;
        const subGrowl = (subPhase < 0.35 ? 0.45 : -0.25);
        const vocalSrc = (glot * 0.62 + saw * 0.38 + subGrowl * 0.28) * (0.48 + 0.52 * trillWave);

        // Wet consonant attack (tongue click / croak scrape)
        let cons = 0;
        if (sy.hasPlosive && t < 0.028 / speed) {
          const decay = Math.exp(-t * 115 * speed);
          const n = rng() * 2 - 1;
          clickNoiseLp += 0.32 * (n - clickNoiseLp);
          cons = clickNoiseLp * decay * 1.35;
        } else if (sy.hasFric && t < 0.046 / speed) {
          const decay = Math.exp(-t * 58 * speed);
          const n = rng() * 2 - 1;
          clickNoiseLp += 0.55 * (n - clickNoiseLp);
          cons = (n - clickNoiseLp * 0.6) * decay * 0.85;
        }

        const exc = vocalSrc + cons;

        // SVF Formant 1 (throat cavity)
        const high1 = exc - low1 - q1 * band1;
        band1 += f1Coeff * high1;
        low1 += f1Coeff * band1;

        // SVF Formant 2 (mouth vowel shape)
        const high2 = exc - low2 - q2 * band2;
        band2 += f2Coeff * high2;
        low2 += f2Coeff * band2;

        // Syllable amplitude envelope with punchy frog gulp onset
        const atk = Math.min(1, u / 0.11);
        const rel = u > 0.68 ? Math.pow(clamp(1 - (u - 0.68) / 0.32, 0, 1), 1.45) : 1.0;
        const env = atk * rel;

        raw[outIdx] += (band1 * 1.45 + band2 * 0.85 + low1 * 0.38 + cons * 0.35) * env;
      }

      cursorSample += nSamp + Math.floor(gapDur * sampleRate);
    });

    const { pcm, envelope } = applyPs2FrogCrunch(raw, sampleRate, state.voiceCrunch, pitchMul, speed, false);
    const audioBuf = ctx.createBuffer(1, pcm.length, sampleRate);
    audioBuf.getChannelData(0).set(pcm);

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = audioBuf;
    activeSpeechSource = src;

    const throatBoost = ctx.createBiquadFilter();
    throatBoost.type = "peaking";
    throatBoost.frequency.value = clamp(420 * Math.pow(pitchMul, 0.35), 200, 920);
    throatBoost.Q.value = 1.9;
    throatBoost.gain.value = 5.5;

    const bus = createVoiceBus(ctx, 0.74);
    src.connect(throatBoost);
    throatBoost.connect(bus);

    src.start(now);
    src.onended = () => { if (activeSpeechSource === src) activeSpeechSource = null; };

    return { text, totalDur, syllables: syllables.length, envelope };
  }

  return { text, totalDur, syllables: syllables.length, envelope: null };
}

export function playHopSound(isLanding) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  if (!isLanding) {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = "sine"; osc.frequency.setValueAtTime(115, now); osc.frequency.exponentialRampToValueAtTime(240, now + 0.11);
    g.gain.setValueAtTime(0.14, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(g); g.connect(ctx.destination); osc.start(now); osc.stop(now + 0.13);
    return;
  }
  if (state.environment === "lilypads") {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = "sine"; osc.frequency.setValueAtTime(220, now); osc.frequency.exponentialRampToValueAtTime(480, now + 0.08);
    g.gain.setValueAtTime(0.16, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
    osc.connect(g); g.connect(ctx.destination); osc.start(now); osc.stop(now + 0.11);
    const bufSize = Math.floor(ctx.sampleRate * 0.18);
    const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < bufSize; i++) ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.35));
    const noise = ctx.createBufferSource(); noise.buffer = buf;
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1150; bp.Q.value = 1.4;
    const ng = ctx.createGain(); ng.gain.value = 0.22;
    noise.connect(bp); bp.connect(ng); ng.connect(ctx.destination); noise.start(now);
  } else {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = "triangle"; osc.frequency.setValueAtTime(105, now); osc.frequency.exponentialRampToValueAtTime(42, now + 0.09);
    g.gain.setValueAtTime(0.18, now); g.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
    osc.connect(g); g.connect(ctx.destination); osc.start(now); osc.stop(now + 0.11);
  }
}
