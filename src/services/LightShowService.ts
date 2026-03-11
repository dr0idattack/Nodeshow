import type { AudioEvent } from '../audio/AudioEventDetector';
import { DMXController } from '../dmx/DMXController';
import { DMXEngine } from '../dmx/DMXEngine';
import type { ColorRGB, SongPalette } from '../engine/ColorManager';
import {
    clamp01,
    colorDistance,
    easeOutCubic,
    getColorFromName,
    mixColors,
    palettesEqual,
    varyColorPerLight,
} from '../engine/ColorManager';
import { ColorCycleEngine } from '../engine/ColorCycleEngine';
import { EventEffectManager } from '../engine/EventEffectManager';
import type { MovingHeadPattern } from '../engine/MovingHeadController';
import { MovingHeadController } from '../engine/MovingHeadController';
import type { LightGroupName } from '../engine/PatternEngine';
import { PatternEngine } from '../engine/PatternEngine';
import { RawModeEngine } from '../engine/RawModeEngine';
import type { ReactivityMode, ReactivityProfile } from '../engine/ReactivityProfiles';
import { getReactivityProfile, normalizeReactivityMode } from '../engine/ReactivityProfiles';

interface MusicData {
    tempo: number;
    energy: number;
    frequencies: {
        bass: number;
        mid: number;
        treble: number;
    };
    beat_detected?: boolean;
}

interface SongConfig {
    color_bias?: string;
    secondary_color_bias?: string;
    random_color_percentage?: number;
    intensity?: number;
    reactivity_mode?: 'easy' | 'medium' | 'very_reactive' | 'rave' | 'raw' | 'video';
    lyric_triggers_enabled?: boolean;
}

interface VisualizationSnapshot {
    primaryName: string;
    secondaryName: string;
    primary: ColorRGB;
    secondary: ColorRGB;
    accent: ColorRGB | null;
    accentMix: number;
    tempo: number;
    beat: boolean;
    beatStrength: number;
    energy: number;
    randomColorPercentage: number;
    washIntensity: number;
    parIntensity: number;
    washBlend: number;
    parBlend: number;
    generatedAt: number;
}

interface MinimalLightConfig {
    type?: string;
    name?: string;
    address?: number;
    channels?: unknown;
    pan_invert?: boolean;
    tilt_invert?: boolean;
}

interface MinimalLightsConfig {
    lights?: Record<string, MinimalLightConfig>;
}

function clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
}

export class LightShowService {
    private dmxController: DMXController;
    private dmxEngine: DMXEngine;
    private patternEngine: PatternEngine;
    private movingHeadController: MovingHeadController;
    private eventEffectManager: EventEffectManager;
    private rawModeEngine: RawModeEngine;
    private colorCycleEngine: ColorCycleEngine;
    private intervalId: NodeJS.Timeout | null = null;
    private currentAudioData: MusicData | null = null;
    private previousChannelValues: { [key: number]: number } = {};
    private washBaseIntensity: { [key: string]: number } = {};
    private lightSides: { [key: string]: 'left' | 'right' | 'center' } = {};
    private debugLightState: { [key: string]: { color: ColorRGB; intensity: number } } = {};
    private readonly colorDebug = process.env.NODE_SHOW_LIGHT_DEBUG === '1';
    private readonly verboseLogging = process.env.NODE_SHOW_LIGHT_DEBUG === '1';
    private readonly clampLogging = process.env.NODE_SHOW_DMX_CLAMP_DEBUG === '1';
    private readonly channelDebug = process.env.NODE_SHOW_DMX_CHANNEL_DEBUG === '1';
    private readonly raveStrobeCooldownMs = 150;
    private currentSongConfig: SongConfig | null = null;
    private lastBeatTime = 0;
    private previousTempo = 0;
    private tempoChangeTimestamp = 0;
    private readonly washChannelSmoothing = 0.6; // Responsive to beats
    private readonly parChannelSmoothing = 0.65; // Responsive to beats
    private readonly defaultChannelSmoothing = 0.6;
    private visualizationSnapshot: VisualizationSnapshot | null = null;
    private lightIntensitySmoother: { [key: string]: number } = {};
    private channelContext: {
        [channel: number]: {
            lightId: string;
            component: 'dimmer' | 'red' | 'green' | 'blue' | 'white' | 'pan' | 'tilt';
            isWash: boolean;
        };
    } = {};
    private channelClampLog: { [channel: number]: number } = {};
    private songConfigChangeTime = 0;
    private readonly channelSmoothingRampDurationMs = 200;
    private parHoldState: {
        [lightId: string]: {
            until: number;
            intensity: number;
            color: ColorRGB;
        };
    } = {};
    private videoSampleColor: ColorRGB | null = null;
    private videoSampleTarget: ColorRGB | null = null;
    private videoModeBrightness = 0.45;
    private videoColorSmoothing = 0.08;
    private readonly videoMovingHeadPan = 128;
    private readonly videoMovingHeadTilt = 220;
    private activePalette: SongPalette | null = null;
    private currentReactivityMode: ReactivityMode = 'easy';
    private beatEnvelopeValue = 1;
    private beatEnvelopeLastUpdate = 0;

    // Beat-alternating pattern state
    private beatAlternateState = 0; // 0 or 1 for alternating beat pattern

    private lastBeatDetected = false;
    private lastBeatChangeTime = 0;
    private lastRaveStrobeTime = 0;
    private raveChaseOrder: string[] = [];
    private raveChaseIndex = 0;
    private raveChaseSignature = '';
    private readonly beatChangeMinInterval = 300; // Minimum 300ms between beat state changes

    // Moving head control (delegated to MovingHeadController)
    private debugFrameCount: number = 0;

    // Pulse and envelope shaping
    private frequencyEnvelope = { bass: 0, mid: 0, treble: 0, overall: 0 };
    private beatPulseStrength = 0;
    private alternatingPhase = 0;
    private lastFrameTimestamp = 0;
    private readonly envelopeRiseSeconds = 0.05; // Very fast rise (50ms) - instant beat response
    private readonly envelopeFallSeconds = 0.15; // Fast fall (150ms) - quick fade between beats
    private readonly alternatingBeatsPerCycle = 0.5; // Alternate pattern every half-beat
    private readonly startupWarmupDurationMs = 2000;
    private startupWarmupStart = 0;
    private startupWarmupUntil = 0;

    // ========== NO-MUSIC DETECTION ==========
    // When audio is quiet for a period, default to easy-like calm mode
    private silenceThreshold = 0.15; // Audio level below this = silence (configurable)
    private silenceDurationMs = 3000; // Seconds of silence to trigger calm mode (configurable)
    private lastAudioAboveThreshold = 0;
    private isInSilenceMode = false;

    // ========== BEAT-SYNCED 4-STEP ALTERNATING PATTERN SYSTEM ==========

    constructor() {
        this.dmxController = new DMXController();
        this.dmxEngine = new DMXEngine(this.dmxController);
        this.patternEngine = new PatternEngine(this.verboseLogging);
        this.movingHeadController = new MovingHeadController(this.verboseLogging);
        this.eventEffectManager = new EventEffectManager();
        this.rawModeEngine = new RawModeEngine();
        this.colorCycleEngine = new ColorCycleEngine();
    }

    private resolveSongPalette(): SongPalette {
        const defaultPalette: SongPalette = {
            primaryName: 'red',
            secondaryName: 'blue',
            primary: getColorFromName('red'),
            secondary: getColorFromName('blue'),
        };

        if (!this.currentSongConfig) {
            return defaultPalette;
        }

        const primaryName = (this.currentSongConfig.color_bias || defaultPalette.primaryName).toLowerCase();
        let secondaryName = (this.currentSongConfig.secondary_color_bias || defaultPalette.secondaryName).toLowerCase();

        if (secondaryName === primaryName) {
            secondaryName = primaryName === 'white' ? 'blue' : 'white';
        }

        return {
            primaryName,
            secondaryName,
            primary: getColorFromName(primaryName),
            secondary: getColorFromName(secondaryName),
        };
    }

    private ensureLightSides(lightsConfig: MinimalLightsConfig): void {
        const totalLights = Object.keys(lightsConfig?.lights ?? {}).length;
        if (totalLights === 0) {
            this.lightSides = {};
            return;
        }
        if (Object.keys(this.lightSides).length !== totalLights) {
            this.recomputeLightSides(lightsConfig);
        }
    }

    private recomputeLightSides(lightsConfig: MinimalLightsConfig): void {
        this.lightSides = {};
        if (!lightsConfig?.lights) return;

        const buckets: { [key: string]: Array<{ id: string; address: number }> } = {};
        for (const lightId of Object.keys(lightsConfig.lights)) {
            const light = lightsConfig.lights[lightId];
            if (!light) continue;
            const typeKey = (light.type || 'misc').toLowerCase();
            if (!buckets[typeKey]) {
                buckets[typeKey] = [];
            }
            buckets[typeKey].push({
                id: lightId,
                address: typeof light.address === 'number' ? light.address : Number.MAX_SAFE_INTEGER,
            });
        }

        for (const bucket of Object.values(buckets)) {
            bucket.sort((a, b) => a.address - b.address);
            bucket.forEach((entry, index) => {
                this.lightSides[entry.id] = index % 2 === 0 ? 'left' : 'right';
            });
        }

        for (const lightId of Object.keys(lightsConfig.lights)) {
            if (!this.lightSides[lightId]) {
                this.lightSides[lightId] = 'center';
            }
        }
    }

    private updateRaveChaseOrder(lightsConfig: MinimalLightsConfig): void {
        const lightIds = Object.keys(lightsConfig?.lights ?? {});
        const signature = lightIds.join('|');
        if (signature === this.raveChaseSignature) {
            return;
        }

        this.raveChaseSignature = signature;
        if (lightIds.length === 0) {
            this.raveChaseOrder = [];
            this.raveChaseIndex = 0;
            return;
        }

        const movingHeads: string[] = [];
        const pars: string[] = [];
        const washes: string[] = [];
        const others: string[] = [];

        for (const lightId of lightIds) {
            const light = lightsConfig.lights[lightId];
            if (!light) continue;
            if (light.type === 'MovingHead') {
                movingHeads.push(lightId);
                continue;
            }
            if (light.type === 'Wash') {
                washes.push(lightId);
                continue;
            }
            if (light.type === 'Par' || light.name.toLowerCase().includes('par')) {
                pars.push(lightId);
                continue;
            }
            others.push(lightId);
        }

        const order: string[] = [];
        if (movingHeads[0]) order.push(movingHeads[0]);
        if (pars[0]) order.push(pars[0]);
        if (washes.length > 0) order.push(...washes);
        if (pars.length > 1) order.push(...pars.slice(1));
        if (movingHeads.length > 1) order.push(...movingHeads.slice(1));
        if (others.length > 0) order.push(...others);

        this.raveChaseOrder = order.length > 0 ? order : lightIds;
        if (this.raveChaseIndex >= this.raveChaseOrder.length) {
            this.raveChaseIndex = 0;
        }
    }

    private getLightSide(lightId: string): 'left' | 'right' | 'center' {
        return this.lightSides[lightId] ?? 'center';
    }

    private computeSidePulse(
        _side: 'left' | 'right' | 'center',
        _group: 'wash' | 'par' | 'movingHead' | 'accent',
        _beatLift: number,
        _beatPulse: number,
    ): number {
        // DISABLED: Alternating left/right wave pattern causes visible dimming flashes
        // Keep all lights at consistent intensity to eliminate flash
        return 1.0;
    }

    private updateFrequencyEnvelope(
        frequencies: { bass: number; mid: number; treble: number },
        deltaSeconds: number,
    ): void {
        const riseFactor = Math.min(1, deltaSeconds / Math.max(0.04, this.envelopeRiseSeconds));
        const fallFactor = Math.min(1, deltaSeconds / Math.max(0.04, this.envelopeFallSeconds));

        const smooth = (current: number, target: number): number => {
            const clampedTarget = clamp01(target);
            if (clampedTarget > current) {
                return current + (clampedTarget - current) * riseFactor;
            }
            return current + (clampedTarget - current) * fallFactor;
        };

        this.frequencyEnvelope.bass = smooth(this.frequencyEnvelope.bass, frequencies.bass);
        this.frequencyEnvelope.mid = smooth(this.frequencyEnvelope.mid, frequencies.mid);
        this.frequencyEnvelope.treble = smooth(this.frequencyEnvelope.treble, frequencies.treble);

        const overallTarget = frequencies.bass * 0.45 + frequencies.mid * 0.35 + frequencies.treble * 0.2;
        this.frequencyEnvelope.overall = smooth(this.frequencyEnvelope.overall, overallTarget);
    }

    private updateBeatPulse(beatDetected: boolean, tempo: number, deltaSeconds: number): number {
        const releaseSeconds = Math.max(0.18, (60 / Math.max(tempo, 30)) * 0.5);
        const decay = Math.exp(-deltaSeconds / releaseSeconds);

        if (beatDetected) {
            this.beatPulseStrength = 1;
        } else {
            this.beatPulseStrength *= decay;
        }

        this.beatPulseStrength = clamp01(this.beatPulseStrength);
        return this.beatPulseStrength;
    }

    private advanceAlternatingPhase(tempo: number, deltaSeconds: number): void {
        const beatsPerSecond = Math.max(tempo, 30) / 60;
        const cycleBeats = Math.max(this.alternatingBeatsPerCycle, 0.125);
        const cyclesPerSecond = beatsPerSecond / cycleBeats;
        this.alternatingPhase = (this.alternatingPhase + deltaSeconds * cyclesPerSecond) % 1;
    }

    private computeAlternatingFactor(index: number, spacing: number): number {
        return 0.5 + 0.5 * Math.sin(2 * Math.PI * (this.alternatingPhase + index * spacing));
    }

    private getBeatIntervalMs(tempo: number): number {
        if (!tempo || tempo <= 0) {
            return 500;
        }
        return 60000 / tempo;
    }

    // Per-light color variation is handled by ColorManager.varyColorPerLight.

    private computeBeatEnvelope(now: number, tempo: number, beatDetected: boolean, beatGain: number): number {
        const deltaSeconds = this.beatEnvelopeLastUpdate
            ? Math.max(0.01, (now - this.beatEnvelopeLastUpdate) / 1000)
            : 0.05;
        this.beatEnvelopeLastUpdate = now;

        if (beatDetected) {
            const target = 1 + clamp01(beatGain);
            this.beatEnvelopeValue = Math.max(target, this.beatEnvelopeValue * 0.6 + target * 0.4);
        } else {
            const decaySeconds = Math.max(0.25, (60 / Math.max(tempo, 40)) * 0.7);
            const decayFactor = Math.exp(-deltaSeconds / decaySeconds);
            this.beatEnvelopeValue = 1 + (this.beatEnvelopeValue - 1) * decayFactor;
            if (this.beatEnvelopeValue < 1.02) {
                this.beatEnvelopeValue = 1;
            }
        }

        return this.beatEnvelopeValue;
    }

    public start(): void {
        if (this.intervalId) {
            return;
        }

        const initTime = Date.now();
        this.startupWarmupStart = initTime;
        this.startupWarmupUntil = initTime + this.startupWarmupDurationMs;
        this.songConfigChangeTime = initTime;

        // Set default startup config: easy reactivity with slow rainbow color cycling
        if (!this.currentSongConfig) {
            this.currentSongConfig = {
                reactivity_mode: 'easy',
                color_bias: 'blue',
                secondary_color_bias: 'white',
                random_color_percentage: 60, // Rainbow cycling through colors
                lyric_triggers_enabled: true,
            };
        }

        const initPalette = this.resolveSongPalette();
        const initMode = normalizeReactivityMode(this.currentSongConfig?.reactivity_mode ?? 'easy');
        this.currentReactivityMode = initMode;
        this.activePalette = initPalette;
        this.patternEngine.resetGroupPatterns(initTime, initPalette, initMode);

        // FIXED: Initialize channels to ON state for instant startup
        // Pre-populate previousChannelValues so lights don't have to ramp from 0
        const lightsConfig = this.dmxController.getLightsConfig();
        if (lightsConfig?.lights) {
            for (const lightId of Object.keys(lightsConfig.lights)) {
                const light = lightsConfig.lights[lightId];
                if (light?.channels) {
                    // Initialize dimmer to ~63% (160/255), RGB to mid values
                    if (light.channels.dimmer) this.previousChannelValues[light.channels.dimmer] = 160;
                    if (light.channels.red) this.previousChannelValues[light.channels.red] = 128;
                    if (light.channels.green) this.previousChannelValues[light.channels.green] = 64;
                    if (light.channels.blue) this.previousChannelValues[light.channels.blue] = 128;
                    if (light.channels.pan) this.previousChannelValues[light.channels.pan] = 127;
                    if (light.channels.tilt) this.previousChannelValues[light.channels.tilt] = 150;
                }
            }
            if (this.verboseLogging) {
                console.log(
                    `[${new Date().toISOString()}] LightShowService: Initialized ${Object.keys(lightsConfig.lights).length} lights to ON state`,
                );
            }

            // FIXED: Actually send initial DMX values immediately - don't wait for BPM or first loop iteration
            // Stage all initial values and commit to turn lights on instantly
            for (const lightId of Object.keys(lightsConfig.lights)) {
                const light = lightsConfig.lights[lightId];
                if (light?.channels) {
                    const initialChannels: { [channel: number]: number } = {};
                    if (light.channels.dimmer) initialChannels[light.channels.dimmer] = 160;
                    if (light.channels.red) initialChannels[light.channels.red] = 128;
                    if (light.channels.green) initialChannels[light.channels.green] = 64;
                    if (light.channels.blue) initialChannels[light.channels.blue] = 128;
                    if (light.channels.pan) initialChannels[light.channels.pan] = 127;
                    if (light.channels.tilt) initialChannels[light.channels.tilt] = 150;
                    if (light.channels.strobe) initialChannels[light.channels.strobe] = 0;
                    if (light.channels.mode) initialChannels[light.channels.mode] = 0;
                    this.dmxEngine.stageChannels(lightId, initialChannels);
                }
            }
            this.dmxEngine.commitFrame(initTime);
            console.log(
                `[${new Date().toISOString()}] LightShowService: Sent initial DMX frame - lights should be ON now`,
            );
        }

        this.intervalId = setInterval(() => {
            const now = Date.now();
            const deltaMs = this.lastFrameTimestamp ? now - this.lastFrameTimestamp : 50;
            const clampedDeltaMs = Math.min(Math.max(deltaMs, 10), 150);
            const deltaSeconds = clampedDeltaMs / 1000;
            this.lastFrameTimestamp = now;
            this.debugFrameCount++;

            let musicInfo: MusicData = {
                tempo: this.previousTempo || 50,
                energy: 0,
                frequencies: { bass: 0, mid: 0, treble: 0 },
                beat_detected: false,
            };

            if (this.currentAudioData) {
                // Using real audio data for lighting effects
                musicInfo = {
                    ...this.currentAudioData,
                    beat_detected: this.currentAudioData.beat_detected ?? false,
                };
            } else {
                const time = now / 1000;
                musicInfo = {
                    tempo: 120,
                    energy: 0.5 + Math.sin(time * 2) * 0.3,
                    frequencies: {
                        bass: Math.max(0, 0.4 + Math.sin(time * 2) * 0.4),
                        mid: Math.max(0, 0.3 + Math.sin(time * 1.5) * 0.3),
                        treble: Math.max(0, 0.2 + Math.sin(time * 3) * 0.2),
                    },
                    beat_detected: Math.sin(time * 4) > 0.7,
                };
            }

            if (!musicInfo.frequencies) {
                musicInfo.frequencies = { bass: 0, mid: 0, treble: 0 };
            }

            const lightsConfig = this.dmxController.getLightsConfig();
            if (!lightsConfig || !lightsConfig.lights) {
                console.error('LightShow: No lights configuration available');
                return;
            }

            this.eventEffectManager.pruneExpired(now);

            const palette = this.resolveSongPalette();

            this.activePalette = palette;

            // ========== SILENCE DETECTION ==========
            // Check if audio is above threshold
            const audioLevel = Math.max(
                musicInfo.frequencies?.bass || 0,
                musicInfo.frequencies?.mid || 0,
                musicInfo.frequencies?.treble || 0,
            );
            if (audioLevel > this.silenceThreshold || musicInfo.beat_detected) {
                this.lastAudioAboveThreshold = now;
                if (this.isInSilenceMode) {
                    this.isInSilenceMode = false;
                    console.log('[AUDIO] Music detected - exiting silence mode');
                }
            } else if (now - this.lastAudioAboveThreshold > this.silenceDurationMs) {
                if (!this.isInSilenceMode) {
                    this.isInSilenceMode = true;
                    console.log('[AUDIO] No music detected - entering calm/easy mode');
                }
            }

            // Determine reactivity mode - override to 'easy' if in silence mode
            const reactivityModeRaw = this.currentSongConfig?.reactivity_mode ?? 'medium';
            const normalizedMode: ReactivityMode = this.isInSilenceMode
                ? 'easy'
                : normalizeReactivityMode(reactivityModeRaw);

            // Raw mode: update frequency mapping rotation
            if (normalizedMode === 'raw') {
                this.rawModeEngine.updateRotation(now);
            }
            const profile = getReactivityProfile(normalizedMode);
            const tempo = musicInfo.tempo || this.previousTempo || 50;
            const isStartup = now < this.startupWarmupUntil;
            const beatDetected = !isStartup && Boolean(musicInfo.beat_detected);
            const beatGainScale =
                normalizedMode === 'easy'
                    ? 0.35
                    : normalizedMode === 'medium'
                      ? 0.55
                      : normalizedMode === 'very_reactive'
                        ? 0.85
                        : 1.0;
            const beatEnvelope = this.computeBeatEnvelope(now, tempo, beatDetected, profile.beatGain * beatGainScale);
            const beatLift = Math.max(0, beatEnvelope - 1);
            this.advanceAlternatingPhase(tempo, deltaSeconds);
            this.colorCycleEngine.handleTempoDynamics(now, tempo, palette);
            this.colorCycleEngine.maybeTriggerBeatAccent(now, tempo, palette, beatLift, beatDetected, profile);
            const accentWeight = this.colorCycleEngine.getAccentWeight(now, tempo, beatEnvelope, profile);
            let accentColor = this.colorCycleEngine.getAccentColor();
            if (normalizedMode === 'video') {
                accentColor = null;
            }

            let randomStrength = isStartup ? 0 : clamp01((this.currentSongConfig?.random_color_percentage ?? 0) / 100);
            if (normalizedMode === 'rave') {
                randomStrength = Math.max(randomStrength, 0.35);
            }
            // beatRandomOverrides are managed by colorCycleEngine; no action needed here

            const beatRisingEdge = beatDetected && !this.lastBeatDetected;
            if (beatRisingEdge) {
                this.patternEngine.incrementBeatCounter();
            }

            // NEW: Advance 4-step beat pattern on each beat
            if (!isStartup && beatRisingEdge) {
                this.patternEngine.advancePatternOnBeat(now, true, normalizedMode, tempo, palette);
            }

            if (!isStartup) {
                this.patternEngine.updateGroupPatterns(
                    now,
                    tempo,
                    beatRisingEdge,
                    normalizedMode,
                    palette,
                    randomStrength,
                );
            }

            const rawFrequencies = {
                bass: clamp01(musicInfo.frequencies?.bass || 0),
                mid: clamp01(musicInfo.frequencies?.mid || 0),
                treble: clamp01(musicInfo.frequencies?.treble || 0),
            };

            this.updateFrequencyEnvelope(rawFrequencies, deltaSeconds);
            const beatPulse = this.updateBeatPulse(beatDetected, tempo, deltaSeconds);
            const envelope = this.frequencyEnvelope;

            // Log audio envelope values every second to diagnose reactivity
            if (this.debugFrameCount % 20 === 0) {
                console.log(
                    `[AUDIO] bass=${envelope.bass.toFixed(2)} mid=${envelope.mid.toFixed(2)} ` +
                        `treble=${envelope.treble.toFixed(2)} overall=${envelope.overall.toFixed(2)} ` +
                        `beat=${beatDetected ? 'YES' : 'no'} pulse=${beatPulse.toFixed(2)}`,
                );
            }

            const energyLevel = clamp01(
                musicInfo.energy ?? (rawFrequencies.bass + rawFrequencies.mid + rawFrequencies.treble) / 3,
            );

            const allChannels: { [key: number]: number } = {};
            const lightIds = Object.keys(lightsConfig.lights);
            this.channelContext = {};

            this.ensureLightSides(lightsConfig);
            const activeMovingHeadEffect =
                this.eventEffectManager.getActiveEffect('movingHead', now) ??
                this.eventEffectManager.getActiveEffectByType('siren', now);

            let washCount = 0;
            let parCount = 0;
            let washIntensityTotal = 0;
            let parIntensityTotal = 0;
            let washBlendTotal = 0;
            let parBlendTotal = 0;

            // Update palette transition progress
            this.colorCycleEngine.update(now);

            const raveStrobeActive =
                normalizedMode === 'rave' &&
                beatRisingEdge &&
                now - this.lastRaveStrobeTime > this.raveStrobeCooldownMs;
            let raveChaseTargetId: string | null = null;
            if (raveStrobeActive) {
                this.updateRaveChaseOrder(lightsConfig);
                if (this.raveChaseOrder.length > 0) {
                    raveChaseTargetId = this.raveChaseOrder[this.raveChaseIndex];
                    this.raveChaseIndex = (this.raveChaseIndex + 1) % this.raveChaseOrder.length;
                }
            }

            lightIds.forEach((lightId) => {
                const light = lightsConfig.lights[lightId];
                if (!light) {
                    return;
                }

                const isWash = light.type === 'Wash';
                const isMovingHead = light.type === 'MovingHead';
                const isPar = light.type === 'Par' || light.name.toLowerCase().includes('par');
                const minimumIntensity = this.computeMinimumIntensity(
                    { isWash, isPar, isMovingHead },
                    energyLevel,
                    profile,
                    normalizedMode,
                );

                let finalColor: ColorRGB;
                let intensity = 0;
                let blendValue = 0.5;

                const groupName: LightGroupName = isWash
                    ? 'wash'
                    : isPar
                      ? 'par'
                      : isMovingHead
                        ? 'movingHead'
                        : 'accent';
                let patternState = this.patternEngine.getGroupPatternState(groupName);
                if (!patternState) {
                    this.patternEngine.resetGroupPatterns(now, palette, normalizedMode);
                    patternState = this.patternEngine.getGroupPatternState(groupName);
                }
                if (!patternState) {
                    return;
                }
                const patternIsOn = patternState.isOn;
                const lightSide = this.getLightSide(lightId);
                const patternColor = patternState.targetColor;
                let colorTarget: ColorRGB = patternColor;
                const primaryDistance = colorDistance(patternColor, palette.primary);
                const secondaryDistance = colorDistance(patternColor, palette.secondary);
                const blendDenominator = primaryDistance + secondaryDistance;
                blendValue = blendDenominator > 0 ? clamp01(secondaryDistance / blendDenominator) : 0.5;

                const effectiveMinimumIntensity = isStartup ? 0 : minimumIntensity;

                // Initialize smoothing state to minimum if first run
                if (this.lightIntensitySmoother[lightId] === undefined) {
                    this.lightIntensitySmoother[lightId] = effectiveMinimumIntensity;
                }
                const previousLightIntensity = this.lightIntensitySmoother[lightId];

                // ========== VIDEO MODE: Camera-driven color ==========
                if (normalizedMode === 'video') {
                    if (this.videoSampleTarget && this.videoSampleColor) {
                        const smoothing = Math.max(0.01, Math.min(1.5, this.videoColorSmoothing));
                        const timeConstant = 0.3 + smoothing * 4.0;
                        const frameFactor = 1 - Math.exp(-deltaSeconds / timeConstant);
                        const maxDeltaPerSecond = 0.55 / (1 + smoothing * 3.0);
                        const maxDelta = maxDeltaPerSecond * deltaSeconds;
                        const desired = {
                            r:
                                this.videoSampleColor.r +
                                (this.videoSampleTarget.r - this.videoSampleColor.r) * frameFactor,
                            g:
                                this.videoSampleColor.g +
                                (this.videoSampleTarget.g - this.videoSampleColor.g) * frameFactor,
                            b:
                                this.videoSampleColor.b +
                                (this.videoSampleTarget.b - this.videoSampleColor.b) * frameFactor,
                        };
                        this.videoSampleColor = {
                            r:
                                this.videoSampleColor.r +
                                clamp(desired.r - this.videoSampleColor.r, -maxDelta, maxDelta),
                            g:
                                this.videoSampleColor.g +
                                clamp(desired.g - this.videoSampleColor.g, -maxDelta, maxDelta),
                            b:
                                this.videoSampleColor.b +
                                clamp(desired.b - this.videoSampleColor.b, -maxDelta, maxDelta),
                        };
                    }
                    const baseColor = this.videoSampleColor ?? palette.primary;
                    const boostedColor = this.boostVideoColor(baseColor);
                    const brightnessScale = (this.currentSongConfig?.intensity ?? 255) / 255;
                    intensity = clamp01(this.videoModeBrightness * brightnessScale);
                    colorTarget = boostedColor;
                    this.lightIntensitySmoother[lightId] = intensity;
                }
                // ========== RAW MODE: Frequency-driven lighting ==========
                // Bass → Washes, Mids → Moving Heads, Treble → PARs
                else if (normalizedMode === 'raw') {
                    const fixtureType = isWash ? 'wash' : isPar ? 'par' : 'movingHead';
                    const minimumIntensity = isPar ? 0 : isWash ? 0.05 : 0.15;
                    const beatPulseRaw = this.rawModeEngine.updatePulse(lightId, beatRisingEdge, tempo, deltaSeconds);
                    const tempoFactor = clamp01((tempo - 120) / 60);
                    const rawEnvelope = isPar
                        ? {
                              bass: envelope.bass,
                              mid: clamp01(envelope.mid * 0.65 + envelope.treble * 0.35),
                              treble: clamp01(envelope.treble * 0.65 + envelope.mid * 0.35),
                              overall: envelope.overall,
                          }
                        : envelope;
                    const energyFactor = clamp01((rawEnvelope.overall - 0.2) / 0.6);
                    const tempoPulse = clamp01(beatPulseRaw * (1 + tempoFactor * 0.6) + energyFactor * 0.1);

                    // Compute frequency-driven intensity and color
                    intensity = this.rawModeEngine.getIntensity(rawEnvelope, fixtureType, minimumIntensity);
                    colorTarget = this.rawModeEngine.getColor(rawEnvelope, fixtureType);
                    const randomPercent = this.currentSongConfig?.random_color_percentage ?? 0;
                    const randomRatio = clamp01(randomPercent / 100);
                    const paletteBlend = Number.isFinite(blendValue) ? blendValue : 0.5;
                    const paletteBase = mixColors(palette.primary, palette.secondary, paletteBlend);
                    const paletteBias = clamp01(0.25 + (1 - randomRatio) * 0.5);
                    colorTarget = mixColors(colorTarget, paletteBase, paletteBias);

                    // Less smoothing so changes are more responsive
                    const smoothFactor = isPar ? 0.12 : 0.3;
                    intensity = previousLightIntensity + (intensity - previousLightIntensity) * smoothFactor;
                    this.lightIntensitySmoother[lightId] = intensity;

                    if (isWash) {
                        intensity = clamp01(intensity + tempoPulse * (0.6 + tempoFactor * 0.25));
                    } else if (isPar) {
                        // Strong beat pulse response for PARs
                        intensity = clamp01(intensity + tempoPulse * 0.85);
                        const beatIntervalMs = (60 / Math.max(tempo, 30)) * 1000;
                        const cooldownMs = beatIntervalMs * Math.max(1.8, 3.5 - tempoFactor * 1.2);

                        // Flash on beat with higher probability
                        if (beatRisingEdge && this.rawModeEngine.canFlash(lightId, now, cooldownMs)) {
                            const flashChance = Math.min(0.6, 0.22 + tempoFactor * 0.25 + energyFactor * 0.1);
                            if (Math.random() < flashChance) {
                                intensity = 1.0;
                                this.rawModeEngine.markFlash(lightId, now);
                            }
                        }

                        // Force dips between beats unless flashing
                        const pulseEnvelope = Math.pow(tempoPulse, 1.2 + tempoFactor * 0.8);
                        intensity = clamp01(intensity * pulseEnvelope);

                        if (this.rawModeEngine.isForceOff(lightId, now)) {
                            intensity = 0;
                        } else if (intensity <= 0.03) {
                            intensity = 0;
                            this.rawModeEngine.forceOffUntil(lightId, now + 1000);
                        }
                    }

                    if (randomPercent > 0) {
                        colorTarget = varyColorPerLight(colorTarget, palette, lightId, lightSide, randomPercent, now);
                    }

                    // Debug logging for raw mode
                    if (this.debugFrameCount % 60 === 0 && this.verboseLogging) {
                        console.log(
                            `[RAW] ${lightId} type=${fixtureType} intensity=${intensity.toFixed(2)} ` +
                                `bass=${envelope.bass.toFixed(2)} mid=${envelope.mid.toFixed(2)} treble=${envelope.treble.toFixed(2)}`,
                        );
                    }
                } else {
                    // ========== STANDARD MODE: 4-STEP BEAT PATTERN INTENSITY ==========
                    // Pattern: 0=Both ON, 1=Left OFF/Right ON, 2=Both ON, 3=Right OFF/Left ON
                    {
                        const side = this.getLightSide(lightId);

                        if (isWash || isPar) {
                            // Get base intensity from 4-step pattern
                            const fixtureType = isWash ? 'wash' : 'par';
                            const patternDim = this.patternEngine.getFixtureDimLevel(side, fixtureType, normalizedMode);

                            if (isPar) {
                                // PARs: instant on/off based on pattern - skip all smoothing
                                intensity = patternDim;
                                // Force smoother to match so there's no ramping
                                this.lightIntensitySmoother[lightId] = patternDim;
                                // Debug: log PAR state changes
                                if (this.debugFrameCount % 30 === 0) {
                                    console.log(
                                        `[PAR] ${lightId} side=${side} step=${this.patternEngine.getPatternStep()} dim=${patternDim}`,
                                    );
                                }
                            } else {
                                // Washes: always on, no boosts needed
                                intensity = patternDim;
                            }
                        } else if (isMovingHead) {
                            // Moving heads use their own state - mostly on with beat bumps
                            const mhState = this.movingHeadController.getState(
                                lightId,
                                normalizedMode,
                                beatDetected,
                                now,
                                activeMovingHeadEffect,
                            );
                            intensity = mhState.dimmer;
                        } else {
                            // Fallback for other fixture types
                            const envelopeBase = envelope.overall * 0.4 + envelope.bass * 0.3;
                            intensity = clamp01(beatPulse * 0.5 + envelopeBase * 0.5);
                        }
                    }

                    if (isPar && normalizedMode === 'rave') {
                        const pulseFloor = 0.55;
                        intensity = clamp01(intensity * (pulseFloor + beatPulse * (1 - pulseFloor)));
                        if (beatDetected && Math.random() < 0.35) {
                            intensity = 1.0;
                        }
                    }

                    if (isWash && (normalizedMode === 'easy' || normalizedMode === 'medium')) {
                        const pulseFloor = normalizedMode === 'easy' ? 0.75 : 0.7;
                        const pulse = pulseFloor + beatPulse * (1 - pulseFloor);
                        intensity = intensity * pulse;
                    }

                    // No smoothing - instant intensity changes
                    intensity = clamp01(intensity);
                    this.lightIntensitySmoother[lightId] = intensity;

                    // Apply per-light color variation based on random_color_percentage
                    const randomPercent = this.currentSongConfig?.random_color_percentage ?? 0;
                    if (randomPercent > 0) {
                        colorTarget = varyColorPerLight(colorTarget, palette, lightId, lightSide, randomPercent, now);
                    }
                }

                if (patternIsOn && accentColor && accentWeight > 0.05) {
                    let accentRatio: number;
                    switch (groupName) {
                        case 'wash':
                            accentRatio = Math.min(
                                profile.washAccentMixMax,
                                clamp01(accentWeight * 0.25 + beatPulse * 0.05),
                            );
                            break;
                        case 'par':
                            accentRatio = Math.min(
                                profile.parAccentMixMax,
                                clamp01(accentWeight * 0.35 + beatPulse * 0.05),
                            );
                            break;
                        case 'movingHead':
                            accentRatio = clamp01(accentWeight * 0.25 + beatPulse * 0.04);
                            break;
                        default:
                            accentRatio = clamp01(accentWeight * 0.45);
                            break;
                    }
                    colorTarget = mixColors(colorTarget, accentColor, accentRatio);
                }

                if (isPar) {
                    const holdDurationMs =
                        typeof light.steady_hold_ms === 'number' && Number.isFinite(light.steady_hold_ms)
                            ? Math.max(0, light.steady_hold_ms)
                            : 0;
                    const holdState = this.parHoldState[lightId];
                    const prevColor = this.debugLightState[lightId]?.color;
                    const prevIntensity = this.debugLightState[lightId]?.intensity ?? intensity;
                    const colorShift = prevColor ? colorDistance(prevColor, colorTarget) : 0;
                    const intensityShift = Math.abs(intensity - prevIntensity);

                    if (holdDurationMs > 0) {
                        if (holdState && now < holdState.until) {
                            intensity = holdState.intensity;
                            colorTarget = holdState.color;
                        } else {
                            if (holdState && now >= holdState.until) {
                                delete this.parHoldState[lightId];
                            }
                            const needsHold = colorShift > 0.25 || intensityShift > 0.08;
                            if (needsHold) {
                                this.parHoldState[lightId] = {
                                    until: now + holdDurationMs,
                                    intensity: prevIntensity,
                                    color: prevColor ?? colorTarget,
                                };
                                intensity = this.parHoldState[lightId].intensity;
                                colorTarget = this.parHoldState[lightId].color;
                            }
                        }
                    }
                }

                finalColor = this.colorCycleEngine.resolveColor(lightId, colorTarget, now, groupName);

                // Only apply event effects if the pattern says this light should be ON
                // PARs that should be off stay off regardless of events, except lyric keyword overrides.
                const eventEffect = this.eventEffectManager.getActiveEffect(groupName, now);
                const bypassSmoothing = eventEffect?.event === 'lyric_keyword' && eventEffect.mode === 'replace';
                if (eventEffect && (intensity > 0 || eventEffect.event === 'lyric_keyword')) {
                    const adjusted = this.eventEffectManager.applyEffect(eventEffect, now, finalColor, intensity);
                    finalColor = adjusted.color;
                    intensity = adjusted.intensity;
                }

                // Reduced debug logging - only every 60 frames (~3 seconds)
                if (this.colorDebug && this.debugFrameCount % 60 === 0) {
                    const timestamp = new Date().toISOString();
                    console.log(
                        `[${timestamp}] LightDebug: ${lightId} side=${lightSide} group=${groupName} intensity=${intensity.toFixed(
                            3,
                        )} ` +
                            `color=(${finalColor.r.toFixed(3)}, ${finalColor.g.toFixed(3)}, ${finalColor.b.toFixed(3)}) ` +
                            `random=${patternState.activePattern === 'random' ? 'yes' : 'no'}`,
                    );
                }
                this.debugLightState[lightId] = { color: finalColor, intensity };

                if (isWash) {
                    washIntensityTotal += intensity;
                    washBlendTotal += blendValue;
                    washCount += 1;
                } else if (isPar) {
                    parIntensityTotal += intensity;
                    parBlendTotal += blendValue;
                    parCount += 1;
                }

                const rVal = Math.round(finalColor.r * 255);
                const gVal = Math.round(finalColor.g * 255);
                const bVal = Math.round(finalColor.b * 255);

                // Apply configurable brightness for moving heads and PAR lights
                let dimmerVal = Math.round(intensity * 255);
                const maxIntensity =
                    typeof light.max_intensity === 'number' && Number.isFinite(light.max_intensity)
                        ? Math.max(0, Math.min(255, light.max_intensity))
                        : 255;
                const dimmerCap =
                    typeof light.dimmer_cap === 'number' && Number.isFinite(light.dimmer_cap)
                        ? Math.max(0, Math.min(255, light.dimmer_cap))
                        : maxIntensity;

                if (isMovingHead) {
                    // Apply dimmer level and ensure it stays in safe dimmer range (0-127)
                    // Many moving heads use 0-127 for dimmer, 128-255 for strobe
                    dimmerVal = Math.round(dimmerVal * this.movingHeadController.getDimmerLevel());
                    dimmerVal = Math.min(127, dimmerVal, dimmerCap); // Cap at 127 to avoid strobe range
                } else if (isPar) {
                    // CO-Z PAR fixtures have separate strobe channel, so dimmer uses full 0-255 range
                    // Strobe and mode channels are explicitly set to 0 below
                    dimmerVal = Math.min(dimmerVal, dimmerCap);
                } else {
                    dimmerVal = Math.min(dimmerVal, dimmerCap);

                    // Extra debug for accent lights every 2 seconds
                    if (this.verboseLogging && this.debugFrameCount % 40 === 0) {
                        console.log(
                            `ACCENT ${lightId}: pattern=${patternState.activePattern} isOn=${patternState.isOn} ` +
                                `D=${dimmerVal} R=${rVal} G=${gVal} B=${bVal}`,
                        );
                    }
                }

                const raveStrobeForLight = raveStrobeActive && lightId === raveChaseTargetId;
                if (raveStrobeForLight && !light.channels.strobe) {
                    dimmerVal = Math.min(dimmerCap, Math.round(dimmerVal * 1.25));
                }

                const baseChannelSmoothing = isWash ? this.washChannelSmoothing : this.parChannelSmoothing;
                const smoothingRamp = this.getChannelSmoothingRamp(now);
                const smoothingFactor = clamp01(
                    baseChannelSmoothing * profile.channelSmoothingMultiplier * smoothingRamp,
                );

                const dimmerChannel = light.channels.dimmer;
                const redChannel = light.channels.red;
                const greenChannel = light.channels.green;
                const blueChannel = light.channels.blue;

                if (dimmerChannel) {
                    this.channelContext[dimmerChannel] = { lightId, component: 'dimmer', isWash };
                }
                if (redChannel) {
                    this.channelContext[redChannel] = { lightId, component: 'red', isWash };
                }
                if (greenChannel) {
                    this.channelContext[greenChannel] = { lightId, component: 'green', isWash };
                }
                if (blueChannel) {
                    this.channelContext[blueChannel] = { lightId, component: 'blue', isWash };
                }

                // PARs: no smoothing, instant values. Others: use smoothing
                if (isPar || bypassSmoothing) {
                    allChannels[dimmerChannel] = dimmerVal;
                    allChannels[redChannel] = rVal;
                    allChannels[greenChannel] = gVal;
                    allChannels[blueChannel] = bVal;
                    this.previousChannelValues[dimmerChannel] = dimmerVal;
                    this.previousChannelValues[redChannel] = rVal;
                    this.previousChannelValues[greenChannel] = gVal;
                    this.previousChannelValues[blueChannel] = bVal;
                } else {
                    allChannels[dimmerChannel] = this.smoothValue(dimmerChannel, dimmerVal, smoothingFactor, now);
                    allChannels[redChannel] = this.smoothValue(redChannel, rVal, smoothingFactor, now);
                    allChannels[greenChannel] = this.smoothValue(greenChannel, gVal, smoothingFactor, now);
                    allChannels[blueChannel] = this.smoothValue(blueChannel, bVal, smoothingFactor, now);
                }

                if (light.channels.white !== undefined) {
                    allChannels[light.channels.white] = 0;
                    this.previousChannelValues[light.channels.white] = 0;
                    this.channelContext[light.channels.white] = { lightId, component: 'white', isWash };
                }

                if (light.channels.strobe !== undefined) {
                    allChannels[light.channels.strobe] = 0;
                }
                if (light.channels.mode !== undefined) {
                    allChannels[light.channels.mode] = 0;
                }
                if (light.channels.mode_speed !== undefined) {
                    allChannels[light.channels.mode_speed] = 0;
                }

                // Handle moving head pan/tilt channels using NEW beat-synced zone system
                if (light.type === 'MovingHead' && light.channels.pan && light.channels.tilt) {
                    const panChannel = light.channels.pan;
                    const tiltChannel = light.channels.tilt;

                    // Get movement from new beat-synced zone system
                    const mhState = this.movingHeadController.getState(
                        lightId,
                        normalizedMode,
                        beatDetected,
                        now,
                        activeMovingHeadEffect,
                    );
                    let finalPan = mhState.pan;
                    let finalTilt = mhState.tilt;

                    if (normalizedMode === 'video') {
                        finalPan = this.videoMovingHeadPan;
                        finalTilt = this.videoMovingHeadTilt;
                    }

                    // Apply invert settings if configured (full 0-255 range)
                    if (light.pan_invert) {
                        finalPan = 255 - finalPan;
                    }
                    if (light.tilt_invert) {
                        finalTilt = 255 - finalTilt;
                    }

                    this.channelContext[panChannel] = { lightId, component: 'pan', isWash: false };
                    this.channelContext[tiltChannel] = { lightId, component: 'tilt', isWash: false };

                    // Log movement occasionally
                    if (this.debugFrameCount % 20 === 0 && this.verboseLogging) {
                        console.log(`[MH DMX] ${lightId}: pan=${finalPan}, tilt=${finalTilt}`);
                    }

                    // Write 8-bit pan/tilt (full 0-255 range for 360° movement)
                    allChannels[panChannel] = finalPan;
                    allChannels[tiltChannel] = finalTilt;
                    this.previousChannelValues[panChannel] = finalPan;
                    this.previousChannelValues[tiltChannel] = finalTilt;

                    // Control channels - keep strobe off, manual mode
                    if (light.channels.strobe !== undefined) {
                        allChannels[light.channels.strobe] = 0;
                    }
                    if (light.channels.programs !== undefined) {
                        allChannels[light.channels.programs] = 0;
                    }
                    if (light.channels.speed !== undefined) {
                        allChannels[light.channels.speed] = 0;
                    }
                }

                if (raveStrobeForLight && light.channels.strobe !== undefined) {
                    allChannels[light.channels.strobe] = 160;
                }
            });

            if (raveStrobeActive) {
                this.lastRaveStrobeTime = now;
            }

            // DIAGNOSTIC: Log color output during audio peaks to identify flash source
            const diagLogging = envelope.treble > 0.7 || envelope.bass > 0.8 || musicInfo.beat_detected;
            if (diagLogging && this.verboseLogging) {
                // Log what colors we're sending during peaks
                const washLights = lightIds.filter((id) => lightsConfig.lights[id]?.type === 'Wash');
                if (washLights.length > 0) {
                    const washId = washLights[0];
                    const light = lightsConfig.lights[washId];
                    // Reduced PEAK logging - only every 60 frames (~3 seconds)
                    if (this.debugFrameCount % 60 === 0) {
                        const r = allChannels[light.channels.red] || 0;
                        const g = allChannels[light.channels.green] || 0;
                        const b = allChannels[light.channels.blue] || 0;
                        const d = allChannels[light.channels.dimmer || 0] || 0;
                        console.log(
                            `🔥 PEAK: treble=${envelope.treble.toFixed(2)} bass=${envelope.bass.toFixed(2)} beat=${musicInfo.beat_detected} | ${washId} RGB(${r},${g},${b}) D=${d}`,
                        );
                    }
                }
            }

            // Send all channels through the DMX engine for gating and smoothing safeguards
            this.dmxEngine.stageChannels('light-show-frame', allChannels);
            const commitResult = this.dmxEngine.commitFrame();
            const appliedChannels = commitResult?.appliedChannels ?? {};

            if (commitResult?.stepClampDetails?.length && this.clampLogging) {
                const clampTimestamp = new Date(now).toISOString();
                for (const detail of commitResult.stepClampDetails) {
                    const lastLogged = this.channelClampLog[detail.channel] ?? 0;
                    if (now - lastLogged < 1000) {
                        continue;
                    }
                    this.channelClampLog[detail.channel] = now;
                    const metadata = this.channelContext[detail.channel];
                    const lightLabel = metadata?.lightId ?? 'unknown';
                    const component = metadata?.component ?? 'channel';
                    console.warn(
                        `[${clampTimestamp}] DMX clamp channel=${detail.channel} light=${lightLabel} component=${component} ` +
                            `previous=${detail.previous} desired=${detail.desired} applied=${detail.applied}`,
                    );
                }
            }

            for (const key of Object.keys(appliedChannels)) {
                const channel = Number(key);
                if (!Number.isInteger(channel)) {
                    continue;
                }
                const value = appliedChannels[channel];
                allChannels[channel] = value;
                this.previousChannelValues[channel] = value;
            }

            if (this.channelDebug && this.debugFrameCount % 20 === 0) {
                const debugLines: string[] = [];
                for (const lightId of lightIds) {
                    const light = lightsConfig.lights[lightId];
                    if (!light || (light.type !== 'Par' && light.type !== 'Wash')) {
                        continue;
                    }
                    const channels = light.channels;
                    const dimmer = allChannels[channels.dimmer] ?? 0;
                    const red = allChannels[channels.red] ?? 0;
                    const green = allChannels[channels.green] ?? 0;
                    const blue = allChannels[channels.blue] ?? 0;
                    const strobe = channels.strobe ? (allChannels[channels.strobe] ?? 0) : 0;
                    const mode = channels.mode ? (allChannels[channels.mode] ?? 0) : 0;
                    const modeSpeed = channels.mode_speed ? (allChannels[channels.mode_speed] ?? 0) : 0;
                    debugLines.push(
                        `${lightId} D=${dimmer} R=${red} G=${green} B=${blue} S=${strobe} M=${mode}` +
                            (channels.mode_speed ? ` MS=${modeSpeed}` : ''),
                    );
                }
                if (debugLines.length > 0) {
                    console.log(`[DMX CH] ${debugLines.join(' | ')}`);
                }
            }

            const washBlendAverage = washCount > 0 ? washBlendTotal / washCount : 0.5;
            const parBlendAverage = parCount > 0 ? parBlendTotal / parCount : 0.5;
            const washIntensityAverage = washCount > 0 ? washIntensityTotal / washCount : 0;
            const parIntensityAverage = parCount > 0 ? parIntensityTotal / parCount : 0;
            const averageEnergy =
                musicInfo.energy ?? (rawFrequencies.bass + rawFrequencies.mid + rawFrequencies.treble) / 3;

            this.visualizationSnapshot = {
                primaryName: palette.primaryName,
                secondaryName: palette.secondaryName,
                primary: palette.primary,
                secondary: palette.secondary,
                accent: accentColor,
                accentMix: accentColor ? accentWeight : 0,
                tempo,
                beat: Boolean(musicInfo.beat_detected),
                beatStrength: beatLift,
                energy: clamp01(averageEnergy),
                randomColorPercentage: this.currentSongConfig?.random_color_percentage ?? 0,
                washIntensity: clamp01(washIntensityAverage),
                parIntensity: clamp01(parIntensityAverage),
                washBlend: clamp01(washBlendAverage),
                parBlend: clamp01(parBlendAverage),
                generatedAt: now,
            };

            this.lastBeatDetected = beatDetected;
        }, 50); // 20Hz for tighter beat tracking
    }

    public stop(): void {
        if (this.intervalId) {
            clearInterval(this.intervalId);
            this.intervalId = null;
        }
        // Reset smoothing values for clean restart
        this.previousChannelValues = {};
        this.washBaseIntensity = {};
        this.previousTempo = 0;
        this.lastBeatTime = 0;
        this.tempoChangeTimestamp = 0;
        this.visualizationSnapshot = null;
        this.lightIntensitySmoother = {};
        this.beatAlternateState = 0;
        this.lastBeatDetected = false;
        this.lastBeatChangeTime = 0;
        this.parHoldState = {};
        this.startupWarmupStart = 0;
        this.startupWarmupUntil = 0;
        this.songConfigChangeTime = 0;
        this.beatEnvelopeValue = 1;
        this.beatEnvelopeLastUpdate = 0;
        this.rawModeEngine.reset();
        this.colorCycleEngine.reset();
        this.patternEngine.reset();
        this.movingHeadController.reset();
        this.eventEffectManager.reset();
        this.dmxEngine.reset();
        this.dmxController.allLightsOff();
        this.dmxController.disconnectHardware();
        this.channelContext = {};
        this.channelClampLog = {};
    }

    public setEffect(_effectName: string): void {
        // Effect system removed - lighting is now handled directly by LightShowService
    }

    public updateAudioData(audioData: MusicData): void {
        // Audio data received for lighting processing
        this.currentAudioData = audioData;
    }

    public setSilenceSettings(threshold: number, durationSeconds: number): void {
        this.silenceThreshold = Math.max(0.01, Math.min(0.5, threshold));
        this.silenceDurationMs = Math.max(1000, Math.min(10000, durationSeconds * 1000));
        console.log(
            `[SETTINGS] Silence threshold: ${(this.silenceThreshold * 100).toFixed(0)}%, duration: ${this.silenceDurationMs / 1000}s`,
        );
    }

    public setVideoSampleColor(color: ColorRGB | null): void {
        if (!color) {
            this.videoSampleTarget = null;
        } else if (this.videoSampleTarget) {
            const smoothing = Math.max(0.01, Math.min(1.5, this.videoColorSmoothing));
            const targetBlend = 0.35 / (1 + smoothing * 2.5);
            this.videoSampleTarget = {
                r: this.videoSampleTarget.r + (color.r - this.videoSampleTarget.r) * targetBlend,
                g: this.videoSampleTarget.g + (color.g - this.videoSampleTarget.g) * targetBlend,
                b: this.videoSampleTarget.b + (color.b - this.videoSampleTarget.b) * targetBlend,
            };
        } else {
            this.videoSampleTarget = { ...color };
        }
        if (!color) {
            this.videoSampleColor = null;
        } else if (!this.videoSampleColor) {
            this.videoSampleColor = { ...color };
        }
    }

    public setVideoModeBrightness(value: number): void {
        if (!Number.isFinite(value)) {
            return;
        }
        this.videoModeBrightness = clamp01(value);
    }

    public setVideoModeSmoothing(value: number): void {
        if (!Number.isFinite(value)) {
            return;
        }
        this.videoColorSmoothing = Math.max(0.01, Math.min(1.5, value));
    }

    public setMovingHeadPattern(pattern: MovingHeadPattern): void {
        this.movingHeadController.setPattern(pattern);
    }

    public setMovingHeadSpeed(speed: number): void {
        this.movingHeadController.setSpeed(speed);
    }

    public getMovingHeadPattern(): MovingHeadPattern {
        return this.movingHeadController.getPattern();
    }

    public getMovingHeadSpeed(): number {
        return this.movingHeadController.getSpeed();
    }

    public setMovingHeadDimmer(level: number): void {
        this.movingHeadController.setDimmerLevel(level);
    }

    public getMovingHeadDimmer(): number {
        return this.movingHeadController.getDimmerLevel();
    }

    public updateSongConfig(songConfig: SongConfig | null): void {
        const previousPalette = this.resolveSongPalette();
        const previousLightState = { ...this.debugLightState };
        const lightsConfig = this.dmxController.getLightsConfig();

        const now = Date.now();
        this.currentSongConfig = songConfig;
        const palettePreview = this.resolveSongPalette();
        const reactivityMode = songConfig?.reactivity_mode ?? 'medium';
        const normalizedMode = normalizeReactivityMode(reactivityMode);
        this.currentReactivityMode = normalizedMode;
        if (this.verboseLogging) {
            console.log(
                `[${new Date().toISOString()}] LightShowService: applied song config reactivity=${reactivityMode} ` +
                    `palette=${palettePreview.primaryName}/${palettePreview.secondaryName} - resetting color smoothing caches`,
            );
        }
        // PRESERVE smoothing state across song changes to prevent flash/jump!
        // DO NOT reset lightIntensitySmoother or previousChannelValues
        // Only reset color blending and tempo-related state
        this.colorCycleEngine.resetForSongChange();

        this.songConfigChangeTime = now;

        if (lightsConfig?.lights) {
            this.colorCycleEngine.seedFromState(lightsConfig, previousLightState);
        }

        this.patternEngine.resetGroupPatterns(now, palettePreview, normalizedMode);
        const paletteChanged = !palettesEqual(previousPalette, palettePreview);
        if (paletteChanged) {
            this.colorCycleEngine.startTransition(previousPalette, now);
        }
        this.activePalette = palettePreview;

        this.beatAlternateState = 0;
        this.lastBeatDetected = false;
        this.lastBeatChangeTime = 0;
        this.parHoldState = {};
        this.beatEnvelopeValue = 1;
        this.beatEnvelopeLastUpdate = now;
    }

    public getVisualizationSnapshot(): VisualizationSnapshot | null {
        return this.visualizationSnapshot;
    }

    public updateAudioEvents(events: AudioEvent[]): void {
        if (!events || events.length === 0) {
            return;
        }

        const lyricsEnabled = this.currentSongConfig?.lyric_triggers_enabled !== false;
        const filtered = lyricsEnabled ? events : events.filter((event) => event.type !== 'lyric_keyword');
        this.eventEffectManager.processEvents(filtered);
    }

    public reloadLightsConfig(configPath?: string): void {
        if (configPath && typeof configPath === 'string') {
            this.dmxController.loadLightsConfig(configPath);
        } else {
            this.dmxController.loadLightsConfig();
        }

        this.lightIntensitySmoother = {};
        this.colorCycleEngine.clearColorState();
        this.parHoldState = {};
        this.channelContext = {};

        const lightsConfig = this.dmxController.getLightsConfig();
        if (lightsConfig?.lights) {
            this.ensureLightSides(lightsConfig);
        }
    }

    private getChannelSmoothingRamp(now: number): number {
        const minFactor = 0.2;
        if (this.songConfigChangeTime === 0) {
            return 1;
        }
        const elapsed = now - this.songConfigChangeTime;
        if (elapsed <= 0) {
            return minFactor;
        }
        if (elapsed >= this.channelSmoothingRampDurationMs) {
            return 1;
        }
        const progress = clamp01(elapsed / this.channelSmoothingRampDurationMs);
        const eased = easeOutCubic(progress);
        const span = 1 - minFactor;
        return minFactor + eased * span;
    }

    private computeMinimumIntensity(
        _flags: { isWash: boolean; isPar: boolean; isMovingHead: boolean },
        _energyLevel: number,
        _profile: ReactivityProfile,
        _mode: ReactivityMode,
    ): number {
        // Allow lights to turn completely OFF for maximum dynamic range
        // Return 0 so lights can go from full off to full on
        return 0;
    }

    private smoothValue(channel: number, newValue: number, factor?: number, now: number = Date.now()): number {
        const previousValue = this.previousChannelValues[channel] ?? 0;
        const alpha = clamp01(factor ?? this.defaultChannelSmoothing);
        let smoothedValue = previousValue + (newValue - previousValue) * alpha;

        const metadata = this.channelContext[channel];
        const ramp = this.getChannelSmoothingRamp(now);
        const delta = smoothedValue - previousValue;

        // Responsive channel changes for beat-driven lighting
        const baseMaxStep =
            metadata?.component === 'dimmer'
                ? 100 // Fast dimmer for beat response
                : metadata?.component === 'pan' || metadata?.component === 'tilt'
                  ? 80 // Good pan/tilt movement speed
                  : 60; // Responsive RGB
        const maxStep = Math.max(30, Math.round(baseMaxStep * ramp));

        // Only limit if change is extremely large
        if (Math.abs(delta) > maxStep) {
            smoothedValue = previousValue + (delta > 0 ? maxStep : -maxStep);
        }

        this.previousChannelValues[channel] = Math.max(0, Math.min(255, Math.round(smoothedValue)));
        return this.previousChannelValues[channel];
    }

    private boostVideoColor(color: ColorRGB): ColorRGB {
        const r = clamp01(color.r);
        const g = clamp01(color.g);
        const b = clamp01(color.b);
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const dominance = max - min;
        let out = { r, g, b };

        if (dominance > 0.05) {
            const reduce = dominance > 0.2 ? 0.5 : 0.65;
            const boost = clamp01(max + dominance * 0.45);
            if (r === max) {
                out = { r: boost, g: g * reduce, b: b * reduce };
            } else if (g === max) {
                out = { r: r * reduce, g: boost, b: b * reduce };
            } else {
                out = { r: r * reduce, g: g * reduce, b: boost };
            }
        }

        return out;
    }
}
