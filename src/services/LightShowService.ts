import { DMXController } from '../dmx/DMXController';
import { DMXEngine } from '../dmx/DMXEngine';
import { ColorEngine } from '../engine/ColorEngine';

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
    reactivity_mode?: 'easy' | 'medium' | 'very_reactive' | 'rave';
}

interface ColorRGB {
    r: number;
    g: number;
    b: number;
}

interface SongPalette {
    primaryName: string;
    secondaryName: string;
    primary: ColorRGB;
    secondary: ColorRGB;
}

interface ReactivityProfile {
    intensityBoost: number;
    intensitySmoothing: number;
    beatGain: number;
    washBaseSwing: number;
    washMotion: number;
    washBeatImpact: number;
    washBlendResponse: number;
    parMotion: number;
    parBeatImpact: number;
    parBlendResponse: number;
    accentProbabilityBase: number;
    accentProbabilityBeat: number;
    accentStrengthBase: number;
    accentStrengthGain: number;
    accentDecay: number;
    washAccentMixMax: number;
    parAccentMixMax: number;
    accentMixInit: number;
    channelSmoothingMultiplier: number;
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

type ReactivityMode = 'easy' | 'medium' | 'very_reactive' | 'rave';
type LightGroupName = 'wash' | 'par' | 'movingHead' | 'accent';
type PatternName = 'primary' | 'secondary' | 'random' | 'accent' | 'off';

interface GroupPatternState {
    cycleIndex: number;
    activePattern: PatternName;
    isOn: boolean;
    targetColor: ColorRGB;
    beatsSinceChange: number;
    lastChangeTime: number;
    minOnHoldUntil: number;
    offUntilTime: number;
    offUntilBeat: number;
    nextEligibleChangeTime: number;
    sequence: Array<PatternName>;
}

export class LightShowService {
    private dmxController: DMXController;
    private dmxEngine: DMXEngine;
    private colorEngine: ColorEngine;
    private intervalId: NodeJS.Timeout | null = null;
    private currentAudioData: MusicData | null = null;
    private previousChannelValues: { [key: number]: number } = {};
    private parPrevColors: { [key: string]: ColorRGB } = {};
    private washPrevColors: { [key: string]: ColorRGB } = {};
    private washColorBlend: { [key: string]: number } = {};
    private parColorBlend: { [key: string]: number } = {};
    private washBaseIntensity: { [key: string]: number } = {};
    private lightSides: { [key: string]: 'left' | 'right' | 'center' } = {};
    private debugLightState: { [key: string]: { color: ColorRGB; intensity: number } } = {};
    private readonly colorDebug = process.env.NODE_SHOW_LIGHT_DEBUG === '1';
    private readonly verboseLogging = process.env.NODE_SHOW_LIGHT_DEBUG === '1';
    private readonly clampLogging = process.env.NODE_SHOW_DMX_CLAMP_DEBUG === '1';
    private readonly channelDebug = process.env.NODE_SHOW_DMX_CHANNEL_DEBUG === '1';
    private currentSongConfig: SongConfig | null = null;
    private lastBeatTime = 0;
    private previousTempo = 0;
    private tempoChangeTimestamp = 0;
    private accentColor: ColorRGB | null = null;
    private accentStrength = 0;
    private accentActive = false;
    private readonly washChannelSmoothing = 0.28;
    private readonly parChannelSmoothing = 0.38;
    private readonly defaultChannelSmoothing = 0.26;
    private readonly accentDurationBeats = 6;
    private visualizationSnapshot: VisualizationSnapshot | null = null;
    private lastAccentBeatTrigger = 0;
    private smoothedAccentMix = 0;
    private lightIntensitySmoother: { [key: string]: number } = {};
    private channelContext: {
        [channel: number]: {
            lightId: string;
            component: 'dimmer' | 'red' | 'green' | 'blue' | 'pan' | 'tilt';
            isWash: boolean;
        };
    } = {};
    private channelClampLog: { [channel: number]: number } = {};
    private songConfigChangeTime = 0;
    private readonly channelSmoothingRampDurationMs = 600;
    private lightColorState: {
        [lightId: string]: {
            current: ColorRGB;
            startColor: ColorRGB;
            target: ColorRGB;
            startTime: number;
            duration: number;
        };
    } = {};
    private parHoldState: {
        [lightId: string]: {
            until: number;
            intensity: number;
            color: ColorRGB;
        };
    } = {};
    private readonly minGroupOnDurationMs = 8000; // INCREASED: Minimum 8 seconds on-time - prevents rapid flashing
    private groupPatternStates: Partial<Record<LightGroupName, GroupPatternState>> = {};
    private globalBeatCounter = 0;
    private activePalette: SongPalette | null = null;
    private currentReactivityMode: ReactivityMode = 'medium';
    private beatEnvelopeValue = 1;
    private beatEnvelopeLastUpdate = 0;

    // Beat-alternating pattern state
    private beatAlternateState = 0; // 0 or 1 for alternating beat pattern
    private lastBeatDetected = false;
    private colorCycleIndex = 0; // 0=primary/secondary, 1=secondary/primary, 2=random colors
    private colorCycleChangeTime = 0;
    private readonly colorCycleDurationMs = 15000; // Change color pattern every 15 seconds
    private beatRandomOverrides: { [key: string]: ColorRGB | null } = {};
    private beatRandomExpiry = 0;
    private lastBeatChangeTime = 0;
    private readonly beatChangeMinInterval = 300; // Minimum 300ms between beat state changes

    // Palette transition smoothing to prevent color flashes
    private paletteTransitionActive = false;
    private paletteTransitionStartTime = 0;
    private readonly paletteTransitionDurationMs = 2200; // Extended to 2.2s for gentler crossfade
    private previousPalette: SongPalette | null = null;

    // Moving head control - NEW: Position-hold with beat-triggered jumps
    private movingHeadPattern: 'sweep' | 'circle' | 'bounce' | 'figure8' | 'random' | 'strobe_pos' | 'center' = 'sweep';
    private movingHeadSpeed: number = 1.0;
    private movingHeadTime: number = 0;
    private movingHeadDimmerLevel: number = 0.5; // INCREASED: 50% brightness (was 20%)
    private movingHeadLastBeat: number = 0;
    private movingHeadTimeUpdatedThisFrame: boolean = false;
    private debugFrameCount: number = 0;
    // NEW: Position-hold state - lights hold position then jump on beat
    private movingHeadTargetPan: number = 127; // Start at center
    private movingHeadTargetTilt: number = 140; // Current target tilt
    private movingHeadCurrentPan: number = 127; // Start at center
    private movingHeadCurrentTilt: number = 140; // Smoothed current tilt
    private movingHeadLastMoveTime: number = 0; // When position last changed
    private readonly movingHeadHoldDurationMs: number = 4000; // Hold 4 seconds - only move on HEAVY beats

    // Pulse and envelope shaping
    private frequencyEnvelope = { bass: 0, mid: 0, treble: 0, overall: 0 };
    private beatPulseStrength = 0;
    private alternatingPhase = 0;
    private lastFrameTimestamp = 0;
    private readonly envelopeRiseSeconds = 0.12;
    private readonly envelopeFallSeconds = 0.28;
    private readonly alternatingBeatsPerCycle = 0.5; // Alternate pattern every half-beat
    private readonly startupWarmupDurationMs = 2000;
    private startupWarmupStart = 0;
    private startupWarmupUntil = 0;

    constructor() {
        this.dmxController = new DMXController();
        this.dmxEngine = new DMXEngine(this.dmxController);
        this.colorEngine = new ColorEngine();
    }

    private getColorFromName(colorName: string): ColorRGB {
        const colorMap: { [key: string]: ColorRGB } = {
            red: { r: 1, g: 0, b: 0 },
            orange: { r: 1, g: 0.5, b: 0 },
            amber: { r: 1, g: 0.7, b: 0.2 },
            yellow: { r: 1, g: 1, b: 0 },
            gold: { r: 1, g: 0.85, b: 0.2 },
            green: { r: 0, g: 1, b: 0 },
            lime: { r: 0.7, g: 1, b: 0.2 },
            teal: { r: 0, g: 0.7, b: 0.7 },
            blue: { r: 0, g: 0, b: 1 },
            cyan: { r: 0, g: 1, b: 1 },
            aqua: { r: 0.2, g: 0.9, b: 1 },
            purple: { r: 0.8, g: 0, b: 1 },
            violet: { r: 0.7, g: 0.2, b: 1 },
            magenta: { r: 1, g: 0, b: 1 },
            pink: { r: 1, g: 0, b: 0.8 },
            white: { r: 1, g: 1, b: 1 },
        };
        return colorMap[colorName.toLowerCase()] || { r: 1, g: 1, b: 1 };
    }

    private resolveSongPalette(): SongPalette {
        const defaultPalette: SongPalette = {
            primaryName: 'red',
            secondaryName: 'blue',
            primary: this.getColorFromName('red'),
            secondary: this.getColorFromName('blue'),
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
            primary: this.getColorFromName(primaryName),
            secondary: this.getColorFromName(secondaryName),
        };
    }

    private pickAccentColor(palette: SongPalette): ColorRGB {
        const exclusions = new Set([palette.primaryName, palette.secondaryName]);
        const accentCandidates = ['amber', 'gold', 'lime', 'teal', 'cyan', 'magenta', 'violet', 'aqua'];
        const available = accentCandidates.filter((name) => !exclusions.has(name));
        const choice =
            available.length > 0 ? available[Math.floor(Math.random() * available.length)] : palette.secondaryName;
        return this.getColorFromName(choice);
    }

    private mixColors(base: ColorRGB, blend: ColorRGB, ratio: number): ColorRGB {
        const clampedRatio = this.clamp01(ratio);
        return {
            r: this.clamp01(base.r * (1 - clampedRatio) + blend.r * clampedRatio),
            g: this.clamp01(base.g * (1 - clampedRatio) + blend.g * clampedRatio),
            b: this.clamp01(base.b * (1 - clampedRatio) + blend.b * clampedRatio),
        };
    }

    private weightedColorMix(choices: Array<{ color: ColorRGB; weight: number }>, fallback: ColorRGB): ColorRGB {
        // CRITICAL: Validate all input colors to prevent invalid flash colors
        for (const choice of choices) {
            const c = choice.color;
            if (!Number.isFinite(c.r) || !Number.isFinite(c.g) || !Number.isFinite(c.b)) {
                console.error('LightShowService: Invalid color in weightedColorMix:', choice);
                return fallback;  // Safe fallback if any color is invalid
            }
        }

        let totalWeight = 0;
        for (const choice of choices) {
            totalWeight += Math.max(0, choice.weight);
        }

        if (totalWeight <= 0 || !Number.isFinite(totalWeight)) {
            return fallback;
        }

        let r = 0;
        let g = 0;
        let b = 0;

        for (const choice of choices) {
            const weight = Math.max(0, choice.weight) / totalWeight;
            r += choice.color.r * weight;
            g += choice.color.g * weight;
            b += choice.color.b * weight;
        }

        const result = { r: this.clamp01(r), g: this.clamp01(g), b: this.clamp01(b) };

        // Final validation
        if (!Number.isFinite(result.r) || !Number.isFinite(result.g) || !Number.isFinite(result.b)) {
            console.error('LightShowService: Invalid result from weightedColorMix:', result, 'inputs:', choices);
            return fallback;
        }

        return result;
    }

    private colorDistance(a: ColorRGB, b: ColorRGB): number {
        const dr = a.r - b.r;
        const dg = a.g - b.g;
        const db = a.b - b.b;
        return Math.sqrt(dr * dr + dg * dg + db * db);
    }

    private ensureLightSides(lightsConfig: any): void {
        const totalLights = Object.keys(lightsConfig?.lights ?? {}).length;
        if (totalLights === 0) {
            this.lightSides = {};
            return;
        }
        if (Object.keys(this.lightSides).length !== totalLights) {
            this.recomputeLightSides(lightsConfig);
        }
    }

    private recomputeLightSides(lightsConfig: any): void {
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

    private getLightSide(lightId: string): 'left' | 'right' | 'center' {
        return this.lightSides[lightId] ?? 'center';
    }

    private computeSidePulse(
        side: 'left' | 'right' | 'center',
        group: 'wash' | 'par' | 'movingHead' | 'accent',
        beatLift: number,
        beatPulse: number,
    ): number {
        // DISABLED: Alternating left/right wave pattern causes visible dimming flashes
        // Keep all lights at consistent intensity to eliminate flash
        return 1.0;
    }

    private computeCycleColorTarget(params: {
        palette: SongPalette;
        blendValue: number;
        cycleIndex: number;
        randomColor: ColorRGB | null;
        randomStrength: number;
        group: 'wash' | 'par' | 'movingHead' | 'accent';
        lightId: string;  // Added to track per-light random weight smoothing
    }): ColorRGB {
        const { palette, cycleIndex, randomColor, randomStrength, group, lightId } = params;
        let effectiveBlend = this.clamp01(params.blendValue);

        // Alternate emphasis between primary and secondary across cycle phases
        if (cycleIndex === 1) {
            effectiveBlend = 1 - effectiveBlend;
        }

        let primaryWeight = this.clamp01(1 - effectiveBlend);
        let secondaryWeight = this.clamp01(effectiveBlend);

        const cycleBias = cycleIndex === 0 ? 0.25 : cycleIndex === 1 ? -0.25 : 0;
        primaryWeight = Math.max(0, primaryWeight + cycleBias);
        secondaryWeight = Math.max(0, secondaryWeight - cycleBias);

        let randomWeight = 0;
        if (randomColor && randomStrength > 0) {
            // Encourage random colors more strongly during the random phase, scaled per fixture group
            const groupMultiplier = group === 'wash' ? 0.6 : group === 'par' ? 0.8 : group === 'movingHead' ? 0.5 : 0.4;
            const cycleMultiplier = cycleIndex === 2 ? 1.25 : 0.6;
            randomWeight = this.clamp01(randomStrength * groupMultiplier * cycleMultiplier);

            const reduction = this.clamp01(randomWeight * 0.65);
            primaryWeight *= 1 - reduction;
            secondaryWeight *= 1 - reduction;
        }

        const newColor = this.weightedColorMix(
            [
                { color: palette.primary, weight: primaryWeight },
                { color: palette.secondary, weight: secondaryWeight },
                ...(randomColor && randomWeight > 0 ? [{ color: randomColor, weight: randomWeight }] : []),
            ],
            palette.primary,
        );

        // Apply smooth palette transition to prevent flashing when color cycle changes
        if (this.paletteTransitionActive && this.previousPalette) {
            const transitionElapsed = Date.now() - this.paletteTransitionStartTime;
            const transitionProgress = this.clamp01(transitionElapsed / this.paletteTransitionDurationMs);

            // Smooth easing curve for natural transition
            const easedProgress = this.easeOutCubic(transitionProgress);

            // Calculate color from old palette
            const oldColor = this.weightedColorMix(
                [
                    { color: this.previousPalette.primary, weight: primaryWeight },
                    { color: this.previousPalette.secondary, weight: secondaryWeight },
                    ...(randomColor && randomWeight > 0 ? [{ color: randomColor, weight: randomWeight }] : []),
                ],
                this.previousPalette.primary,
            );

            // Blend old -> new palette over transition duration
            return this.mixColors(oldColor, newColor, easedProgress);
        }

        return newColor;
    }

    private updateFrequencyEnvelope(
        frequencies: { bass: number; mid: number; treble: number },
        deltaSeconds: number,
    ): void {
        const riseFactor = Math.min(1, deltaSeconds / Math.max(0.04, this.envelopeRiseSeconds));
        const fallFactor = Math.min(1, deltaSeconds / Math.max(0.04, this.envelopeFallSeconds));

        const smooth = (current: number, target: number): number => {
            const clampedTarget = this.clamp01(target);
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

        this.beatPulseStrength = this.clamp01(this.beatPulseStrength);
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

    private smoothColor(
        store: { [key: string]: ColorRGB },
        lightId: string,
        target: ColorRGB,
        smoothing: number,
    ): ColorRGB {
        const previous = store[lightId] || target;
        const factor = this.clamp01(smoothing);
        const smoothed = {
            r: previous.r + (target.r - previous.r) * factor,
            g: previous.g + (target.g - previous.g) * factor,
            b: previous.b + (target.b - previous.b) * factor,
        };
        store[lightId] = smoothed;
        return smoothed;
    }

    private clamp01(value: number): number {
        if (Number.isNaN(value)) {
            return 0;
        }
        return Math.max(0, Math.min(1, value));
    }

    private hslToRgb(h: number, s: number, l: number): ColorRGB {
        h = h / 360;
        s = s / 100;
        l = l / 100;

        const c = (1 - Math.abs(2 * l - 1)) * s;
        const x = c * (1 - Math.abs(((h * 6) % 2) - 1));
        const m = l - c / 2;

        let r = 0,
            g = 0,
            b = 0;

        if (0 <= h && h < 1 / 6) {
            r = c;
            g = x;
            b = 0;
        } else if (1 / 6 <= h && h < 1 / 3) {
            r = x;
            g = c;
            b = 0;
        } else if (1 / 3 <= h && h < 1 / 2) {
            r = 0;
            g = c;
            b = x;
        } else if (1 / 2 <= h && h < 2 / 3) {
            r = 0;
            g = x;
            b = c;
        } else if (2 / 3 <= h && h < 5 / 6) {
            r = x;
            g = 0;
            b = c;
        } else if (5 / 6 <= h && h < 1) {
            r = c;
            g = 0;
            b = x;
        }

        return {
            r: r + m,
            g: g + m,
            b: b + m,
        };
    }

    private getBeatIntervalMs(tempo: number): number {
        if (!tempo || tempo <= 0) {
            return 500;
        }
        return 60000 / tempo;
    }

    /**
     * Calculate moving head position - NEW: Position-hold with beat-triggered jumps
     * Lights hold position for 3+ seconds, then jump to new position on beat
     * Moving2 mirrors Moving1 (opposite pan direction)
     */
    private calculateMovingHeadMovement(
        now: number,
        tempo: number,
        bass: number,
        beatDetected: boolean,
        deltaSeconds: number,
        lightId?: string,
    ): { pan: number; tilt: number } {
        // FIXED: Extended pan range to full 0-255 for complete left-right coverage
        // User's left (light's right) = higher pan values toward 255
        const panRange: [number, number] = [0, 255]; // Full range for maximum movement
        const tiltRange: [number, number] = [80, 200];
        const [panMin, panMax] = panRange;
        const [tiltMin, tiltMax] = tiltRange;

        // Only process position changes once per frame (for moving1)
        if (!this.movingHeadTimeUpdatedThisFrame) {
            const timeSinceLastMove = now - this.movingHeadLastMoveTime;

            // SIMPLIFIED: Time-based sweep between LEFT and RIGHT every 5 seconds
            // This tests if hardware can actually move both directions
            const cycleMs = 5000; // 5 second cycle
            const cyclePhase = (now % (cycleMs * 2)) / cycleMs; // 0 to 2

            if (cyclePhase < 1) {
                // First half: go to FAR LEFT (pan = 10)
                this.movingHeadTargetPan = 10;
            } else {
                // Second half: go to FAR RIGHT (pan = 245)
                this.movingHeadTargetPan = 245;
            }

            // On heavy beats, add some tilt variation
            const isHeavyBeat = beatDetected && bass > 0.6;
            if (isHeavyBeat && timeSinceLastMove > 2000) {
                this.movingHeadTargetTilt = tiltMin + Math.random() * (tiltMax - tiltMin);
                this.movingHeadLastMoveTime = now;
                if (this.verboseLogging) {
                    console.log(
                        `[${new Date().toISOString()}] MovingHead: SWEEP pan=${Math.round(this.movingHeadTargetPan)} tilt=${Math.round(this.movingHeadTargetTilt)} phase=${cyclePhase.toFixed(2)}`
                    );
                }
            }

            // Faster smoothing for more visible movement
            const smoothingSpeed = 0.08;
            this.movingHeadCurrentPan += (this.movingHeadTargetPan - this.movingHeadCurrentPan) * smoothingSpeed;
            this.movingHeadCurrentTilt += (this.movingHeadTargetTilt - this.movingHeadCurrentTilt) * smoothingSpeed;

            this.movingHeadTimeUpdatedThisFrame = true;
        }

        // Get the current smoothed position with defensive checks
        let pan = this.movingHeadCurrentPan;
        let tilt = this.movingHeadCurrentTilt;

        // Ensure pan/tilt are valid numbers in range
        if (!Number.isFinite(pan) || pan < 0) pan = 127;
        if (!Number.isFinite(tilt) || tilt < 0) tilt = 140;

        // Clamp to valid DMX range
        pan = Math.max(0, Math.min(255, pan));
        tilt = Math.max(0, Math.min(255, tilt));

        // Log every 40 frames to see actual values being sent
        if (this.verboseLogging && this.debugFrameCount % 40 === 0) {
            console.log(
                `MovingHead ${lightId}: targetPan=${Math.round(this.movingHeadTargetPan)} currentPan=${Math.round(pan)} finalPan=${Math.round(pan)}`
            );
        }

        const finalPan = Math.round(pan);
        const finalTilt = Math.round(tilt);

        return {
            pan: finalPan,
            tilt: finalTilt,
        };
    }

    private seededRandom(seed: number): number {
        const x = Math.sin(seed) * 10000;
        return x - Math.floor(x);
    }

    private computeBeatEnvelope(
        now: number,
        tempo: number,
        beatDetected: boolean,
        beatGain: number,
    ): number {
        const deltaSeconds = this.beatEnvelopeLastUpdate
            ? Math.max(0.01, (now - this.beatEnvelopeLastUpdate) / 1000)
            : 0.05;
        this.beatEnvelopeLastUpdate = now;

        if (beatDetected) {
            const target = 1 + this.clamp01(beatGain);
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

    private handleTempoDynamics(now: number, tempo: number, palette: SongPalette): void {
        if (tempo <= 0) {
            return;
        }

        if (this.previousTempo === 0) {
            this.previousTempo = tempo;
            return;
        }

        // DISABLED: Tempo-based accent color triggers cause annoying random flashes
        this.accentActive = false;
        this.accentColor = null;
        this.accentStrength = 0;

        this.previousTempo = tempo;
    }

    private resetBeatRandomOverrides(now: number, tempo: number): void {
        this.beatRandomOverrides = {};
        this.beatRandomExpiry = now + this.getBeatIntervalMs(tempo);
    }

    private resolveBeatRandomColor(
        lightId: string,
        now: number,
        options: { isWash: boolean; isEasyMode: boolean; lightShouldBeOn: boolean },
    ): ColorRGB | null {
        if (now >= this.beatRandomExpiry) {
            this.beatRandomOverrides = {};
            this.beatRandomExpiry = now + this.getBeatIntervalMs(this.previousTempo || 120);
        }

        const { isWash, isEasyMode, lightShouldBeOn } = options;
        if (!lightShouldBeOn) {
            this.beatRandomOverrides[lightId] = null;
            return null;
        }

        if (this.beatRandomOverrides[lightId] !== undefined) {
            return this.beatRandomOverrides[lightId];
        }

        const randomPercentage = this.currentSongConfig?.random_color_percentage ?? 0;
        if (randomPercentage <= 0) {
            this.beatRandomOverrides[lightId] = null;
            return null;
        }

        const probability = this.clamp01(randomPercentage / 100);
        if (Math.random() > probability) {
            this.beatRandomOverrides[lightId] = null;
            return null;
        }

        const randomHue = Math.random() * 360;
        const randomSat = isEasyMode ? 70 + Math.random() * 20 : 75 + Math.random() * 20;
        const randomLight = isEasyMode ? 50 + Math.random() * 15 : 45 + Math.random() * 20;
        const color = this.hslToRgb(randomHue, randomSat, randomLight);

        this.beatRandomOverrides[lightId] = color;
        return color;
    }

    private computeAccentWeight(now: number, tempo: number, beatEnvelope: number, profile: ReactivityProfile): number {
        if (!this.accentActive || !this.accentColor || this.tempoChangeTimestamp === 0) {
            this.smoothedAccentMix *= profile.accentDecay;
            return this.smoothedAccentMix;
        }

        const interval = this.getBeatIntervalMs(tempo);
        const duration = interval * this.accentDurationBeats;
        const elapsed = now - this.tempoChangeTimestamp;

        if (elapsed >= duration) {
            this.accentActive = false;
            this.accentColor = null;
            this.accentStrength = 0;
            return 0;
        }

        const fade = 1 - this.clamp01(elapsed / duration);
        const beatLift = Math.max(0, beatEnvelope - 1);
        const targetMix = this.clamp01(this.accentStrength * fade * (0.4 + beatLift * 0.5)); // Reduced beat influence
        // Extra smoothing to prevent accent flashing
        const extraSmoothing = 0.9;
        this.smoothedAccentMix =
            this.smoothedAccentMix * extraSmoothing +
            (this.smoothedAccentMix * profile.accentDecay + targetMix * (1 - profile.accentDecay)) *
                (1 - extraSmoothing);
        return this.smoothedAccentMix;
    }

    private maybeTriggerBeatAccent(
        now: number,
        tempo: number,
        palette: SongPalette,
        beatLift: number,
        beatDetected: boolean,
        profile: ReactivityProfile,
    ): void {
        // DISABLED: Accent color system causes annoying random flashes across all lights
        return;
    }

    private computeWashBlend(
        lightId: string,
        index: number,
        now: number,
        tempo: number,
        beatLift: number,
        profile: ReactivityProfile,
    ): number {
        const interval = this.getBeatIntervalMs(tempo);
        const phase = ((now - this.lastBeatTime) / interval + index * 0.28) % 1;
        const baseOffset = Math.sin(index * 0.7) * profile.washBaseSwing;
        const tempoSweep = Math.sin(phase * Math.PI * 2) * profile.washMotion;
        const beatResponse = Math.min(beatLift * profile.washBeatImpact, 0.15); // Cap beat response
        const target = this.clamp01(0.5 + baseOffset + tempoSweep + beatResponse);

        if (this.washColorBlend[lightId] === undefined) {
            this.washColorBlend[lightId] = target;
        }

        const previous = this.washColorBlend[lightId];
        const smoothed = previous + (target - previous) * profile.washBlendResponse;
        this.washColorBlend[lightId] = this.clamp01(smoothed);
        return this.washColorBlend[lightId];
    }

    private computeParBlend(
        lightId: string,
        index: number,
        now: number,
        tempo: number,
        frequencies: { bass: number; mid: number; treble: number },
        beatLift: number,
        profile: ReactivityProfile,
    ): number {
        const total = frequencies.bass + frequencies.mid + frequencies.treble + 0.0001;
        const bassRatio = frequencies.bass / total;
        const trebleRatio = frequencies.treble / total;
        const tonalBias = (trebleRatio - bassRatio) * 0.5;
        const interval = this.getBeatIntervalMs(tempo);
        const beatPhase = ((now - this.lastBeatTime) / interval) % 1;
        const tempoDrift = Math.cos((beatPhase + index * 0.15) * Math.PI * 2) * profile.parMotion;
        const beatResponse = Math.min(beatLift * profile.parBeatImpact, 0.2); // Cap beat response
        const target = this.clamp01(0.5 + tonalBias + tempoDrift + beatResponse);
        const previous = this.parColorBlend[lightId] ?? target;
        const smoothed = previous + (target - previous) * profile.parBlendResponse;
        this.parColorBlend[lightId] = this.clamp01(smoothed);
        return this.parColorBlend[lightId];
    }

    private getReactivityProfile(mode: 'easy' | 'medium' | 'very_reactive' | 'rave'): ReactivityProfile {
        switch (mode) {
            case 'easy':
                return {
                    intensityBoost: 0.88,
                    intensitySmoothing: 0.72,
                    beatGain: 0.75,
                    washBaseSwing: 0.2,
                    washMotion: 0.02,  // REDUCED from 0.14 to prevent color oscillation
                    washBeatImpact: 0.14,
                    washBlendResponse: 0.08,  // REDUCED for slower response
                    parMotion: 0.02,  // REDUCED from 0.16 to prevent color oscillation
                    parBeatImpact: 0.16,
                    parBlendResponse: 0.08,  // REDUCED for slower response
                    accentProbabilityBase: 0.08,
                    accentProbabilityBeat: 0.18,
                    accentStrengthBase: 0.14,
                    accentStrengthGain: 0.22,
                    accentDecay: 0.68,
                    washAccentMixMax: 0.32,
                    parAccentMixMax: 0.4,
                    accentMixInit: 0.4,
                    channelSmoothingMultiplier: 0.75,
                };
            case 'very_reactive':
                return {
                    intensityBoost: 1.25,
                    intensitySmoothing: 0.48,
                    beatGain: 1.35,
                    washBaseSwing: 0.32,
                    washMotion: 0.05,  // REDUCED from 0.24 to prevent color oscillation
                    washBeatImpact: 0.26,
                    washBlendResponse: 0.12,  // REDUCED for slower response
                    parMotion: 0.05,  // REDUCED from 0.28 to prevent color oscillation
                    parBeatImpact: 0.3,
                    parBlendResponse: 0.12,  // REDUCED for slower response
                    accentProbabilityBase: 0.18,
                    accentProbabilityBeat: 0.32,
                    accentStrengthBase: 0.25,
                    accentStrengthGain: 0.36,
                    accentDecay: 0.45,
                    washAccentMixMax: 0.68,
                    parAccentMixMax: 0.75,
                    accentMixInit: 0.65,
                    channelSmoothingMultiplier: 1.25,
                };
            case 'rave':
                // High-energy rave mode, toned down to avoid overwhelming flashes
                return {
                    intensityBoost: 1.6, // Still elevated but softer than maxed-out rave mode
                    intensitySmoothing: 0.28, // Fast, yet not instant jumps
                    beatGain: 2.2, // Reduced beat gain to avoid strobe-like pulses
                    washBaseSwing: 0.55,
                    washMotion: 0.08,  // REDUCED from 0.42 to prevent color oscillation
                    washBeatImpact: 0.5,
                    washBlendResponse: 0.18,  // REDUCED for slower response
                    parMotion: 0.08,  // REDUCED from 0.52 to prevent color oscillation
                    parBeatImpact: 0.56,
                    parBlendResponse: 0.18,  // REDUCED for slower response
                    accentProbabilityBase: 0.32,
                    accentProbabilityBeat: 0.65,
                    accentStrengthBase: 0.42,
                    accentStrengthGain: 0.65,
                    accentDecay: 0.26,
                    washAccentMixMax: 0.9,
                    parAccentMixMax: 0.95,
                    accentMixInit: 0.9,
                    channelSmoothingMultiplier: 1.6,
                };
            case 'medium':
            default:
                return {
                    intensityBoost: 1.05,
                    intensitySmoothing: 0.6,
                    beatGain: 1.05,
                    washBaseSwing: 0.26,
                    washMotion: 0.03,  // REDUCED from 0.18 to prevent color oscillation
                    washBeatImpact: 0.2,
                    washBlendResponse: 0.10,  // REDUCED for slower response
                    parMotion: 0.03,  // REDUCED from 0.21 to prevent color oscillation
                    parBeatImpact: 0.23,
                    parBlendResponse: 0.10,  // REDUCED for slower response
                    accentProbabilityBase: 0.12,
                    accentProbabilityBeat: 0.26,
                    accentStrengthBase: 0.18,
                    accentStrengthGain: 0.28,
                    accentDecay: 0.6,
                    washAccentMixMax: 0.32,
                    parAccentMixMax: 0.4,
                    accentMixInit: 0.4,
                    channelSmoothingMultiplier: 0.9,
                };
        }
    }

    private easeOutCubic(value: number): number {
        const clamped = this.clamp01(value);
        const inv = 1 - clamped;
        return 1 - inv * inv * inv;
    }

    public start(): void {
        if (this.intervalId) {
            return;
        }

        const initTime = Date.now();
        this.startupWarmupStart = initTime;
        this.startupWarmupUntil = initTime + this.startupWarmupDurationMs;
        this.songConfigChangeTime = initTime;
        const initPalette = this.resolveSongPalette();
        const initMode = this.normalizeReactivityMode(this.currentSongConfig?.reactivity_mode ?? 'medium');
        this.currentReactivityMode = initMode;
        this.activePalette = initPalette;
        this.resetGroupPatterns(initTime, initPalette, initMode);

        // FIXED: Initialize channels to ON state for instant startup
        // Pre-populate previousChannelValues so lights don't have to ramp from 0
        const lightsConfig = this.dmxController.getLightsConfig();
        if (lightsConfig?.lights) {
            for (const lightId of Object.keys(lightsConfig.lights)) {
                const light = lightsConfig.lights[lightId];
                if (light?.channels) {
                    // Initialize dimmer to 65% (166/255), RGB to mid values
                    if (light.channels.dimmer) this.previousChannelValues[light.channels.dimmer] = 166;
                    if (light.channels.red) this.previousChannelValues[light.channels.red] = 128;
                    if (light.channels.green) this.previousChannelValues[light.channels.green] = 64;
                    if (light.channels.blue) this.previousChannelValues[light.channels.blue] = 128;
                    if (light.channels.pan) this.previousChannelValues[light.channels.pan] = 127;
                    if (light.channels.tilt) this.previousChannelValues[light.channels.tilt] = 150;
                }
            }
            if (this.verboseLogging) {
                console.log(
                    `[${new Date().toISOString()}] LightShowService: Initialized ${Object.keys(lightsConfig.lights).length} lights to ON state`
                );
            }

            // FIXED: Actually send initial DMX values immediately - don't wait for BPM or first loop iteration
            // Stage all initial values and commit to turn lights on instantly
            for (const lightId of Object.keys(lightsConfig.lights)) {
                const light = lightsConfig.lights[lightId];
                if (light?.channels) {
                    const initialChannels: { [channel: number]: number } = {};
                    if (light.channels.dimmer) initialChannels[light.channels.dimmer] = 166;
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
            console.log(`[${new Date().toISOString()}] LightShowService: Sent initial DMX frame - lights should be ON now`);
        }

        this.intervalId = setInterval(() => {
            const now = Date.now();
            const deltaMs = this.lastFrameTimestamp ? now - this.lastFrameTimestamp : 50;
            const clampedDeltaMs = Math.min(Math.max(deltaMs, 10), 150);
            const deltaSeconds = clampedDeltaMs / 1000;
            this.lastFrameTimestamp = now;
            this.debugFrameCount++;
            this.movingHeadTimeUpdatedThisFrame = false; // Reset for new frame

            let musicInfo: MusicData = {
                tempo: this.previousTempo || 120,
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

            const palette = this.resolveSongPalette();

            this.activePalette = palette;

            const reactivityModeRaw = this.currentSongConfig?.reactivity_mode ?? 'medium';
            const normalizedMode = this.normalizeReactivityMode(reactivityModeRaw);
            const profile = this.getReactivityProfile(normalizedMode);
            const tempo = musicInfo.tempo || this.previousTempo || 120;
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
            const beatEnvelope = this.computeBeatEnvelope(
                now,
                tempo,
                beatDetected,
                profile.beatGain * beatGainScale,
            );
            const beatLift = Math.max(0, beatEnvelope - 1);
            this.advanceAlternatingPhase(tempo, deltaSeconds);
            this.handleTempoDynamics(now, tempo, palette);
            this.maybeTriggerBeatAccent(now, tempo, palette, beatLift, beatDetected, profile);
            const accentWeight = this.computeAccentWeight(now, tempo, beatEnvelope, profile);
            const accentColor = this.accentActive && this.accentColor ? this.accentColor : null;

            const randomStrength = isStartup
                ? 0
                : this.clamp01((this.currentSongConfig?.random_color_percentage ?? 0) / 100);
            if (randomStrength === 0 && Object.keys(this.beatRandomOverrides).length > 0) {
                this.beatRandomOverrides = {};
            }

            const beatRisingEdge = beatDetected && !this.lastBeatDetected;
            if (beatRisingEdge) {
                this.globalBeatCounter += 1;
            }
            if (!isStartup) {
                this.updateGroupPatterns(now, tempo, beatRisingEdge, normalizedMode, palette, randomStrength);
            }

            const rawFrequencies = {
                bass: this.clamp01(musicInfo.frequencies?.bass || 0),
                mid: this.clamp01(musicInfo.frequencies?.mid || 0),
                treble: this.clamp01(musicInfo.frequencies?.treble || 0),
            };

            this.updateFrequencyEnvelope(rawFrequencies, deltaSeconds);
            const beatPulse = this.updateBeatPulse(beatDetected, tempo, deltaSeconds);
            const envelope = this.frequencyEnvelope;

            const energyLevel = this.clamp01(
                musicInfo.energy ?? (rawFrequencies.bass + rawFrequencies.mid + rawFrequencies.treble) / 3,
            );

            const allChannels: { [key: number]: number } = {};
            const lightIds = Object.keys(lightsConfig.lights);
            this.channelContext = {};

            this.ensureLightSides(lightsConfig);

            let washCount = 0;
            let parCount = 0;
            let washIntensityTotal = 0;
            let parIntensityTotal = 0;
            let washBlendTotal = 0;
            let parBlendTotal = 0;

            // Update palette transition progress
            if (this.paletteTransitionActive) {
                const transitionElapsed = now - this.paletteTransitionStartTime;
                if (transitionElapsed >= this.paletteTransitionDurationMs) {
                    this.paletteTransitionActive = false;
                    this.previousPalette = null;
                }
            }

            lightIds.forEach((lightId, index) => {
                const light = lightsConfig.lights[lightId];
                if (!light) {
                    return;
                }

                const isWash = light.type === 'Wash';
                const isMovingHead = light.type === 'MovingHead';
                const isPar = light.type === 'Par' || light.name.toLowerCase().includes('par');
                let minimumIntensity = this.computeMinimumIntensity(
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
                let patternState = this.groupPatternStates[groupName] as GroupPatternState | undefined;
                if (!patternState) {
                    const initSequence = this.getPatternSequence(normalizedMode, groupName);
                    const defaultPattern: 'primary' | 'secondary' = groupName === 'par' || groupName === 'accent' ? 'secondary' : 'primary';
                    const baseColor = defaultPattern === 'secondary' ? palette.secondary : palette.primary;
                    patternState = this.createInitialGroupPatternState(baseColor, now, defaultPattern, initSequence);
                    this.groupPatternStates[groupName] = patternState;
                }
                const patternIsOn = patternState.isOn;
                let colorTarget = patternState.targetColor;
                switch (patternState.activePattern) {
                    case 'primary':
                        blendValue = 0;
                        break;
                    case 'secondary':
                        blendValue = 1;
                        break;
                    case 'random':
                        blendValue = 0.5;
                        break;
                    default:
                        blendValue = 0.5;
                        break;
                }

                const effectiveMinimumIntensity = isStartup ? 0 : minimumIntensity;

                // Initialize smoothing state to minimum if first run
                if (this.lightIntensitySmoother[lightId] === undefined) {
                    this.lightIntensitySmoother[lightId] = effectiveMinimumIntensity;
                }
                let previousLightIntensity = this.lightIntensitySmoother[lightId];

                // SIMPLIFIED: Lights are ALWAYS ON with high base intensity
                // Audio reactivity adds subtle variation, but lights never go dark
                {
                    // Base intensity is high (0.6-0.8) with audio providing boost up to 1.0
                    const baseIntensity = 0.65; // Lights always at least 65% on

                    if (isWash) {
                        const audioBoost = this.clamp01(envelope.bass * 0.25 + envelope.overall * 0.1);
                        intensity = baseIntensity + audioBoost * (1 - baseIntensity);
                    } else if (isPar) {
                        const audioBoost = this.clamp01(envelope.mid * 0.2 + envelope.treble * 0.15);
                        intensity = baseIntensity + audioBoost * (1 - baseIntensity);
                    } else if (isMovingHead) {
                        const audioBoost = this.clamp01(envelope.overall * 0.2 + envelope.mid * 0.1);
                        intensity = baseIntensity + audioBoost * (1 - baseIntensity);
                    } else {
                        const audioBoost = this.clamp01(envelope.overall * 0.15);
                        intensity = baseIntensity + audioBoost * (1 - baseIntensity);
                    }

                    if (groupName === 'movingHead') {
                        const boost = this.getMovingHeadIntensityBoost(normalizedMode);
                        intensity = this.clamp01(intensity * boost);
                        minimumIntensity = Math.max(minimumIntensity, 0.08);
                    } else if (normalizedMode === 'rave') {
                        const multiplier = groupName === 'wash' ? 1.15 : groupName === 'par' ? 1.1 : 1.05;
                        intensity = this.clamp01(intensity * multiplier);
                    } else if (normalizedMode === 'very_reactive') {
                        const multiplier = groupName === 'wash' ? 1.1 : groupName === 'par' ? 1.05 : 1.02;
                        intensity = this.clamp01(intensity * multiplier);
                    }

                    if (patternState.activePattern === 'accent') {
                        const accentScale =
                            normalizedMode === 'easy'
                                ? 0.6
                                : normalizedMode === 'medium'
                                  ? 0.7
                                  : normalizedMode === 'very_reactive'
                                    ? 0.82
                                    : 0.9;
                        intensity = this.clamp01(intensity * accentScale);
                    }
                }

                const configIntensity = this.clamp01((this.currentSongConfig?.intensity ?? 255) / 255);
                const rawTargetIntensity = this.clamp01(intensity * configIntensity * profile.intensityBoost);

                // Apply baseline while preserving dynamic range above the floor
                let targetIntensity =
                    effectiveMinimumIntensity + rawTargetIntensity * (1 - effectiveMinimumIntensity);

                if (isStartup) {
                    const progress = this.clamp01(
                        (now - this.startupWarmupStart) / this.startupWarmupDurationMs,
                    );
                    const eased = this.easeInOutCubic(progress);
                    targetIntensity =
                        effectiveMinimumIntensity +
                        (targetIntensity - effectiveMinimumIntensity) * eased;
                }
                previousLightIntensity = this.lightIntensitySmoother[lightId];

                // Slow intensity ramps so DMX channel deltas stay within guardrail limits, mode-aware
                const rampSettings = this.getIntensityRampSettings(normalizedMode);
                const rampUpSpeed = rampSettings.up;
                const rampDownSpeed = rampSettings.down;

                let smoothedLightIntensity;
                if (targetIntensity > previousLightIntensity) {
                    smoothedLightIntensity =
                        previousLightIntensity + (targetIntensity - previousLightIntensity) * rampUpSpeed;
                } else {
                    smoothedLightIntensity =
                        previousLightIntensity + (targetIntensity - previousLightIntensity) * rampDownSpeed;
                }

                smoothedLightIntensity = Math.max(effectiveMinimumIntensity, smoothedLightIntensity);

                const side = isMovingHead ? 'center' : this.getLightSide(lightId);
                const sidePulse = this.computeSidePulse(side, groupName, beatLift, beatPulse);
                let pulsedIntensity =
                    effectiveMinimumIntensity +
                    (smoothedLightIntensity - effectiveMinimumIntensity) * sidePulse;

                const maxIntensityDelta = 3 / 255;
                if (pulsedIntensity > previousLightIntensity + maxIntensityDelta) {
                    pulsedIntensity = previousLightIntensity + maxIntensityDelta;
                } else if (pulsedIntensity < previousLightIntensity - maxIntensityDelta) {
                    pulsedIntensity = previousLightIntensity - maxIntensityDelta;
                }
                pulsedIntensity = this.clamp01(pulsedIntensity);

                this.lightIntensitySmoother[lightId] = pulsedIntensity;
                intensity = pulsedIntensity;

                if (patternIsOn && accentColor && accentWeight > 0.05) {
                    let accentRatio: number;
                    switch (groupName) {
                        case 'wash':
                            accentRatio = Math.min(
                                profile.washAccentMixMax,
                                this.clamp01(accentWeight * 0.25 + beatPulse * 0.05),
                            );
                            break;
                        case 'par':
                            accentRatio = Math.min(
                                profile.parAccentMixMax,
                                this.clamp01(accentWeight * 0.35 + beatPulse * 0.05),
                            );
                            break;
                        case 'movingHead':
                            accentRatio = this.clamp01(accentWeight * 0.25 + beatPulse * 0.04);
                            break;
                        default:
                            accentRatio = this.clamp01(accentWeight * 0.45);
                            break;
                    }
                    colorTarget = this.mixColors(colorTarget, accentColor, accentRatio);
                }

                if (isPar) {
                    const holdDurationMs =
                        typeof light.steady_hold_ms === 'number' && Number.isFinite(light.steady_hold_ms)
                            ? Math.max(0, light.steady_hold_ms)
                            : 0;
                    const holdState = this.parHoldState[lightId];
                    const prevColor = this.debugLightState[lightId]?.color;
                    const prevIntensity = this.debugLightState[lightId]?.intensity ?? intensity;
                    const colorShift = prevColor ? this.colorDistance(prevColor, colorTarget) : 0;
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

                finalColor = this.resolveSmoothedColor(lightId, colorTarget, now, groupName);

                // Reduced debug logging - only every 60 frames (~3 seconds)
                if (this.colorDebug && this.debugFrameCount % 60 === 0) {
                    const timestamp = new Date().toISOString();
                    console.log(
                        `[${timestamp}] LightDebug: ${lightId} side=${side} group=${groupName} intensity=${intensity.toFixed(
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
                    dimmerVal = Math.round(dimmerVal * this.movingHeadDimmerLevel);
                    dimmerVal = Math.min(127, dimmerVal, dimmerCap); // Cap at 127 to avoid strobe range
                } else if (isPar) {
                    // CO-Z PAR fixtures have separate strobe channel, so dimmer uses full 0-255 range
                    // Strobe and mode channels are explicitly set to 0 below
                    dimmerVal = Math.min(dimmerVal, dimmerCap);
                } else {
                    dimmerVal = Math.min(dimmerVal, dimmerCap);

                    // Extra debug for par lights every 2 seconds to diagnose differences
                    if (this.verboseLogging && this.debugFrameCount % 40 === 0) {
                        console.log(
                            `PAR ${lightId}: pattern=${patternState.activePattern} isOn=${patternState.isOn} ` +
                            `sidePulse=${sidePulse.toFixed(2)} D=${dimmerVal} R=${rVal} G=${gVal} B=${bVal}`,
                        );
                    }
                }

                const baseChannelSmoothing = isWash ? this.washChannelSmoothing : this.parChannelSmoothing;
                const smoothingRamp = this.getChannelSmoothingRamp(now);
                const smoothingFactor = this.clamp01(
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

                allChannels[dimmerChannel] = this.smoothValue(dimmerChannel, dimmerVal, smoothingFactor, now);
                allChannels[redChannel] = this.smoothValue(redChannel, rVal, smoothingFactor, now);
                allChannels[greenChannel] = this.smoothValue(greenChannel, gVal, smoothingFactor, now);
                allChannels[blueChannel] = this.smoothValue(blueChannel, bVal, smoothingFactor, now);

                if (light.channels.strobe !== undefined) {
                    allChannels[light.channels.strobe] = 0;
                }
                if (light.channels.mode !== undefined) {
                    allChannels[light.channels.mode] = 0;
                }
                if (light.channels.mode_speed !== undefined) {
                    allChannels[light.channels.mode_speed] = 0;
                }

                // Handle moving head pan/tilt channels
                if (light.type === 'MovingHead' && light.channels.pan && light.channels.tilt) {
                    const panChannel = light.channels.pan;
                    const tiltChannel = light.channels.tilt;

                    // Calculate professional DJ-style movement based on tempo and audio
                    const movementPattern = this.calculateMovingHeadMovement(
                        now,
                        tempo,
                        rawFrequencies.bass,
                        Boolean(musicInfo.beat_detected),
                        deltaSeconds,
                        lightId, // Pass lightId for mirroring support
                    );
                    if (light.pan_invert) {
                        movementPattern.pan = 255 - movementPattern.pan;
                    }
                    if (light.tilt_invert) {
                        movementPattern.tilt = 255 - movementPattern.tilt;
                    }

                    this.channelContext[panChannel] = { lightId, component: 'pan', isWash: false };
                    this.channelContext[tiltChannel] = { lightId, component: 'tilt', isWash: false };

                    // Smooth pan/tilt movements - increased from 0.15 to 0.6 for faster response
                    const smoothedPan = this.smoothValue(panChannel, movementPattern.pan, 0.6, now);
                    const smoothedTilt = this.smoothValue(tiltChannel, movementPattern.tilt, 0.6, now);

                    // DEBUG: Log moving head values every 30 frames to verify movement
                    if (this.verboseLogging && this.debugFrameCount % 30 === 0) {
                        console.log(
                            `MovingHead ${lightId}: time=${this.movingHeadTime.toFixed(2)} pattern=${this.movingHeadPattern} ` +
                            `pan=${smoothedPan} tilt=${smoothedTilt} speed=${this.movingHeadSpeed}`,
                        );
                    }

                    allChannels[panChannel] = smoothedPan;
                    allChannels[tiltChannel] = smoothedTilt;

                    // Set control channels if they exist
                    // Channel 7 (strobe): 0 = off, 1-255 = strobe speed (set to 0 for normal operation)
                    if (light.channels.strobe !== undefined) {
                        allChannels[light.channels.strobe] = 0; // No strobe
                    }
                    // Channel 8 (programs): 0 = manual mode, 1-255 = auto programs (set to 0 for manual)
                    if (light.channels.programs !== undefined) {
                        allChannels[light.channels.programs] = 0; // Manual mode
                    }
                    // Channel 9 (speed): Program speed control (not needed in manual mode, set to 0)
                    if (light.channels.speed !== undefined) {
                        allChannels[light.channels.speed] = 0; // Not used in manual mode
                    }
                }
            });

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

            // Debug: Log par1 channels (1-6) to diagnose flashing
            if (this.debugFrameCount % 40 === 0) {
                console.log(
                    `[PAR1 DEBUG] ch1(dim)=${allChannels[1] ?? 'undef'} ch2(R)=${allChannels[2] ?? 'undef'} ` +
                    `ch3(G)=${allChannels[3] ?? 'undef'} ch4(B)=${allChannels[4] ?? 'undef'} ` +
                    `ch5(strobe)=${allChannels[5] ?? 'undef'} ch6(mode)=${allChannels[6] ?? 'undef'}`
                );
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
                    const strobe = channels.strobe ? allChannels[channels.strobe] ?? 0 : 0;
                    const mode = channels.mode ? allChannels[channels.mode] ?? 0 : 0;
                    const modeSpeed = channels.mode_speed ? allChannels[channels.mode_speed] ?? 0 : 0;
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
                energy: this.clamp01(averageEnergy),
                randomColorPercentage: this.currentSongConfig?.random_color_percentage ?? 0,
                washIntensity: this.clamp01(washIntensityAverage),
                parIntensity: this.clamp01(parIntensityAverage),
                washBlend: this.clamp01(washBlendAverage),
                parBlend: this.clamp01(parBlendAverage),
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
        this.parPrevColors = {};
        this.parColorBlend = {};
        this.washPrevColors = {};
        this.washColorBlend = {};
        this.washBaseIntensity = {};
        this.previousTempo = 0;
        this.lastBeatTime = 0;
        this.tempoChangeTimestamp = 0;
        this.accentActive = false;
        this.accentColor = null;
        this.accentStrength = 0;
        this.visualizationSnapshot = null;
        this.lastAccentBeatTrigger = 0;
        this.smoothedAccentMix = 0;
        this.lightIntensitySmoother = {};
        this.beatAlternateState = 0;
        this.lastBeatDetected = false;
        this.colorCycleIndex = 0;
        this.colorCycleChangeTime = 0;
        this.beatRandomOverrides = {};
        this.beatRandomExpiry = 0;
        this.lastBeatChangeTime = 0;
        this.lightColorState = {};
        this.parHoldState = {};
        this.startupWarmupStart = 0;
        this.startupWarmupUntil = 0;
        this.songConfigChangeTime = 0;
        this.groupPatternStates = {};
        this.globalBeatCounter = 0;
        this.beatEnvelopeValue = 1;
        this.beatEnvelopeLastUpdate = 0;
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

    public setMovingHeadPattern(
        pattern: 'sweep' | 'circle' | 'bounce' | 'figure8' | 'random' | 'strobe_pos' | 'center',
    ): void {
        this.movingHeadPattern = pattern;
    }

    public setMovingHeadSpeed(speed: number): void {
        this.movingHeadSpeed = Math.max(0.1, Math.min(5.0, speed)); // Clamp between 0.1x and 5x
    }

    public getMovingHeadPattern(): string {
        return this.movingHeadPattern;
    }

    public getMovingHeadSpeed(): number {
        return this.movingHeadSpeed;
    }

    public setMovingHeadDimmer(level: number): void {
        this.movingHeadDimmerLevel = Math.max(0.0, Math.min(1.0, level)); // Clamp 0-100%
    }

    public getMovingHeadDimmer(): number {
        return this.movingHeadDimmerLevel;
    }

    public updateSongConfig(songConfig: SongConfig | null): void {
        const previousPalette = this.resolveSongPalette();
        const previousLightState = { ...this.debugLightState };
        const lightsConfig = this.dmxController.getLightsConfig();

        const now = Date.now();
        this.currentSongConfig = songConfig;
        const palettePreview = this.resolveSongPalette();
        const reactivityMode = songConfig?.reactivity_mode ?? 'medium';
        const normalizedMode = this.normalizeReactivityMode(reactivityMode);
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
        this.washColorBlend = {};
        this.washPrevColors = {};
        this.parPrevColors = {};
        this.parColorBlend = {};

        this.songConfigChangeTime = now;

        if (lightsConfig?.lights) {
            this.seedColorSmoothingFromState(lightsConfig, previousLightState);
        }

        this.resetGroupPatterns(now, palettePreview, normalizedMode);
        const paletteChanged = !this.palettesEqual(previousPalette, palettePreview);
        if (paletteChanged) {
            this.previousPalette = previousPalette;
            this.paletteTransitionActive = true;
            this.paletteTransitionStartTime = now;
        }
        this.activePalette = palettePreview;

        this.accentActive = false;
        this.accentColor = null;
        this.accentStrength = 0;
        this.lastAccentBeatTrigger = 0;
        this.smoothedAccentMix = 0;
        this.beatAlternateState = 0;
        this.lastBeatDetected = false;
        this.colorCycleIndex = 0;
        this.colorCycleChangeTime = 0;
        this.beatRandomOverrides = {};
        this.beatRandomExpiry = 0;
        this.lastBeatChangeTime = 0;
        this.parHoldState = {};
        this.beatEnvelopeValue = 1;
        this.beatEnvelopeLastUpdate = now;
    }

    public getVisualizationSnapshot(): VisualizationSnapshot | null {
        return this.visualizationSnapshot;
    }

    private seedColorSmoothingFromState(
        lightsConfig: any,
        previousLightState: { [key: string]: { color: ColorRGB; intensity: number } },
    ): void {
        if (!lightsConfig?.lights) {
            return;
        }
        for (const [lightId, state] of Object.entries(previousLightState)) {
            const color = state?.color;
            if (!color) {
                continue;
            }
            const light = lightsConfig.lights[lightId];
            if (!light) {
                continue;
            }
            const safeColor: ColorRGB = {
                r: this.clamp01(color.r),
                g: this.clamp01(color.g),
                b: this.clamp01(color.b),
            };

            const type = (light.type || '').toLowerCase();
            if (type === 'wash') {
                this.washPrevColors[lightId] = safeColor;
            } else if (type === 'par' || light.name?.toLowerCase().includes('par')) {
                this.parPrevColors[lightId] = safeColor;
            } else if (type === 'movinghead') {
                this.parPrevColors[lightId] = safeColor;
            } else {
                this.washPrevColors[lightId] = safeColor;
            }

            this.lightColorState[lightId] = {
                current: safeColor,
                startColor: safeColor,
                target: safeColor,
                startTime: Date.now(),
                duration: 0,
            };
        }
    }

    private resetGroupPatterns(now: number, palette: SongPalette, mode: ReactivityMode): void {
        const primary = palette.primary;
        const secondary = palette.secondary;
        this.groupPatternStates = {
            wash: this.createInitialGroupPatternState(primary, now, 'primary', this.getPatternSequence(mode, 'wash')),
            par: this.createInitialGroupPatternState(secondary, now, 'secondary', this.getPatternSequence(mode, 'par')),
            movingHead: this.createInitialGroupPatternState(primary, now, 'primary', this.getPatternSequence(mode, 'movingHead')),
            accent: this.createInitialGroupPatternState(secondary, now, 'secondary', this.getPatternSequence(mode, 'accent')),
        };
        const holdLookup: Record<ReactivityMode, number> = {
            easy: 3000,
            medium: 2000,
            very_reactive: 1200,
            rave: 800,
        };
        const nextHold = now + holdLookup[mode];
        for (const state of Object.values(this.groupPatternStates)) {
            if (state) {
                state.nextEligibleChangeTime = nextHold;
            }
        }
        this.globalBeatCounter = 0;
    }

    private createInitialGroupPatternState(
        initialColor: ColorRGB,
        now: number,
        initialPattern: PatternName,
        sequence: Array<PatternName>,
    ): GroupPatternState {
        const initialIndex = Math.max(0, sequence.indexOf(initialPattern));
        const activePattern = sequence[initialIndex] ?? initialPattern;
        const initialOn = activePattern !== 'off';
        return {
            cycleIndex: initialIndex,
            activePattern,
            isOn: initialOn,
            targetColor: activePattern === 'off' ? { r: 0, g: 0, b: 0 } : initialColor,
            beatsSinceChange: 0,
            lastChangeTime: now,
            minOnHoldUntil: initialOn ? now + this.minGroupOnDurationMs : 0,
            offUntilTime: activePattern === 'off' ? now + 1000 : 0,
            offUntilBeat: activePattern === 'off' ? this.globalBeatCounter + 1 : 0,
            nextEligibleChangeTime: now,
            sequence,
        };
    }

    private ensureGroupPatternStates(now: number, palette: SongPalette, mode: ReactivityMode): void {
        const washSequence = this.getPatternSequence(mode, 'wash');
        const parSequence = this.getPatternSequence(mode, 'par');
        const movingSequence = this.getPatternSequence(mode, 'movingHead');
        const accentSequence = this.getPatternSequence(mode, 'accent');

        this.groupPatternStates.wash = this.ensureGroupPatternState(
            this.groupPatternStates.wash,
            palette.primary,
            now,
            washSequence,
            'primary',
            'wash',
        );
        this.groupPatternStates.par = this.ensureGroupPatternState(
            this.groupPatternStates.par,
            palette.secondary,
            now,
            parSequence,
            'secondary',
            'par',
        );
        this.groupPatternStates.movingHead = this.ensureGroupPatternState(
            this.groupPatternStates.movingHead,
            palette.primary,
            now,
            movingSequence,
            'primary',
            'movingHead',
        );
        this.groupPatternStates.accent = this.ensureGroupPatternState(
            this.groupPatternStates.accent,
            palette.secondary,
            now,
            accentSequence,
            'secondary',
            'accent',
        );
    }

    private ensureGroupPatternState(
        existing: GroupPatternState | undefined,
        baseColor: ColorRGB,
        now: number,
        sequence: Array<PatternName>,
        defaultPattern: 'primary' | 'secondary',
        group: LightGroupName,
    ): GroupPatternState {
        if (!existing || !this.sequenceEquals(existing.sequence, sequence)) {
            return this.createInitialGroupPatternState(baseColor, now, defaultPattern, sequence);
        }
        existing.sequence = sequence;
        existing.cycleIndex = existing.cycleIndex % sequence.length;
        existing.activePattern = sequence[existing.cycleIndex];
        if (!existing.minOnHoldUntil) {
            existing.minOnHoldUntil = existing.isOn ? now + this.minGroupOnDurationMs : 0;
        }
        if (!existing.nextEligibleChangeTime) {
            existing.nextEligibleChangeTime = now;
        }
        // FIXED: Only update targetColor when pattern CHANGES, not every frame
        // This was causing constant color regeneration and flashing
        // Colors are now only set in advanceGroupPattern when pattern transitions
        existing.isOn = existing.activePattern !== 'off';
        return existing;
    }

    private updateGroupPatterns(
        now: number,
        tempo: number,
        beatRisingEdge: boolean,
        mode: ReactivityMode,
        palette: SongPalette,
        randomStrength: number,
    ): void {
        this.ensureGroupPatternStates(now, palette, mode);
        const beatIntervalMs = this.getBeatIntervalMs(tempo);
        const beatsPerChange = this.getBeatsPerChange(mode);

        if (beatRisingEdge) {
            for (const [groupKey, state] of Object.entries(this.groupPatternStates)) {
                if (!state) {
                    continue;
                }
                state.beatsSinceChange += 1;
                // REMOVED: Random color regeneration on every beat was causing flashing
                // Random colors are now only set when pattern first switches to 'random'
                // in advanceGroupPattern()
            }
        }

        for (const [groupKey, state] of Object.entries(this.groupPatternStates)) {
            if (!state) {
                continue;
            }

            const holdActive =
                !state.isOn && (now < state.offUntilTime || this.globalBeatCounter < state.offUntilBeat);
            const onHoldActive = state.isOn && now < state.minOnHoldUntil;
            const timeSinceChange = now - state.lastChangeTime;
            // FIXED: Both conditions must respect onHoldActive AND holdActive
            const shouldChange =
                !holdActive && !onHoldActive && (
                    state.beatsSinceChange >= beatsPerChange ||
                    timeSinceChange >= beatsPerChange * beatIntervalMs * 1.5
                );

            if (shouldChange && now >= state.nextEligibleChangeTime) {
                const nextPattern = state.sequence[(state.cycleIndex + 1) % state.sequence.length];
                if (this.verboseLogging) {
                    console.log(
                        `[PATTERN CHANGE] ${groupKey}: ${state.activePattern} -> ${nextPattern} ` +
                        `(beats=${state.beatsSinceChange}, time=${Math.round(timeSinceChange)}ms)`,
                    );
                }
                this.advanceGroupPattern(
                    groupKey as LightGroupName,
                    state,
                    now,
                    palette,
                    beatIntervalMs,
                    randomStrength,
                    mode,
                );
            }
        }
    }

    private advanceGroupPattern(
        group: LightGroupName,
        state: GroupPatternState,
        now: number,
        palette: SongPalette,
        beatIntervalMs: number,
        randomStrength: number,
        mode: ReactivityMode,
    ): void {
        state.cycleIndex = (state.cycleIndex + 1) % state.sequence.length;
        const pattern = state.sequence[state.cycleIndex];
        state.activePattern = pattern;

        const holdLookup: Record<ReactivityMode, number> = {
            easy: 3000,
            medium: 2000,
            very_reactive: 1200,
            rave: 800,
        };
        state.nextEligibleChangeTime = now + holdLookup[mode];

        switch (pattern) {
            case 'primary':
                state.isOn = true;
                state.targetColor = palette.primary;
                state.minOnHoldUntil = now + this.minGroupOnDurationMs;
                state.offUntilTime = 0;
                state.offUntilBeat = 0;
                break;
            case 'secondary':
                state.isOn = true;
                state.targetColor = palette.secondary;
                state.minOnHoldUntil = now + this.minGroupOnDurationMs;
                state.offUntilTime = 0;
                state.offUntilBeat = 0;
                break;
            case 'accent':
                state.isOn = true;
                state.targetColor = this.pickAccentColor(palette);
                state.minOnHoldUntil = now + this.minGroupOnDurationMs;
                state.offUntilTime = 0;
                state.offUntilBeat = 0;
                break;
            case 'random':
                state.isOn = true;
                state.targetColor = this.generateRandomPatternColor(palette, randomStrength, group);
                state.minOnHoldUntil = now + this.minGroupOnDurationMs;
                state.offUntilTime = 0;
                state.offUntilBeat = 0;
                break;
            case 'off':
            default:
                state.isOn = false;
                state.targetColor = { r: 0, g: 0, b: 0 };
                state.minOnHoldUntil = 0;
                state.offUntilTime = now + Math.max(1000, beatIntervalMs * 1.2);
                state.offUntilBeat = this.globalBeatCounter + 2;
                break;
        }

        state.beatsSinceChange = 0;
        state.lastChangeTime = now;
    }

    private sequenceEquals(a: Array<PatternName>, b: Array<PatternName>): boolean {
        if (a.length !== b.length) {
            return false;
        }
        for (let i = 0; i < a.length; i += 1) {
            if (a[i] !== b[i]) {
                return false;
            }
        }
        return true;
    }

    private getPatternSequence(mode: ReactivityMode, group: LightGroupName): Array<PatternName> {
        switch (mode) {
            case 'easy':
                switch (group) {
                    case 'wash':
                        // NO 'off' states - lights always on, just changing colors slowly
                        return ['primary', 'secondary', 'primary', 'accent', 'primary', 'secondary', 'primary', 'secondary'];
                    case 'par':
                        return ['secondary', 'primary', 'secondary', 'accent', 'secondary', 'primary', 'accent', 'secondary'];
                    case 'movingHead':
                        return ['primary', 'secondary', 'primary', 'accent'];
                    case 'accent':
                    default:
                        return ['accent', 'primary', 'secondary', 'accent'];
                }
            case 'medium':
                switch (group) {
                    case 'wash':
                        // Keep 'off' minimal - removed entirely for medium mode
                        return ['primary', 'secondary', 'primary', 'accent', 'primary', 'secondary'];
                    case 'par':
                        return ['secondary', 'primary', 'accent', 'secondary', 'primary', 'accent'];
                    case 'movingHead':
                        return ['primary', 'accent', 'secondary', 'primary'];
                    case 'accent':
                    default:
                        return ['accent', 'primary', 'accent', 'secondary'];
                }
            case 'very_reactive':
                switch (group) {
                    case 'wash':
                        return ['primary', 'accent', 'secondary', 'primary'];
                    case 'par':
                        return ['secondary', 'accent', 'primary', 'secondary'];
                    case 'movingHead':
                        return ['primary', 'accent', 'secondary', 'accent'];
                    case 'accent':
                    default:
                        return ['accent', 'primary', 'accent', 'secondary'];
                }
            case 'rave':
                switch (group) {
                    case 'wash':
                        return ['primary', 'secondary', 'accent', 'primary'];
                    case 'par':
                        return ['secondary', 'primary', 'accent', 'secondary'];
                    case 'movingHead':
                        return ['primary', 'accent', 'secondary', 'accent'];
                    case 'accent':
                    default:
                        return ['accent', 'primary', 'accent', 'secondary'];
                }
            default:
                return ['primary', 'secondary', 'accent', 'primary'];
        }
    }

    private getMovingHeadIntensityBoost(mode: ReactivityMode): number {
        switch (mode) {
            case 'easy':
                return 1.05;
            case 'medium':
                return 1.2;
            case 'very_reactive':
                return 1.35;
            case 'rave':
                return 1.55;
            default:
                return 1.2;
        }
    }

    private getMovingHeadSpeedMultiplier(mode: ReactivityMode): number {
        switch (mode) {
            case 'easy':
                return 0.85;
            case 'medium':
                return 1.1;
            case 'very_reactive':
                return 1.5;
            case 'rave':
                return 1.9;
            default:
                return 1.0;
        }
    }

    private getIntensityRampSettings(mode: ReactivityMode): { up: number; down: number } {
        switch (mode) {
            case 'easy':
                return { up: 0.02, down: 0.018 };
            case 'medium':
                return { up: 0.03, down: 0.022 };
            case 'very_reactive':
                return { up: 0.045, down: 0.028 };
            case 'rave':
                return { up: 0.055, down: 0.032 };
            default:
                return { up: 0.03, down: 0.02 };
        }
    }

    private getBeatsPerChange(mode: ReactivityMode): number {
        // FIXED: Greatly increased to slow down color/pattern changes - minimum 8 seconds
        switch (mode) {
            case 'easy':
                return 24; // 12 seconds at 120 BPM
            case 'very_reactive':
                return 12; // 6 seconds at 120 BPM
            case 'rave':
                return 8;  // 4 seconds at 120 BPM
            case 'medium':
            default:
                return 16; // 8 seconds at 120 BPM
        }
    }

    private normalizeReactivityMode(mode?: string | null): ReactivityMode {
        switch (mode) {
            case 'easy':
            case 'medium':
            case 'very_reactive':
            case 'rave':
                return mode;
            default:
                return 'medium';
        }
    }

    private generateRandomPatternColor(
        palette: SongPalette,
        randomStrength: number,
        group: LightGroupName,
    ): ColorRGB {
        const accent = this.pickAccentColor(palette);
        const primary = palette.primary;
        const secondary = palette.secondary;
        const randomHue = Math.random() * 360;
        const vivid = this.hslToRgb(randomHue, 70, 55);
        const randomBlend = group === 'movingHead' ? 0.35 : 0.28;
        let color = this.mixColors(primary, vivid, randomBlend);
        color = this.mixColors(color, accent, 0.25);
        color = this.mixColors(color, secondary, 0.18);
        return color;
    }

    private palettesEqual(a: SongPalette, b: SongPalette): boolean {
        return (
            a.primaryName === b.primaryName &&
            a.secondaryName === b.secondaryName &&
            this.colorsEqual(a.primary, b.primary) &&
            this.colorsEqual(a.secondary, b.secondary)
        );
    }

    private colorsEqual(a: ColorRGB, b: ColorRGB): boolean {
        const eps = 1e-6;
        return Math.abs(a.r - b.r) < eps && Math.abs(a.g - b.g) < eps && Math.abs(a.b - b.b) < eps;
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
        const progress = this.clamp01(elapsed / this.channelSmoothingRampDurationMs);
        const eased = this.easeOutCubic(progress);
        const span = 1 - minFactor;
        return minFactor + eased * span;
    }

    private resolveSmoothedColor(
        lightId: string,
        target: ColorRGB,
        now: number,
        group: 'wash' | 'par' | 'movingHead' | 'accent',
    ): ColorRGB {
        const targetClamped: ColorRGB = {
            r: this.clamp01(target.r),
            g: this.clamp01(target.g),
            b: this.clamp01(target.b),
        };

        let state = this.lightColorState[lightId];
        if (!state) {
            state = {
                current: targetClamped,
                startColor: targetClamped,
                target: targetClamped,
                startTime: now,
                duration: 0,
            };
            this.lightColorState[lightId] = state;
        }

        // FIXED: Increased threshold from 0.002 to 0.15 to prevent constant restarts
        const colorDist = this.colorDistance(state.target, targetClamped);
        const targetChanged = colorDist > 0.15; // Even higher threshold
        if (targetChanged) {
            if (this.verboseLogging) {
                console.log(
                    `[COLOR CHANGE] ${lightId}: distance=${colorDist.toFixed(3)} ` +
                    `old=(${state.target.r.toFixed(2)},${state.target.g.toFixed(2)},${state.target.b.toFixed(2)}) ` +
                    `new=(${targetClamped.r.toFixed(2)},${targetClamped.g.toFixed(2)},${targetClamped.b.toFixed(2)})`
                );
            }
            state.startColor = state.current;
            state.target = targetClamped;
            state.startTime = now;
            const distance = Math.max(0.05, this.colorDistance(state.startColor, state.target));
            // FIXED: Increased base durations to ensure transitions take at least 2+ seconds
            const baseDuration =
                group === 'wash' ? 2500 : group === 'par' ? 2800 : group === 'movingHead' ? 1500 : 2200;
            const paletteMultiplier = this.paletteTransitionActive ? 1.4 : 1.0;
            const distanceMultiplier = 0.55 + distance * 1.6;
            state.duration = Math.max(2000, baseDuration * distanceMultiplier * paletteMultiplier);
        }

        const duration = state.duration || this.paletteTransitionDurationMs;
        const elapsed = now - state.startTime;
        const progress = duration <= 0 ? 1 : this.clamp01(elapsed / duration);
        const eased = this.easeInOutCubic(progress);
        const blended = this.mixColors(state.startColor, state.target, eased);

        const maxStep = 0.02; // ≈5 DMX counts - VERY slow color changes
        const applyStep = (current: number, next: number): number => {
            const delta = next - current;
            if (delta > maxStep) {
                return current + maxStep;
            }
            if (delta < -maxStep) {
                return current - maxStep;
            }
            return next;
        };

        state.current = {
            r: this.clamp01(applyStep(state.current.r, blended.r)),
            g: this.clamp01(applyStep(state.current.g, blended.g)),
            b: this.clamp01(applyStep(state.current.b, blended.b)),
        };

        if (group === 'wash' || group === 'accent') {
            this.washPrevColors[lightId] = state.current;
        } else {
            this.parPrevColors[lightId] = state.current;
        }

        return state.current;
    }

    private computeMinimumIntensity(
        flags: { isWash: boolean; isPar: boolean; isMovingHead: boolean },
        energyLevel: number,
        profile: ReactivityProfile,
        mode: ReactivityMode,
    ): number {
        // FIXED: Significantly increased minimum intensities to prevent "flash off" appearance
        // Lights should always be clearly visible when "on"
        if (flags.isMovingHead) {
            return 0.25; // 25% minimum - always visible
        }
        if (flags.isWash) {
            return 0.35; // 35% minimum for wash lights
        }
        if (flags.isPar) {
            return 0.30; // 30% minimum for PAR lights
        }
        return 0.25; // 25% minimum for accent lights
    }

    private smoothValue(channel: number, newValue: number, factor?: number, now: number = Date.now()): number {
        const previousValue = this.previousChannelValues[channel] ?? 0;
        const alpha = this.clamp01(factor ?? this.defaultChannelSmoothing);
        let smoothedValue = previousValue + (newValue - previousValue) * alpha;

        const metadata = this.channelContext[channel];
        const ramp = this.getChannelSmoothingRamp(now);
        const delta = smoothedValue - previousValue;

        // FIXED: Fast startup for dimmer, smooth RGB transitions to prevent flashing
        const isFadingDown = delta < 0;
        const baseMaxStep =
            metadata?.component === 'dimmer'
                ? 15 // Fast dimmer changes for quick on/off
                : metadata?.component === 'pan' || metadata?.component === 'tilt'
                  ? 20 // Smooth pan/tilt movement
                  : 8; // SLOW RGB transitions to prevent color flashing
        const maxStep = Math.max(1, Math.round(baseMaxStep * ramp));
        let limitedDelta = delta;

        if (delta < -maxStep) {
            limitedDelta = -maxStep;
        } else if (delta > maxStep) {
            limitedDelta = maxStep;
        }

        if (limitedDelta !== delta) {
            smoothedValue = previousValue + limitedDelta;
        }

        this.previousChannelValues[channel] = Math.max(0, Math.min(255, Math.round(smoothedValue)));
        return this.previousChannelValues[channel];
    }

    private easeInOutCubic(value: number): number {
        const clamped = this.clamp01(value);
        if (clamped < 0.5) {
            return 4 * clamped * clamped * clamped;
        }
        const inv = 1 - clamped;
        return 1 - 4 * inv * inv * inv;
    }
}
