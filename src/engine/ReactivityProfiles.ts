/**
 * ReactivityProfiles - Configuration and profiles for different lighting reactivity modes
 *
 * This module defines how the lighting system responds to audio at different intensity levels:
 * - easy: Calm, slow transitions, minimal flashing
 * - medium: Balanced responsiveness
 * - very_reactive: Fast transitions, strong beat response
 * - rave: Maximum intensity, rapid changes
 */

export type ReactivityMode = 'easy' | 'medium' | 'very_reactive' | 'rave' | 'raw' | 'video';

export interface ReactivityProfile {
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

export interface ModeConfig {
    beatsPerStep: number;
    washOnDim: number;
    washOffDimFloor: number;
    parOnDim: number;
    parOffDimFloor: number;
    mhBaseDim: number;
    mhBeatsPerMove: number;
    mhMoveRange: number;
    colorChangeFrequency: number;
    randomColorChance: number;
}

/**
 * Mode-specific configuration for the 4-step beat pattern system.
 * Timing is in BEATS - at 120 BPM, 4 beats = 2 seconds, 8 beats = 4 seconds
 */
export const MODE_CONFIGS: Record<ReactivityMode, ModeConfig> = {
    easy: {
        beatsPerStep: 2, // Faster alternation (was 4)
        washOnDim: 1.0,
        washOffDimFloor: 1.0,
        parOnDim: 1.0,
        parOffDimFloor: 0.15, // Don't go fully off, just dim (was 0.0)
        mhBaseDim: 1.0,
        mhBeatsPerMove: 14,
        mhMoveRange: 1.0,
        colorChangeFrequency: 2,
        randomColorChance: 0.05,
    },
    medium: {
        beatsPerStep: 2,
        washOnDim: 1.0,
        washOffDimFloor: 1.0,
        parOnDim: 1.0,
        parOffDimFloor: 0.1, // Don't go fully off (was 0.0)
        mhBaseDim: 1.0,
        mhBeatsPerMove: 10,
        mhMoveRange: 1.0,
        colorChangeFrequency: 1,
        randomColorChance: 0.1,
    },
    very_reactive: {
        beatsPerStep: 1,
        washOnDim: 1.0,
        washOffDimFloor: 0.25, // Washes now alternate (was 1.0)
        parOnDim: 1.0,
        parOffDimFloor: 0.05, // PARs go dimmer (was 0.0)
        mhBaseDim: 1.0,
        mhBeatsPerMove: 4,
        mhMoveRange: 1.0,
        colorChangeFrequency: 1,
        randomColorChance: 0.35, // More color variety (was 0.18)
    },
    rave: {
        beatsPerStep: 1,
        washOnDim: 1.0,
        washOffDimFloor: 0.15, // Washes alternate more dramatically (was 1.0)
        parOnDim: 1.0,
        parOffDimFloor: 0.0,
        mhBaseDim: 1.0,
        mhBeatsPerMove: 2, // Faster moving head changes (was 4)
        mhMoveRange: 1.0,
        colorChangeFrequency: 1,
        randomColorChance: 0.8, // More color chaos (was 0.7)
    },
    raw: {
        // Raw mode: Pure frequency-driven, no beat patterns
        // Bass → Washes, Mids → Moving Heads, Treble → PARs
        beatsPerStep: 0, // Disabled - frequency driven instead
        washOnDim: 1.0,
        washOffDimFloor: 0.1, // Minimum wash level
        parOnDim: 1.0,
        parOffDimFloor: 0.1, // Minimum PAR level
        mhBaseDim: 1.0,
        mhBeatsPerMove: 8, // Slower, frequency-driven movement
        mhMoveRange: 1.0,
        colorChangeFrequency: 0, // Disabled - frequency driven colors
        randomColorChance: 0.0, // No random - frequency determines color
    },
    video: {
        beatsPerStep: 0,
        washOnDim: 1.0,
        washOffDimFloor: 1.0,
        parOnDim: 1.0,
        parOffDimFloor: 1.0,
        mhBaseDim: 1.0,
        mhBeatsPerMove: 8,
        mhMoveRange: 0.2,
        colorChangeFrequency: 0,
        randomColorChance: 0.0,
    },
};

/**
 * Get the reactivity profile for a given mode.
 * Profiles control intensity, smoothing, beat response, and color blending behavior.
 */
export function getReactivityProfile(mode: ReactivityMode): ReactivityProfile {
    switch (mode) {
        case 'easy':
            return {
                intensityBoost: 0.88,
                intensitySmoothing: 0.65,
                beatGain: 0.85,
                washBaseSwing: 0.25,
                washMotion: 0.06,
                washBeatImpact: 0.22,
                washBlendResponse: 0.3,
                parMotion: 0.06,
                parBeatImpact: 0.25,
                parBlendResponse: 0.3,
                accentProbabilityBase: 0.1,
                accentProbabilityBeat: 0.22,
                accentStrengthBase: 0.18,
                accentStrengthGain: 0.28,
                accentDecay: 0.6,
                washAccentMixMax: 0.38,
                parAccentMixMax: 0.45,
                accentMixInit: 0.45,
                channelSmoothingMultiplier: 1.0,
            };
        case 'very_reactive':
            return {
                intensityBoost: 1.3,
                intensitySmoothing: 0.4,
                beatGain: 1.5,
                washBaseSwing: 0.38,
                washMotion: 0.12,
                washBeatImpact: 0.38,
                washBlendResponse: 0.45,
                parMotion: 0.12,
                parBeatImpact: 0.42,
                parBlendResponse: 0.45,
                accentProbabilityBase: 0.22,
                accentProbabilityBeat: 0.4,
                accentStrengthBase: 0.3,
                accentStrengthGain: 0.42,
                accentDecay: 0.38,
                washAccentMixMax: 0.75,
                parAccentMixMax: 0.82,
                accentMixInit: 0.7,
                channelSmoothingMultiplier: 1.5,
            };
        case 'rave':
            return {
                intensityBoost: 1.8,
                intensitySmoothing: 0.18,
                beatGain: 3.0,
                washBaseSwing: 0.6,
                washMotion: 0.18,
                washBeatImpact: 0.75,
                washBlendResponse: 0.55,
                parMotion: 0.18,
                parBeatImpact: 0.8,
                parBlendResponse: 0.55,
                accentProbabilityBase: 0.38,
                accentProbabilityBeat: 0.7,
                accentStrengthBase: 0.48,
                accentStrengthGain: 0.7,
                accentDecay: 0.2,
                washAccentMixMax: 0.92,
                parAccentMixMax: 0.98,
                accentMixInit: 0.92,
                channelSmoothingMultiplier: 2.0,
            };
        case 'raw':
            // Raw mode: Pure frequency-driven, smooth and organic
            // Bass → Washes, Mids → Moving Heads, Treble → PARs
            return {
                intensityBoost: 1.0,
                intensitySmoothing: 0.7, // Smooth transitions, not spastic
                beatGain: 0.5, // Minimal beat response
                washBaseSwing: 0.15,
                washMotion: 0.04,
                washBeatImpact: 0.1, // Low beat impact - frequency driven
                washBlendResponse: 0.25, // Smooth color blending
                parMotion: 0.04,
                parBeatImpact: 0.1,
                parBlendResponse: 0.25,
                accentProbabilityBase: 0.0, // No random accents
                accentProbabilityBeat: 0.0,
                accentStrengthBase: 0.0,
                accentStrengthGain: 0.0,
                accentDecay: 0.0,
                washAccentMixMax: 0.0,
                parAccentMixMax: 0.0,
                accentMixInit: 0.0,
                channelSmoothingMultiplier: 0.8, // Smooth channel changes
            };
        case 'video':
            return {
                intensityBoost: 1.0,
                intensitySmoothing: 0.7,
                beatGain: 0.0,
                washBaseSwing: 0.0,
                washMotion: 0.0,
                washBeatImpact: 0.0,
                washBlendResponse: 0.3,
                parMotion: 0.0,
                parBeatImpact: 0.0,
                parBlendResponse: 0.3,
                accentProbabilityBase: 0.0,
                accentProbabilityBeat: 0.0,
                accentStrengthBase: 0.0,
                accentStrengthGain: 0.0,
                accentDecay: 0.0,
                washAccentMixMax: 0.0,
                parAccentMixMax: 0.0,
                accentMixInit: 0.0,
                channelSmoothingMultiplier: 0.6,
            };
        case 'medium':
        default:
            return {
                intensityBoost: 1.1,
                intensitySmoothing: 0.52,
                beatGain: 1.15,
                washBaseSwing: 0.3,
                washMotion: 0.08,
                washBeatImpact: 0.3,
                washBlendResponse: 0.35,
                parMotion: 0.08,
                parBeatImpact: 0.32,
                parBlendResponse: 0.35,
                accentProbabilityBase: 0.15,
                accentProbabilityBeat: 0.3,
                accentStrengthBase: 0.22,
                accentStrengthGain: 0.32,
                accentDecay: 0.5,
                washAccentMixMax: 0.45,
                parAccentMixMax: 0.52,
                accentMixInit: 0.5,
                channelSmoothingMultiplier: 1.2,
            };
    }
}

/**
 * Normalize a reactivity mode string to a valid ReactivityMode.
 */
export function normalizeReactivityMode(mode?: string | null): ReactivityMode {
    switch (mode) {
        case 'easy':
        case 'medium':
        case 'very_reactive':
        case 'rave':
        case 'raw':
        case 'video':
            return mode;
        default:
            return 'medium';
    }
}

/**
 * Get moving head intensity boost for a given mode.
 */
export function getMovingHeadIntensityBoost(mode: ReactivityMode): number {
    switch (mode) {
        case 'easy':
            return 0.8;
        case 'medium':
            return 1.3;
        case 'very_reactive':
            return 1.8;
        case 'rave':
            return 2.5;
        case 'raw':
            return 1.0; // Frequency-driven, no boost
        case 'video':
            return 0.6;
        default:
            return 1.3;
    }
}

/**
 * Get moving head speed multiplier for a given mode.
 */
export function getMovingHeadSpeedMultiplier(mode: ReactivityMode): number {
    switch (mode) {
        case 'easy':
            return 0.85;
        case 'medium':
            return 1.1;
        case 'very_reactive':
            return 1.5;
        case 'rave':
            return 1.9;
        case 'raw':
            return 0.7; // Slow, smooth movement driven by mids
        case 'video':
            return 0.5;
        default:
            return 1.0;
    }
}

/**
 * Get moving head hold duration in milliseconds.
 */
export function getMovingHeadHoldMs(mode: ReactivityMode): number {
    switch (mode) {
        case 'easy':
            return 7000;
        case 'medium':
            return 5500;
        case 'very_reactive':
            return 2000;
        case 'rave':
            return 800;
        case 'raw':
            return 4000; // Smooth, mid-frequency driven movement
        case 'video':
            return 8000;
        default:
            return 2200;
    }
}
