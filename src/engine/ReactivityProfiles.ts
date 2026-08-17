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
    beatGain: number;
    channelSmoothingMultiplier: number;
}

export interface ModeConfig {
    beatsPerStep: number;
    washOnDim: number;
    washOffDimFloor: number;
    parOnDim: number;
    parOffDimFloor: number;
    mhMoveRange: number;
    mhBeatsPerMove: number;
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
        mhMoveRange: 1.0,
        mhBeatsPerMove: 14,
        colorChangeFrequency: 2,
        randomColorChance: 0.05,
    },
    medium: {
        beatsPerStep: 2,
        washOnDim: 1.0,
        washOffDimFloor: 1.0,
        parOnDim: 1.0,
        parOffDimFloor: 0.1, // Don't go fully off (was 0.0)
        mhMoveRange: 1.0,
        mhBeatsPerMove: 10,
        colorChangeFrequency: 1,
        randomColorChance: 0.1,
    },
    very_reactive: {
        beatsPerStep: 1,
        washOnDim: 1.0,
        washOffDimFloor: 0.25, // Washes now alternate (was 1.0)
        parOnDim: 1.0,
        parOffDimFloor: 0.05, // PARs go dimmer (was 0.0)
        mhMoveRange: 1.0,
        mhBeatsPerMove: 4,
        colorChangeFrequency: 1,
        randomColorChance: 0.35, // More color variety (was 0.18)
    },
    rave: {
        beatsPerStep: 1,
        washOnDim: 1.0,
        washOffDimFloor: 0.15, // Washes alternate more dramatically (was 1.0)
        parOnDim: 1.0,
        parOffDimFloor: 0.0,
        mhMoveRange: 0.6,
        mhBeatsPerMove: 2,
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
        mhMoveRange: 1.0,
        mhBeatsPerMove: 8,
        colorChangeFrequency: 0, // Disabled - frequency driven colors
        randomColorChance: 0.0, // No random - frequency determines color
    },
    video: {
        beatsPerStep: 0,
        washOnDim: 1.0,
        washOffDimFloor: 1.0,
        parOnDim: 1.0,
        parOffDimFloor: 1.0,
        mhMoveRange: 0.2,
        mhBeatsPerMove: 8,
        colorChangeFrequency: 0,
        randomColorChance: 0.0,
    },
};

/**
 * Get the reactivity profile for a given mode.
 * Profiles control beat response gain and channel smoothing behavior.
 */
export function getReactivityProfile(mode: ReactivityMode): ReactivityProfile {
    switch (mode) {
        case 'easy':
            return {
                beatGain: 0.85,
                channelSmoothingMultiplier: 1.0,
            };
        case 'very_reactive':
            return {
                beatGain: 1.5,
                channelSmoothingMultiplier: 1.5,
            };
        case 'rave':
            return {
                beatGain: 3.0,
                channelSmoothingMultiplier: 2.0,
            };
        case 'raw':
            // Raw mode: Pure frequency-driven, smooth and organic
            // Bass → Washes, Mids → Moving Heads, Treble → PARs
            return {
                beatGain: 0.5, // Minimal beat response
                channelSmoothingMultiplier: 0.8, // Smooth channel changes
            };
        case 'video':
            return {
                beatGain: 0.0,
                channelSmoothingMultiplier: 0.6,
            };
        case 'medium':
        default:
            return {
                beatGain: 1.15,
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
