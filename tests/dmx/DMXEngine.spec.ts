import { describe, expect, it } from 'vitest';
import { DMXEngine, DMXUniverseWriter } from '../../src/dmx/DMXEngine';

class MockDMXController implements DMXUniverseWriter {
    public frames: Array<{ [channel: number]: number }> = [];

    updateAllChannels(channels: { [channel: number]: number }): void {
        this.frames.push({ ...channels });
    }
}

describe('DMXEngine gating safeguards', () => {
    it('prevents rapid off events before the minimum on duration elapses', () => {
        const controller = new MockDMXController();
        const engine = new DMXEngine(controller, {
            overrides: { minOnMs: 100, minOffMs: 100, maxStepPerFrame: 255, verbose: false },
        });

        engine.stageChannels('test', { 1: 255 });
        let result = engine.commitFrame(0);
        expect(result).not.toBeNull();
        expect(controller.frames[0][1]).toBe(255);

        engine.stageChannels('test', { 1: 0 });
        result = engine.commitFrame(50);
        expect(result).not.toBeNull();
        expect(result?.preventedRapidOff).toBe(1);
        expect(controller.frames).toHaveLength(1);
        expect(controller.frames[0][1]).toBe(255);
    });

    it('allows channels to turn off after the minimum on duration', () => {
        const controller = new MockDMXController();
        const engine = new DMXEngine(controller, {
            overrides: { minOnMs: 100, minOffMs: 100, maxStepPerFrame: 255, verbose: false },
        });

        engine.stageChannels('test', { 1: 255 });
        engine.commitFrame(0);

        engine.stageChannels('test', { 1: 0 });
        const result = engine.commitFrame(150);
        expect(result).not.toBeNull();
        expect(result?.appliedChannels[1]).toBe(0);
        expect(result?.preventedRapidOff).toBe(0);
    });

    it('prevents rapid re-activation before the minimum off duration', () => {
        const controller = new MockDMXController();
        const engine = new DMXEngine(controller, {
            overrides: { minOnMs: 100, minOffMs: 100, maxStepPerFrame: 255, verbose: false },
        });

        engine.stageChannels('test', { 1: 255 });
        engine.commitFrame(0);

        engine.stageChannels('test', { 1: 0 });
        engine.commitFrame(150);
        expect(controller.frames[1][1]).toBe(0);

        engine.stageChannels('test', { 1: 255 });
        let result = engine.commitFrame(200);
        expect(result).not.toBeNull();
        expect(result?.preventedRapidOn).toBe(1);
        expect(controller.frames).toHaveLength(2);
        expect(controller.frames[1][1]).toBe(0);

        engine.stageChannels('test', { 1: 255 });
        result = engine.commitFrame(260);
        expect(result).not.toBeNull();
        expect(result?.preventedRapidOn).toBe(0);
        expect(controller.frames).toHaveLength(3);
        expect(controller.frames[2][1]).toBe(255);
    });

    it('clamps large channel jumps to the configured maximum step per frame', () => {
        const controller = new MockDMXController();
        const engine = new DMXEngine(controller, {
            overrides: { maxStepPerFrame: 10, minOnMs: 0, minOffMs: 0, verbose: false },
        });

        engine.stageChannels('test', { 1: 255 });
        const result = engine.commitFrame(2000);
        expect(result).not.toBeNull();
        expect(result?.appliedChannels[1]).toBe(10);
        expect(result?.stepClamps).toBe(1);
    });

    it('returns last commit result when no channels are staged', () => {
        const controller = new MockDMXController();
        const engine = new DMXEngine(controller, {
            overrides: { minOnMs: 0, minOffMs: 0, maxStepPerFrame: 255, verbose: false },
        });

        engine.stageChannels('test', { 1: 128 });
        const first = engine.commitFrame(0);
        const second = engine.commitFrame(50);

        expect(second).toEqual(first);
        expect(controller.frames).toHaveLength(1);
    });

    it('clamps invalid DMX values and ignores invalid channel numbers', () => {
        const controller = new MockDMXController();
        const engine = new DMXEngine(controller, {
            overrides: { minOnMs: 0, minOffMs: 0, maxStepPerFrame: 255, verbose: false },
        });

        engine.stageChannels('test', {
            0: 255,
            513: 255,
            1: Number.NaN,
            2: -10,
            3: 300,
            4: 42.7,
        });
        const result = engine.commitFrame(2000);

        expect(result?.appliedChannels[1]).toBe(0);
        expect(result?.appliedChannels[2]).toBe(0);
        expect(result?.appliedChannels[3]).toBe(255);
        expect(result?.appliedChannels[4]).toBe(43);
        expect(result?.appliedChannels[0]).toBeUndefined();
        expect(result?.appliedChannels[513]).toBeUndefined();
    });

    it('does not clamp when step delta is within the limit', () => {
        const controller = new MockDMXController();
        const engine = new DMXEngine(controller, {
            overrides: { maxStepPerFrame: 100, minOnMs: 0, minOffMs: 0, verbose: false },
        });

        engine.stageChannels('test', { 1: 50 });
        const result = engine.commitFrame(0);

        expect(result?.appliedChannels[1]).toBe(50);
        expect(result?.stepClamps).toBe(0);
    });

    it('reapplies unchanged channels after long intervals', () => {
        const controller = new MockDMXController();
        const engine = new DMXEngine(controller, {
            overrides: { minOnMs: 0, minOffMs: 0, maxStepPerFrame: 255, verbose: false },
        });

        engine.stageChannels('test', { 1: 10 });
        engine.commitFrame(0);

        engine.stageChannels('test', { 2: 0 });
        const result = engine.commitFrame(2000);

        expect(result?.appliedChannels[1]).toBe(10);
        expect(controller.frames[1][1]).toBe(10);
    });
});

describe('DMXEngine immediate channel bypass', () => {
    it('clamps a normally-staged 0 -> 255 channel to maxStepPerFrame in one frame', () => {
        const controller = new MockDMXController();
        const engine = new DMXEngine(controller, {
            overrides: { minOnMs: 0, minOffMs: 0, maxStepPerFrame: 128, verbose: false },
        });

        engine.stageChannels('test', { 1: 255 });
        const result = engine.commitFrame(0);

        expect(result?.appliedChannels[1]).toBe(128);
        expect(result?.stepClamps).toBe(1);
    });

    it('applies a channel staged as immediate at full value in a single frame', () => {
        const controller = new MockDMXController();
        const engine = new DMXEngine(controller, {
            overrides: { minOnMs: 0, minOffMs: 0, maxStepPerFrame: 128, verbose: false },
        });

        engine.stageChannels('test', { 1: 255 }, new Set([1]));
        const result = engine.commitFrame(0);

        expect(result?.appliedChannels[1]).toBe(255);
        expect(result?.stepClamps).toBe(0);
    });

    it('does not leak the immediate set into the next frame', () => {
        const controller = new MockDMXController();
        const engine = new DMXEngine(controller, {
            overrides: { minOnMs: 0, minOffMs: 0, maxStepPerFrame: 128, verbose: false },
        });

        engine.stageChannels('test', { 1: 255 }, new Set([1]));
        const first = engine.commitFrame(0);
        expect(first?.appliedChannels[1]).toBe(255);

        // Channel now sits at 255. Stage a large downward (but nonzero) step WITHOUT
        // the immediate set - normal step clamping should apply again rather than
        // the immediate bypass leaking from the prior frame.
        engine.stageChannels('test', { 1: 100 });
        const second = engine.commitFrame(50);

        expect(second?.appliedChannels[1]).toBe(255 - 128);
        expect(second?.stepClamps).toBe(1);
    });

    it('clamps an immediate value above 255 or below 0 into valid DMX range', () => {
        const controller = new MockDMXController();
        const engine = new DMXEngine(controller, {
            overrides: { minOnMs: 0, minOffMs: 0, maxStepPerFrame: 128, verbose: false },
        });

        engine.stageChannels('test', { 1: 300, 2: -10 }, new Set([1, 2]));
        const result = engine.commitFrame(2000);

        expect(result?.appliedChannels[1]).toBe(255);
        expect(result?.appliedChannels[2]).toBe(0);
    });
});
