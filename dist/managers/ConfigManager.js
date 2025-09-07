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
exports.ConfigManager = void 0;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
class ConfigManager {
    configDir;
    songsConfigPath;
    settingsConfigPath;
    songsConfig;
    settingsConfig;
    constructor(configDir = 'config') {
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
    loadConfigs() {
        this.loadSongsConfig();
        this.loadSettingsConfig();
    }
    loadSongsConfig() {
        if (fs.existsSync(this.songsConfigPath)) {
            try {
                const data = fs.readFileSync(this.songsConfigPath, 'utf-8');
                this.songsConfig = JSON.parse(data);
            }
            catch (e) {
                console.error(`Error loading songs config: ${e}`);
                this.createDefaultSongsConfig();
            }
        }
        else {
            this.createDefaultSongsConfig();
        }
    }
    createDefaultSongsConfig() {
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
    loadSettingsConfig() {
        if (fs.existsSync(this.settingsConfigPath)) {
            try {
                const data = fs.readFileSync(this.settingsConfigPath, 'utf-8');
                this.settingsConfig = JSON.parse(data);
            }
            catch (e) {
                console.error(`Error loading settings config: ${e}`);
                this.createDefaultSettingsConfig();
            }
        }
        else {
            this.createDefaultSettingsConfig();
        }
    }
    getDefaultSettings() {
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
    createDefaultSettingsConfig() {
        this.settingsConfig = this.getDefaultSettings();
        this.saveSettingsConfig();
    }
    getSongConfig(songName) {
        return this.songsConfig.songs[songName];
    }
    getAllSongs() {
        return this.songsConfig.songs;
    }
    addSong(songName, config) {
        const requiredFields = ['intensity', 'reactivity_mode', 'color_bias'];
        for (const field of requiredFields) {
            if (!(field in config)) {
                return false;
            }
        }
        if (config.intensity < 0 || config.intensity > 255)
            return false;
        if (!['easy', 'medium', 'very_reactive'].includes(config.reactivity_mode))
            return false;
        if (!this.getColorOptions().includes(config.color_bias.toLowerCase()))
            return false;
        const newSong = {
            intensity: config.intensity,
            reactivity_mode: config.reactivity_mode,
            color_bias: config.color_bias,
            video_path: config.video_path || '',
            visualization_mode: config.visualization_mode || 'none',
            notes: config.notes || '',
            secondary_color_bias: config.secondary_color_bias || 'none',
        };
        this.songsConfig.songs[songName] = newSong;
        this.saveSongsConfig();
        return true;
    }
    updateSong(songName, config) {
        if (!this.songsConfig.songs[songName]) {
            return false;
        }
        this.songsConfig.songs[songName] = { ...this.songsConfig.songs[songName], ...config };
        this.saveSongsConfig();
        return true;
    }
    deleteSong(songName) {
        if (this.songsConfig.songs[songName]) {
            delete this.songsConfig.songs[songName];
            this.saveSongsConfig();
            return true;
        }
        return false;
    }
    getSetting(category, key) {
        return this.settingsConfig[category][key];
    }
    updateSetting(category, key, value) {
        this.settingsConfig[category][key] = value;
        this.saveSettingsConfig();
    }
    getColorOptions() {
        return ['red', 'green', 'blue', 'purple', 'white', 'yellow', 'orange', 'pink'];
    }
    getReactivityOptions() {
        return ['easy', 'medium', 'very_reactive'];
    }
    saveSongsConfig() {
        try {
            const data = JSON.stringify(this.songsConfig, null, 2);
            fs.writeFileSync(this.songsConfigPath, data, 'utf-8');
        }
        catch (e) {
            console.error(`Error saving songs config: ${e}`);
        }
    }
    saveSettingsConfig() {
        try {
            const data = JSON.stringify(this.settingsConfig, null, 2);
            fs.writeFileSync(this.settingsConfigPath, data, 'utf-8');
        }
        catch (e) {
            console.error(`Error saving settings config: ${e}`);
        }
    }
    exportConfig(exportPath) {
        try {
            const combinedConfig = {
                songs: this.songsConfig,
                settings: this.settingsConfig,
                export_timestamp: Date.now(),
            };
            const data = JSON.stringify(combinedConfig, null, 2);
            fs.writeFileSync(exportPath, data, 'utf-8');
            return true;
        }
        catch (e) {
            console.error(`Error exporting config: ${e}`);
            return false;
        }
    }
    importConfig(importPath) {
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
        }
        catch (e) {
            console.error(`Error importing config: ${e}`);
            return false;
        }
    }
    validateSongConfig(config) {
        const errors = [];
        const requiredFields = ['intensity', 'reactivity_mode', 'color_bias'];
        for (const field of requiredFields) {
            if (!(field in config)) {
                errors.push(`Missing required field: ${field}`);
            }
        }
        if ('intensity' in config && (config.intensity < 0 || config.intensity > 255)) {
            errors.push('Intensity must be between 0 and 255');
        }
        if ('reactivity_mode' in config && !this.getReactivityOptions().includes(config.reactivity_mode)) {
            errors.push(`Invalid reactivity mode: ${config.reactivity_mode}`);
        }
        if ('color_bias' in config && !this.getColorOptions().includes(config.color_bias.toLowerCase())) {
            errors.push(`Invalid color bias: ${config.color_bias}`);
        }
        if (config.video_path && !fs.existsSync(config.video_path)) {
            errors.push(`Video file not found: ${config.video_path}`);
        }
        return errors;
    }
    get settings() {
        return this.settingsConfig;
    }
    saveSettings() {
        this.saveSettingsConfig();
    }
}
exports.ConfigManager = ConfigManager;
//# sourceMappingURL=ConfigManager.js.map