# Virtual Frog

An interactive PS2-style 3D digital frog web app built with raw WebGL (240p pixelated framebuffer + 4x4 Bayer ordered dithering), [Materia-UI](https://www.materia-ui.com/) FF7-inspired controls, and 100% client-side Web Audio frog sound & speech synthesis.

Live demo: https://virtualfrog.cloud.run

![Website screenshot](screenshot.png)

## Features

- **PS2-Style WebGL Renderer:** Custom 240p offscreen framebuffer with 4x4 Bayer dithering, procedural 256x256 textures, and 360-degree click/drag/scroll/pinch camera controls.
- **Body, Color & Patterns:** 8 real-time body proportion sliders (including stance height), 4 color pickers, 5 procedural spot/stripe patterns, and 6 species presets.
- **Client-Side Audio & Speech:** Procedural Web Audio croak SFX (`Bullfrog`, `Tree Frog`, `Spring Peeper`, `Pond Chorus`, `Toad Trill`) plus crunchy animal/PS2 **Frog Babble** and vendored **SAM** speech synthesis with pitch, speed, and crunch controls.
- **3 Environments:** Grey Void, sunlit Forest Floor, and daytime Lily Pads (randomized on load) with forward hopping and camera tracking.
- **Zero Build Step:** Pure native ES modules served by a minimal Node.js 22 static HTTP server.

## Project Structure

- `index.html` — HTML shell and Materia-UI layout
- `styles/main.css` — Layout, responsive rules, and Materia-UI overrides
- `src/state.js` — App state, presets, slider definitions, and math/noise helpers
- `src/audio.js` — Web Audio croak SFX, hop SFX, Frog Babble synth, and SAM DSP
- `src/textures.js` — Procedural 256x256 frog skin patterns and world textures
- `src/frogMesh.js` — Parametric 3D frog mesh & rig generator
- `src/environments.js` — Low-poly Forest Floor & Lily Pads props and palettes
- `src/renderer.js` — Matrix math and WebGL PS2 renderer
- `src/ui.js` — Materia-UI controls, tabs, sliders, and toast wiring
- `src/main.js` — Camera controls, simulation state, and main render loop
- `vendor/` — Vendored Materia-UI CSS/fonts and `sam-js`
- `server.js` — Zero-dependency Node.js static file server

## Local Development

Requires Node.js 22+:

```bash
npm start
```

Then open `http://localhost:8080`.
