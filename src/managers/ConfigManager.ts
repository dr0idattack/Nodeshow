import * as fs from 'fs';
import * as path from 'path';

// Type definitions for our configuration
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
    songs: { [name: string]: Song };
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

export class ConfigManager {
    private configDir: string;
    private songsConfigPath: string;
    private settingsConfigPath: string;

    public songsConfig: SongsConfig;
    public settingsConfig: SettingsConfig;

    constructor(configDir: string = 'config') {
        this.configDir = configDir;
        if (!fs.existsSync(this.configDir)) {
            fs.mkdirSync(this.configDir);
        }

        this.songsConfigPath = path.join(this.configDir, 'songs.json');
        this.settingsConfigPath = path.join(this.configDir, 'settings.json');

        this.songsConfig = { songs: {} };
        this.settingsConfig = this.getDefaultSettings();

        this.loadConfigs();
    }

    private loadConfigs(): void {
        this.loadSongsConfig();
        this.loadSettingsConfig();
    }

    private loadSongsConfig(): void {
        if (fs.existsSync(this.songsConfigPath)) {
            try {
                const data = fs.readFileSync(this.songsConfigPath, 'utf-8');
                this.songsConfig = JSON.parse(data);
            } catch (e) {
                console.error(`Error loading songs config: ${e}`);
                this.createDefaultSongsConfig();
            }
        } else {
            this.createDefaultSongsConfig();
        }
    }

    private createDefaultSongsConfig(): void {
        this.songsConfig = {
            songs: {
                'Example Song 1': {
                    intensity: 180,
                    reactivity_mode: 'medium',
                    color_bias: 'blue',
                    video_path: '',
                    visualization_mode: 'none',
                    notes: 'Example song with medium reactivity',
                },
                'Example Song 2': {
                    intensity: 220,
                    reactivity_mode: 'very_reactive',
                    color_bias: 'red',
                    video_path: '',
                    visualization_mode: 'none',
                    notes: 'High energy song with very reactive mode',
                },
                'Chill Song': {
                    intensity: 120,
                    reactivity_mode: 'easy',
                    color_bias: 'purple',
                    video_path: '',
                    visualization_mode: 'none',
                    notes: 'Calm song with easy reactivity',
                },
            },
        };
        this.saveSongsConfig();
    }

    private loadSettingsConfig(): void {
        if (fs.existsSync(this.settingsConfigPath)) {
            try {
                const data = fs.readFileSync(this.settingsConfigPath, 'utf-8');
                this.settingsConfig = JSON.parse(data);
            } catch (e) {
                console.error(`Error loading settings config: ${e}`);
                this.createDefaultSettingsConfig();
            }
        } else {
            this.createDefaultSettingsConfig();
        }
    }

    private getDefaultSettings(): SettingsConfig {
        return {
            audio: {
                sample_rate: 44100,
                chunk_size: 1024,
                beat_threshold: 0.3,
                input_device: 'MacBook Pro Microphone',
            },
            dmx: {
                port: '/dev/tty.usbserial-*',
                simulate_mode: true,
                universe_size: 512,
            },
            video: {
                fullscreen_display: 2,
                video_directory: 'videos/',
                default_volume: 80,
            },
            ui: {
                theme: 'dark',
                update_rate_fps: 20,
                show_debug_info: true,
            },
        };
    }

    private createDefaultSettingsConfig(): void {
        this.settingsConfig = this.getDefaultSettings();
        this.saveSettingsConfig();
    }

    public getSongConfig(songName: string): Song | undefined {
        return this.songsConfig.songs[songName];
    }

    public getAllSongs(): { [name: string]: Song } {
        return this.songsConfig.songs;
    }

    public addSong(songName: string, config: Partial<Song>): boolean {
        const requiredFields: (keyof Song)[] = ['intensity', 'reactivity_mode', 'color_bias'];
        for (const field of requiredFields) {
            if (!(field in config)) {
                return false;
            }
        }

        if (config.intensity! < 0 || config.intensity! > 255) return false;
        if (!['easy', 'medium', 'very_reactive'].includes(config.reactivity_mode!)) return false;
        if (!this.getColorOptions().includes(config.color_bias!.toLowerCase())) return false;

        const newSong: Song = {
            intensity: config.intensity!,
            reactivity_mode: config.reactivity_mode!,
            color_bias: config.color_bias!,
            video_path: config.video_path || '',
            visualization_mode: config.visualization_mode || 'none',
            notes: config.notes || '',
            secondary_color_bias: config.secondary_color_bias || 'none',
        };

        this.songsConfig.songs[songName] = newSong;
        this.saveSongsConfig();
        return true;
    }

    public updateSong(songName: string, config: Partial<Song>): boolean {
        if (!this.songsConfig.songs[songName]) {
            return false;
        }
        this.songsConfig.songs[songName] = { ...this.songsConfig.songs[songName], ...config };
        this.saveSongsConfig();
        return true;
    }

    public deleteSong(songName: string): boolean {
        if (this.songsConfig.songs[songName]) {
            delete this.songsConfig.songs[songName];
            this.saveSongsConfig();
            return true;
        }
        return false;
    }

    public getSetting<T extends keyof SettingsConfig, K extends keyof SettingsConfig[T]>(
        category: T,
        key: K,
    ): SettingsConfig[T][K] {
        return this.settingsConfig[category][key];
    }

    public updateSetting<T extends keyof SettingsConfig, K extends keyof SettingsConfig[T]>(
        category: T,
        key: K,
        value: SettingsConfig[T][K],
    ): void {
        this.settingsConfig[category][key] = value;
        this.saveSettingsConfig();
    }

    public getColorOptions(): string[] {
        return ['red', 'green', 'blue', 'purple', 'white', 'yellow', 'orange', 'pink'];
    }

    public getReactivityOptions(): Array<'easy' | 'medium' | 'very_reactive'> {
        return ['easy', 'medium', 'very_reactive'];
    }

    private saveSongsConfig(): void {
        try {
            const data = JSON.stringify(this.songsConfig, null, 2);
            fs.writeFileSync(this.songsConfigPath, data, 'utf-8');
        } catch (e) {
            console.error(`Error saving songs config: ${e}`);
        }
    }

    private saveSettingsConfig(): void {
        try {
            const data = JSON.stringify(this.settingsConfig, null, 2);
            fs.writeFileSync(this.settingsConfigPath, data, 'utf-8');
        } catch (e) {
            console.error(`Error saving settings config: ${e}`);
        }
    }

    public exportConfig(exportPath: string): boolean {
        try {
            const combinedConfig = {
                songs: this.songsConfig,
                settings: this.settingsConfig,
                export_timestamp: Date.now(),
            };
            const data = JSON.stringify(combinedConfig, null, 2);
            fs.writeFileSync(exportPath, data, 'utf-8');
            return true;
        } catch (e) {
            console.error(`Error exporting config: ${e}`);
            return false;
        }
    }

    public importConfig(importPath: string): boolean {
        try {
            const data = fs.readFileSync(importPath, 'utf-8');
            const importedConfig = JSON.parse(data);

            if (importedConfig.songs) {
                this.songsConfig = importedConfig.songs;
                this.saveSongsConfig();
            }
            if (importedConfig.settings) {
                this.settingsConfig = importedConfig.settings;
                this.saveSettingsConfig();
            }
            return true;
        } catch (e) {
            console.error(`Error importing config: ${e}`);
            return false;
        }
    }

    public validateSongConfig(config: Partial<Song>): string[] {
        const errors: string[] = [];
        const requiredFields: (keyof Song)[] = ['intensity', 'reactivity_mode', 'color_bias'];

        for (const field of requiredFields) {
            if (!(field in config)) {
                errors.push(`Missing required field: ${field}`);
            }
        }

        if ('intensity' in config && (config.intensity! < 0 || config.intensity! > 255)) {
            errors.push('Intensity must be between 0 and 255');
        }
        if ('reactivity_mode' in config && !this.getReactivityOptions().includes(config.reactivity_mode!)) {
            errors.push(`Invalid reactivity mode: ${config.reactivity_mode}`);
        }
        if ('color_bias' in config && !this.getColorOptions().includes(config.color_bias!.toLowerCase())) {
            errors.push(`Invalid color bias: ${config.color_bias}`);
        }
        if (config.video_path && !fs.existsSync(config.video_path)) {
            errors.push(`Video file not found: ${config.video_path}`);
        }

        return errors;
    }

    public get settings(): SettingsConfig {
        return this.settingsConfig;
    }

    public saveSettings(): void {
        this.saveSettingsConfig();
    }
}
