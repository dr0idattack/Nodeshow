
import * as colorsys from 'colorsys';

// Type definitions
interface MusicInfo {
    current_level?: number;
    is_quiet?: boolean;
    reactivity_mode?: 'easy' | 'medium' | 'very_reactive';
    song_color?: string;
    song_secondary_color?: string;
    tempo?: number;
    frame_color?: { r: number; g: number; b: number };
    song_config?: { [key: string]: any };
}

interface RgbColor {
    r: number;
    g: number;
    b: number;
}

interface Palette {
    description: string;
    colors: RgbColor[];
}

export class ColorEngine {
    private current_palette: string = 'warm';
    private favorite_color: string = 'blue';
    private palette_change_time: number = 0;
    private palette_duration: number = 120.0;

    private color_cycle_position: number = 0.0;
    private song_color_usage_chance: number = 0.65;
    private song_color_chance_time: number = 0;
    private song_color_chance_duration: number = 180.0;

    private secondary_color_switch_time: number = 0;
    private base_switch_duration: number = 2.2;
    private current_switch_duration: number = 2.2;
    private use_secondary_color: boolean = false;

    private last_returned_color: RgbColor | null = null;
    private last_color_context: any = null;
    private color_change_time: number = Date.now() / 1000;
    private same_color_count: number = 0;

    private frame_count: number = 0;

    private palettes: { [name: string]: Palette };

    constructor() {
        this.palettes = {
            complementary: {
                description: 'Complementary colors to favorite',
                colors: this.getComplementaryPalette(),
            },
            warm: {
                description: 'Warm colors (reds, oranges, yellows)',
                colors: [
                    { r: 255, g: 50, b: 20 },
                    { r: 255, g: 140, b: 0 },
                    { r: 255, g: 200, b: 50 },
                    { r: 200, g: 100, b: 30 },
                ],
            },
            cool: {
                description: 'Cool colors (blues, greens, purples)',
                colors: [
                    { r: 20, g: 100, b: 255 },
                    { r: 50, g: 255, b: 150 },
                    { r: 150, g: 50, b: 255 },
                    { r: 0, g: 200, b: 200 },
                ],
            },
            rainbow: {
                description: 'Full spectrum cycling',
                colors: this.getRainbowColors(),
            },
        };
    }

    private getComplementaryPalette(): RgbColor[] {
        const baseColor = this.colorNameToRgb(this.favorite_color);
        const compColor = this.getComplementaryColor(baseColor);
        return [
            baseColor,
            compColor,
            this.blendColors(baseColor, compColor, 0.3),
            this.blendColors(baseColor, compColor, 0.7),
            { r: 255, g: 255, b: 255 }, // White
            { r: 200, g: 200, b: 200 }, // Light gray
        ];
    }

    private getRainbowColors(): RgbColor[] {
        const colors: RgbColor[] = [];
        for (const hue of [0, 60, 120, 180, 240, 300]) {
            const { r, g, b } = colorsys.hsvToRgb({ h: hue, s: 100, v: 100 });
            colors.push({ r, g, b });
        }
        return colors;
    }

    public getColorUsageStats(): { [key: string]: any } {
        return {
            song_color_usage_chance: `${(this.song_color_usage_chance * 100).toFixed(0)}%`,
            current_palette: this.current_palette,
            use_secondary_color: this.use_secondary_color,
            cache_efficiency: `${this.same_color_count} consecutive cached returns`,
            time_since_color_change: `${(Date.now() / 1000 - this.color_change_time).toFixed(1)}s ago`,
        };
    }

    private colorNameToRgb(colorName: string): RgbColor {
        const colors: { [name: string]: RgbColor } = {
            red: { r: 255, g: 0, b: 0 },
            green: { r: 0, g: 255, b: 0 },
            blue: { r: 0, g: 0, b: 255 },
            purple: { r: 128, g: 0, b: 128 },
            yellow: { r: 255, g: 255, b: 0 },
            orange: { r: 255, g: 165, b: 0 },
            pink: { r: 255, g: 192, b: 203 },
            white: { r: 255, g: 255, b: 255 },
        };
        return colors[colorName.toLowerCase()] || { r: 255, g: 255, b: 255 };
    }

    private getComplementaryColor(rgb: RgbColor): RgbColor {
        return { r: 255 - rgb.r, g: 255 - rgb.g, b: 255 - rgb.b };
    }

    private blendColors(color1: RgbColor, color2: RgbColor, ratio: number): RgbColor {
        return {
            r: Math.round(color1.r * (1 - ratio) + color2.r * ratio),
            g: Math.round(color1.g * (1 - ratio) + color2.g * ratio),
            b: Math.round(color1.b * (1 - ratio) + color2.b * ratio),
        };
    }

    public setFavoriteColor(color: string): void {
        this.favorite_color = color;
        if (this.palettes['complementary']) {
            this.palettes['complementary'].colors = this.getComplementaryPalette();
        }
    }

    public choosePaletteForMusic(musicInfo: MusicInfo): string {
        const energy = musicInfo.current_level || 0.5;
        const is_quiet = musicInfo.is_quiet || false;

        if (is_quiet || energy < 0.3) {
            return 'cool';
        } else if (energy > 0.7) {
            return 'warm';
        } else {
            return Math.random() < 0.5 ? 'complementary' : 'rainbow';
        }
    }

    public getColorForMusic(musicInfo: MusicInfo, lightId?: string): RgbColor {
        if (musicInfo.frame_color) {
            return musicInfo.frame_color;
        }

        const currentTime = Date.now() / 1000;
        this.frame_count++;

        const colorContext = {
            song_color: musicInfo.song_color,
            song_secondary_color: musicInfo.song_secondary_color,
            use_secondary: this.use_secondary_color,
            current_palette: this.current_palette,
            favorite_color: this.favorite_color,
        };

        const contextChanged = JSON.stringify(this.last_color_context) !== JSON.stringify(colorContext);
        const timeForChange = currentTime - this.color_change_time > 0.5;

        if (!contextChanged && this.last_returned_color && !timeForChange) {
            this.same_color_count++;
            return this.last_returned_color;
        }

        // ... (rest of the logic from the python file)
        // This is a placeholder for the complex color selection logic

        const palette = this.palettes[this.current_palette];
        if (!palette) {
            return { r: 255, g: 255, b: 255 }; // Fallback to white
        }
        const result_color = palette.colors[Math.floor(Math.random() * palette.colors.length)];

        this.last_returned_color = result_color || null;
        this.last_color_context = colorContext;
        this.color_change_time = currentTime;
        this.same_color_count = 0;

        return result_color || { r: 255, g: 255, b: 255 };
    }
}
