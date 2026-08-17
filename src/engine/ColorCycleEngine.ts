import type { ColorRGB } from './ColorManager';
import { clamp01, mixColors, easeOutCubic } from './ColorManager';
import type { LightGroupName } from './PatternEngine';

/**
 * ColorCycleEngine: manages palette cycling, blending, color transitions,
 * accent state, and per-light color smoothing state.
 */
export class ColorCycleEngine {
    // Palette transition smoothing
    private paletteTransitionActive = false;
    private paletteTransitionStartTime = 0;
    private readonly paletteTransitionDurationMs = 2200;

    // Per-light color captured at the moment a transition starts - the
    // fade-from point for each light's cross-fade to its new target.
    private transitionFromColors: { [lightId: string]: ColorRGB } = {};

    // Per-light color smoothing state
    private lightColorState: {
        [lightId: string]: {
            current: ColorRGB;
        };
    } = {};

    // -----------------------------------------------------------------------
    // Palette transition
    // -----------------------------------------------------------------------

    /**
     * Start a cross-fade from each light's currently-displayed color to
     * whatever target it resolves to next. Call when the song config changes
     * and the palette has actually changed.
     */
    public startTransition(now: number): void {
        this.transitionFromColors = {};
        for (const [lightId, state] of Object.entries(this.lightColorState)) {
            this.transitionFromColors[lightId] = state.current;
        }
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
                this.transitionFromColors = {};
            }
        }
    }

    // -----------------------------------------------------------------------
    // Per-light color smoothing
    // -----------------------------------------------------------------------

    /**
     * Resolve the final color for a light. Cross-fades from the light's last
     * rendered color to the target while a palette transition is active;
     * otherwise instant. Tracks state for seeding across song changes.
     */
    public resolveColor(lightId: string, target: ColorRGB, now: number, _group: LightGroupName): ColorRGB {
        const targetClamped: ColorRGB = {
            r: clamp01(target.r),
            g: clamp01(target.g),
            b: clamp01(target.b),
        };

        let resolved = targetClamped;
        if (this.paletteTransitionActive) {
            const from = this.transitionFromColors[lightId];
            if (from) {
                const progress = clamp01((now - this.paletteTransitionStartTime) / this.paletteTransitionDurationMs);
                resolved = mixColors(from, targetClamped, easeOutCubic(progress));
            }
        }

        let state = this.lightColorState[lightId];
        if (!state) {
            state = {
                current: resolved,
            };
            this.lightColorState[lightId] = state;
        }
        state.current = resolved;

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

            this.lightColorState[lightId] = {
                current: safeColor,
            };
        }
    }

    /**
     * Clear per-light color state (call on lights config reload).
     */
    public clearColorState(): void {
        this.lightColorState = {};
    }

    // -----------------------------------------------------------------------
    // Reset helpers
    // -----------------------------------------------------------------------

    /**
     * Reset color cycling / random / accent / blend state after a song change.
     * Does NOT clear lightColorState - that must survive so seedFromState /
     * startTransition can read the pre-change on-stage colors. Does NOT touch
     * paletteTransitionActive - an in-flight transition should keep running
     * unless this song change itself starts a new one.
     */
    public resetForSongChange(): void {
        // Deliberately does not touch transitionFromColors: a song change that
        // leaves the palette unchanged must not abort an in-flight cross-fade,
        // and one that does change it calls startTransition, which re-snapshots.
    }

    /** Full reset (stop / restart). */
    public reset(): void {
        this.paletteTransitionActive = false;
        this.paletteTransitionStartTime = 0;
        this.transitionFromColors = {};
        this.lightColorState = {};
    }
}
