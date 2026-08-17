# Architecture Overview

This file is the canonical architecture reference for NodeShow. Keep documentation aligned with
`README.md` and `AGENTS.md`, and avoid adding additional doc files elsewhere.

## High-Level Runtime Flow

1. Renderer captures audio features and sends them over IPC (`audio-data-from-renderer`).
2. Main process forwards features into the lighting runtime via `LightShowService`.
3. If AI audio intelligence is enabled, `AudioEventDetector` processes audio frames and detects events.
4. Detected audio events are forwarded to `LightShowService` via `updateAudioEvents()`.
5. `LightShowService` builds palettes, group patterns, beat envelopes, event effects, and per-light target states.
6. `DMXEngine` applies gating and step clamps to staged channel updates.
7. `DMXController` writes DMX channels through `SerialDMXDriver` (hardware) or a null driver (sim).

## Service Layer (Orchestration)

- `src/services/AudioService.ts`: IPC coordination for audio and diagnostics. Audio analysis is
  renderer-driven.
- `src/services/LightShowService.ts`: Runtime lighting engine, palette blending, pattern sequencing,
  moving head control, and visualization snapshots.
- `src/services/VideoPlayerService.ts`: Video playback orchestration and display control.

## Core Components (Engines & Controllers)

### Audio Processing
- `src/audio/AudioAnalyzer.ts`: Real-time audio processing and BPM detection.
- `src/audio/AudioEventDetector.ts`: AI-powered audio event detection using TensorFlow.js and YAMNet.
- `src/audio/WebAudioAnalyzer.ts`: Web Audio API analyzer for renderer-side processing.

### Lighting Engine (Modular Architecture)
The lighting system has been modularized for maintainability:

- `src/engine/ReactivityProfiles.ts`: Mode configurations and profiles for easy/medium/very_reactive/rave modes. Defines intensity boost, smoothing, beat gain, and color blend parameters per mode.
- `src/engine/ColorManager.ts`: Color utilities including name-to-RGB conversion, HSL conversion, color mixing, weighted blending, per-light variation, and palette management.
- `src/engine/PatternEngine.ts`: 4-step beat-synced alternating pattern system. Controls on/off cycling of light groups synchronized to beats (0=Both ON, 1=Left OFF/Right ON, 2=Both ON, 3=Right OFF/Left ON).
- `src/engine/MovingHeadController.ts`: Pan/tilt movement patterns for moving head fixtures. Supports independent and sync modes with beat-synced position changes.
- `src/engine/EventEffectManager.ts`: Audio event-to-lighting mapping with priority system, cooldowns, and effect application (replace vs overlay modes).

### Legacy/Supporting Components
- `src/engine/LightShowEngine.ts`: Legacy effect-based engine (par_impact, wash_pulse, etc.).
- `src/engine/ColorEngine.ts`: Legacy palette selection and color generation.

### DMX Control
- `src/dmx/DMXEngine.ts`: Per-frame DMX safeguards (min on/off and step clamps).
- `src/dmx/DMXController.ts`: Hardware abstraction and channel routing.
- `src/dmx/SerialDMXDriver.ts`: Custom DMX512 serial driver for FT232RNL+MAX485 hardware.

### Video & Visualization
- `src/video/VideoController.ts`: Visualization and video playback logic.

### Configuration
- `src/managers/ConfigManager.ts`: JSON configuration I/O and defaults.
- `src/db/index.ts`: SQLite config store, migration runner, JSON import/export helpers.

## Configuration System

All configurations live in `config/`:

- `config/lights.json`: DMX light definitions and channel mappings
- `config/songs.json`: Song library with lighting settings and video assignments
- `config/song_fingerprints.json`: Offline fingerprints for auto song matching
- `config/settings.json`: System preferences (audio, DMX, video, UI)
- `config/nodeshow.db`: SQLite config database (authoritative store)

SQLite is the source of truth; JSON files are exported for compatibility and external editing.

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
- `lyrics-transcript`, `lyrics-update-config`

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

## Modular Lighting Engine Architecture

The lighting engine has been refactored into focused, single-responsibility modules:

```
LightShowService (orchestrator)
    ├── ReactivityProfiles    # Mode configurations
    ├── ColorManager          # Color utilities & mixing
    ├── PatternEngine         # Beat-synced patterns
    ├── MovingHeadController  # Pan/tilt control
    └── EventEffectManager    # Audio event effects
```

### Module Responsibilities

| Module | Responsibility | Key Exports |
|--------|---------------|-------------|
| `ReactivityProfiles` | Mode configs for easy/medium/reactive/rave | `getReactivityProfile()`, `MODE_CONFIGS`, `normalizeReactivityMode()` |
| `ColorManager` | Color operations, palette management | `mixColors()`, `hslToRgb()`, `getColorFromName()`, `pickAccentColor()` |
| `PatternEngine` | 4-step beat pattern logic | `advancePatternOnBeat()`, `getFixtureDimLevel()`, `updateGroupPatterns()` |
| `MovingHeadController` | Pan/tilt position sequences | `getState()`, `setPattern()`, sync mode toggle |
| `EventEffectManager` | Audio event → lighting effects | `processEvents()`, `getActiveEffect()`, `applyEffect()` |

### Data Flow

```
Audio Features → LightShowService
                      │
    ┌─────────────────┼─────────────────┐
    ↓                 ↓                 ↓
PatternEngine   ColorManager    EventEffectManager
    │                 │                 │
    └─────────────────┼─────────────────┘
                      ↓
            Per-Light Targets
                      ↓
                DMXEngine
                      ↓
              DMXController
```

### Extension Points

To add new reactivity modes:
1. Add mode to `ReactivityMode` type in `ReactivityProfiles.ts`
2. Add config to `MODE_CONFIGS`
3. Add profile in `getReactivityProfile()`

To add new audio events:
1. Add event type to `AudioEventType` in `AudioEventDetector.ts`
2. Add response in `getEventResponses()` in `EventEffectManager.ts`

To add new color palettes:
1. Add colors to `COLOR_MAP` in `ColorManager.ts`
2. Update `ACCENT_CANDIDATES` if needed

## Development Notes

- Use `./start.sh` for a full bootstrap.
- `LightShowService` is the active lighting runtime; `LightShowEngine` is legacy.
- Avoid altering BPM logic in `src/audio/AudioAnalyzer.ts` without explicit request.
- New lighting features should use the modular engines rather than adding to `LightShowService` directly.

## AI Audio Intelligence (Implemented)

The AI audio intelligence system uses TensorFlow.js with the YAMNet audio event classification model
to detect specific audio events and trigger context-aware lighting responses.

### Architecture

- **AudioEventDetector** (`src/audio/AudioEventDetector.ts`): Core event detection engine that
  combines YAMNet model predictions with custom audio heuristics.
- **Event Pipeline**: Audio frames from renderer → AudioEventDetector → LightShowService
- **Event Types**: siren, vocal_start, vocal_end, bass_drop, build_up, applause, impact, silence,
  genre_change

### Detection Methods

1. **YAMNet Model Predictions**: Detects sirens, vocals, applause, and impacts using pre-trained
   audio classification model
2. **Custom Heuristics**: Analyzes audio features for bass drops (bass energy spikes), build-ups
   (rising energy over time), and silence (low energy periods)

### Event-to-Lighting Mapping

Each event type triggers specific lighting responses defined in `LightShowService.getEventResponses()`:

- **siren**: Red/blue alternating flash on PARs, wash, and moving heads (priority 85-90, 2s duration)
- **bass_drop**: White flash on all lights (priority 100, 450ms duration, 300ms cooldown)
- **impact**: White flash on all lights (priority 95, 180ms duration, 150ms cooldown)
- **applause**: Cyan/magenta alternating on wash lights (priority 70, 1.5s duration, 500ms cooldown)
- **vocal_start**: White on moving heads + cyan/magenta on PARs (priority 60/65, 2s duration)
- **vocal_end**: Dim blue on wash lights (priority 55, 2.5s duration)
- **build_up**: Orange glow on all lights (priority 55, 2s duration, 1s cooldown)
- **silence**: Dim blue ambient on all lights (priority 65, 4s duration, 1s cooldown)

Effects support two modes:
- **replace**: Override normal lighting entirely
- **overlay**: Blend effect with existing lighting patterns

### Configuration

Enable via `config/settings.json` under `audio_intelligence`:

```json
{
  "audio_intelligence": {
    "enabled": true,
    "model_path": "/path/to/yamnet/model.json",
    "inference_interval_ms": 500,
    "enabled_events": ["siren", "vocal_start", "bass_drop", ...],
    "thresholds": {
      "siren_confidence": 0.7,
      "vocal_confidence": 0.6,
      "applause_confidence": 0.65,
      "impact_confidence": 0.7,
      "bass_drop_multiplier": 3.0,
      "build_up_duration": 4000,
      "silence_threshold": 0.05,
      "silence_duration": 2000
    }
  }
}
```

Environment variable overrides:
- `NODE_SHOW_AUDIO_INTELLIGENCE=1` - Force enable (0 to disable)
- `NODE_SHOW_YAMNET_MODEL_URL=/path/to/model.json` - Override model path

### Model Setup

- YAMNet model loaded locally via `tf.loadGraphModel()` (no npm package dependency)
- Store the model outside the repository and set `NODE_SHOW_YAMNET_MODEL_URL` to its `model.json` path.
- Model expects 16kHz audio, 0.975s windows (~15,600 samples)
- Inference runs at configurable interval (default 500ms) to balance detection latency and CPU usage

### Implementation Details

- Audio resampling: Input audio resampled from native rate (44.1kHz) to YAMNet's 16kHz requirement
- Queue-based processing: Audio frames queued and batched to match YAMNet's window size
- Event cooldowns: Prevents rapid re-triggering of same event type
- Priority system: Higher priority events can override lower priority active effects
- Logging: Detected events logged with 1.5s cooldown to avoid console spam

## Lyric Keyword Triggers (Configurable)

The lyric keyword trigger system listens for transcribed lyrics and maps keywords to lighting
effects through `EventEffectManager`. The pipeline is:

1. Speech-to-text engine produces transcript text.
2. IPC `lyrics-transcript` delivers the text into the main process.
3. `LyricKeywordService` matches configured keywords and emits `lyric_keyword` events.
4. `LightShowService.updateAudioEvents()` applies mapped event responses.

Configuration lives in `config/settings.json` under `lyrics_intelligence`, including:

- `enabled`, `min_confidence`, `cooldown_ms`
- `rules` with keyword lists, targets (wash/par/movingHead), colors, durations, priorities
- `provider`, `model_path`, and `language` for STT wiring

### Local STT Options (Implemented + Notes)

- **macOS Speech**: Native `SFSpeechRecognizer` with partial results and low latency on Apple hardware. Best option when
  running on macOS and you want quick keyword triggers with minimal CPU load.
- **whisper.cpp**: C++ builds with ggml models. The repo ships `tools/whisper.cpp` and spawns `build/bin/whisper-stream`
  when `lyrics_intelligence.provider` is `whisper_cpp`. Requires SDL2 for microphone capture.
- **faster-whisper**: Python + CTranslate2; faster on GPU, solid CPU performance with quantized models. Best if a local
  Python sidecar service is acceptable.
- **Vosk**: Lightweight CPU engine, decent accuracy for live lyrics with smaller models; easiest packaging for fully
  offline installs.

Preferred integration path is a local sidecar service that emits transcripts over IPC or stdout, feeding
`lyrics-transcript` without blocking the audio thread.

### macOS Speech Sidecar

The repository includes a Swift-based listener at `tools/macos-speech/MacSpeechListener.swift`. Build it with
`tools/macos-speech/build.sh`, which outputs `tools/macos-speech/macos-speech-listener`. The main process spawns this
binary when `lyrics_intelligence.provider` is set to `macos_speech`, then consumes newline-delimited JSON transcripts
from stdout.

### whisper.cpp Sidecar

The repo vendors whisper.cpp under `tools/whisper.cpp`. Build it with `tools/whisper.cpp/build.sh` (requires SDL2).
NodeShow spawns `tools/whisper.cpp/build/bin/whisper-stream` when `lyrics_intelligence.provider` is set to
`whisper_cpp`, parsing its stdout in real time. If whisper.cpp fails to start, the system falls back to macOS speech.

## Offline Song Matching (Fingerprints)

Song matching is an offline, local-only feature that compares live microphone audio to pre-built fingerprints:

1. Run `node tools/song-fingerprints/build.js` to generate `config/song_fingerprints.json`.
2. The renderer loads fingerprints over IPC (`get-song-fingerprints`).
3. Live audio frequency bands are sampled into a rolling window and compared to each song fingerprint.
4. The best match above the threshold triggers `selectSong()` to apply the song config.

Configuration lives in `config/settings.json` under `song_match`, including:

- `enabled`, `match_window_seconds`, `match_interval_ms`
- `min_score`, `cooldown_ms`

## Video Mode (Camera Sampling)

Video mode pulls average color from a draggable sample region in the renderer (camera feed). The renderer sends
normalized RGB samples to the main process via `light-show-set-video-color`. `LightShowService` applies the sampled
color to washes, PARs, and moving heads (moving heads are parked upward) with a configurable brightness set in
`config/settings.json` under `video_mode`.
