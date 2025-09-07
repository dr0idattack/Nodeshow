"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.ColorEngine = void 0;
const colorsys = __importStar(require("colorsys"));
class ColorEngine {
    current_palette = 'warm';
    favorite_color = 'blue';
    palette_change_time = 0;
    palette_duration = 120.0;
    color_cycle_position = 0.0;
    song_color_usage_chance = 0.65;
    song_color_chance_time = 0;
    song_color_chance_duration = 180.0;
    secondary_color_switch_time = 0;
    base_switch_duration = 2.2;
    current_switch_duration = 2.2;
    use_secondary_color = false;
    last_returned_color = null;
    last_color_context = null;
    color_change_time = Date.now() / 1000;
    same_color_count = 0;
    frame_count = 0;
    palettes;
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
    getComplementaryPalette() {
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
    getRainbowColors() {
        const colors = [];
        for (const hue of [0, 60, 120, 180, 240, 300]) {
            const { r, g, b } = colorsys.hsvToRgb({ h: hue, s: 100, v: 100 });
            colors.push({ r, g, b });
        }
        return colors;
    }
    getColorUsageStats() {
        return {
            song_color_usage_chance: `${(this.song_color_usage_chance * 100).toFixed(0)}%`,
            current_palette: this.current_palette,
            use_secondary_color: this.use_secondary_color,
            cache_efficiency: `${this.same_color_count} consecutive cached returns`,
            time_since_color_change: `${(Date.now() / 1000 - this.color_change_time).toFixed(1)}s ago`,
        };
    }
    colorNameToRgb(colorName) {
        const colors = {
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
    getComplementaryColor(rgb) {
        return { r: 255 - rgb.r, g: 255 - rgb.g, b: 255 - rgb.b };
    }
    blendColors(color1, color2, ratio) {
        return {
            r: Math.round(color1.r * (1 - ratio) + color2.r * ratio),
            g: Math.round(color1.g * (1 - ratio) + color2.g * ratio),
            b: Math.round(color1.b * (1 - ratio) + color2.b * ratio),
        };
    }
    setFavoriteColor(color) {
        this.favorite_color = color;
        if (this.palettes['complementary']) {
            this.palettes['complementary'].colors = this.getComplementaryPalette();
        }
    }
    choosePaletteForMusic(musicInfo) {
        const energy = musicInfo.current_level || 0.5;
        const is_quiet = musicInfo.is_quiet || false;
        if (is_quiet || energy < 0.3) {
            return 'cool';
        }
        else if (energy > 0.7) {
            return 'warm';
        }
        else {
            return Math.random() < 0.5 ? 'complementary' : 'rainbow';
        }
    }
    getColorForMusic(musicInfo, lightId) {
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
exports.ColorEngine = ColorEngine;
//# sourceMappingURL=ColorEngine.js.map