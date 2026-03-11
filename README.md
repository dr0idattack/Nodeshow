# NodeShow - Professional Audio-Reactive Light Show System

A professional-grade cross-platform Electron application for live musical performances, providing real-time audio-reactive DMX lighting control, intelligent color management, and multi-display video projection.

## Key Capabilities

- **Real-time Audio Analysis**: Frequency band separation (bass, mid, treble) with beat detection using naudiodon and essentia.js
- **AI Audio Intelligence**: TensorFlow.js + YAMNet model for audio event detection (sirens, vocals, applause, bass drops, build-ups, impacts, silence) with context-aware lighting responses
- **Ultra-Responsive DMX Light Control**: Custom SerialDMXDriver for FT232RNL+MAX485 interfaces with 250kbps DMX512 protocol
- **Advanced Lighting Effects**: 8+ dynamic effects including par_impact, wash_pulse, color_chase, and static_scene
- **Intelligent Color System**: Tempo-aware color cycling with primary/secondary color themes and automatic wash light alternation
- **Multi-Display Video**: Synchronized video projection with visualization modes
- **Song Configuration**: Per-song lighting settings with custom reactivity modes and sequence ordering
- **Live Performance Ready**: Seamless song switching without stopping the show
- **Simulator Mode**: Test and program shows without physical DMX hardware

## Prerequisites

1. **Node.js 20 LTS**: Required for naudiodon and native modules (use `.nvmrc` - `nvm use` recommended)
2. **npm 9.8.1+**: Package manager
3. **Microphone Permissions**: Grant microphone access for audio analysis in System Settings → Privacy & Security → Microphone

## Installation

### Quick Setup

```bash
# Clone the repository
git clone <repository-url>
cd nodeshow

# Install dependencies
npm install

# Build TypeScript sources
npm run build

# Launch the application
npm start
```

### Development Commands

- `npm run build` - Compile TypeScript to JavaScript
- `npm start` - Build and run the Electron application
- `npm test` - Run Vitest test suite
- `npm run lint` - Run ESLint validation
- `npm run format:fix` - Apply Prettier formatting
- `npx tsc --noEmit` - Type check without emitting files

### Contributing

- Use feature branches and open PRs into `main`.
- Run `npm run build`, `npm test`, and `npm run lint` before opening a PR.
- Keep the repo root clean: do not commit logs, coverage output, or `dist/`.

### Support

If NodeShow helps your shows, consider supporting ongoing development. Sponsorship links are listed in the GitHub Sponsors panel (coming soon).

## Quick Start Guide

1. **Start the Application**: Run `npm start`
2. **Configure DMX Lights**: Add lights with DMX channel assignments in the DMX Config tab
3. **Create Songs**: Configure songs with intensity, reactivity, and color themes in Song Config tab
4. **Run the Light Show**: Select a song and click "Start Show" in the Light Show tab

## DMX Hardware Configuration

### Proven Working Setup

- **Interface**: FT232RNL USB to DMX adapter with MAX485 chip
- **Driver**: Custom SerialDMXDriver (`src/dmx/SerialDMXDriver.ts`)
- **Baud Rate**: 250,000 (DMX512 standard)
- **Configuration**: 8 data bits, 2 stop bits, no parity
- **Frame Rate**: ~44Hz (23ms intervals)

**Important**: Standard DMX libraries (dmx4all, enttec) do NOT work with FT232RNL+MAX485 interfaces. This project uses a custom SerialPort-based implementation with baud rate switching for proper DMX break signal generation.

## Lighting System Architecture

### Runtime Flow (Current Implementation)

- **Audio → Lighting**: Renderer sends audio features over IPC (`audio-data-from-renderer`), main process forwards them to `LightShowService`.
- **LightShowService** (`src/services/LightShowService.ts`): Core runtime lighting engine that builds palettes, group patterns, beat envelopes, and per-light intensity/color targets.
- **DMXEngine** (`src/dmx/DMXEngine.ts`): Applies per-frame gating and step clamps before committing channels.
- **DMXController → SerialDMXDriver**: Writes channel data to hardware (or null driver in simulation).

> Note: `src/engine/LightShowEngine.ts` contains the older effect-based system (e.g., `par_impact`, `wash_pulse`).
> It is currently instantiated but not wired to IPC, so runtime lighting is driven by `LightShowService`.

### Frequency-Reactive Lighting

- **PAR Lights**: Respond to treble frequencies (guitar, vocals) with ultra-fast transitions
- **Wash Lights**: React to bass frequencies (drums, bass guitar) with smooth pulsing
- **Accent Lights**: Special effects with probability-based triggering
- **Moving Heads**: Pan/tilt control with patterns (sweep, circle, bounce, figure8, random)

### Reactivity Modes

- **Easy**: 12-beat cycles, 1.2s fade duration, gentle transitions
- **Medium**: 8-beat cycles, 0.7s fades, balanced responsiveness
- **Very Reactive**: 4-beat cycles, 0.15s ultra-fast fades, maximum responsiveness
- **Rave**: High-energy accents with aggressive beat gain and faster color motion

### Color Management

- **Primary/Secondary Colors**: Per-song color themes with automatic alternation
- **Tempo-Aware Cycling**: Color switches every 2-4 seconds based on BPM
- **HSL Interpolation**: Smooth color transitions via HSL color space
- **Random Color Mixing**: Configurable random color percentage per song

### AI Audio Intelligence

The AI audio intelligence system uses machine learning to detect specific audio events in real-time
and trigger context-aware lighting responses:

**Detected Events:**
- **siren**: Emergency vehicle sirens → red/blue alternating flash on PARs
- **bass_drop**: Sudden bass energy spike → white flash on all lights
- **impact**: Percussive impacts → white flash on all lights
- **applause**: Crowd applause → cyan/magenta alternating on wash
- **vocal_start/end**: Vocal detection → spotlight effects on moving heads, accent colors on PARs
- **build_up**: Rising energy → orange glow building across all lights
- **silence**: Extended quiet periods → dim blue ambient lighting

**Configuration:**

Enable in `config/settings.json`:
```json
{
  "audio_intelligence": {
    "enabled": true,
    "model_path": "/path/to/yamnet/model.json",
    "inference_interval_ms": 500,
    "enabled_events": ["siren", "vocal_start", "bass_drop", "applause", "impact", "build_up", "silence"],
    "thresholds": {
      "siren_confidence": 0.7,
      "vocal_confidence": 0.6,
      "bass_drop_multiplier": 3.0,
      "silence_threshold": 0.05
    }
  }
}
```

Or use environment variables:
- `NODE_SHOW_AUDIO_INTELLIGENCE=1` - Enable AI detection
- `NODE_SHOW_YAMNET_MODEL_URL=/path/to/model.json` - YAMNet model path

**Model Setup:**

Download the YAMNet TensorFlow.js model and store it outside the repository:
```bash
# Example location
mkdir -p ~/dev/nodeshow-models/yamnet
# Download model.json and weights (.bin files) to this directory
```

The system uses TensorFlow.js with the YAMNet audio classification model for event detection,
combined with custom heuristics for bass drops, build-ups, and silence detection.

## Audio Frequency Bands

Tune bass/mid/treble cutoffs in the Settings UI (Audio Settings) or in `config/settings.json`:

```json
{
  "audio": {
    "frequency_ranges": {
      "bass_low_hz": 40,
      "bass_high_hz": 220,
      "mid_high_hz": 2000,
      "treble_high_hz": 9000
    }
  }
}
```

## Offline Song Matching (Local Fingerprints)

NodeShow can auto-detect songs from the live mic input and apply the matching song configuration.
Fingerprints are built offline from the songs in `config/songs.json` (using `audio_path` if present,
otherwise `video_path`).

### Build fingerprints

Requires `ffmpeg` in your PATH:

```bash
node tools/song-fingerprints/build.js
```

This writes `config/song_fingerprints.json`. You can limit the analyzed duration with
`NODE_SHOW_FINGERPRINT_MAX_SEC` (default: 180 seconds).

### Enable auto-match

Toggle **Song Matching → Enable auto song detection** in the Settings UI, or set:

```json
{
  "song_match": {
    "enabled": true,
    "match_window_seconds": 12,
    "match_interval_ms": 2500,
    "min_score": 0.72,
    "cooldown_ms": 20000
  }
}
```

## Lyric Keyword Triggers (macOS Speech + whisper.cpp)

NodeShow can react to specific lyric keywords using either macOS native speech recognition or
whisper.cpp for better noise robustness. Keyword rules, colors, and targets are editable in the Settings UI.

### Build the macOS speech listener

```bash
./tools/macos-speech/build.sh
```

This produces `tools/macos-speech/macos-speech-listener`. Set the lyric provider to `macos_speech`
in the Settings UI (Lyric Keyword Triggers), then enable the feature. You will be prompted for
microphone and speech recognition permissions on first run.

### Build the whisper.cpp listener

whisper.cpp runs locally and can be more accurate in loud rooms, at the cost of higher CPU usage.

```bash
# Install SDL2 (required for microphone capture)
brew install sdl2

./tools/whisper.cpp/build.sh
```

Download a ggml model (example: `ggml-medium.en.bin`) into a local models directory, then set:

- Settings → Lyric Keyword Triggers → Provider: `whisper_cpp`
- Model Path: absolute path to the model file
- Language: `en` (or your locale)

If whisper.cpp cannot start, NodeShow falls back to macOS speech automatically.

## Video Mode (Camera Color Sampling)

Video mode samples the center of a camera feed and softly matches that color on washes, PARs, and
moving heads (which point upward). Configure brightness and sampling interval in Settings → Video Mode,
then select the `video` reactivity mode on a song.

Use **Open Camera Sampler** to position the sample box over the on-screen region you want to track.
Pick a specific camera in Settings → Video Mode if you have multiple connected. The app will prompt for
camera permissions the first time you enable it.
Lower the **Color Smoothing** slider for faster changes, or raise it for slower, softer transitions.

## Configuration Storage

Configurations are stored in SQLite and exported to JSON in `config/` for compatibility:

- `config/lights.json`: DMX light definitions and channel mappings
- `config/songs.json`: Song library with lighting settings and video assignments
- `config/settings.json`: System preferences for audio, DMX, video, and UI
- `config/song_fingerprints.json`: Offline fingerprints for song matching
- `config/nodeshow.db`: SQLite database (authoritative config store)

Use Settings → Lighting Configuration → Manage Fixtures to edit `config/lights.json` through the UI.

### SQLite Migrations

When schema changes are needed, update `src/db/schema.ts` and generate a new migration:

```bash
npm run db:generate
```

Migrations run automatically on app start.

## Technology Stack

- **Runtime**: Electron 38.x, Node.js 20+
- **Language**: TypeScript 5.9+
- **Audio**: naudiodon 2.3.6, essentia.js 0.1.3
- **AI/ML**: @tensorflow/tfjs-node 4.x (YAMNet audio event classification)
- **DMX Control**: serialport 13.0.0 (custom driver)
- **Color Processing**: colorsys 1.0.22
- **Build Tools**: TypeScript, ESLint, Prettier, Vitest

## File Structure

```
nodeshow/
├── src/
│   ├── main.ts                      # Electron entry point (main process)
│   ├── preload.ts                   # IPC bridge script
│   ├── audio/
│   │   ├── AudioAnalyzer.ts         # Real-time audio processing
│   │   ├── AudioEventDetector.ts    # AI audio event detection (TensorFlow.js + YAMNet)
│   │   └── WebAudioAnalyzer.ts      # Web Audio API analyzer (renderer)
│   ├── dmx/
│   │   ├── DMXController.ts         # Hardware abstraction
│   │   ├── DMXEngine.ts             # DMX protocol engine with gating
│   │   └── SerialDMXDriver.ts       # Custom FTDI DMX512 driver
│   ├── engine/
│   │   ├── ColorEngine.ts           # Legacy color palette generation
│   │   ├── ColorManager.ts          # Color utilities, mixing, HSL conversion
│   │   ├── EventEffectManager.ts    # Audio event → lighting effect mapping
│   │   ├── LightShowEngine.ts       # Legacy effect-based engine
│   │   ├── MovingHeadController.ts  # Pan/tilt patterns, sync mode control
│   │   ├── PatternEngine.ts         # 4-step beat-synced alternating patterns
│   │   └── ReactivityProfiles.ts    # Mode configs (easy/medium/reactive/rave)
│   ├── services/
│   │   ├── AudioService.ts          # Audio IPC coordination
│   │   ├── LightShowService.ts      # Main lighting orchestration
│   │   └── VideoPlayerService.ts    # Video playback control
│   ├── managers/
│   │   └── ConfigManager.ts         # JSON configuration I/O
│   ├── db/
│   │   ├── index.ts                 # SQLite config store + migrations
│   │   └── schema.ts                # Drizzle schema definitions
│   ├── video/
│   │   └── VideoController.ts       # Video + visualization rendering
│   └── types/                       # TypeScript type definitions
├── renderer/
│   ├── main.js                      # UI controller (renderer process)
│   ├── VisualizationController.js   # Canvas visualization modes
│   └── WebAudioAnalyzer.js          # Browser Web Audio API
├── config/                          # JSON configuration files
│   ├── settings.json                # System settings + AI config
│   ├── songs.json                   # Song library
│   ├── song_fingerprints.json       # Offline song fingerprints
│   ├── lights.json                  # DMX fixture definitions
│   ├── dmx_engine.json              # DMX gating parameters
│   └── nodeshow.db                  # SQLite configuration database
├── drizzle/                         # SQLite migrations (Drizzle)
├── tests/                           # Vitest test suite
├── dist/                            # Compiled JavaScript (generated)
├── package.json                     # Dependencies and scripts
└── tsconfig.json                    # TypeScript configuration
```

## Troubleshooting

- **DMX Hardware Not Detected**: Ensure FT232RNL interface is connected. Application defaults to simulator mode if not found.
- **Audio Issues**: Check microphone permissions in System Settings
- **Build Errors**: Run `npm install` and ensure Node.js 20+ is installed
- **Type Errors**: Run `npx tsc --noEmit` to check for TypeScript issues

## Development

See `architecture.md` for detailed architecture guidance including IPC communication details and component relationships.

## Documentation Sources

Project documentation lives in `README.md`, `AGENTS.md`, and `architecture.md`. Please avoid adding new
documentation files elsewhere.

## Git Workflow

Use PRs for changes into `main`. A local pre-push hook is available at `tools/git-hooks/pre-push`
to block direct pushes to `main`. Install it by copying to `.git/hooks/pre-push` and making it
executable:

```bash
cp tools/git-hooks/pre-push .git/hooks/pre-push
chmod +x .git/hooks/pre-push
```

### Extending the Application

1. **Audio Analysis**: Modify `src/audio/AudioAnalyzer.ts`
2. **DMX Control**: Extend `src/dmx/DMXController.ts` or `src/dmx/DMXEngine.ts`
3. **Lighting Engine**: Update `src/services/LightShowService.ts` (current runtime) or `src/engine/LightShowEngine.ts` (legacy effects)
4. **Video Control**: Update `src/video/VideoController.ts`
5. **UI Components**: Modify renderer code and IPC handlers in `src/main.ts`
