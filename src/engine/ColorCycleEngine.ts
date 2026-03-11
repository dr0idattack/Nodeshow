import type { ColorRGB, SongPalette } from './ColorManager';
import { clamp01, easeOutCubic, hslToRgb, mixColors, weightedColorMix } from './ColorManager';
import type { LightGroupName } from './PatternEngine';
import type { ReactivityProfile } from './ReactivityProfiles';

/**
 * ColorCycleEngine: manages palette cycling, blending, color transitions,
 * accent state, and per-light color smoothing state.
 */
export class ColorCycleEngine {
    // Palette transition smoothing
    private paletteTransitionActive = false;
    private paletteTransitionStartTime = 0;
    private readonly paletteTransitionDurationMs = 2200;
    private previousPalette: SongPalette | null = null;

    // Beat-random color overrides
    private beatRandomOverrides: { [lightId: string]: ColorRGB | null } = {};
    private beatRandomExpiry = 0;

    // Per-light color blend state (currently maintained for future use)
    private washColorBlend: { [lightId: string]: number } = {};
    private parColorBlend: { [lightId: string]: number } = {};

    // Previous color state for seeding transitions across song changes
    private washPrevColors: { [lightId: string]: ColorRGB } = {};
    private parPrevColors: { [lightId: string]: ColorRGB } = {};

    // Accent system (currently disabled — stubs kept for API completeness)
    private accentColor: ColorRGB | null = null;
    private accentStrength = 0;
    private accentActive = false;
    private smoothedAccentMix = 0;
    private lastAccentBeatTrigger = 0;
    private tempoChangeTimestamp = 0;
    private readonly accentDurationBeats = 6;

    // Color cycle phase tracking (0=primary/secondary, 1=secondary/primary, 2=random)
    private colorCycleIndex = 0;
    private colorCycleChangeTime = 0;
    private readonly colorCycleDurationMs = 15000;

    // Per-light color smoothing state
    private lightColorState: {
        [lightId: string]: {
            current: ColorRGB;
            startColor: ColorRGB;
            target: ColorRGB;
            startTime: number;
            duration: number;
        };
    } = {};

    // lastBeatTime is always 0 in current code (never set during playback)
    private lastBeatTime = 0;

    // -----------------------------------------------------------------------
    // Palette transition
    // -----------------------------------------------------------------------

    /**
     * Start a cross-fade from the previous palette to the new active palette.
     * Call when the song config changes and the palette has actually changed.
     */
    public startTransition(from: SongPalette, now: number): void {
        this.previousPalette = from;
        this.paletteTransitionActive = true;
        this.paletteTransitionStartTime = now;
    }

    /**
     * Advance transition state. Call once per frame before rendering.
     */
    public update(now: number): void {
        if (this.paletteTransitionActive) {
            const elapsed = now - this.paletteTransitionStartTime;
            if (elapsed >= this.paletteTransitionDurationMs) {
                this.paletteTransitionActive = false;
                this.previousPalette = null;
            }
        }
    }

    public isTransitioning(): boolean {
        return this.paletteTransitionActive;
    }

    public getPreviousPalette(): SongPalette | null {
        return this.previousPalette;
    }

    public getCycleIndex(): number {
        return this.colorCycleIndex;
    }

    // -----------------------------------------------------------------------
    // Cycle color target
    // -----------------------------------------------------------------------

    /**
     * Compute the color target for a light from the current palette, blend
     * value, cycle index, and optional random color. Applies palette transition
     * cross-fade if one is active.
     */
    public computeCycleColorTarget(params: {
        palette: SongPalette;
        blendValue: number;
        cycleIndex: number;
        randomColor: ColorRGB | null;
        randomStrength: number;
        group: 'wash' | 'par' | 'movingHead' | 'accent';
        lightId: string;
    }): ColorRGB {
        const { palette, cycleIndex, randomColor, randomStrength, group } = params;
        let effectiveBlend = clamp01(params.blendValue);

        // Alternate emphasis between primary and secondary across cycle phases
        if (cycleIndex === 1) {
            effectiveBlend = 1 - effectiveBlend;
        }

        let primaryWeight = clamp01(1 - effectiveBlend);
        let secondaryWeight = clamp01(effectiveBlend);

        const cycleBias = cycleIndex === 0 ? 0.25 : cycleIndex === 1 ? -0.25 : 0;
        primaryWeight = Math.max(0, primaryWeight + cycleBias);
        secondaryWeight = Math.max(0, secondaryWeight - cycleBias);

        let randomWeight = 0;
        if (randomColor && randomStrength > 0) {
            const groupMultiplier = group === 'wash' ? 0.6 : group === 'par' ? 0.8 : group === 'movingHead' ? 0.5 : 0.4;
            const cycleMultiplier = cycleIndex === 2 ? 1.25 : 0.6;
            randomWeight = clamp01(randomStrength * groupMultiplier * cycleMultiplier);

            const reduction = clamp01(randomWeight * 0.65);
            primaryWeight *= 1 - reduction;
            secondaryWeight *= 1 - reduction;
        }

        const newColor = weightedColorMix(
            [
                { color: palette.primary, weight: primaryWeight },
                { color: palette.secondary, weight: secondaryWeight },
                ...(randomColor && randomWeight > 0 ? [{ color: randomColor, weight: randomWeight }] : []),
            ],
            palette.primary,
        );

        // Apply smooth palette transition to prevent flashing when song changes
        if (this.paletteTransitionActive && this.previousPalette) {
            const transitionElapsed = Date.now() - this.paletteTransitionStartTime;
            const transitionProgress = clamp01(transitionElapsed / this.paletteTransitionDurationMs);
            const easedProgress = easeOutCubic(transitionProgress);

            const oldColor = weightedColorMix(
                [
                    { color: this.previousPalette.primary, weight: primaryWeight },
                    { color: this.previousPalette.secondary, weight: secondaryWeight },
                    ...(randomColor && randomWeight > 0 ? [{ color: randomColor, weight: randomWeight }] : []),
                ],
                this.previousPalette.primary,
            );

            return mixColors(oldColor, newColor, easedProgress);
        }

        return newColor;
    }

    // -----------------------------------------------------------------------
    // Wash / PAR blend state
    // -----------------------------------------------------------------------

    private getBeatIntervalMs(tempo: number): number {
        if (!tempo || tempo <= 0) return 500;
        return 60000 / tempo;
    }

    /**
     * Compute and persist a wash-light color blend value (0–1).
     */
    public getWashBlend(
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
        const beatResponse = Math.min(beatLift * profile.washBeatImpact, 0.15);
        const target = clamp01(0.5 + baseOffset + tempoSweep + beatResponse);

        if (this.washColorBlend[lightId] === undefined) {
            this.washColorBlend[lightId] = target;
        }

        const previous = this.washColorBlend[lightId];
        const smoothed = previous + (target - previous) * profile.washBlendResponse;
        this.washColorBlend[lightId] = clamp01(smoothed);
        return this.washColorBlend[lightId];
    }

    /**
     * Compute and persist a PAR-light color blend value (0–1).
     */
    public getParBlend(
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
        const beatResponse = Math.min(beatLift * profile.parBeatImpact, 0.2);
        const target = clamp01(0.5 + tonalBias + tempoDrift + beatResponse);
        const previous = this.parColorBlend[lightId] ?? target;
        const smoothed = previous + (target - previous) * profile.parBlendResponse;
        this.parColorBlend[lightId] = clamp01(smoothed);
        return this.parColorBlend[lightId];
    }

    // -----------------------------------------------------------------------
    // Beat-random color overrides
    // -----------------------------------------------------------------------

    /**
     * Consolidated beat-random color resolver.
     * Automatically resets overrides each beat cycle, then returns a per-light
     * cached random color (or null) based on randomPercentage probability.
     */
    public getBeatRandomColor(
        lightId: string,
        now: number,
        tempo: number,
        options: { isWash: boolean; isEasyMode: boolean; lightShouldBeOn: boolean },
        randomPercentage: number,
    ): ColorRGB | null {
        if (now >= this.beatRandomExpiry) {
            this.beatRandomOverrides = {};
            this.beatRandomExpiry = now + this.getBeatIntervalMs(tempo || 50);
        }

        const { isEasyMode, lightShouldBeOn } = options;
        if (!lightShouldBeOn) {
            this.beatRandomOverrides[lightId] = null;
            return null;
        }

        if (this.beatRandomOverrides[lightId] !== undefined) {
            return this.beatRandomOverrides[lightId];
        }

        if (randomPercentage <= 0) {
            this.beatRandomOverrides[lightId] = null;
            return null;
        }

        const probability = clamp01(randomPercentage / 100);
        if (Math.random() > probability) {
            this.beatRandomOverrides[lightId] = null;
            return null;
        }

        const randomHue = Math.random() * 360;
        const randomSat = isEasyMode ? 70 + Math.random() * 20 : 75 + Math.random() * 20;
        const randomLight = isEasyMode ? 50 + Math.random() * 15 : 45 + Math.random() * 20;
        const color = hslToRgb(randomHue, randomSat, randomLight);

        this.beatRandomOverrides[lightId] = color;
        return color;
    }

    // -----------------------------------------------------------------------
    // Accent system (disabled — stubs)
    // -----------------------------------------------------------------------

    /**
     * Returns the active accent color, or null if the accent system is inactive.
     */
    public getAccentColor(): ColorRGB | null {
        return this.accentActive && this.accentColor ? this.accentColor : null;
    }

    /**
     * Compute the current accent blend weight (0–1).
     */
    public getAccentWeight(now: number, tempo: number, beatEnvelope: number, profile: ReactivityProfile): number {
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

        const fade = 1 - clamp01(elapsed / duration);
        const beatLift = Math.max(0, beatEnvelope - 1);
        const targetMix = clamp01(this.accentStrength * fade * (0.5 + beatLift * 0.6));
        const smoothFactor = 0.4;
        const newMix = this.smoothedAccentMix * profile.accentDecay + targetMix * (1 - profile.accentDecay);
        this.smoothedAccentMix = this.smoothedAccentMix * smoothFactor + newMix * (1 - smoothFactor);
        return this.smoothedAccentMix;
    }

    /** Stub — accent trigger is disabled to avoid unwanted flashes. */
    public maybeTriggerBeatAccent(
        _now: number,
        _tempo: number,
        _palette: SongPalette,
        _beatLift: number,
        _beatDetected: boolean,
        _profile: ReactivityProfile,
    ): void {
        // DISABLED: Accent color system causes annoying random flashes across all lights
        return;
    }

    /** Stub — tempo-dynamics accent trigger is disabled. */
    public handleTempoDynamics(_now: number, _tempo: number, _palette: SongPalette): void {
        if (_tempo <= 0) return;

        // DISABLED: Tempo-based accent color triggers cause annoying random flashes
        this.accentActive = false;
        this.accentColor = null;
        this.accentStrength = 0;
    }

    // -----------------------------------------------------------------------
    // Per-light color smoothing
    // -----------------------------------------------------------------------

    /**
     * Resolve the final color for a light. Instant (no smoothing) — tracks
     * state for seeding across song changes.
     */
    public resolveColor(lightId: string, target: ColorRGB, now: number, group: LightGroupName): ColorRGB {
        const targetClamped: ColorRGB = {
            r: clamp01(target.r),
            g: clamp01(target.g),
            b: clamp01(target.b),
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
        state.current = targetClamped;
        state.target = targetClamped;

        if (group === 'wash' || group === 'accent') {
            this.washPrevColors[lightId] = state.current;
        } else {
            this.parPrevColors[lightId] = state.current;
        }

        return state.current;
    }

    /**
     * Seed the per-light color state from the previous light state so song
     * changes don't cause a flash/jump.
     */
    public seedFromState(
        lightsConfig: { lights?: Record<string, { type?: string; name?: string }> } | null | undefined,
        previousLightState: { [lightId: string]: { color: ColorRGB; intensity: number } },
    ): void {
        if (!lightsConfig?.lights) return;

        for (const [lightId, state] of Object.entries(previousLightState)) {
            const color = state?.color;
            if (!color) continue;

            const light = lightsConfig.lights[lightId];
            if (!light) continue;

            const safeColor: ColorRGB = {
                r: clamp01(color.r),
                g: clamp01(color.g),
                b: clamp01(color.b),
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

    /**
     * Clear per-light color state (call on lights config reload).
     */
    public clearColorState(): void {
        this.lightColorState = {};
        this.washPrevColors = {};
        this.parPrevColors = {};
    }

    // -----------------------------------------------------------------------
    // Reset helpers
    // -----------------------------------------------------------------------

    /**
     * Reset color cycling / random / accent / blend state after a song change.
     * Preserves washPrevColors / parPrevColors so transitions stay smooth.
     */
    public resetForSongChange(): void {
        this.washColorBlend = {};
        this.parColorBlend = {};
        this.accentActive = false;
        this.accentColor = null;
        this.accentStrength = 0;
        this.lastAccentBeatTrigger = 0;
        this.smoothedAccentMix = 0;
        this.colorCycleIndex = 0;
        this.colorCycleChangeTime = 0;
        this.beatRandomOverrides = {};
        this.beatRandomExpiry = 0;
    }

    /** Full reset (stop / restart). */
    public reset(): void {
        this.paletteTransitionActive = false;
        this.paletteTransitionStartTime = 0;
        this.previousPalette = null;
        this.beatRandomOverrides = {};
        this.beatRandomExpiry = 0;
        this.washColorBlend = {};
        this.parColorBlend = {};
        this.washPrevColors = {};
        this.parPrevColors = {};
        this.accentColor = null;
        this.accentStrength = 0;
        this.accentActive = false;
        this.smoothedAccentMix = 0;
        this.lastAccentBeatTrigger = 0;
        this.tempoChangeTimestamp = 0;
        this.colorCycleIndex = 0;
        this.colorCycleChangeTime = 0;
        this.lightColorState = {};
    }
}
