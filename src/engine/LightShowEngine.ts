import type { ColorEngine } from './ColorEngine';

// Type definitions
interface MusicInfo {
    current_level?: number;
    beat_detected?: boolean;
    tempo?: number;
    energy_trend?: number;
    frequency_bands?: {
        bass: number;
        mid: number;
        treble: number;
    };
    reactivity_mode?: 'easy' | 'medium' | 'very_reactive';
    beat_strength?: number;
    is_active?: boolean;
    is_quiet?: boolean;
    confidence?: number;
}

interface LightState {
    r: number;
    g: number;
    b: number;
    intensity: number;
    pan?: number; // 0-255 for moving heads
    tilt?: number; // 0-255 for moving heads
}

interface FadeSpeeds {
    slow: number; // 0.70
    medium: number; // 0.85
    fast: number; // 0.95
    instant: number; // 1.0
    wash_smooth: number; // 0.60
}

interface MaxStepSizes {
    slow: number; // 8
    medium: number; // 15
    fast: number; // 30
    instant: number; // 255
    wash_smooth: number; // 6
}

interface BeatPulseConfig {
    duration: number;
    alternatingPattern: boolean;
    currentPattern: number;
    isActive: boolean;
    pulseStartTime: number;
}

interface LightGroups {
    wash: string[];
    par: string[];
    accent: string[];
    movingHead: string[];
}

type ParAction =
    | 'both_fade_on'
    | 'both_fade_off'
    | 'par0_fade_on'
    | 'par0_fade_off'
    | 'par1_fade_on'
    | 'par1_fade_off'
    | 'par0_on_par1_off'
    | 'par0_off_par1_on';

interface ParFadeState {
    action: ParAction;
    fadeDuration: number;
}

type EffectName =
    | 'darkness'
    | 'static_scene'
    | 'par_impact'
    | 'wash_pulse'
    | 'color_chase'
    | 'full_on'
    | 'gentle_fade_in'
    | 'slow_color_build'
    | 'gentle_ambient'
    | 'soft_pulse';

interface MovingHeadPattern {
    type: 'sweep' | 'circle' | 'bounce' | 'figure8' | 'random' | 'strobe_pos' | 'center';
    speed: number;
    panRange: [number, number]; // [min, max] in DMX values (0-255)
    tiltRange: [number, number]; // [min, max] in DMX values (0-255)
}

export class LightShowEngine {
    private colorEngine: ColorEngine;
    private lightGroups: LightGroups = { wash: [], par: [], accent: [], movingHead: [] };

    // Moving head control state
    private movingHeadPattern: MovingHeadPattern = {
        type: 'sweep',
        speed: 1.0,
        panRange: [0, 255],
        tiltRange: [100, 155], // Keep tilt somewhat forward-facing
    };
    private movingHeadTime: number = 0;

    private currentEffect: EffectName = 'darkness';
    private effectStartTime: number = 0;
    private effectDuration: number = 8.0;
    private lastEffectChangeTime: number = 0;
    private effectChangeCooldown: number = 5.0; // 5 seconds

    private currentStates: { [lightId: string]: LightState } = {};
    private targetStates: { [lightId: string]: LightState } = {};

    // Smooth fade system for professional transitions
    private fadeSpeeds: FadeSpeeds = {
        slow: 0.65, // Slow smooth fade
        medium: 0.80, // Medium fade
        fast: 0.92, // Fast but smooth
        instant: 1.0, // True instant for special cases
        wash_smooth: 0.55, // Extra smooth for wash lights
    };

    private maxStepSizes: MaxStepSizes = {
        slow: 6, // Gentle steps
        medium: 12, // Moderate steps
        fast: 25, // Quick steps
        instant: 255, // True instant
        wash_smooth: 4, // Very gentle for wash
    };

    // Beat synchronization system
    private beatCount: number = 0;
    private lastBeatTime: number = 0;
    private beatPulseConfig: BeatPulseConfig = {
        duration: 0.15,
        alternatingPattern: true,
        currentPattern: 0,
        isActive: false,
        pulseStartTime: 0,
    };

    // Advanced systems
    private slowCycleMode: boolean = false;
    private showStartTime: number = Date.now() / 1000;
    private frameCount: number = 0;

    private effects: { [name: string]: (musicInfo: MusicInfo, lightsConfig: any) => { [lightId: string]: LightState } };

    constructor(colorEngine: ColorEngine) {
        this.colorEngine = colorEngine;

        this.effects = {
            darkness: this.effectDarkness.bind(this),
            static_scene: this.effectStaticScene.bind(this),
            par_impact: this.effectParImpact.bind(this),
            wash_pulse: this.effectWashPulse.bind(this),
            color_chase: this.effectColorChase.bind(this),
            full_on: this.effectFullOn.bind(this),
            gentle_fade_in: this.effectGentleFadeIn.bind(this),
            slow_color_build: this.effectSlowColorBuild.bind(this),
            gentle_ambient: this.effectGentleAmbient.bind(this),
            soft_pulse: this.effectSoftPulse.bind(this),
        };
    }

    public setupLightGroups(lightsConfig: any): void {
        const washKeywords = ['wash', 'flood', 'panel', 'strip'];
        const parKeywords = ['par', 'spot', 'beam'];
        const movingHeadKeywords = ['moving', 'mover', 'head'];
        this.lightGroups = { wash: [], par: [], accent: [], movingHead: [] };

        if (!lightsConfig?.lights) return;

        for (const lightId in lightsConfig.lights) {
            const light = lightsConfig.lights[lightId];
            if (!light) continue;

            const name = (light.name || '').toLowerCase();
            const type = (light.type || '').toLowerCase();

            // Check for MovingHead type or moving head keywords - treat as accent
            if (type === 'movinghead' || movingHeadKeywords.some((k) => name.includes(k))) {
                this.lightGroups.movingHead.push(lightId);
                this.lightGroups.accent.push(lightId); // Also add to accent group
            } else if (washKeywords.some((k) => name.includes(k))) {
                this.lightGroups.wash.push(lightId);
            } else if (parKeywords.some((k) => name.includes(k))) {
                this.lightGroups.par.push(lightId);
            } else {
                this.lightGroups.accent.push(lightId);
            }
        }
    }

    private updateLightState(
        current: number,
        target: number,
        fadeType: keyof FadeSpeeds,
        lightGroup: keyof LightGroups,
    ): number {
        const fadeSpeed = this.fadeSpeeds[fadeType];
        const maxStep = this.maxStepSizes[fadeType];

        const diff = target - current;

        if (Math.abs(diff) < 1) {
            return target; // Snap when very close
        }

        // Eased fade speed calculation
        const easedSpeed = this.easeOutQuad(fadeSpeed);
        const desiredStep = diff * easedSpeed;

        // Cap step size for smooth increments
        const cappedStep = Math.abs(desiredStep) > maxStep ? (desiredStep > 0 ? maxStep : -maxStep) : desiredStep;

        return current + cappedStep;
    }

    private easeOutQuad(t: number): number {
        return 1 - (1 - t) * (1 - t);
    }

    /**
     * Calculate moving head position based on pattern and time
     * Professional DJ-style movement patterns
     */
    private calculateMovingHeadPosition(
        pattern: MovingHeadPattern,
        time: number,
        beatDetected: boolean,
        bass: number,
    ): { pan: number; tilt: number } {
        const { type, speed, panRange, tiltRange } = pattern;
        const [panMin, panMax] = panRange;
        const [tiltMin, tiltMax] = tiltRange;

        // Time-based animation value (0 to 1)
        const t = (time * speed) % 1.0;

        let pan = 127;
        let tilt = 127;

        switch (type) {
            case 'sweep':
                // Smooth horizontal sweep, bass-reactive speed
                pan = panMin + (panMax - panMin) * (0.5 + 0.5 * Math.sin(t * Math.PI * 2));
                tilt = tiltMin + (tiltMax - tiltMin) * 0.5;
                if (beatDetected) {
                    tilt += Math.pow(bass, 1.5) * 30; // Dip down on beats
                }
                break;

            case 'circle':
                // Circular motion
                pan = panMin + (panMax - panMin) * (0.5 + 0.5 * Math.cos(t * Math.PI * 2));
                tilt = tiltMin + (tiltMax - tiltMin) * (0.5 + 0.5 * Math.sin(t * Math.PI * 2));
                break;

            case 'bounce':
                // Bounce back and forth with easing
                const bounceT = t < 0.5 ? t * 2 : (1 - t) * 2;
                const easedBounce = 1 - Math.pow(1 - bounceT, 2);
                pan = panMin + (panMax - panMin) * easedBounce;
                tilt = tiltMin + (tiltMax - tiltMin) * (0.5 + bass * 0.3);
                break;

            case 'figure8':
                // Figure-8 pattern
                pan = panMin + (panMax - panMin) * (0.5 + 0.5 * Math.sin(t * Math.PI * 4));
                tilt = tiltMin + (tiltMax - tiltMin) * (0.5 + 0.5 * Math.sin(t * Math.PI * 2));
                break;

            case 'random':
                // Smooth random walk with beat changes
                const seed1 = Math.floor((time * speed) / 2);
                const seed2 = Math.floor((time * speed) / 2 + 1000);
                pan = panMin + (panMax - panMin) * (this.seededRandom(seed1) * 0.7 + 0.15);
                tilt = tiltMin + (tiltMax - tiltMin) * (this.seededRandom(seed2) * 0.7 + 0.15);
                break;

            case 'strobe_pos':
                // Snap to random positions on beats
                if (beatDetected) {
                    const seed = Math.floor(time);
                    pan = panMin + (panMax - panMin) * this.seededRandom(seed);
                    tilt = tiltMin + (tiltMax - tiltMin) * this.seededRandom(seed + 1);
                } else {
                    // Hold last position
                    pan = this.currentStates[this.lightGroups.movingHead[0]]?.pan || 127;
                    tilt = this.currentStates[this.lightGroups.movingHead[0]]?.tilt || 127;
                }
                break;

            case 'center':
                // Center spotlight position
                pan = (panMin + panMax) / 2;
                tilt = (tiltMin + tiltMax) / 2;
                break;
        }

        return {
            pan: Math.max(0, Math.min(255, Math.round(pan))),
            tilt: Math.max(0, Math.min(255, Math.round(tilt))),
        };
    }

    /**
     * Seeded random for consistent random patterns
     */
    private seededRandom(seed: number): number {
        const x = Math.sin(seed) * 10000;
        return x - Math.floor(x);
    }

    private smoothStepCurve(t: number): number {
        t = Math.max(0.0, Math.min(1.0, t));
        return t * t * (3.0 - 2.0 * t); // Smoothstep formula
    }

    private calculateBeatDuration(tempo: number = 120, reactivityMode: string = 'medium'): number {
        const baseDuration = 0.15; // 150ms

        if (reactivityMode === 'very_reactive') {
            return baseDuration * 0.4; // 60ms - ultra-fast
        } else if (tempo < 80) {
            return baseDuration * 2.5; // 375ms - slow songs
        } else if (tempo < 100) {
            return baseDuration * 1.8; // 270ms - moderate
        } else if (tempo < 140) {
            return baseDuration; // 150ms - standard
        } else {
            return baseDuration * 0.7; // 105ms - fast songs
        }
    }

    private getBeatPattern(beatCount: number): { parShouldFlash: boolean; washShouldFlash: boolean } {
        // FIXED: Stay on 75% of time - 6 beats on, 2 beats off
        const patternCycle = Math.floor(beatCount / 16) % 3;

        switch (patternCycle) {
            case 0: // Traditional alternating - 75% on duty cycle
                const parCycle = beatCount % 8;
                const washCycle = (beatCount + 4) % 8;
                return {
                    parShouldFlash: parCycle < 6,
                    washShouldFlash: washCycle < 6,
                };
            case 1: // Both together - 75% on duty cycle
                const bothCycle = beatCount % 8;
                const bothOn = bothCycle < 6;
                return {
                    parShouldFlash: bothOn,
                    washShouldFlash: bothOn,
                };
            case 2: // Pars lead - 75% on duty cycle
                const parCycle2 = beatCount % 8;
                const washCycle2 = (beatCount + 2) % 10;
                return {
                    parShouldFlash: parCycle2 < 6,
                    washShouldFlash: washCycle2 < 7,
                };
            default:
                return { parShouldFlash: false, washShouldFlash: false };
        }
    }

    private applyFadePattern(beatCount: number, reactivityMode: string = 'medium'): ParFadeState {
        switch (reactivityMode) {
            case 'easy':
                return this.applyEasyFadePattern(beatCount);
            case 'very_reactive':
                return this.applyVeryReactiveFadePattern(beatCount);
            default:
                return this.applyMediumFadePattern(beatCount);
        }
    }

    private applyEasyFadePattern(beatCount: number): ParFadeState {
        const beatInSequence = ((beatCount - 1) % 12) + 1;

        const patterns: { [key: number]: ParAction } = {
            1: 'both_fade_on',  // Turn on
            9: 'both_fade_off', // Turn off after 8 beats (~4-6 seconds)
        };

        return {
            action: patterns[beatInSequence] || 'both_fade_on', // Default: stay on
            fadeDuration: 0.0, // Instant transitions
        };
    }

    private applyMediumFadePattern(beatCount: number): ParFadeState {
        const beatInSequence = ((beatCount - 1) % 8) + 1;

        const patterns: { [key: number]: ParAction } = {
            1: 'both_fade_on',  // Turn on
            6: 'both_fade_off', // Turn off after 5 beats (~2.5-4 seconds)
        };

        return {
            action: patterns[beatInSequence] || 'both_fade_on', // Default: stay on
            fadeDuration: 0.0, // Instant transitions
        };
    }

    private applyVeryReactiveFadePattern(beatCount: number): ParFadeState {
        const beatInSequence = ((beatCount - 1) % 4) + 1;

        const patterns: { [key: number]: ParAction } = {
            1: 'both_fade_on',     // Turn on
            2: 'par0_off_par1_on', // Alternate (~0.5-1 second)
            3: 'par0_on_par1_off', // Alternate back
            4: 'both_fade_off',    // Turn off briefly
        };

        return {
            action: patterns[beatInSequence] || 'both_fade_on',
            fadeDuration: 0.0, // Instant transitions
        };
    }

    private checkSlowCycleActivation(showDuration: number): boolean {
        return showDuration >= 300 && !this.slowCycleMode;
    }

    private generateArtificialBeat(slowCycleTime: number): boolean {
        const beatInterval = 1.2; // 50 BPM
        return slowCycleTime % beatInterval < 0.1;
    }

    private randomChoice<T>(choices: T[]): T {
        return choices[Math.floor(Math.random() * choices.length)];
    }

    private chooseEffectForMusic(musicInfo: MusicInfo): EffectName {
        const energy = musicInfo.current_level || 0.5;
        const beatDetected = musicInfo.beat_detected || false;
        const showDuration = Date.now() / 1000 - this.showStartTime;

        // CALM MODE: Very low audio (<5%) should be extremely gentle
        if (energy < 0.05) {
            return this.randomChoice(['gentle_ambient', 'soft_pulse']);
        }

        // Check for 5-minute slow cycle activation
        if (this.checkSlowCycleActivation(showDuration)) {
            this.slowCycleMode = true;
            console.log('🐌 Activating slow cycle mode after 5 minutes');
        }

        // Intro effects (first 6 seconds)
        if (showDuration < 2.0) {
            return 'gentle_fade_in';
        } else if (showDuration < 4.0) {
            return 'slow_color_build';
        } else if (showDuration < 6.0) {
            return 'gentle_ambient';
        }

        // Slow cycle mode (5+ minutes)
        if (this.slowCycleMode) {
            return this.randomChoice(['gentle_ambient', 'soft_pulse', 'wash_pulse']);
        }

        // Regular effect selection based on energy
        if (energy < 0.15) {
            return this.randomChoice(['gentle_ambient', 'soft_pulse']);
        }
        if (energy < 0.35) {
            return this.randomChoice(['soft_pulse', 'wash_pulse', 'static_scene']);
        }
        if (energy < 0.55) {
            return this.randomChoice(['wash_pulse', 'static_scene', 'par_impact', 'color_chase']);
        }
        if (beatDetected && energy > 0.65) {
            return this.randomChoice(['par_impact', 'full_on', 'color_chase']);
        }
        if (energy > 0.5) {
            return this.randomChoice(['full_on', 'wash_pulse', 'par_impact', 'color_chase']);
        }

        return this.randomChoice(['wash_pulse', 'static_scene', 'par_impact']);
    }

    public generateLightFrame(musicInfo: MusicInfo, lightsConfig: any): { [lightId: string]: LightState } {
        const startTime = performance.now();
        const currentTime = Date.now() / 1000;
        this.frameCount++;

        // Handle beat detection and counting
        if (musicInfo.beat_detected && currentTime - this.lastBeatTime > 0.1) {
            this.beatCount++;
            this.lastBeatTime = currentTime;

            // Update beat pulse configuration
            this.beatPulseConfig.duration = this.calculateBeatDuration(musicInfo.tempo, musicInfo.reactivity_mode);
            this.beatPulseConfig.isActive = true;
            this.beatPulseConfig.pulseStartTime = currentTime;
        }

        // Check beat pulse expiration
        if (
            this.beatPulseConfig.isActive &&
            currentTime - this.beatPulseConfig.pulseStartTime > this.beatPulseConfig.duration
        ) {
            this.beatPulseConfig.isActive = false;
        }

        // Effect duration and switching logic
        if (this.effectStartTime === 0 || (currentTime - this.effectStartTime > this.effectDuration && currentTime - this.lastEffectChangeTime > this.effectChangeCooldown)) {
            this.currentEffect = this.chooseEffectForMusic(musicInfo);
            this.effectStartTime = currentTime;
            this.lastEffectChangeTime = currentTime;
        }

        // Setup light groups if needed
        if (this.lightGroups?.wash?.length === 0 && this.lightGroups?.par?.length === 0) {
            this.setupLightGroups(lightsConfig);
        }

        // Generate target states using the current effect
        const effectFunction = this.effects[this.currentEffect] || this.effectDarkness;
        this.targetStates = effectFunction(musicInfo, lightsConfig);

        // Apply sophisticated fading to reach target states
        this.applySmoothFading(lightsConfig, musicInfo.reactivity_mode);

        const endTime = performance.now();
        console.log(`LightShowEngine: generateLightFrame took ${endTime - startTime}ms`);

        return this.currentStates;
    }

    private applySmoothFading(lightsConfig: any, reactivityMode: string = 'medium'): void {
        const startTime = performance.now();
        for (const lightId in this.targetStates) {
            const target = this.targetStates[lightId];
            const current = this.currentStates[lightId] || { r: 0, g: 0, b: 0, intensity: 0 };

            // Determine light group for appropriate fade settings
            let lightGroup: keyof LightGroups = 'accent';
            if (this.lightGroups.wash.includes(lightId)) {
                lightGroup = 'wash';
            } else if (this.lightGroups.par.includes(lightId)) {
                lightGroup = 'par';
            }

            // Choose fade speed based on reactivity mode and light group
            let fadeType: keyof FadeSpeeds;
            if (lightGroup === 'wash') {
                fadeType = 'wash_smooth'; // Wash always smooth
            } else if (lightGroup === 'par') {
                // PAR lights use mode-appropriate fading
                fadeType = reactivityMode === 'very_reactive' ? 'fast' : reactivityMode === 'medium' ? 'medium' : 'slow';
            } else {
                fadeType = 'medium'; // Accent lights use medium
            }

            // Apply fading to each color channel and intensity
            this.currentStates[lightId] = {
                r: this.updateLightState(current.r, target.r, fadeType, lightGroup),
                g: this.updateLightState(current.g, target.g, fadeType, lightGroup),
                b: this.updateLightState(current.b, target.b, fadeType, lightGroup),
                intensity: this.updateLightState(current.intensity, target.intensity, fadeType, lightGroup),
            };
        }
        const endTime = performance.now();
        console.log(`LightShowEngine: applySmoothFading took ${endTime - startTime}ms`);
    }

    private effectDarkness(musicInfo: MusicInfo, lightsConfig: any): { [lightId: string]: LightState } {
        const states: { [lightId: string]: LightState } = {};
        for (const lightId in lightsConfig.lights) {
            states[lightId] = { r: 0, g: 0, b: 0, intensity: 0 };
        }
        return states;
    }

    private effectStaticScene(musicInfo: MusicInfo, lightsConfig: any): { [lightId: string]: LightState } {
        const states: { [lightId: string]: LightState } = {};
        const energy = musicInfo.current_level || 0.5;
        const beatDetected = musicInfo.beat_detected || false;
        const { bass = 0.5 } = musicInfo.frequency_bands || {};
        const reactivityMode = musicInfo.reactivity_mode || 'medium';

        const color = this.colorEngine.getColorForMusic(musicInfo);
        const secondaryColor = this.colorEngine.getSecondaryColorForMusic(musicInfo);

        // Beat-locked color alternation
        const activeColor = (this.beatCount % 4 < 2) ? color : secondaryColor;

        // Beat pattern determines intensity levels
        const beatPattern = this.getBeatPattern(this.beatCount);

        for (const lightId in lightsConfig.lights) {
            if (this.lightGroups.wash.includes(lightId)) {
                // Wash lights: Beat-locked with bass modulation
                const washOnIntensity = 180 + bass * 75; // 180-255
                const washOffIntensity = 50 + bass * 40; // 50-90
                states[lightId] = {
                    ...activeColor,
                    intensity: beatPattern.washShouldFlash ? washOnIntensity : washOffIntensity,
                };
            } else if (this.lightGroups.par.includes(lightId)) {
                // PAR lights: Beat-locked alternating
                const parOnIntensity = 200 + energy * 55; // 200-255
                const parOffIntensity = 40 + energy * 30; // 40-70
                states[lightId] = {
                    ...activeColor,
                    intensity: beatPattern.parShouldFlash ? parOnIntensity : parOffIntensity,
                };
            } else {
                // Accent lights: Steady complementary
                states[lightId] = {
                    ...secondaryColor,
                    intensity: 80 + bass * 70, // 80-150
                };
            }
        }

        return states;
    }

    private effectParImpact(musicInfo: MusicInfo, lightsConfig: any): { [lightId: string]: LightState } {
        const states: { [lightId: string]: LightState } = {};
        const energy = musicInfo.current_level || 0.5;
        const { bass = 0.5 } = musicInfo.frequency_bands || {};
        const beatDetected = musicInfo.beat_detected || false;
        const reactivityMode = musicInfo.reactivity_mode || 'medium';

        const color = this.colorEngine.getColorForMusic(musicInfo);
        const secondaryColor = this.colorEngine.getSecondaryColorForMusic(musicInfo);

        // Beat-locked patterns: PARs turn on/off on specific beats
        const beatPattern = this.getBeatPattern(this.beatCount);

        // Base intensity levels (not spastic, steady)
        const onIntensity = 220 + energy * 35; // 220-255 when ON
        const offIntensity = 25 + energy * 15; // 25-40 when OFF

        // PAR lights: Longer hold pattern based on beat count
        // FIXED: 75% on, 25% off - on for 6 beats, off for 2 beats
        for (let i = 0; i < this.lightGroups.par.length; i++) {
            const lightId = this.lightGroups.par[i];
            // On for beats 0-5, off for beats 6-7, repeat (cycle of 8)
            const beatInCycle = (this.beatCount + i * 4) % 8;
            const shouldBeOn = beatInCycle < 6; // On 75% of the time
            const activeColor = (Math.floor(this.beatCount / 4) % 2 === 0) ? color : secondaryColor;

            states[lightId] = {
                ...activeColor,
                intensity: shouldBeOn ? onIntensity : offIntensity,
            };
        }

        // Wash lights: Strong bass response but beat-locked
        const washShouldBeOn = beatPattern.washShouldFlash;
        const washOnIntensity = 200 + bass * 55; // 200-255
        const washOffIntensity = 35 + bass * 25; // 35-60

        for (const lightId of this.lightGroups.wash) {
            states[lightId] = {
                ...color,
                intensity: washShouldBeOn ? washOnIntensity : washOffIntensity,
            };
        }

        // Accent lights: Gentle complement
        for (const lightId of this.lightGroups.accent) {
            states[lightId] = {
                ...secondaryColor,
                intensity: 60 + bass * 60, // 60-120
            };
        }

        return states;
    }

    private effectWashPulse(musicInfo: MusicInfo, lightsConfig: any): { [lightId: string]: LightState } {
        const states: { [lightId: string]: LightState } = {};
        const energy = musicInfo.current_level || 0.5;
        const { bass = 0.5 } = musicInfo.frequency_bands || {};
        const beatDetected = musicInfo.beat_detected || false;
        const reactivityMode = musicInfo.reactivity_mode || 'medium';

        const color = this.colorEngine.getColorForMusic(musicInfo);
        const secondaryColor = this.colorEngine.getSecondaryColorForMusic(musicInfo);

        // Beat-locked patterns
        const beatPattern = this.getBeatPattern(this.beatCount);

        // Wash lights: Beat-locked pulsing pattern
        // FIXED: Changed from rapid % 2 to slower % 8 pattern for 2+ second holds
        const washOnIntensity = 190 + bass * 65; // 190-255
        const washOffIntensity = 40 + bass * 30; // 40-70

        for (let i = 0; i < this.lightGroups.wash.length; i++) {
            const lightId = this.lightGroups.wash[i];
            // Alternate between washes: slower pattern for longer holds
            const shouldBeOn = Math.floor((i * 4 + this.beatCount) / 4) % 2 === 0;
            const washColor = (Math.floor(this.beatCount / 4) % 2 === 0) ? color : secondaryColor;

            states[lightId] = {
                ...washColor,
                intensity: shouldBeOn ? washOnIntensity : washOffIntensity,
            };
        }

        // PAR lights: Beat-locked on/off based on pattern
        const parOnIntensity = 210 + energy * 45; // 210-255
        const parOffIntensity = 30 + energy * 20; // 30-50
        const parColor = beatPattern.parShouldFlash ? color : secondaryColor;

        for (const lightId of this.lightGroups.par) {
            states[lightId] = {
                ...parColor,
                intensity: beatPattern.parShouldFlash ? parOnIntensity : parOffIntensity,
            };
        }

        // Accent lights: Steady bass complement
        for (const lightId of this.lightGroups.accent) {
            states[lightId] = {
                ...secondaryColor,
                intensity: 70 + bass * 80, // 70-150
            };
        }

        return states;
    }

    private effectColorChase(musicInfo: MusicInfo, lightsConfig: any): { [lightId: string]: LightState } {
        const states: { [lightId: string]: LightState } = {};
        const energy = musicInfo.current_level || 0.5;
        const beatDetected = musicInfo.beat_detected || false;
        const { bass = 0.5 } = musicInfo.frequency_bands || {};

        // Beat-reactive chase speed: 2x faster on beats
        const baseSpeed = 50 + energy * 100; // 50-150 speed
        const chaseSpeed = beatDetected ? baseSpeed * 2.0 : baseSpeed;

        // PAR lights: HSV color chase with beat jumps
        this.lightGroups.par.forEach((lightId, i) => {
            // On beat, jump to complementary color
            const beatOffset = beatDetected ? 180 : 0;
            const hue = ((Date.now() / 1000) * chaseSpeed + i * (360 / this.lightGroups.par.length) + beatOffset) % 360;
            const rgb = this.hsvToRgb(hue / 360, 1.0, 1.0);
            const intensity = beatDetected ? 255 : Math.min(255, (energy * 0.8 + 0.2) * 255);

            states[lightId] = {
                ...rgb,
                intensity,
            };
        });

        // Wash lights: Bass-reactive complementary chase
        const bassBoost = Math.pow(bass, 1.3);
        this.lightGroups.wash.forEach((lightId, i) => {
            const hue =
                ((Date.now() / 1000) * (chaseSpeed * 0.5) + i * (180 / this.lightGroups.wash.length) + 180) % 360;
            const rgb = this.hsvToRgb(hue / 360, 0.8, 1.0);

            states[lightId] = {
                ...rgb,
                intensity: Math.min(255, bassBoost * 255),
            };
        });

        // Accent lights: Beat-reactive color
        const baseColor = this.colorEngine.getColorForMusic(musicInfo);
        const secondaryColor = this.colorEngine.getSecondaryColorForMusic(musicInfo);
        const accentColor = beatDetected ? secondaryColor : baseColor;

        for (const lightId of this.lightGroups.accent) {
            states[lightId] = {
                ...accentColor,
                intensity: Math.min(150, (bass * 0.7 + energy * 0.3) * 150),
            };
        }

        return states;
    }

    private effectFullOn(musicInfo: MusicInfo, lightsConfig: any): { [lightId: string]: LightState } {
        const states: { [lightId: string]: LightState } = {};
        const energy = musicInfo.current_level || 0.5;
        const beatDetected = musicInfo.beat_detected || false;

        const color = this.colorEngine.getColorForMusic(musicInfo);
        const pulseMultiplier = beatDetected ? 1.0 : 0.8 + Math.sin((Date.now() / 1000) * 3) * 0.2;
        const baseIntensity = Math.min(255, (0.8 + energy * 0.2) * 255 * pulseMultiplier);

        // All lights at high intensity with subtle pulsing
        for (const lightId in lightsConfig.lights) {
            states[lightId] = {
                ...color,
                intensity: baseIntensity,
            };
        }

        return states;
    }

    // Intro effects (first 6 seconds)
    private effectGentleFadeIn(musicInfo: MusicInfo, lightsConfig: any): { [lightId: string]: LightState } {
        const states: { [lightId: string]: LightState } = {};
        const showDuration = Date.now() / 1000 - this.showStartTime;
        const fadeProgress = Math.min(1.0, showDuration / 2.0); // 2-second fade

        const color = this.colorEngine.getColorForMusic(musicInfo);
        const intensity = Math.floor(fadeProgress * 150); // Gentle fade to 150

        for (const lightId in lightsConfig.lights) {
            states[lightId] = {
                ...color,
                intensity,
            };
        }

        return states;
    }

    private effectSlowColorBuild(musicInfo: MusicInfo, lightsConfig: any): { [lightId: string]: LightState } {
        const states: { [lightId: string]: LightState } = {};
        const showDuration = Date.now() / 1000 - this.showStartTime;
        const buildProgress = Math.min(1.0, (showDuration - 2.0) / 2.0); // Build from second 2-4

        const color = this.colorEngine.getColorForMusic(musicInfo);
        const baseIntensity = 150 + Math.floor(buildProgress * 105); // Build from 150 to 255
        const energy = musicInfo.current_level || 0.5;

        for (const lightId in lightsConfig.lights) {
            const intensity = Math.min(255, baseIntensity + energy * 50);
            states[lightId] = {
                ...color,
                intensity,
            };
        }

        return states;
    }

    private effectGentleAmbient(musicInfo: MusicInfo, lightsConfig: any): { [lightId: string]: LightState } {
        const states: { [lightId: string]: LightState } = {};
        const energy = musicInfo.current_level || 0.5;

        const color = this.colorEngine.getColorForMusic(musicInfo);
        const breathingWave = Math.sin((Date.now() / 1000) * 0.8) * 0.3 + 0.7; // Slow breathing
        const intensity = Math.min(200, energy * 100 + 50) * breathingWave;

        for (const lightId in lightsConfig.lights) {
            states[lightId] = {
                ...color,
                intensity: Math.floor(intensity),
            };
        }

        return states;
    }

    private effectSoftPulse(musicInfo: MusicInfo, lightsConfig: any): { [lightId: string]: LightState } {
        const states: { [lightId: string]: LightState } = {};
        const energy = musicInfo.current_level || 0.5;
        const { bass = 0.5 } = musicInfo.frequency_bands || {};

        const color = this.colorEngine.getColorForMusic(musicInfo);

        // Slow breathing pulse effect (2.5 second cycle)
        const time = Date.now() / 1000;
        const breathingPulse = (Math.sin(time * 0.8) + 1) / 2; // 0 to 1 sine wave

        // Combine breathing with bass reactivity
        const bassPulse = 0.3 + bass * 0.4; // Bass adds extra pulse
        const combinedPulse = breathingPulse * 0.7 + bassPulse * 0.3;

        // Soft intensity range: 30-150 (gentle, never too bright)
        const baseIntensity = 30 + energy * 50;
        const intensity = baseIntensity + combinedPulse * 70;

        for (const lightId in lightsConfig.lights) {
            states[lightId] = {
                ...color,
                intensity: Math.floor(Math.min(150, intensity)),
            };
        }

        return states;
    }

    // Utility function for HSV to RGB conversion
    private hsvToRgb(h: number, s: number, v: number): { r: number; g: number; b: number } {
        let r, g, b;

        const i = Math.floor(h * 6);
        const f = h * 6 - i;
        const p = v * (1 - s);
        const q = v * (1 - f * s);
        const t = v * (1 - (1 - f) * s);

        switch (i % 6) {
            case 0:
                r = v;
                g = t;
                b = p;
                break;
            case 1:
                r = q;
                g = v;
                b = p;
                break;
            case 2:
                r = p;
                g = v;
                b = t;
                break;
            case 3:
                r = p;
                g = q;
                b = v;
                break;
            case 4:
                r = t;
                g = p;
                b = v;
                break;
            case 5:
                r = v;
                g = p;
                b = q;
                break;
            default:
                r = g = b = 0;
        }

        return {
            r: Math.round(r * 255),
            g: Math.round(g * 255),
            b: Math.round(b * 255),
        };
    }
}
