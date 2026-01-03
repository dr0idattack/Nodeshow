# NodeShow AI Audio Intelligence Spec

## Overview

This document specifies AI-powered features to transform NodeShow into an intelligent "Lighting Engineer" agent capable of making creative lighting decisions based on audio analysis.

**Design Constraints:**
- Must run locally (no internet required)
- Must fit within 16GB MacBook Pro memory budget
- Must not degrade real-time audio responsiveness (<50ms latency for reactive features)
- Should integrate seamlessly with existing LightShowService architecture

**Memory Budget:**
| Component | Allocation |
|-----------|------------|
| Electron + NodeShow | ~500MB |
| Current Audio Processing | ~200MB |
| TensorFlow.js + Models | ~300-500MB |
| Local LLM (when active) | ~4-6GB |
| OS + Headroom | ~8-10GB |

---

## Feature 1: Audio Event Detection

### Goal
Detect specific audio events (sirens, vocals, drops, etc.) in real-time and trigger corresponding lighting effects automatically.

### Priority: HIGH

### Detectable Events

| Event | Detection Method | Lighting Response |
|-------|-----------------|-------------------|
| Siren/Police | YAMNet classification | Red/blue alternating strobe on PARs |
| Vocal Presence | YAMNet + energy in 300-3000Hz | Spotlight effect, moving heads focus center |
| Vocal Absence | Inverse of above | Spread lighting, ambient wash |
| Bass Drop | Sudden energy spike in <100Hz after build | All fixtures flash white, then color burst |
| Build-up | Rising energy + high-pass filter sweep | Gradual intensity ramp, tighten colors |
| Applause/Crowd | YAMNet classification | Rainbow sweep, celebratory pattern |
| Gunshot/Impact | Transient detection | Single white flash |
| Silence | Energy below threshold | Fade to ambient/blackout |

### Technical Approach

**Model: YAMNet (Yet Another Mobile Network)**
- Pre-trained on AudioSet (2M+ YouTube clips, 521 classes)
- Optimized for mobile/edge deployment
- Available via TensorFlow.js (`@tensorflow-models/yamnet`)
- Input: 0.975s audio frames at 16kHz
- Output: 521 class probabilities

**Relevant YAMNet Classes:**
```
- Siren: class 396-400 (emergency vehicle, ambulance, police car, fire truck)
- Speech/Singing: class 0-16 (speech, singing, shout, etc.)
- Applause: class 87
- Gunshot: class 427
- Music genres: class 137-175
- Silence: class 494
```

**Custom Detectors (non-YAMNet):**
```typescript
interface CustomDetector {
  detectBassDrop(buffer: Float32Array, history: EnergyHistory): boolean;
  detectBuildUp(buffer: Float32Array, history: EnergyHistory): BuildUpState;
  detectTransient(buffer: Float32Array): boolean;
}
```

### Data Flow

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  Audio Input    │────▶│  AudioAnalyzer   │────▶│  EventDetector  │
│  (Microphone)   │     │  (existing)      │     │  (new)          │
└─────────────────┘     └──────────────────┘     └────────┬────────┘
                                                          │
                        ┌──────────────────┐              │
                        │  LightShowService│◀─────────────┘
                        │  (existing)      │   AudioEvent[]
                        └──────────────────┘
```

### Interface

```typescript
// src/audio/AudioEventDetector.ts

interface AudioEvent {
  type: AudioEventType;
  confidence: number;      // 0-1
  timestamp: number;       // ms
  duration?: number;       // ms (for sustained events)
  metadata?: Record<string, unknown>;
}

type AudioEventType =
  | 'siren'
  | 'vocal_start'
  | 'vocal_end'
  | 'bass_drop'
  | 'build_up'
  | 'applause'
  | 'impact'
  | 'silence'
  | 'genre_change';

interface AudioEventDetector {
  initialize(): Promise<void>;

  // Process audio frame, return detected events
  processFrame(audioBuffer: Float32Array): AudioEvent[];

  // Configure detection sensitivity
  setThresholds(config: EventThresholds): void;

  // Enable/disable specific event types
  setEnabledEvents(events: AudioEventType[]): void;

  // Cleanup
  dispose(): void;
}

interface EventThresholds {
  sirenConfidence: number;      // default 0.7
  vocalConfidence: number;      // default 0.6
  bassDropMultiplier: number;   // default 3.0 (3x normal bass = drop)
  buildUpDuration: number;      // default 4000ms
  silenceThreshold: number;     // default 0.05
  silenceDuration: number;      // default 2000ms
}
```

### Lighting Response Interface

```typescript
// src/services/LightShowService.ts (additions)

interface EventLightingResponse {
  event: AudioEventType;
  effect: LightingEffect;
  duration: number;           // ms
  priority: number;           // higher = override other effects
  blendMode: 'replace' | 'overlay' | 'add';
}

// Example responses
const EVENT_RESPONSES: Record<AudioEventType, EventLightingResponse> = {
  siren: {
    event: 'siren',
    effect: {
      type: 'police_strobe',
      colors: ['#ff0000', '#0000ff'],
      rate: 200,              // ms per color
      fixtures: ['par_left', 'par_right'],
    },
    duration: 0,              // 0 = until event ends
    priority: 90,
    blendMode: 'replace',
  },
  bass_drop: {
    event: 'bass_drop',
    effect: {
      type: 'flash_burst',
      colors: ['#ffffff', 'current_palette'],
      sequence: ['all_white_100ms', 'color_explosion_500ms'],
    },
    duration: 600,
    priority: 100,
    blendMode: 'replace',
  },
  // ... etc
};
```

### Performance Requirements

- Frame processing: <30ms per 1-second audio chunk
- YAMNet inference: ~20ms on M1/M2 Mac
- Event detection latency: <100ms from audio to lighting response
- Memory: <300MB for model + processing buffers
- CPU: Should not exceed 15% on single core during detection

### Configuration (UI)

Add to Settings modal:
```
Audio Intelligence
├── Enable Event Detection: [toggle]
├── Event Sensitivity: [slider 0.5-1.0]
├── Enabled Events:
│   ├── [x] Siren Detection (police strobe)
│   ├── [x] Vocal Detection (spotlight)
│   ├── [x] Bass Drop Detection (flash burst)
│   ├── [x] Build-up Detection (intensity ramp)
│   └── [x] Applause Detection (celebration)
└── Test Event: [dropdown] [Trigger]
```

---

## Feature 2: Song Structure Detection

### Goal
Automatically detect song sections (intro, verse, chorus, bridge, drop, outro) and adjust lighting intensity/complexity to match the musical structure.

### Priority: HIGH

### Song Sections

| Section | Characteristics | Lighting Style |
|---------|----------------|----------------|
| Intro | Low energy, building | Minimal, single color, slow movement |
| Verse | Medium energy, vocals prominent | Moderate intensity, focused colors |
| Pre-Chorus | Rising energy, building tension | Increasing intensity, color transitions |
| Chorus | High energy, full instrumentation | Full intensity, dynamic colors, fast movement |
| Bridge | Energy shift, often different feel | Contrasting colors, unique pattern |
| Drop | Maximum energy (EDM) | Strobes, all fixtures active, white flash |
| Breakdown | Reduced energy after drop | Pull back intensity, ambient |
| Outro | Declining energy | Fade down, return to single color |

### Technical Approach

**Option A: Feature-Based Heuristics (Recommended for v1)**
- Use existing audio features (energy, spectral centroid, flux)
- Track rolling statistics to detect significant changes
- Classify based on relative energy levels and rate of change

```typescript
interface StructureAnalyzer {
  // Real-time section estimation
  getCurrentSection(features: AudioFeatures): SongSection;

  // Confidence in current section detection
  getSectionConfidence(): number;

  // Detect upcoming transition (look-ahead)
  predictTransition(features: AudioFeatures): TransitionPrediction | null;
}

interface SongSection {
  type: 'intro' | 'verse' | 'chorus' | 'bridge' | 'drop' | 'breakdown' | 'outro' | 'unknown';
  intensity: number;        // 0-1, relative energy level
  started: number;          // timestamp
  estimatedDuration?: number;
}

interface TransitionPrediction {
  fromSection: SongSection['type'];
  toSection: SongSection['type'];
  probability: number;
  estimatedTimeMs: number;  // time until transition
}
```

**Option B: ML-Based (Future Enhancement)**
- Train lightweight CNN on labeled song structure data
- Use ONNX runtime for inference
- Requires curated training dataset

### Detection Algorithm (Heuristics)

```typescript
class StructureDetector {
  private energyHistory: RingBuffer<number>;      // 30 seconds
  private spectralHistory: RingBuffer<number>;
  private sectionHistory: SongSection[];

  detectSection(features: AudioFeatures): SongSection {
    const currentEnergy = features.energy;
    const avgEnergy = this.energyHistory.average();
    const maxEnergy = this.energyHistory.max();
    const energyPercentile = this.energyHistory.percentileOf(currentEnergy);

    const energyDerivative = this.getEnergyDerivative();  // rising/falling
    const spectralBrightness = features.spectralCentroid / 10000;

    // Classification logic
    if (energyPercentile > 0.85 && spectralBrightness > 0.6) {
      return { type: 'chorus', intensity: 0.9 };
    }

    if (energyPercentile > 0.95 && this.detectDropPattern()) {
      return { type: 'drop', intensity: 1.0 };
    }

    if (energyPercentile < 0.3 && this.sectionHistory.last()?.type === 'drop') {
      return { type: 'breakdown', intensity: 0.4 };
    }

    if (energyDerivative > 0.1 && energyPercentile > 0.5) {
      return { type: 'pre_chorus', intensity: 0.7 };
    }

    if (energyPercentile < 0.2 && this.isEarlyInSong()) {
      return { type: 'intro', intensity: 0.3 };
    }

    if (energyPercentile > 0.3 && energyPercentile < 0.7) {
      return { type: 'verse', intensity: 0.5 };
    }

    return { type: 'unknown', intensity: currentEnergy };
  }
}
```

### Integration with LightShowService

```typescript
// Modify existing mode config to be section-aware
interface SectionLightingProfile {
  section: SongSection['type'];

  // Override mode config for this section
  intensityMultiplier: number;    // 0.5 = half intensity
  colorChangeRate: number;        // beats between color changes
  movementSpeed: number;          // moving head speed multiplier
  effectComplexity: 'minimal' | 'moderate' | 'full';
}

const SECTION_PROFILES: Record<SongSection['type'], SectionLightingProfile> = {
  intro: {
    section: 'intro',
    intensityMultiplier: 0.4,
    colorChangeRate: 16,          // slow color changes
    movementSpeed: 0.3,
    effectComplexity: 'minimal',
  },
  verse: {
    section: 'verse',
    intensityMultiplier: 0.6,
    colorChangeRate: 8,
    movementSpeed: 0.5,
    effectComplexity: 'moderate',
  },
  chorus: {
    section: 'chorus',
    intensityMultiplier: 1.0,
    colorChangeRate: 2,
    movementSpeed: 1.0,
    effectComplexity: 'full',
  },
  drop: {
    section: 'drop',
    intensityMultiplier: 1.2,     // overdrive
    colorChangeRate: 1,
    movementSpeed: 1.5,
    effectComplexity: 'full',
  },
  // ... etc
};
```

### UI Indicator

Add a visual section indicator to the main UI:
```
┌─────────────────────────────────────────┐
│  Current Section: [CHORUS] ████████ 85% │
│  ○ intro ● verse ● chorus ○ bridge      │
└─────────────────────────────────────────┘
```

### Performance Requirements

- Section detection: <10ms per analysis cycle
- Transition prediction: 500ms-2s look-ahead
- Memory: <50MB for history buffers
- Should leverage existing AudioAnalyzer features (no duplicate FFT)

---

## Feature 3: Local LLM Song Config Generation

### Goal
Use a local LLM to automatically generate song lighting configurations based on song metadata, genre, mood, and optionally lyrics.

### Priority: MEDIUM

### Use Cases

1. **New Song Setup**: User adds a song, AI generates initial config
2. **Bulk Import**: Process entire playlist automatically
3. **Config Refinement**: "Make this song feel more energetic"
4. **Lyrics Analysis**: Extract color/mood cues from lyrics

### Technical Approach

**Runtime: Ollama**
- Local LLM server, easy model management
- Runs as background process
- Models: Llama 3.2 3B (~2GB), Phi-3 Mini (~2GB), or Mistral 7B (~4GB)
- API compatible with OpenAI format

**Integration Architecture:**

```
┌─────────────────┐     ┌──────────────────┐     ┌─────────────────┐
│  NodeShow UI    │────▶│  ConfigGenerator │────▶│  Ollama Server  │
│  (Generate btn) │     │  (new service)   │     │  (local LLM)    │
└─────────────────┘     └──────────────────┘     └─────────────────┘
                               │
                               ▼
                        ┌──────────────────┐
                        │  songs.json      │
                        │  (saved config)  │
                        └──────────────────┘
```

### Interface

```typescript
// src/services/AIConfigGenerator.ts

interface SongMetadata {
  title: string;
  artist: string;
  genre?: string;
  bpm?: number;
  duration?: number;
  lyrics?: string;
  userNotes?: string;
}

interface GeneratedConfig {
  color_bias: string;
  secondary_color_bias: string;
  reactivity_mode: ReactivityMode;
  visualization_mode: string;
  intensity: number;
  notes: string;                    // AI's reasoning
  sectionHints?: SectionHint[];     // Optional timing hints
}

interface SectionHint {
  timestamp: string;    // "0:00", "1:30", etc.
  section: string;      // "intro", "chorus", etc.
  note: string;         // "energy builds here"
}

interface AIConfigGenerator {
  // Check if Ollama is available
  isAvailable(): Promise<boolean>;

  // Generate config for a single song
  generateConfig(metadata: SongMetadata): Promise<GeneratedConfig>;

  // Refine existing config with natural language
  refineConfig(
    currentConfig: GeneratedConfig,
    instruction: string
  ): Promise<GeneratedConfig>;

  // Batch process multiple songs
  generateBatch(songs: SongMetadata[]): AsyncGenerator<{
    song: SongMetadata;
    config: GeneratedConfig;
    progress: number;
  }>;
}
```

### Prompt Engineering

```typescript
const SYSTEM_PROMPT = `You are a professional lighting engineer for live music events.
Your job is to create DMX lighting configurations that enhance the musical experience.

Available options:
- color_bias: red, orange, yellow, green, blue, purple, pink, white, cyan, magenta, amber
- secondary_color_bias: (same as above, should complement primary)
- reactivity_mode: easy (slow, subtle), medium (balanced), very_reactive (fast, dramatic), rave (intense strobing)
- intensity: 0-255 (overall brightness)
- visualization_mode: psychedelic, fire, water, plasma, none

Guidelines:
- Match colors to song mood (sad=blue, energetic=red/orange, peaceful=green/cyan)
- Higher BPM = more reactive mode
- Rock/Metal = high intensity, red/white
- EDM/Dance = very_reactive or rave, vibrant colors
- Ballads = easy mode, soft colors
- Consider lyrics for color cues (fire=red, ocean=blue, etc.)

Respond with valid JSON only.`;

const generatePrompt = (metadata: SongMetadata) => `
Create a lighting configuration for:
Song: "${metadata.title}"
Artist: ${metadata.artist}
Genre: ${metadata.genre || 'Unknown'}
BPM: ${metadata.bpm || 'Unknown'}
${metadata.lyrics ? `\nLyrics excerpt:\n${metadata.lyrics.slice(0, 500)}` : ''}
${metadata.userNotes ? `\nUser notes: ${metadata.userNotes}` : ''}

Return JSON with: color_bias, secondary_color_bias, reactivity_mode, visualization_mode, intensity, notes
`;
```

### UI Integration

**Song Editor Addition:**
```
┌─────────────────────────────────────────────────────────┐
│  AI Config Generator                                    │
│  ┌─────────────────────────────────────────────────┐   │
│  │ [Generate from Metadata]  [Paste Lyrics]        │   │
│  └─────────────────────────────────────────────────┘   │
│                                                         │
│  ┌─────────────────────────────────────────────────┐   │
│  │ Refine: [Make it more energetic            ] [Go]│   │
│  └─────────────────────────────────────────────────┘   │
│                                                         │
│  AI Notes: "Selected purple/pink for dreamy vocals,    │
│  medium reactivity to match 95 BPM ballad tempo"       │
└─────────────────────────────────────────────────────────┘
```

**Batch Import:**
```
┌─────────────────────────────────────────────────────────┐
│  Batch AI Config Generation                             │
│                                                         │
│  [Import Playlist CSV]  [Select Folder]                 │
│                                                         │
│  Processing: 12/47 songs                                │
│  ████████████░░░░░░░░░░░░░░░░░░░░ 25%                  │
│                                                         │
│  ✓ Song 1 - Artist A (blue/cyan, medium)               │
│  ✓ Song 2 - Artist B (red/orange, very_reactive)       │
│  ⟳ Song 3 - Artist C (generating...)                   │
│  ○ Song 4 - Artist D                                    │
│                                                         │
│  [Cancel]                        [Save All When Done]   │
└─────────────────────────────────────────────────────────┘
```

### Ollama Setup Requirements

```bash
# User must have Ollama installed
# https://ollama.ai

# Pull recommended model (one-time)
ollama pull llama3.2:3b

# Or smaller/faster option
ollama pull phi3:mini
```

**First-run detection:**
```typescript
async function checkOllamaSetup(): Promise<OllamaStatus> {
  try {
    const response = await fetch('http://localhost:11434/api/tags');
    const data = await response.json();

    const hasRecommendedModel = data.models.some(
      m => m.name.includes('llama3') || m.name.includes('phi')
    );

    return {
      installed: true,
      running: true,
      models: data.models,
      ready: hasRecommendedModel,
    };
  } catch {
    return { installed: false, running: false, models: [], ready: false };
  }
}
```

### Performance Requirements

- Config generation: <10 seconds per song (acceptable for non-real-time)
- Batch processing: ~5 songs/minute
- Memory: Only loaded when generating (not persistent)
- Should not block UI (run in background/worker)

### Offline Fallback

When Ollama is unavailable, provide rule-based fallback:
```typescript
function generateFallbackConfig(metadata: SongMetadata): GeneratedConfig {
  // Simple heuristics based on genre
  const genrePresets = {
    rock: { color_bias: 'red', reactivity_mode: 'very_reactive' },
    pop: { color_bias: 'pink', reactivity_mode: 'medium' },
    edm: { color_bias: 'cyan', reactivity_mode: 'rave' },
    jazz: { color_bias: 'amber', reactivity_mode: 'easy' },
    // ...
  };

  return genrePresets[metadata.genre?.toLowerCase()] || defaultConfig;
}
```

---

## Feature 4: AI DMX Device Setup Helper (Placeholder)

### Goal
Assist users in configuring new DMX fixtures by guiding them through channel mapping, testing, and profile creation.

### Priority: LOW (Future)

### Concept

```
┌─────────────────────────────────────────────────────────┐
│  DMX Device Setup Wizard                                │
│                                                         │
│  Step 1: What type of fixture?                          │
│  ○ PAR Can (RGB/RGBW)                                   │
│  ○ Wash Light                                           │
│  ○ Moving Head (Pan/Tilt)                               │
│  ○ Strobe                                               │
│  ○ Other / Unknown                                      │
│                                                         │
│  [I have the manual]  [Help me figure it out]          │
└─────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────┐
│  Channel Detection Mode                                 │
│                                                         │
│  Testing Channel 1...                                   │
│  Current value: [slider 0-255]                          │
│                                                         │
│  What changed on the fixture?                           │
│  ○ Red intensity                                        │
│  ○ Green intensity                                      │
│  ○ Blue intensity                                       │
│  ○ White intensity                                      │
│  ○ Overall dimmer                                       │
│  ○ Pan movement                                         │
│  ○ Tilt movement                                        │
│  ○ Strobe speed                                         │
│  ○ Color wheel / Gobo                                   │
│  ○ Nothing / Not sure                                   │
│                                                         │
│  [Previous Channel]  [Next Channel]  [Skip]             │
└─────────────────────────────────────────────────────────┘
```

### Features (TBD)

1. **Guided Channel Discovery**
   - Systematically test each channel
   - User reports what changed
   - Build channel map iteratively

2. **Fixture Database Lookup**
   - Search known fixtures by brand/model
   - Import community-shared profiles
   - Auto-suggest based on channel count

3. **AI-Assisted Identification**
   - "My fixture has 12 channels and is from Chauvet"
   - LLM suggests likely channel mapping
   - User confirms/corrects

4. **Profile Validation**
   - Test generated profile with demo sequence
   - Verify all features work as expected
   - Save to fixture library

### Data Model (Draft)

```typescript
interface FixtureProfile {
  id: string;
  name: string;
  manufacturer?: string;
  model?: string;
  channelCount: number;
  channels: ChannelDefinition[];
  capabilities: FixtureCapability[];
  defaultValues?: Record<number, number>;
}

interface ChannelDefinition {
  channel: number;
  name: string;
  type: ChannelType;
  min?: number;
  max?: number;
  defaultValue?: number;
  notes?: string;
}

type ChannelType =
  | 'dimmer'
  | 'red' | 'green' | 'blue' | 'white' | 'amber' | 'uv'
  | 'pan' | 'pan_fine' | 'tilt' | 'tilt_fine'
  | 'strobe'
  | 'color_wheel'
  | 'gobo'
  | 'prism'
  | 'focus'
  | 'zoom'
  | 'effect'
  | 'macro'
  | 'unknown';

type FixtureCapability =
  | 'rgb'
  | 'rgbw'
  | 'dimmer'
  | 'strobe'
  | 'pan_tilt'
  | 'color_wheel'
  | 'gobo'
  | 'zoom';
```

### Implementation Notes

- Lower priority than audio intelligence features
- Could leverage LLM for natural language fixture description
- Community fixture database would be valuable (future: cloud sync?)
- Consider integration with existing fixture databases (Open Fixture Library)

---

## Implementation Phases

### Phase 1: Foundation (Week 1-2)
- [ ] Add TensorFlow.js dependency
- [ ] Create AudioEventDetector service skeleton
- [ ] Integrate YAMNet model loading
- [ ] Basic siren detection proof-of-concept
- [ ] Add event detection toggle to UI

### Phase 2: Event Detection (Week 2-3)
- [ ] Implement all YAMNet-based detectors
- [ ] Implement custom detectors (bass drop, build-up)
- [ ] Create EventLightingResponse system
- [ ] Wire events to LightShowService
- [ ] Add event configuration UI
- [ ] Test with variety of music

### Phase 3: Structure Detection (Week 3-4)
- [ ] Implement StructureAnalyzer with heuristics
- [ ] Create section lighting profiles
- [ ] Integrate with existing reactivity system
- [ ] Add section indicator to UI
- [ ] Tune detection thresholds

### Phase 4: LLM Integration (Week 4-5)
- [ ] Add Ollama client service
- [ ] Implement AIConfigGenerator
- [ ] Add "Generate Config" button to song editor
- [ ] Implement batch processing UI
- [ ] Create fallback rule-based generator
- [ ] Write user documentation for Ollama setup

### Phase 5: Polish & Testing (Week 5-6)
- [ ] Performance optimization
- [ ] Memory profiling on target hardware
- [ ] User testing with real shows
- [ ] Bug fixes and threshold tuning
- [ ] Documentation

---

## Dependencies

### New NPM Packages

```json
{
  "@tensorflow/tfjs-node": "^4.x",
  "@tensorflow-models/yamnet": "^1.x"
}
```

### Optional (for LLM)

```bash
# External dependency - user installed
ollama  # https://ollama.ai
```

---

## Open Questions

1. **YAMNet Latency**: Is 0.975s frame size acceptable for real-time response?
   - May need to overlap frames for faster detection
   - Could run at lower frequency (every 500ms) to save CPU

2. **Section Detection Training**: Should we collect labeled data for ML approach?
   - Heuristics may be sufficient for v1
   - ML would require significant labeled dataset

3. **LLM Model Choice**: Llama 3.2 3B vs Phi-3 vs others?
   - Need to test quality/speed tradeoffs
   - User should be able to choose model

4. **Lyrics Source**: How to obtain lyrics?
   - Manual paste (simplest)
   - Local file association
   - Future: API integration (requires internet)

5. **Event Priority Conflicts**: What happens when multiple events fire?
   - Priority system defined, but edge cases need testing
   - May need "event combination" rules

---

## Success Metrics

1. **Event Detection Accuracy**: >80% precision for siren/vocal detection
2. **Section Detection**: Users report "it feels like it knows the song"
3. **Config Generation**: Generated configs require <2 manual adjustments on average
4. **Performance**: No perceptible lag in lighting response
5. **Adoption**: >50% of users enable AI features after trying them
