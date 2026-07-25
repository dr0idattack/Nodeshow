/**
 * MovingHeadController - Controls pan/tilt movement patterns for moving head fixtures
 *
 * Features:
 * - Independent movement patterns per head
 * - Sync mode for coordinated movement
 * - Beat-synced position changes
 * - Multiple movement patterns (sweep, circle, bounce, figure8, random)
 */

import type { ReactivityMode } from './ReactivityProfiles';
import { getMovingHeadHoldMs, MODE_CONFIGS } from './ReactivityProfiles';
import type { EventEffect } from './EventEffectManager';

export interface MovingHeadState {
    targetPan: number;
    targetTilt: number;
    lastMoveTime: number;
    phase: number;
    beatsSinceMove: number;
}

export interface MovingHeadPosition {
    pan: number;
    tilt: number;
    dimmer: number;
}

/**
 * Position sequences for sync mode (both heads move together).
 * Full 360° pan (0-255), wide tilt range (60-180).
 */
const SYNC_MODE_POSITIONS = {
    pan: [0, 64, 128, 192, 255, 192, 128, 64],
    tilt: [80, 120, 160, 120, 80, 140, 100, 140],
};

/**
 * Position sequences for head 1 (independent mode).
 * Full 360° pan sweep, varied tilt positions.
 */
const HEAD1_POSITIONS = {
    pan: [0, 64, 128, 192, 255, 192, 128, 64],
    tilt: [70, 100, 140, 180, 140, 100, 160, 120],
};

/**
 * Position sequences for head 2 (independent mode).
 * Opposite pan direction from head 1, varied tilt.
 */
const HEAD2_POSITIONS = {
    pan: [255, 192, 128, 64, 0, 64, 128, 192],
    tilt: [180, 140, 100, 70, 100, 140, 120, 160],
};

const SYNC_TOGGLE_MIN_MS = 15000;
const SYNC_TOGGLE_VARIANCE_MS = 10000;
const MIN_MOVE_INTERVAL_MS = 1000;

export type MovingHeadPattern = 'sweep' | 'circle' | 'bounce' | 'figure8' | 'random' | 'strobe_pos' | 'center';

export class MovingHeadController {
    private states: { [lightId: string]: MovingHeadState } = {};
    private syncMode: boolean = false;
    private nextSyncToggleTime: number | null = null;
    private pattern: MovingHeadPattern = 'sweep';
    private speed: number = 1.0;
    private dimmerLevel: number = 0.5;
    private verboseLogging: boolean = false;

    constructor(verboseLogging: boolean = false) {
        this.verboseLogging = verboseLogging;
    }

    /**
     * Check if a light ID represents the first moving head.
     */
    private isFirstHead(lightId: string): boolean {
        return (
            lightId === 'moving1' ||
            lightId.toLowerCase() === 'moving_left' ||
            (lightId.startsWith('moving') && lightId.endsWith('1'))
        );
    }

    /**
     * Get the current state for a moving head, or initialize if not present.
     */
    getState(
        lightId: string,
        mode: ReactivityMode,
        beatRisingEdge: boolean,
        now: number,
        activeEventEffect?: EventEffect | null,
    ): MovingHeadPosition {
        const isFirst = this.isFirstHead(lightId);

        // Initialize state if needed
        if (!this.states[lightId]) {
            const positions = isFirst ? HEAD1_POSITIONS : HEAD2_POSITIONS;
            const initialPhase = isFirst ? 0 : 4;
            this.states[lightId] = {
                targetPan: positions.pan[initialPhase],
                targetTilt: positions.tilt[initialPhase],
                lastMoveTime: now - (isFirst ? 0 : 1500),
                phase: initialPhase,
                beatsSinceMove: 0,
            };
        }

        const state = this.states[lightId];
        const timeSinceLastMove = now - state.lastMoveTime;
        const timeTriggerMs = getMovingHeadHoldMs(mode) / this.speed;

        // Schedule the first sync toggle without immediately flipping into sync mode.
        if (this.nextSyncToggleTime === null) {
            this.nextSyncToggleTime = now + SYNC_TOGGLE_MIN_MS + (now % SYNC_TOGGLE_VARIANCE_MS);
        } else if (now >= this.nextSyncToggleTime) {
            // Toggle sync mode on schedule
            this.syncMode = !this.syncMode;
            this.nextSyncToggleTime = now + SYNC_TOGGLE_MIN_MS + (now % SYNC_TOGGLE_VARIANCE_MS);
            if (this.verboseLogging) {
                console.log(`[MH SYNC] ${this.syncMode ? 'SYNC MODE' : 'INDEPENDENT MODE'}`);
            }
        }

        if (beatRisingEdge) {
            state.beatsSinceMove++;
        }

        // Determine if we should move: primarily beat-synced (mhBeatsPerMove rising
        // edges since the last move), with a wall-clock fallback so heads don't freeze
        // during quiet or non-percussive passages where beat detection doesn't fire.
        const beatsPerMove = Math.max(1, Math.round(MODE_CONFIGS[mode].mhBeatsPerMove / this.speed));
        const beatReady = state.beatsSinceMove >= beatsPerMove;
        const timeFallbackReady = timeSinceLastMove > timeTriggerMs;
        const shouldMove = (beatReady || timeFallbackReady) && timeSinceLastMove > MIN_MOVE_INTERVAL_MS;

        if (shouldMove) {
            state.lastMoveTime = now;
            state.beatsSinceMove = 0;
            state.phase = (state.phase + 1) % 8;

            const position = this.computePatternPosition(this.pattern, state.phase, isFirst, this.syncMode);
            state.targetPan = position.pan;
            state.targetTilt = position.tilt;

            if (this.verboseLogging) {
                const syncLabel = this.syncMode ? '[SYNC]' : '';
                console.log(
                    `[MH MOVE] ${lightId} Phase ${state.phase}: PAN=${state.targetPan} TILT=${state.targetTilt} ${syncLabel}`,
                );
            }
        }

        let pan = state.targetPan;
        let tilt = state.targetTilt;

        // Spotlight override locks position to center
        if (activeEventEffect?.movingHeadMode === 'spotlight') {
            pan = 128;
            tilt = 120;
        } else if (activeEventEffect?.movingHeadMode === 'siren' || activeEventEffect?.event === 'siren') {
            // Siren effect overrides normal movement
            const sweepRange = 100;
            const periodMs = activeEventEffect.rateMs ? activeEventEffect.rateMs * 4 : 800;
            const phaseOffset = isFirst ? 0 : periodMs / 2;
            const phase = ((now + phaseOffset) % periodMs) / periodMs;
            const triangle = phase < 0.5 ? phase * 2 : 2 - phase * 2;
            const normalized = triangle * 2 - 1;
            pan = 128 + normalized * sweepRange;
            tilt = 100;
        }

        // Compress excursion around center based on the mode's configured move range.
        const centerPan = 128;
        const centerTilt = 118;
        const moveRange = MODE_CONFIGS[mode].mhMoveRange;
        pan = centerPan + (pan - centerPan) * moveRange;
        tilt = centerTilt + (tilt - centerTilt) * moveRange;

        // Clamp to safe ranges (full 0-255 for both pan and tilt)
        pan = Math.max(0, Math.min(255, Math.round(pan)));
        tilt = Math.max(0, Math.min(255, Math.round(tilt)));

        return { pan, tilt, dimmer: 1.0 };
    }

    /**
     * Compute theta (radians, 0..2π) for phase-driven patterns. The second
     * head is offset by half a cycle when the heads are moving independently.
     */
    private computeTheta(phase: number, isFirst: boolean, syncMode: boolean): number {
        const offset = !isFirst && !syncMode ? Math.PI : 0;
        return (phase / 8) * 2 * Math.PI + offset;
    }

    /**
     * Compute the target pan/tilt for the given pattern at a discrete move step.
     */
    private computePatternPosition(
        pattern: MovingHeadPattern,
        phase: number,
        isFirst: boolean,
        syncMode: boolean,
    ): { pan: number; tilt: number } {
        switch (pattern) {
            case 'center':
                return { pan: 128, tilt: 120 };
            case 'circle': {
                const theta = this.computeTheta(phase, isFirst, syncMode);
                return { pan: 128 + 110 * Math.cos(theta), tilt: 120 + 50 * Math.sin(theta) };
            }
            case 'figure8': {
                const theta = this.computeTheta(phase, isFirst, syncMode);
                return { pan: 128 + 110 * Math.sin(theta), tilt: 120 + 50 * Math.sin(2 * theta) };
            }
            case 'bounce': {
                const t = phase / 8;
                const tri = t < 0.5 ? t * 2 : 2 - t * 2;
                return { pan: 128 + (tri * 2 - 1) * 110, tilt: 110 };
            }
            case 'random':
            case 'strobe_pos':
                return { pan: Math.random() * 255, tilt: 60 + Math.random() * 120 };
            case 'sweep':
            default: {
                const positions = syncMode ? SYNC_MODE_POSITIONS : isFirst ? HEAD1_POSITIONS : HEAD2_POSITIONS;
                const index = phase % positions.pan.length;
                return { pan: positions.pan[index], tilt: positions.tilt[index] };
            }
        }
    }

    /**
     * Set the movement pattern.
     */
    setPattern(pattern: MovingHeadPattern): void {
        this.pattern = pattern;
    }

    /**
     * Get the current movement pattern.
     */
    getPattern(): MovingHeadPattern {
        return this.pattern;
    }

    /**
     * Set movement speed multiplier.
     */
    setSpeed(speed: number): void {
        this.speed = Math.max(0.1, Math.min(5.0, speed));
    }

    /**
     * Get current speed multiplier.
     */
    getSpeed(): number {
        return this.speed;
    }

    /**
     * Set dimmer level (0-1).
     */
    setDimmerLevel(level: number): void {
        this.dimmerLevel = Math.max(0.0, Math.min(1.0, level));
    }

    /**
     * Get current dimmer level.
     */
    getDimmerLevel(): number {
        return this.dimmerLevel;
    }

    /**
     * Check if sync mode is active.
     */
    isSyncMode(): boolean {
        return this.syncMode;
    }

    /**
     * Reset all moving head states.
     */
    reset(): void {
        this.states = {};
        this.syncMode = false;
        this.nextSyncToggleTime = null;
    }
}
