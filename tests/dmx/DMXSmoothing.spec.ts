import { describe, expect, it } from 'vitest';

interface SmoothingResult {
    deltaFromPrevious: number;
    visibleFlash: boolean;
}

const FLASH_THRESHOLD = 20;

function applyStepClamp(current: number, desired: number, maxStepPerFrame: number): number {
    const delta = desired - current;
    if (Math.abs(delta) > maxStepPerFrame) {
        return current + Math.sign(delta) * maxStepPerFrame;
    }
    return desired;
}

function simulateBeatJump(maxStepPerFrame: number): SmoothingResult[] {
    const results: SmoothingResult[] = [];
    const startValue = 45;
    const targetValue = 255;
    let current = startValue;

    for (let step = 0; step < 50 && current < targetValue; step++) {
        const previous = current;
        current = applyStepClamp(current, targetValue, maxStepPerFrame);
        const delta = current - previous;
        results.push({
            deltaFromPrevious: delta,
            visibleFlash: delta > FLASH_THRESHOLD,
        });
    }

    return results;
}

function simulateColorFade(maxStepPerFrame: number): SmoothingResult[] {
    const results: SmoothingResult[] = [];
    const targetValue = 255;
    let current = 0;

    for (let step = 0; step < 30 && current < targetValue; step++) {
        const previous = current;
        const desiredValue = Math.min(targetValue, current + 3);
        current = applyStepClamp(current, desiredValue, maxStepPerFrame);
        const delta = current - previous;
        results.push({
            deltaFromPrevious: delta,
            visibleFlash: delta > FLASH_THRESHOLD,
        });
    }

    return results;
}

describe('DMX smoothing envelope', () => {
    it('shows visible flashes with a large maxStepPerFrame', () => {
        const results = simulateBeatJump(48);
        const flashes = results.filter((result) => result.visibleFlash);
        expect(flashes.length).toBeGreaterThan(0);
    });

    it('eliminates visible flashes with a small maxStepPerFrame', () => {
        const results = simulateBeatJump(6);
        const flashes = results.filter((result) => result.visibleFlash);
        expect(flashes.length).toBe(0);
    });

    it('keeps color fades below the flash threshold', () => {
        const results = simulateColorFade(6);
        const flashes = results.filter((result) => result.visibleFlash);
        expect(flashes.length).toBe(0);
    });
});
