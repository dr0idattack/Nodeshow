interface MusicInfo {
    current_level?: number;
    is_quiet?: boolean;
    reactivity_mode?: 'easy' | 'medium' | 'very_reactive';
    song_color?: string;
    song_secondary_color?: string;
    tempo?: number;
    frame_color?: {
        r: number;
        g: number;
        b: number;
    };
    song_config?: {
        [key: string]: any;
    };
}
interface RgbColor {
    r: number;
    g: number;
    b: number;
}
export declare class ColorEngine {
    private current_palette;
    private favorite_color;
    private palette_change_time;
    private palette_duration;
    private color_cycle_position;
    private song_color_usage_chance;
    private song_color_chance_time;
    private song_color_chance_duration;
    private secondary_color_switch_time;
    private base_switch_duration;
    private current_switch_duration;
    private use_secondary_color;
    private last_returned_color;
    private last_color_context;
    private color_change_time;
    private same_color_count;
    private frame_count;
    private palettes;
    constructor();
    private getComplementaryPalette;
    private getRainbowColors;
    getColorUsageStats(): {
        [key: string]: any;
    };
    private colorNameToRgb;
    private getComplementaryColor;
    private blendColors;
    setFavoriteColor(color: string): void;
    choosePaletteForMusic(musicInfo: MusicInfo): string;
    getColorForMusic(musicInfo: MusicInfo, lightId?: string): RgbColor;
}
export {};
//# sourceMappingURL=ColorEngine.d.ts.map