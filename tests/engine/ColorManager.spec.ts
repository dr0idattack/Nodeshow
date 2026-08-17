import { describe, it, expect } from 'vitest';
import {
    clamp01,
    getColorFromName,
    getAvailableColorNames,
    mixColors,
    weightedColorMix,
    colorDistance,
    colorsEqual,
    hslToRgb,
    pickAccentColor,
    hashLightId,
    seededRandom,
    varyColorPerLight,
    generateRandomPatternColor,
    palettesEqual,
    easeOutCubic,
    easeInOutCubic,
    ColorRGB,
    SongPalette,
} from '../../src/engine/ColorManager';

describe('ColorManager', () => {
    describe('clamp01', () => {
        it('clamps values below 0 to 0', () => {
            expect(clamp01(-0.5)).toBe(0);
            expect(clamp01(-100)).toBe(0);
        });

        it('clamps values above 1 to 1', () => {
            expect(clamp01(1.5)).toBe(1);
            expect(clamp01(100)).toBe(1);
        });

        it('returns values within range unchanged', () => {
            expect(clamp01(0)).toBe(0);
            expect(clamp01(0.5)).toBe(0.5);
            expect(clamp01(1)).toBe(1);
        });

        it('returns 0 for NaN', () => {
            expect(clamp01(NaN)).toBe(0);
        });
    });

    describe('getColorFromName', () => {
        it('returns correct RGB for red', () => {
            const red = getColorFromName('red');
            expect(red).toEqual({ r: 1, g: 0, b: 0 });
        });

        it('returns correct RGB for blue', () => {
            const blue = getColorFromName('blue');
            expect(blue).toEqual({ r: 0, g: 0, b: 1 });
        });

        it('returns correct RGB for green', () => {
            const green = getColorFromName('green');
            expect(green).toEqual({ r: 0, g: 1, b: 0 });
        });

        it('returns white for unknown colors', () => {
            const unknown = getColorFromName('unknown_color');
            expect(unknown).toEqual({ r: 1, g: 1, b: 1 });
        });

        it('is case insensitive', () => {
            expect(getColorFromName('RED')).toEqual(getColorFromName('red'));
            expect(getColorFromName('Blue')).toEqual(getColorFromName('blue'));
        });
    });

    describe('getAvailableColorNames', () => {
        it('returns an array of color names', () => {
            const names = getAvailableColorNames();
            expect(Array.isArray(names)).toBe(true);
            expect(names.length).toBeGreaterThan(0);
        });

        it('includes common colors', () => {
            const names = getAvailableColorNames();
            expect(names).toContain('red');
            expect(names).toContain('blue');
            expect(names).toContain('green');
            expect(names).toContain('white');
        });
    });

    describe('mixColors', () => {
        it('returns base color when ratio is 0', () => {
            const base: ColorRGB = { r: 1, g: 0, b: 0 };
            const blend: ColorRGB = { r: 0, g: 0, b: 1 };
            const result = mixColors(base, blend, 0);
            expect(result).toEqual(base);
        });

        it('returns blend color when ratio is 1', () => {
            const base: ColorRGB = { r: 1, g: 0, b: 0 };
            const blend: ColorRGB = { r: 0, g: 0, b: 1 };
            const result = mixColors(base, blend, 1);
            expect(result).toEqual(blend);
        });

        it('returns 50/50 mix when ratio is 0.5', () => {
            const base: ColorRGB = { r: 1, g: 0, b: 0 };
            const blend: ColorRGB = { r: 0, g: 0, b: 1 };
            const result = mixColors(base, blend, 0.5);
            expect(result.r).toBeCloseTo(0.5);
            expect(result.g).toBe(0);
            expect(result.b).toBeCloseTo(0.5);
        });

        it('clamps ratio to valid range', () => {
            const base: ColorRGB = { r: 1, g: 0, b: 0 };
            const blend: ColorRGB = { r: 0, g: 0, b: 1 };

            expect(mixColors(base, blend, -0.5)).toEqual(base);
            expect(mixColors(base, blend, 1.5)).toEqual(blend);
        });
    });

    describe('weightedColorMix', () => {
        it('mixes colors by weight', () => {
            const choices = [
                { color: { r: 1, g: 0, b: 0 }, weight: 1 },
                { color: { r: 0, g: 0, b: 1 }, weight: 1 },
            ];
            const fallback: ColorRGB = { r: 1, g: 1, b: 1 };
            const result = weightedColorMix(choices, fallback);

            expect(result.r).toBeCloseTo(0.5);
            expect(result.b).toBeCloseTo(0.5);
        });

        it('returns fallback when total weight is 0', () => {
            const choices = [
                { color: { r: 1, g: 0, b: 0 }, weight: 0 },
            ];
            const fallback: ColorRGB = { r: 1, g: 1, b: 1 };
            const result = weightedColorMix(choices, fallback);

            expect(result).toEqual(fallback);
        });

        it('handles higher weight on one color', () => {
            const choices = [
                { color: { r: 1, g: 0, b: 0 }, weight: 3 },
                { color: { r: 0, g: 0, b: 1 }, weight: 1 },
            ];
            const fallback: ColorRGB = { r: 1, g: 1, b: 1 };
            const result = weightedColorMix(choices, fallback);

            expect(result.r).toBeCloseTo(0.75);
            expect(result.b).toBeCloseTo(0.25);
        });
    });

    describe('colorDistance', () => {
        it('returns 0 for identical colors', () => {
            const color: ColorRGB = { r: 0.5, g: 0.5, b: 0.5 };
            expect(colorDistance(color, color)).toBe(0);
        });

        it('returns correct distance between red and blue', () => {
            const red: ColorRGB = { r: 1, g: 0, b: 0 };
            const blue: ColorRGB = { r: 0, g: 0, b: 1 };
            const distance = colorDistance(red, blue);
            expect(distance).toBeCloseTo(Math.sqrt(2));
        });

        it('returns correct distance between black and white', () => {
            const black: ColorRGB = { r: 0, g: 0, b: 0 };
            const white: ColorRGB = { r: 1, g: 1, b: 1 };
            const distance = colorDistance(black, white);
            expect(distance).toBeCloseTo(Math.sqrt(3));
        });
    });

    describe('colorsEqual', () => {
        it('returns true for identical colors', () => {
            const color: ColorRGB = { r: 0.5, g: 0.5, b: 0.5 };
            expect(colorsEqual(color, color)).toBe(true);
        });

        it('returns false for different colors', () => {
            const a: ColorRGB = { r: 1, g: 0, b: 0 };
            const b: ColorRGB = { r: 0, g: 0, b: 1 };
            expect(colorsEqual(a, b)).toBe(false);
        });

        it('uses epsilon for floating point comparison', () => {
            const a: ColorRGB = { r: 0.5, g: 0.5, b: 0.5 };
            const b: ColorRGB = { r: 0.5 + 1e-7, g: 0.5, b: 0.5 };
            expect(colorsEqual(a, b)).toBe(true);
        });
    });

    describe('hslToRgb', () => {
        it('converts red correctly (h=0)', () => {
            const red = hslToRgb(0, 100, 50);
            expect(red.r).toBeCloseTo(1);
            expect(red.g).toBeCloseTo(0);
            expect(red.b).toBeCloseTo(0);
        });

        it('converts green correctly (h=120)', () => {
            const green = hslToRgb(120, 100, 50);
            expect(green.r).toBeCloseTo(0);
            expect(green.g).toBeCloseTo(1);
            expect(green.b).toBeCloseTo(0);
        });

        it('converts blue correctly (h=240)', () => {
            const blue = hslToRgb(240, 100, 50);
            expect(blue.r).toBeCloseTo(0);
            expect(blue.g).toBeCloseTo(0);
            expect(blue.b).toBeCloseTo(1);
        });

        it('converts white correctly (s=0, l=100)', () => {
            const white = hslToRgb(0, 0, 100);
            expect(white.r).toBeCloseTo(1);
            expect(white.g).toBeCloseTo(1);
            expect(white.b).toBeCloseTo(1);
        });

        it('converts black correctly (l=0)', () => {
            const black = hslToRgb(0, 100, 0);
            expect(black.r).toBeCloseTo(0);
            expect(black.g).toBeCloseTo(0);
            expect(black.b).toBeCloseTo(0);
        });
    });

    describe('pickAccentColor', () => {
        it('returns a color different from primary and secondary', () => {
            const palette: SongPalette = {
                primaryName: 'red',
                secondaryName: 'blue',
                primary: { r: 1, g: 0, b: 0 },
                secondary: { r: 0, g: 0, b: 1 },
            };

            const accent = pickAccentColor(palette);
            expect(accent).toBeDefined();
            expect(colorsEqual(accent, palette.primary)).toBe(false);
            expect(colorsEqual(accent, palette.secondary)).toBe(false);
        });
    });

    describe('hashLightId', () => {
        it('returns deterministic values for the same id', () => {
            expect(hashLightId('moving_left')).toBe(hashLightId('moving_left'));
        });

        it('returns different values for different ids', () => {
            expect(hashLightId('moving1')).not.toBe(hashLightId('moving2'));
        });
    });

    describe('seededRandom', () => {
        it('returns deterministic values for the same seed', () => {
            expect(seededRandom(42)).toBeCloseTo(seededRandom(42));
        });

        it('returns values in the [0, 1) range', () => {
            const value = seededRandom(1234);
            expect(value).toBeGreaterThanOrEqual(0);
            expect(value).toBeLessThan(1);
        });
    });

    describe('varyColorPerLight', () => {
        const palette: SongPalette = {
            primaryName: 'red',
            secondaryName: 'blue',
            primary: { r: 1, g: 0, b: 0 },
            secondary: { r: 0, g: 0, b: 1 },
        };
        const baseColor = { r: 1, g: 0, b: 0 };

        it('returns base color when randomFactor is 0', () => {
            const result = varyColorPerLight(baseColor, palette, 'light1', 'left', 0, 1000);
            expect(result).toEqual(baseColor);
        });

        it('is deterministic for the same inputs', () => {
            const result1 = varyColorPerLight(baseColor, palette, 'light1', 'left', 50, 1000);
            const result2 = varyColorPerLight(baseColor, palette, 'light1', 'left', 50, 1000);
            expect(result1).toEqual(result2);
        });

        it('returns colors in the valid range', () => {
            const result = varyColorPerLight(baseColor, palette, 'light2', 'right', 75, 2000);
            expect(result.r).toBeGreaterThanOrEqual(0);
            expect(result.r).toBeLessThanOrEqual(1);
            expect(result.g).toBeGreaterThanOrEqual(0);
            expect(result.g).toBeLessThanOrEqual(1);
            expect(result.b).toBeGreaterThanOrEqual(0);
            expect(result.b).toBeLessThanOrEqual(1);
        });
    });

    describe('generateRandomPatternColor', () => {
        it('returns a valid color', () => {
            const palette: SongPalette = {
                primaryName: 'red',
                secondaryName: 'blue',
                primary: { r: 1, g: 0, b: 0 },
                secondary: { r: 0, g: 0, b: 1 },
            };

            const color = generateRandomPatternColor(palette, 0.5, 'wash');
            expect(color.r).toBeGreaterThanOrEqual(0);
            expect(color.r).toBeLessThanOrEqual(1);
            expect(color.g).toBeGreaterThanOrEqual(0);
            expect(color.g).toBeLessThanOrEqual(1);
            expect(color.b).toBeGreaterThanOrEqual(0);
            expect(color.b).toBeLessThanOrEqual(1);
        });
    });

    describe('palettesEqual', () => {
        it('returns true for identical palettes', () => {
            const palette: SongPalette = {
                primaryName: 'red',
                secondaryName: 'blue',
                primary: { r: 1, g: 0, b: 0 },
                secondary: { r: 0, g: 0, b: 1 },
            };
            expect(palettesEqual(palette, palette)).toBe(true);
        });

        it('returns false for different primary names', () => {
            const a: SongPalette = {
                primaryName: 'red',
                secondaryName: 'blue',
                primary: { r: 1, g: 0, b: 0 },
                secondary: { r: 0, g: 0, b: 1 },
            };
            const b: SongPalette = {
                primaryName: 'green',
                secondaryName: 'blue',
                primary: { r: 0, g: 1, b: 0 },
                secondary: { r: 0, g: 0, b: 1 },
            };
            expect(palettesEqual(a, b)).toBe(false);
        });
    });

    describe('easeOutCubic', () => {
        it('returns 0 for input 0', () => {
            expect(easeOutCubic(0)).toBe(0);
        });

        it('returns 1 for input 1', () => {
            expect(easeOutCubic(1)).toBe(1);
        });

        it('returns value > 0.5 for input 0.5 (ease out)', () => {
            expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
        });

        it('clamps input to 0-1 range', () => {
            expect(easeOutCubic(-0.5)).toBe(0);
            expect(easeOutCubic(1.5)).toBe(1);
        });
    });

    describe('easeInOutCubic', () => {
        it('returns 0 for input 0', () => {
            expect(easeInOutCubic(0)).toBe(0);
        });

        it('returns 1 for input 1', () => {
            expect(easeInOutCubic(1)).toBe(1);
        });

        it('returns 0.5 for input 0.5', () => {
            expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
        });
    });
});
