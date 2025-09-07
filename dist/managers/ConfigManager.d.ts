interface Song {
    intensity: number;
    reactivity_mode: 'easy' | 'medium' | 'very_reactive';
    color_bias: string;
    video_path: string;
    visualization_mode: string;
    notes: string;
    secondary_color_bias?: string;
}
interface SongsConfig {
    songs: {
        [name: string]: Song;
    };
}
interface SettingsConfig {
    audio: {
        sample_rate: number;
        chunk_size: number;
        beat_threshold: number;
        input_device: string;
    };
    dmx: {
        port: string;
        simulate_mode: boolean;
        universe_size: number;
    };
    video: {
        fullscreen_display: number;
        video_directory: string;
        default_volume: number;
    };
    ui: {
        theme: string;
        update_rate_fps: number;
        show_debug_info: boolean;
    };
}
export declare class ConfigManager {
    private configDir;
    private songsConfigPath;
    private settingsConfigPath;
    songsConfig: SongsConfig;
    settingsConfig: SettingsConfig;
    constructor(configDir?: string);
    private loadConfigs;
    private loadSongsConfig;
    private createDefaultSongsConfig;
    private loadSettingsConfig;
    private getDefaultSettings;
    private createDefaultSettingsConfig;
    getSongConfig(songName: string): Song | undefined;
    getAllSongs(): {
        [name: string]: Song;
    };
    addSong(songName: string, config: Partial<Song>): boolean;
    updateSong(songName: string, config: Partial<Song>): boolean;
    deleteSong(songName: string): boolean;
    getSetting<T extends keyof SettingsConfig, K extends keyof SettingsConfig[T]>(category: T, key: K): SettingsConfig[T][K];
    updateSetting<T extends keyof SettingsConfig, K extends keyof SettingsConfig[T]>(category: T, key: K, value: SettingsConfig[T][K]): void;
    getColorOptions(): string[];
    getReactivityOptions(): Array<'easy' | 'medium' | 'very_reactive'>;
    private saveSongsConfig;
    private saveSettingsConfig;
    exportConfig(exportPath: string): boolean;
    importConfig(importPath: string): boolean;
    validateSongConfig(config: Partial<Song>): string[];
    get settings(): SettingsConfig;
    saveSettings(): void;
}
export {};
//# sourceMappingURL=ConfigManager.d.ts.map