/**
 * PatternEngine - 4-step beat-synced alternating pattern system
 *
 * Controls the on/off cycling of light groups synchronized to beats:
 * - Pattern step: 0=Both ON, 1=Left OFF/Right ON, 2=Both ON, 3=Right OFF/Left ON
 * - Color cycling through primary, secondary, and accent colors
 * - Mode-specific timing and color change frequency
 */

import type { ReactivityMode } from './ReactivityProfiles';
import { MODE_CONFIGS } from './ReactivityProfiles';
import type { ColorRGB, SongPalette } from './ColorManager';
import { clamp01, pickAccentColor, generateRandomPatternColor } from './ColorManager';

export type LightGroupName = 'wash' | 'par' | 'movingHead' | 'accent';
export type PatternName = 'primary' | 'secondary' | 'random' | 'accent' | 'off';

export interface GroupPatternState {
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
    sequence: PatternName[];
}

const MIN_GROUP_ON_DURATION_MS = 2000;

export class PatternEngine {
    private patternStep = 0;
    private patternBeatAccumulator = 0;
    private lastPatternBeatTime = 0;
    private patternColorIndex = 0;
    private currentPatternColor: ColorRGB = { r: 1, g: 0, b: 0 };
    private globalBeatCounter = 0;
    private groupPatternStates: Partial<Record<LightGroupName, GroupPatternState>> = {};
    private verboseLogging: boolean;

    constructor(verboseLogging: boolean = false) {
        this.verboseLogging = verboseLogging;
    }

    /**
     * Get current pattern step (0-3).
     */
    getPatternStep(): number {
        return this.patternStep;
    }

    /**
     * Get current pattern color.
     */
    getCurrentPatternColor(): ColorRGB {
        return this.currentPatternColor;
    }

    /**
     * Get global beat counter.
     */
    getGlobalBeatCounter(): number {
        return this.globalBeatCounter;
    }

    /**
     * Increment beat counter.
     */
    incrementBeatCounter(): void {
        this.globalBeatCounter += 1;
    }

    /**
     * Get the group pattern state for a light group.
     */
    getGroupPatternState(group: LightGroupName): GroupPatternState | undefined {
        return this.groupPatternStates[group];
    }

    /**
     * Advance the 4-step alternation pattern on beat.
     */
    advancePatternOnBeat(
        now: number,
        beatDetected: boolean,
        mode: ReactivityMode,
        bpm: number,
        palette: SongPalette,
    ): void {
        if (!beatDetected) return;

        const config = MODE_CONFIGS[mode];
        this.patternBeatAccumulator++;

        if (this.patternBeatAccumulator >= config.beatsPerStep) {
            this.patternBeatAccumulator = 0;
            this.patternStep = (this.patternStep + 1) % 4;

            if (this.verboseLogging) {
                const stepNames = ['BOTH ON', 'LEFT off/RIGHT on', 'BOTH ON', 'RIGHT off/LEFT on'];
                console.log(`[PATTERN] Step ${this.patternStep}: ${stepNames[this.patternStep]}`);
            }

            if (this.patternStep % config.colorChangeFrequency === 0) {
                this.currentPatternColor = this.selectPatternColor(palette, config.randomColorChance);
                this.patternColorIndex++;
            }
        }

        this.lastPatternBeatTime = now;
    }

    /**
     * Select the color for the current pattern cycle.
     */
    private selectPatternColor(palette: SongPalette, randomChance: number): ColorRGB {
        if (Math.random() < randomChance) {
            return pickAccentColor(palette);
        }

        return this.patternColorIndex % 2 === 0 ? palette.primary : palette.secondary;
    }

    /**
     * Get the dimmer level for a fixture based on the 4-step pattern.
     * Pattern: Both ON, Left dim, Both ON, Right dim (with color changes)
     */
    getFixtureDimLevel(side: 'left' | 'right' | 'center', fixtureType: 'wash' | 'par', mode: ReactivityMode): number {
        const config = MODE_CONFIGS[mode];
        const isWash = fixtureType === 'wash';
        const onDim = isWash ? config.washOnDim : config.parOnDim;
        const offFloor = isWash ? config.washOffDimFloor : config.parOffDimFloor;

        if (side === 'center') {
            return onDim;
        }

        switch (this.patternStep) {
            case 0:
            case 2:
                // Both ON
                return onDim;
            case 1:
                // Left dim, Right ON
                return side === 'left' ? offFloor : onDim;
            case 3:
                // Right dim, Left ON
                return side === 'right' ? offFloor : onDim;
            default:
                return onDim;
        }
    }

    /**
     * Get the pattern sequence for a light group and mode.
     */
    getPatternSequence(mode: ReactivityMode, group: LightGroupName): PatternName[] {
        switch (mode) {
            case 'easy':
                switch (group) {
                    case 'wash':
                        return [
                            'primary',
                            'secondary',
                            'primary',
                            'accent',
                            'primary',
                            'secondary',
                            'primary',
                            'secondary',
                        ];
                    case 'par':
                        return [
                            'secondary',
                            'primary',
                            'secondary',
                            'accent',
                            'secondary',
                            'primary',
                            'accent',
                            'secondary',
                        ];
                    case 'movingHead':
                        return ['primary', 'secondary', 'primary', 'accent'];
                    case 'accent':
                    default:
                        return ['accent', 'primary', 'secondary', 'accent'];
                }
            case 'medium':
                switch (group) {
                    case 'wash':
                        return ['primary', 'secondary', 'primary', 'accent', 'primary', 'secondary'];
                    case 'par':
                        return ['secondary', 'primary', 'accent', 'secondary', 'primary', 'accent'];
                    case 'movingHead':
                        return ['primary', 'accent', 'secondary', 'accent', 'primary', 'secondary'];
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
                        return ['primary', 'accent', 'secondary', 'accent', 'primary', 'secondary'];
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
                        return ['accent', 'primary', 'secondary', 'accent', 'primary', 'secondary'];
                    case 'accent':
                    default:
                        return ['accent', 'primary', 'accent', 'secondary'];
                }
            default:
                return ['primary', 'secondary', 'accent', 'primary'];
        }
    }

    /**
     * Get beats per pattern change for a mode and group.
     */
    getBeatsPerChange(mode: ReactivityMode, group?: LightGroupName): number {
        let baseBeats: number;
        switch (mode) {
            case 'easy':
                baseBeats = 16;
                break;
            case 'very_reactive':
                baseBeats = 6;
                break;
            case 'rave':
                baseBeats = 4;
                break;
            case 'medium':
            default:
                baseBeats = 16;
                break;
        }

        if (mode === 'rave' && (group === 'wash' || group === 'par')) {
            return 1;
        }

        if (group === 'movingHead') {
            if (mode === 'rave') {
                return 1;
            }
            return Math.max(2, Math.round(baseBeats * 0.6));
        }

        return baseBeats;
    }

    /**
     * Get pattern hold duration in milliseconds.
     */
    getPatternHoldMs(mode: ReactivityMode, group: LightGroupName): number {
        let baseHold: number;
        switch (mode) {
            case 'easy':
                baseHold = 3000;
                break;
            case 'very_reactive':
                baseHold = 1200;
                break;
            case 'rave':
                baseHold = 800;
                break;
            case 'medium':
            default:
                baseHold = 2000;
                break;
        }

        if (group === 'movingHead') {
            if (mode === 'rave') {
                return 300;
            }
            return Math.max(600, Math.round(baseHold * 0.7));
        }

        if (mode === 'rave' && (group === 'wash' || group === 'par')) {
            return 300;
        }

        return baseHold;
    }

    /**
     * Get minimum on-duration for a group.
     */
    getMinGroupOnDurationMs(mode: ReactivityMode, group: LightGroupName): number {
        if (group === 'movingHead') {
            return 1200;
        }
        if (mode === 'rave' && (group === 'wash' || group === 'par')) {
            return 350;
        }
        return MIN_GROUP_ON_DURATION_MS;
    }

    /**
     * Create initial group pattern state.
     */
    createInitialGroupPatternState(
        initialColor: ColorRGB,
        now: number,
        initialPattern: PatternName,
        sequence: PatternName[],
        group: LightGroupName,
        mode: ReactivityMode,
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
            minOnHoldUntil: initialOn ? now + this.getMinGroupOnDurationMs(mode, group) : 0,
            offUntilTime: activePattern === 'off' ? now + 1000 : 0,
            offUntilBeat: activePattern === 'off' ? this.globalBeatCounter + 1 : 0,
            nextEligibleChangeTime: now,
            sequence,
        };
    }

    /**
     * Reset all group patterns.
     */
    resetGroupPatterns(now: number, palette: SongPalette, mode: ReactivityMode): void {
        const primary = palette.primary;
        const secondary = palette.secondary;

        this.groupPatternStates = {
            wash: this.createInitialGroupPatternState(
                primary,
                now,
                'primary',
                this.getPatternSequence(mode, 'wash'),
                'wash',
                mode,
            ),
            par: this.createInitialGroupPatternState(
                secondary,
                now,
                'secondary',
                this.getPatternSequence(mode, 'par'),
                'par',
                mode,
            ),
            movingHead: this.createInitialGroupPatternState(
                primary,
                now,
                'primary',
                this.getPatternSequence(mode, 'movingHead'),
                'movingHead',
                mode,
            ),
            accent: this.createInitialGroupPatternState(
                secondary,
                now,
                'secondary',
                this.getPatternSequence(mode, 'accent'),
                'accent',
                mode,
            ),
        };

        for (const [groupName, state] of Object.entries(this.groupPatternStates)) {
            if (state) {
                const holdMs = this.getPatternHoldMs(mode, groupName as LightGroupName);
                state.nextEligibleChangeTime = now + holdMs;
            }
        }

        this.globalBeatCounter = 0;
    }

    /**
     * Update all group patterns based on beat and time.
     */
    updateGroupPatterns(
        now: number,
        tempo: number,
        beatRisingEdge: boolean,
        mode: ReactivityMode,
        palette: SongPalette,
        randomStrength: number,
    ): void {
        this.ensureGroupPatternStates(now, palette, mode);
        const beatIntervalMs = tempo > 0 ? 60000 / tempo : 500;

        if (beatRisingEdge) {
            for (const state of Object.values(this.groupPatternStates)) {
                if (state) {
                    state.beatsSinceChange += 1;
                }
            }
        }

        for (const [groupKey, state] of Object.entries(this.groupPatternStates)) {
            if (!state) continue;

            const group = groupKey as LightGroupName;
            const beatsPerChange = this.getBeatsPerChange(mode, group);
            const holdActive = !state.isOn && (now < state.offUntilTime || this.globalBeatCounter < state.offUntilBeat);
            const onHoldActive = state.isOn && now < state.minOnHoldUntil;
            const timeSinceChange = now - state.lastChangeTime;
            const shouldChange =
                !holdActive &&
                !onHoldActive &&
                (state.beatsSinceChange >= beatsPerChange || timeSinceChange >= beatsPerChange * beatIntervalMs * 1.5);

            if (shouldChange && now >= state.nextEligibleChangeTime) {
                this.advanceGroupPattern(group, state, now, palette, beatIntervalMs, randomStrength, mode);
            }
        }
    }

    /**
     * Advance a group to its next pattern.
     */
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
        const sequencePattern = state.sequence[state.cycleIndex];
        let pattern = sequencePattern;

        const randomChance = clamp01(randomStrength);
        if (pattern !== 'off' && randomChance > 0 && Math.random() < randomChance) {
            pattern = 'random';
        }

        state.activePattern = pattern;
        state.nextEligibleChangeTime = now + this.getPatternHoldMs(mode, group);

        switch (pattern) {
            case 'primary':
                state.isOn = true;
                state.targetColor = palette.primary;
                state.minOnHoldUntil = now + this.getMinGroupOnDurationMs(mode, group);
                state.offUntilTime = 0;
                state.offUntilBeat = 0;
                break;
            case 'secondary':
                state.isOn = true;
                state.targetColor = palette.secondary;
                state.minOnHoldUntil = now + this.getMinGroupOnDurationMs(mode, group);
                state.offUntilTime = 0;
                state.offUntilBeat = 0;
                break;
            case 'accent':
                state.isOn = true;
                state.targetColor = pickAccentColor(palette);
                state.minOnHoldUntil = now + this.getMinGroupOnDurationMs(mode, group);
                state.offUntilTime = 0;
                state.offUntilBeat = 0;
                break;
            case 'random':
                state.isOn = true;
                state.targetColor = generateRandomPatternColor(palette, randomStrength, group);
                state.minOnHoldUntil = now + this.getMinGroupOnDurationMs(mode, group);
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

        if (this.verboseLogging) {
            console.log(`[PATTERN CHANGE] ${group}: -> ${pattern}`);
        }
    }

    /**
     * Ensure all group pattern states exist.
     */
    private ensureGroupPatternStates(now: number, palette: SongPalette, mode: ReactivityMode): void {
        const groups: LightGroupName[] = ['wash', 'par', 'movingHead', 'accent'];
        const defaults: Record<LightGroupName, { color: ColorRGB; pattern: PatternName }> = {
            wash: { color: palette.primary, pattern: 'primary' },
            par: { color: palette.secondary, pattern: 'secondary' },
            movingHead: { color: palette.primary, pattern: 'primary' },
            accent: { color: palette.secondary, pattern: 'secondary' },
        };

        for (const group of groups) {
            const existing = this.groupPatternStates[group];
            const sequence = this.getPatternSequence(mode, group);
            const def = defaults[group];

            if (!existing || !this.sequenceEquals(existing.sequence, sequence)) {
                this.groupPatternStates[group] = this.createInitialGroupPatternState(
                    def.color,
                    now,
                    def.pattern,
                    sequence,
                    group,
                    mode,
                );
            } else {
                existing.sequence = sequence;
                existing.cycleIndex = existing.cycleIndex % sequence.length;
                existing.activePattern = sequence[existing.cycleIndex];
                existing.isOn = existing.activePattern !== 'off';
            }
        }
    }

    /**
     * Check if two sequences are equal.
     */
    private sequenceEquals(a: PatternName[], b: PatternName[]): boolean {
        if (a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) {
            if (a[i] !== b[i]) return false;
        }
        return true;
    }

    /**
     * Reset all pattern state.
     */
    reset(): void {
        this.patternStep = 0;
        this.patternBeatAccumulator = 0;
        this.lastPatternBeatTime = 0;
        this.patternColorIndex = 0;
        this.currentPatternColor = { r: 1, g: 0, b: 0 };
        this.globalBeatCounter = 0;
        this.groupPatternStates = {};
    }
}
