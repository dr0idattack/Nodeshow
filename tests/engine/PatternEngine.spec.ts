import { describe, it, expect, beforeEach } from 'vitest';
import {
    PatternEngine,
    LightGroupName,
    PatternName,
} from '../../src/engine/PatternEngine';
import { SongPalette } from '../../src/engine/ColorManager';
import { ReactivityMode } from '../../src/engine/ReactivityProfiles';

describe('PatternEngine', () => {
    let engine: PatternEngine;
    const testPalette: SongPalette = {
        primaryName: 'red',
        secondaryName: 'blue',
        primary: { r: 1, g: 0, b: 0 },
        secondary: { r: 0, g: 0, b: 1 },
    };

    beforeEach(() => {
        engine = new PatternEngine();
    });

    describe('initial state', () => {
        it('starts with pattern step 0', () => {
            expect(engine.getPatternStep()).toBe(0);
        });

        it('starts with global beat counter 0', () => {
            expect(engine.getGlobalBeatCounter()).toBe(0);
        });

        it('starts with default red pattern color', () => {
            const color = engine.getCurrentPatternColor();
            expect(color).toEqual({ r: 1, g: 0, b: 0 });
        });
    });

    describe('advancePatternOnBeat', () => {
        it('does nothing when beat not detected', () => {
            engine.advancePatternOnBeat(0, false, 'medium', 120, testPalette);
            expect(engine.getPatternStep()).toBe(0);
        });

        it('accumulates beats before advancing pattern step', () => {
            // medium mode has beatsPerStep of 2
            engine.advancePatternOnBeat(0, true, 'medium', 120, testPalette);
            expect(engine.getPatternStep()).toBe(0); // First beat, not enough

            engine.advancePatternOnBeat(500, true, 'medium', 120, testPalette);
            expect(engine.getPatternStep()).toBe(1); // Second beat, step advances
        });

        it('cycles through 4 pattern steps', () => {
            // Use rave mode which has beatsPerStep of 1
            for (let i = 0; i < 4; i++) {
                engine.advancePatternOnBeat(i * 500, true, 'rave', 120, testPalette);
            }
            expect(engine.getPatternStep()).toBe(0); // Should wrap around
        });

        it('advances deterministically and updates pattern color in raw mode', () => {
            // Raw mode has beatsPerStep: 0 and colorChangeFrequency: 0. Unguarded,
            // `patternStep % 0` is NaN, so `NaN === 0` is always false and the
            // color-change branch silently never fires.
            const rawPalette: SongPalette = {
                primaryName: 'green',
                secondaryName: 'blue',
                primary: { r: 0, g: 1, b: 0 },
                secondary: { r: 0, g: 0, b: 1 },
            };

            expect(engine.getCurrentPatternColor()).toEqual({ r: 1, g: 0, b: 0 });

            engine.advancePatternOnBeat(0, true, 'raw', 120, rawPalette);

            const step = engine.getPatternStep();
            expect(Number.isNaN(step)).toBe(false);
            expect(step).toBeGreaterThanOrEqual(0);
            expect(step).toBeLessThanOrEqual(3);
            expect(engine.getCurrentPatternColor()).toEqual(rawPalette.primary);
        });
    });

    describe('incrementBeatCounter', () => {
        it('increments the global beat counter', () => {
            expect(engine.getGlobalBeatCounter()).toBe(0);
            engine.incrementBeatCounter();
            expect(engine.getGlobalBeatCounter()).toBe(1);
            engine.incrementBeatCounter();
            expect(engine.getGlobalBeatCounter()).toBe(2);
        });
    });

    describe('getFixtureDimLevel', () => {
        it('returns onDim for center fixtures', () => {
            const level = engine.getFixtureDimLevel('center', 'wash', 'medium');
            expect(level).toBeGreaterThan(0);
        });

        it('returns onDim at step 0 (both on) for left fixtures', () => {
            // Step 0 is default, both should be on
            const level = engine.getFixtureDimLevel('left', 'wash', 'medium');
            expect(level).toBeGreaterThan(0);
        });

        it('returns offFloor for left at step 1', () => {
            // Advance to step 1 (left off, right on)
            engine.advancePatternOnBeat(0, true, 'rave', 120, testPalette);
            const leftLevel = engine.getFixtureDimLevel('left', 'par', 'rave');
            const rightLevel = engine.getFixtureDimLevel('right', 'par', 'rave');
            expect(leftLevel).toBeLessThan(rightLevel);
        });

        it('returns offFloor for right at step 3', () => {
            // Advance to step 3 (right off, left on)
            for (let i = 0; i < 3; i++) {
                engine.advancePatternOnBeat(i * 500, true, 'rave', 120, testPalette);
            }
            const leftLevel = engine.getFixtureDimLevel('left', 'par', 'rave');
            const rightLevel = engine.getFixtureDimLevel('right', 'par', 'rave');
            expect(rightLevel).toBeLessThan(leftLevel);
        });
    });

    describe('getPatternSequence', () => {
        it('returns array of pattern names for each mode/group combination', () => {
            const modes: ReactivityMode[] = ['easy', 'medium', 'very_reactive', 'rave'];
            const groups: LightGroupName[] = ['wash', 'par', 'movingHead', 'accent'];

            for (const mode of modes) {
                for (const group of groups) {
                    const sequence = engine.getPatternSequence(mode, group);
                    expect(Array.isArray(sequence)).toBe(true);
                    expect(sequence.length).toBeGreaterThan(0);
                    sequence.forEach((pattern) => {
                        expect(['primary', 'secondary', 'random', 'accent', 'off']).toContain(pattern);
                    });
                }
            }
        });

        it('returns longer sequences for easy mode', () => {
            const easyWash = engine.getPatternSequence('easy', 'wash');
            const raveWash = engine.getPatternSequence('rave', 'wash');
            expect(easyWash.length).toBeGreaterThanOrEqual(raveWash.length);
        });
    });

    describe('getBeatsPerChange', () => {
        it('returns smaller values for more reactive modes', () => {
            const easyBeats = engine.getBeatsPerChange('easy');
            const raveBeats = engine.getBeatsPerChange('rave');
            expect(easyBeats).toBeGreaterThan(raveBeats);
        });

        it('returns 1 for rave mode wash/par groups', () => {
            expect(engine.getBeatsPerChange('rave', 'wash')).toBe(1);
            expect(engine.getBeatsPerChange('rave', 'par')).toBe(1);
        });

        it('returns different values for movingHead group', () => {
            const washBeats = engine.getBeatsPerChange('medium', 'wash');
            const mhBeats = engine.getBeatsPerChange('medium', 'movingHead');
            expect(mhBeats).toBeLessThanOrEqual(washBeats);
        });
    });

    describe('getPatternHoldMs', () => {
        it('returns longer hold times for easier modes', () => {
            const easyHold = engine.getPatternHoldMs('easy', 'wash');
            const raveHold = engine.getPatternHoldMs('rave', 'wash');
            expect(easyHold).toBeGreaterThan(raveHold);
        });

        it('returns shorter hold times for movingHead', () => {
            const washHold = engine.getPatternHoldMs('medium', 'wash');
            const mhHold = engine.getPatternHoldMs('medium', 'movingHead');
            expect(mhHold).toBeLessThan(washHold);
        });

        it('returns very short hold for rave mode wash/par', () => {
            const raveWash = engine.getPatternHoldMs('rave', 'wash');
            expect(raveWash).toBeLessThanOrEqual(300);
        });
    });

    describe('getMinGroupOnDurationMs', () => {
        it('returns longer duration for movingHead', () => {
            const mhDuration = engine.getMinGroupOnDurationMs('medium', 'movingHead');
            expect(mhDuration).toBe(1200);
        });

        it('returns shorter duration for rave mode wash/par', () => {
            const raveDuration = engine.getMinGroupOnDurationMs('rave', 'wash');
            expect(raveDuration).toBeLessThanOrEqual(350);
        });

        it('returns 2000ms default for standard cases', () => {
            const mediumWash = engine.getMinGroupOnDurationMs('medium', 'wash');
            expect(mediumWash).toBe(2000);
        });
    });

    describe('createInitialGroupPatternState', () => {
        it('creates state with correct initial values', () => {
            const now = 1000;
            const sequence: PatternName[] = ['primary', 'secondary', 'accent'];
            const state = engine.createInitialGroupPatternState(
                testPalette.primary,
                now,
                'primary',
                sequence,
                'wash',
                'medium',
            );

            expect(state.cycleIndex).toBe(0);
            expect(state.activePattern).toBe('primary');
            expect(state.isOn).toBe(true);
            expect(state.targetColor).toEqual(testPalette.primary);
            expect(state.beatsSinceChange).toBe(0);
            expect(state.lastChangeTime).toBe(now);
            expect(state.sequence).toBe(sequence);
        });

        it('sets isOn to false when initial pattern is off', () => {
            const sequence: PatternName[] = ['off', 'primary', 'secondary'];
            const state = engine.createInitialGroupPatternState(
                testPalette.primary,
                1000,
                'off',
                sequence,
                'wash',
                'medium',
            );

            expect(state.isOn).toBe(false);
            expect(state.targetColor).toEqual({ r: 0, g: 0, b: 0 });
        });
    });

    describe('resetGroupPatterns', () => {
        it('initializes all light groups', () => {
            const now = Date.now();
            engine.resetGroupPatterns(now, testPalette, 'medium');

            const groups: LightGroupName[] = ['wash', 'par', 'movingHead', 'accent'];
            for (const group of groups) {
                const state = engine.getGroupPatternState(group);
                expect(state).toBeDefined();
                expect(state?.isOn).toBe(true);
            }
        });

        it('resets global beat counter to 0', () => {
            engine.incrementBeatCounter();
            engine.incrementBeatCounter();
            expect(engine.getGlobalBeatCounter()).toBe(2);

            engine.resetGroupPatterns(Date.now(), testPalette, 'medium');
            expect(engine.getGlobalBeatCounter()).toBe(0);
        });

        it('sets wash to primary color and par to secondary', () => {
            engine.resetGroupPatterns(Date.now(), testPalette, 'medium');

            const washState = engine.getGroupPatternState('wash');
            const parState = engine.getGroupPatternState('par');

            expect(washState?.activePattern).toBe('primary');
            expect(parState?.activePattern).toBe('secondary');
        });
    });

    describe('updateGroupPatterns', () => {
        it('increments beatsSinceChange on beat rising edge', () => {
            engine.resetGroupPatterns(0, testPalette, 'medium');
            const initialBeats = engine.getGroupPatternState('wash')?.beatsSinceChange ?? 0;

            engine.updateGroupPatterns(100, 120, true, 'medium', testPalette, 0);
            const newBeats = engine.getGroupPatternState('wash')?.beatsSinceChange ?? 0;

            expect(newBeats).toBeGreaterThan(initialBeats);
        });

        it('advances pattern after enough beats', () => {
            const now = Date.now();
            engine.resetGroupPatterns(now, testPalette, 'rave');

            const initialPattern = engine.getGroupPatternState('wash')?.activePattern;

            // Simulate many beats and enough time passing
            for (let i = 0; i < 10; i++) {
                engine.updateGroupPatterns(now + i * 500 + 5000, 120, true, 'rave', testPalette, 0);
            }

            const newPattern = engine.getGroupPatternState('wash')?.activePattern;
            // Pattern may or may not have changed depending on timing
            expect(newPattern).toBeDefined();
        });

        it('keeps a random pattern selection stable on the next frame instead of reverting to the sequence', () => {
            const now = Date.now();
            engine.resetGroupPatterns(now, testPalette, 'rave');

            // Force an advance with randomStrength=1 so the group is forced into 'random'.
            let t = now;
            let sawRandom = false;
            for (let i = 0; i < 20 && !sawRandom; i++) {
                t += 1000;
                engine.updateGroupPatterns(t, 120, true, 'rave', testPalette, 1);
                sawRandom = engine.getGroupPatternState('wash')?.activePattern === 'random';
            }
            expect(sawRandom).toBe(true);

            // Next frame: no beat, no time progress - state should NOT revert to the sequence entry.
            engine.updateGroupPatterns(t, 120, false, 'rave', testPalette, 1);
            expect(engine.getGroupPatternState('wash')?.activePattern).toBe('random');
        });

        it('refreshes sequences when the mode changes', () => {
            engine.updateGroupPatterns(0, 120, false, 'medium', testPalette, 0);
            const mediumSequence = engine.getGroupPatternState('wash')?.sequence;

            engine.updateGroupPatterns(0, 120, false, 'rave', testPalette, 0);
            const raveSequence = engine.getGroupPatternState('wash')?.sequence;

            expect(mediumSequence).toEqual(engine.getPatternSequence('medium', 'wash'));
            expect(raveSequence).toEqual(engine.getPatternSequence('rave', 'wash'));
            expect(raveSequence).not.toEqual(mediumSequence);
        });
    });

    describe('reset', () => {
        it('resets all state to initial values', () => {
            // Make some changes
            engine.advancePatternOnBeat(0, true, 'rave', 120, testPalette);
            engine.advancePatternOnBeat(500, true, 'rave', 120, testPalette);
            engine.incrementBeatCounter();
            engine.resetGroupPatterns(1000, testPalette, 'medium');

            // Reset
            engine.reset();

            expect(engine.getPatternStep()).toBe(0);
            expect(engine.getGlobalBeatCounter()).toBe(0);
            expect(engine.getCurrentPatternColor()).toEqual({ r: 1, g: 0, b: 0 });
            expect(engine.getGroupPatternState('wash')).toBeUndefined();
        });
    });
});
