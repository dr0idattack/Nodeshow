# Architecture Overview

This file is the canonical architecture reference for NodeShow. Keep documentation aligned with
`README.md` and `AGENTS.md`, and avoid adding additional doc files elsewhere.

## High-Level Runtime Flow

1. Renderer captures audio features and sends them over IPC (`audio-data-from-renderer`).
2. Main process forwards features into the lighting runtime via `LightShowService`.
3. `LightShowService` builds palettes, group patterns, beat envelopes, and per-light target states.
4. `DMXEngine` applies gating and step clamps to staged channel updates.
5. `DMXController` writes DMX channels through `SerialDMXDriver` (hardware) or a null driver (sim).

## Service Layer (Orchestration)

- `src/services/AudioService.ts`: IPC coordination for audio and diagnostics. Audio analysis is
  renderer-driven.
- `src/services/LightShowService.ts`: Runtime lighting engine, palette blending, pattern sequencing,
  moving head control, and visualization snapshots.
- `src/services/VideoPlayerService.ts`: Video playback orchestration and display control.

## Core Components (Engines & Controllers)

- `src/audio/AudioAnalyzer.ts`: Real-time audio processing and BPM detection.
- `src/engine/LightShowEngine.ts`: Legacy effect-based engine (par_impact, wash_pulse, etc.).
- `src/engine/ColorEngine.ts`: Palette selection and color generation.
- `src/dmx/DMXEngine.ts`: Per-frame DMX safeguards (min on/off and step clamps).
- `src/dmx/DMXController.ts`: Hardware abstraction and channel routing.
- `src/dmx/SerialDMXDriver.ts`: Custom DMX512 serial driver for FT232RNL+MAX485 hardware.
- `src/video/VideoController.ts`: Visualization and video playback logic.
- `src/managers/ConfigManager.ts`: JSON configuration I/O and defaults.

## Configuration System

All configurations live in `config/`:

- `config/lights.json`: DMX light definitions and channel mappings
- `config/songs.json`: Song library with lighting settings and video assignments
- `config/settings.json`: System preferences (audio, DMX, video, UI)

## DMX Hardware Notes

The FT232RNL+MAX485 interface relies on the custom SerialDMX driver:

- Baud: 250,000
- Data bits: 8, stop bits: 2, parity: none
- Break generation: baud-rate switch trick (250k ↔ 99.9k)
- Universe size: 513 bytes (start code + 512 channels)

## IPC Touchpoints (Main Process)

Key handlers in `src/main.ts`:

- `audio-data-from-renderer`: audio stream + visualization snapshot
- `light-show-start`, `light-show-stop`, `light-show-set-song-config`
- `moving-head-set-pattern`, `moving-head-set-speed`, `moving-head-set-dimmer`
- `video-play`, `video-stop`, `create/close/toggle-visualization-window`

## Light Grouping Rules

Grouping is determined by naming conventions and type hints:

- Wash: "wash", "flood", "panel", "strip"
- Par: "par", "spot", "beam"
- Moving head: "moving", "mover", "head" (also treated as accent)
- Accent: default fallback

## Lighting Engine Notes

- PAR fixtures are 6-channel RGB with: 1=dimmer, 2=red, 3=green, 4=blue, 5=strobe, 6=mode.
- Wash fixtures are 7-channel RGB with: 1=dimmer, 2=red, 3=green, 4=blue, 5=strobe, 6=mode,
  7=mode-speed/color select.
- Keep mode/strobe channels at 0 to stay in manual RGB mode.
- `LightShowService` hard-zeros `strobe`, `mode`, and `mode_speed` channels when present, so DMX
  configs should include those mappings in `config/lights.json`.
- `dimmer_cap` (optional per light) and fixture-safe ranges are applied to avoid accidental strobe
  ranges on dimmer channels.

## Fixture Channel Map (QLC+ Reference)

PAR (CO-Z Par 1 / CO-Z Par 7, 6-channel):
- CH1: Master Dimmer
- CH2: Red
- CH3: Green
- CH4: Blue
- CH5: Strobe
- CH6: Mode / Other settings

Wash (Wall Washer 24x3W, 7-channel):
- CH1: Master Dimmer
- CH2: Red
- CH3: Green
- CH4: Blue
- CH5: Strobe / Shutter
- CH6: Macro / Auto Program
- CH7: Speed / Time

## Development Notes

- Use `./start.sh` for a full bootstrap.
- `LightShowService` is the active lighting runtime; `LightShowEngine` is legacy.
- Avoid altering BPM logic in `src/audio/AudioAnalyzer.ts` without explicit request.
