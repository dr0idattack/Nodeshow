import { describe, expect, it } from 'vitest';

interface ColorRGB {
    r: number;
    g: number;
    b: number;
}

const FLASH_THRESHOLD = 50;

function mixColors(color1: ColorRGB, color2: ColorRGB, ratio: number): ColorRGB {
    const clamp = (v: number) => Math.max(0, Math.min(1, v));
    const r = clamp(ratio);
    return {
        r: clamp(color1.r * (1 - r) + color2.r * r),
        g: clamp(color1.g * (1 - r) + color2.g * r),
        b: clamp(color1.b * (1 - r) + color2.b * r),
    };
}

function easeOutCubic(t: number): number {
    const clamped = Math.max(0, Math.min(1, t));
    const inv = 1 - clamped;
    return 1 - inv * inv * inv;
}

function colorDistance(c1: ColorRGB, c2: ColorRGB): number {
    return Math.sqrt(
        Math.pow((c1.r - c2.r) * 255, 2) +
        Math.pow((c1.g - c2.g) * 255, 2) +
        Math.pow((c1.b - c2.b) * 255, 2),
    );
}

describe('Palette transition smoothing', () => {
    const oldPalette = { r: 0.686, g: 0.0, b: 0.314 };
    const newPalette = { r: 0.844, g: 0.22, b: 1.0 };

    it('shows that instant palette jumps exceed the flash threshold', () => {
        const jumpDistance = colorDistance(oldPalette, newPalette);
        expect(jumpDistance).toBeGreaterThan(FLASH_THRESHOLD);
    });

    it('keeps per-frame deltas under the flash threshold during eased transitions', () => {
        const transitionDurationMs = 800;
        const frameIntervalMs = 50;
        const totalFrames = Math.ceil(transitionDurationMs / frameIntervalMs);

        let previousColor = oldPalette;
        let maxFrameDelta = 0;
        let flashFrames = 0;

        for (let frame = 0; frame <= totalFrames; frame++) {
            const timeMs = frame * frameIntervalMs;
            const progress = Math.min(1.0, timeMs / transitionDurationMs);
            const easedProgress = easeOutCubic(progress);
            const currentColor = mixColors(oldPalette, newPalette, easedProgress);
            const frameDelta = colorDistance(previousColor, currentColor);

            maxFrameDelta = Math.max(maxFrameDelta, frameDelta);
            if (frameDelta > FLASH_THRESHOLD) {
                flashFrames++;
            }

            previousColor = currentColor;
        }

        expect(flashFrames).toBe(0);
        expect(maxFrameDelta).toBeLessThan(FLASH_THRESHOLD);
    });
});
