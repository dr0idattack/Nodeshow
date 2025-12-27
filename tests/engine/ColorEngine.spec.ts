import { describe, expect, it, vi } from 'vitest';
import { ColorEngine } from '../../src/engine/ColorEngine';

describe('ColorEngine', () => {
    it('selects cool palette for quiet or low-energy tracks', () => {
        const engine = new ColorEngine();
        expect(engine.choosePaletteForMusic({ current_level: 0.1, is_quiet: true })).toBe('cool');
        expect(engine.choosePaletteForMusic({ current_level: 0.2 })).toBe('cool');
    });

    it('selects warm palette for high-energy tracks', () => {
        const engine = new ColorEngine();
        expect(engine.choosePaletteForMusic({ current_level: 0.9 })).toBe('warm');
    });

    it('returns configured song colors when random mixing is disabled', () => {
        const engine = new ColorEngine();
        const color = engine.getColorForMusic({
            song_color: 'red',
            song_secondary_color: 'blue',
            song_config: { random_color_percentage: 0 },
        });
        expect(color).toEqual({ r: 255, g: 0, b: 0 });
    });

    it('uses palette colors when random mixing is enabled', () => {
        const engine = new ColorEngine();
        (engine as any).current_palette = 'cool';
        const randomSpy = vi.spyOn(Math, 'random');
        randomSpy.mockReturnValueOnce(0).mockReturnValueOnce(0);

        const color = engine.getColorForMusic({
            song_color: 'red',
            song_secondary_color: 'blue',
            song_config: { random_color_percentage: 100 },
        });

        expect(color).toEqual({ r: 20, g: 100, b: 255 });
        randomSpy.mockRestore();
    });

    it('returns secondary color directly when provided', () => {
        const engine = new ColorEngine();
        const color = engine.getSecondaryColorForMusic({
            song_secondary_color: 'green',
        });
        expect(color).toEqual({ r: 0, g: 255, b: 0 });
    });

    it('falls back to complementary colors when no secondary is configured', () => {
        const engine = new ColorEngine();
        const color = engine.getSecondaryColorForMusic({
            frame_color: { r: 10, g: 20, b: 30 },
        });
        expect(color).toEqual({ r: 245, g: 235, b: 225 });
    });
});
