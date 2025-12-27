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
        const result = engine.commitFrame(0);
        expect(result).not.toBeNull();
        expect(result?.appliedChannels[1]).toBe(10);
        expect(result?.stepClamps).toBe(1);
    });
});
