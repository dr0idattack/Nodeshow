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
import { getMovingHeadHoldMs } from './ReactivityProfiles';
import type { EventEffect } from './EventEffectManager';

export interface MovingHeadState {
    targetPan: number;
    targetTilt: number;
    lastMoveTime: number;
    phase: number;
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
    private nextSyncToggleTime: number = 0;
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
        beatDetected: boolean,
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
            };
        }

        const state = this.states[lightId];
        const timeSinceLastMove = now - state.lastMoveTime;
        const timeTriggerMs = getMovingHeadHoldMs(mode);

        // Toggle sync mode on schedule
        if (now >= this.nextSyncToggleTime) {
            this.syncMode = !this.syncMode;
            this.nextSyncToggleTime = now + SYNC_TOGGLE_MIN_MS + (now % SYNC_TOGGLE_VARIANCE_MS);
            if (this.verboseLogging) {
                console.log(`[MH SYNC] ${this.syncMode ? 'SYNC MODE' : 'INDEPENDENT MODE'}`);
            }
        }

        // Determine if we should move (never faster than hold time)
        const allowTimeOnlyMove = mode === 'easy' || mode === 'rave';
        const shouldMove = timeSinceLastMove > timeTriggerMs && (allowTimeOnlyMove || beatDetected);

        if (shouldMove && timeSinceLastMove > MIN_MOVE_INTERVAL_MS) {
            state.lastMoveTime = now;

            const positions = this.syncMode ? SYNC_MODE_POSITIONS : isFirst ? HEAD1_POSITIONS : HEAD2_POSITIONS;

            state.phase = (state.phase + 1) % positions.pan.length;
            state.targetPan = positions.pan[state.phase];
            state.targetTilt = positions.tilt[state.phase];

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

        // Rave mode: tighten the range for more focused beams
        if (mode === 'rave') {
            const centerPan = 128;
            const centerTilt = 118;
            pan = Math.round(centerPan + (pan - centerPan) * 0.6);
            tilt = Math.round(centerTilt + (tilt - centerTilt) * 0.6);
        }

        // Clamp to safe ranges (full 0-255 for both pan and tilt)
        pan = Math.max(0, Math.min(255, Math.round(pan)));
        tilt = Math.max(0, Math.min(255, Math.round(tilt)));

        return { pan, tilt, dimmer: 1.0 };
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
        this.nextSyncToggleTime = 0;
    }
}
