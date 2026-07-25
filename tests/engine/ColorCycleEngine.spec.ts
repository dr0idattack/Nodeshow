import { describe, it, expect } from 'vitest';
import { ColorCycleEngine } from '../../src/engine/ColorCycleEngine';

describe('ColorCycleEngine', () => {
    describe('resolveColor', () => {
        it('clamps and returns the resolved color for a light', () => {
            const engine = new ColorCycleEngine();
            const color = engine.resolveColor('wash1', { r: 1.5, g: -0.2, b: 0.5 }, Date.now(), 'wash');

            expect(color).toEqual({ r: 1, g: 0, b: 0.5 });
        });

        it('is instant - the next resolve reflects the new target immediately', () => {
            const engine = new ColorCycleEngine();
            const now = Date.now();
            engine.resolveColor('wash1', { r: 0.1, g: 0.1, b: 0.1 }, now, 'wash');
            const next = engine.resolveColor('wash1', { r: 1, g: 0, b: 0 }, now + 100, 'wash');

            expect(next).toEqual({ r: 1, g: 0, b: 0 });
        });
    });

    describe('seedFromState', () => {
        it('seeds color state for lights present in both configs', () => {
            const engine = new ColorCycleEngine();
            const lightsConfig = {
                lights: {
                    wash1: { type: 'Wash', name: 'Wash 1' },
                },
            };
            const previousLightState = {
                wash1: { color: { r: 0.1, g: 0.2, b: 0.3 }, intensity: 0.5 },
                missing: { color: { r: 1, g: 1, b: 1 }, intensity: 1 },
                noColor: { color: null as any, intensity: 1 },
            };

            engine.seedFromState(lightsConfig, previousLightState);

            const resolved = engine.resolveColor('wash1', { r: 0.1, g: 0.2, b: 0.3 }, Date.now(), 'wash');
            expect(resolved).toEqual({ r: 0.1, g: 0.2, b: 0.3 });
        });

        it('no-ops when lights config is missing or empty', () => {
            const engine = new ColorCycleEngine();
            const previousLightState = {
                wash1: { color: { r: 0.1, g: 0.2, b: 0.3 }, intensity: 0.5 },
            };

            expect(() => engine.seedFromState(null, previousLightState)).not.toThrow();
            expect(() => engine.seedFromState({}, previousLightState)).not.toThrow();
            expect(() => engine.seedFromState({ lights: undefined }, previousLightState)).not.toThrow();
        });
    });

    describe('clearColorState', () => {
        it('clears previously resolved color state', () => {
            const engine = new ColorCycleEngine();
            engine.resolveColor('wash1', { r: 1, g: 0, b: 0 }, Date.now(), 'wash');
            engine.clearColorState();

            // After clearing, resolving again starts fresh with the new target
            const resolved = engine.resolveColor('wash1', { r: 0, g: 1, b: 0 }, Date.now(), 'wash');
            expect(resolved).toEqual({ r: 0, g: 1, b: 0 });
        });
    });

    describe('palette transition', () => {
        it('activates on startTransition and clears once the duration elapses', () => {
            const engine = new ColorCycleEngine();
            const now = Date.now();

            engine.startTransition(now);
            expect((engine as any).paletteTransitionActive).toBe(true);

            engine.update(now + 100);
            expect((engine as any).paletteTransitionActive).toBe(true);

            engine.update(now + 10_000);
            expect((engine as any).paletteTransitionActive).toBe(false);
        });

        it('with no transition active, resolveColor returns the target unchanged', () => {
            const engine = new ColorCycleEngine();
            const now = Date.now();
            engine.resolveColor('wash1', { r: 0.2, g: 0.4, b: 0.6 }, now, 'wash');

            const target = { r: 1, g: 0, b: 0 };
            const resolved = engine.resolveColor('wash1', target, now + 50, 'wash');

            expect(resolved).toEqual(target);
        });

        it('at the start of a transition, resolveColor is at/near the previous color, not the target', () => {
            const engine = new ColorCycleEngine();
            const now = Date.now();

            const fromColor = { r: 0, g: 1, b: 0 };
            engine.resolveColor('wash1', fromColor, now, 'wash');

            engine.startTransition(now);

            const target = { r: 1, g: 0, b: 0 };
            const resolved = engine.resolveColor('wash1', target, now, 'wash');

            expect(resolved).not.toEqual(target);
            expect(resolved.r).toBeCloseTo(fromColor.r, 5);
            expect(resolved.g).toBeCloseTo(fromColor.g, 5);
            expect(resolved.b).toBeCloseTo(fromColor.b, 5);
        });

        it('at/past the full duration, resolveColor equals the target', () => {
            const engine = new ColorCycleEngine();
            const now = Date.now();

            const fromColor = { r: 0, g: 1, b: 0 };
            engine.resolveColor('wash1', fromColor, now, 'wash');
            engine.startTransition(now);

            const target = { r: 1, g: 0, b: 0 };
            const resolved = engine.resolveColor('wash1', target, now + 2200, 'wash');

            expect(resolved.r).toBeCloseTo(target.r, 5);
            expect(resolved.g).toBeCloseTo(target.g, 5);
            expect(resolved.b).toBeCloseTo(target.b, 5);
        });

        it('mid-transition, each channel is strictly between the from-color and the target', () => {
            const engine = new ColorCycleEngine();
            const now = Date.now();

            const fromColor = { r: 0, g: 1, b: 0 };
            engine.resolveColor('wash1', fromColor, now, 'wash');
            engine.startTransition(now);

            const target = { r: 1, g: 0, b: 0.5 };
            const resolved = engine.resolveColor('wash1', target, now + 1100, 'wash');

            expect(resolved.r).toBeGreaterThan(fromColor.r);
            expect(resolved.r).toBeLessThan(target.r);
            expect(resolved.g).toBeLessThan(fromColor.g);
            expect(resolved.g).toBeGreaterThan(target.g);
            // b channel: from=0, target=0.5 - resolved should be strictly between
            expect(resolved.b).toBeGreaterThan(fromColor.b);
            expect(resolved.b).toBeLessThan(target.b);
        });

        it('a light with no prior state that first appears mid-transition returns the target, no crash', () => {
            const engine = new ColorCycleEngine();
            const now = Date.now();

            // seed a different light so the transition is active, but 'newLight' has no prior state
            engine.resolveColor('wash1', { r: 0, g: 1, b: 0 }, now, 'wash');
            engine.startTransition(now);

            const target = { r: 1, g: 0, b: 0 };
            let resolved: any;
            expect(() => {
                resolved = engine.resolveColor('newLight', target, now + 500, 'wash');
            }).not.toThrow();

            expect(resolved).toEqual(target);
        });

        it('update(now) past the duration ends the transition, and a later resolveColor returns the target unblended', () => {
            const engine = new ColorCycleEngine();
            const now = Date.now();

            const fromColor = { r: 0, g: 1, b: 0 };
            engine.resolveColor('wash1', fromColor, now, 'wash');
            engine.startTransition(now);

            engine.update(now + 10_000);

            const target = { r: 1, g: 0, b: 0 };
            const resolved = engine.resolveColor('wash1', target, now + 10_050, 'wash');

            expect(resolved).toEqual(target);
        });

        it('back-to-back transitions: the second fade begins from the blended on-stage color, not the first raw target', () => {
            const engine = new ColorCycleEngine();
            const now = Date.now();

            const fromColor = { r: 0, g: 1, b: 0 };
            engine.resolveColor('wash1', fromColor, now, 'wash');
            engine.startTransition(now);

            const firstTarget = { r: 1, g: 0, b: 0 };
            const midway = engine.resolveColor('wash1', firstTarget, now + 1100, 'wash');
            // sanity: midway should be strictly between fromColor and firstTarget
            expect(midway.r).toBeGreaterThan(fromColor.r);
            expect(midway.r).toBeLessThan(firstTarget.r);

            // Start a second transition right away - it should snapshot the blended
            // on-stage color (midway), not firstTarget.
            engine.startTransition(now + 1100);

            const secondTarget = { r: 0, g: 0, b: 1 };
            const resolvedAtStart = engine.resolveColor('wash1', secondTarget, now + 1100, 'wash');

            expect(resolvedAtStart.r).toBeCloseTo(midway.r, 5);
            expect(resolvedAtStart.g).toBeCloseTo(midway.g, 5);
            expect(resolvedAtStart.b).toBeCloseTo(midway.b, 5);
            expect(resolvedAtStart).not.toEqual(firstTarget);
        });
    });

    describe('resetForSongChange', () => {
        it('leaves an in-flight cross-fade running when the palette does not change', () => {
            const engine = new ColorCycleEngine();
            const now = Date.now();

            // Establish an on-stage color, then start a fade away from it.
            const fromColor = { r: 1, g: 0, b: 0 };
            engine.resolveColor('wash1', fromColor, now, 'wash');
            engine.startTransition(now);

            const target = { r: 0, g: 1, b: 0 };
            const midway = engine.resolveColor('wash1', target, now + 1100, 'wash');
            expect(midway.r).toBeGreaterThan(0);
            expect(midway.r).toBeLessThan(1);

            // A song config change whose palette is unchanged calls
            // resetForSongChange but NOT startTransition. The running fade
            // must survive it - otherwise the colors snap, which is the exact
            // flash this transition exists to prevent.
            engine.resetForSongChange();

            const afterReset = engine.resolveColor('wash1', target, now + 1200, 'wash');
            expect(afterReset.r).toBeGreaterThan(0);
            expect(afterReset.r).toBeLessThan(1);
            expect(afterReset).not.toEqual(target);
        });
    });

    describe('reset', () => {
        it('clears transition and color state', () => {
            const engine = new ColorCycleEngine();
            const now = Date.now();
            engine.startTransition(now);
            engine.resolveColor('wash1', { r: 1, g: 0, b: 0 }, now, 'wash');

            engine.reset();

            expect((engine as any).paletteTransitionActive).toBe(false);
            expect((engine as any).lightColorState).toEqual({});
            expect((engine as any).transitionFromColors).toEqual({});
        });
    });
});
