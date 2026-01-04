import { app, BrowserWindow, ipcMain, screen } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { AudioEventDetector, type AudioEventType, type EventThresholds } from './audio/AudioEventDetector';
import { AudioService } from './services/AudioService';
import { LightShowService } from './services/LightShowService';
import { VideoPlayerService } from './services/VideoPlayerService';

let audioService: AudioService | null = null;
let lightShowService: LightShowService | null = null;
let videoPlayerService: VideoPlayerService | null = null;
let audioEventDetector: AudioEventDetector | null = null;
let visualizationWindow: BrowserWindow | null = null;
let mainWindow: BrowserWindow | null = null;
const envAudioIntelligenceSetting = process.env.NODE_SHOW_AUDIO_INTELLIGENCE;
const audioEventLogCooldownMs = 1500;
const lastAudioEventLogTimes: Record<string, number> = {};

type AudioIntelligenceConfig = {
    enabled?: boolean;
    modelPath?: string;
    thresholds?: Partial<EventThresholds>;
    enabledEvents?: AudioEventType[];
    inferenceIntervalMs?: number;
};

const audioIntelligenceEventTypes: AudioEventType[] = [
    'siren',
    'vocal_start',
    'vocal_end',
    'bass_drop',
    'build_up',
    'applause',
    'impact',
    'silence',
    'genre_change',
];

function loadAudioIntelligenceConfig(appPath: string): AudioIntelligenceConfig | null {
    const settingsPath = path.join(appPath, 'config', 'settings.json');
    if (!fs.existsSync(settingsPath)) {
        return null;
    }

    try {
        const settings = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
        const aiConfig = settings?.audio_intelligence;
        if (!aiConfig || typeof aiConfig !== 'object') {
            return null;
        }

        const parsed: AudioIntelligenceConfig = {};

        if (typeof aiConfig.enabled === 'boolean') {
            parsed.enabled = aiConfig.enabled;
        }

        if (typeof aiConfig.model_path === 'string' && aiConfig.model_path.trim().length > 0) {
            const rawPath = aiConfig.model_path.trim();
            parsed.modelPath = path.isAbsolute(rawPath) ? rawPath : path.resolve(appPath, rawPath);
        }

        if (typeof aiConfig.inference_interval_ms === 'number' && Number.isFinite(aiConfig.inference_interval_ms)) {
            parsed.inferenceIntervalMs = Math.max(100, aiConfig.inference_interval_ms);
        }

        if (Array.isArray(aiConfig.enabled_events)) {
            const allowed = new Set(audioIntelligenceEventTypes);
            parsed.enabledEvents = aiConfig.enabled_events.filter(
                (event: unknown): event is AudioEventType =>
                    typeof event === 'string' && allowed.has(event as AudioEventType),
            );
        }

        if (aiConfig.thresholds && typeof aiConfig.thresholds === 'object') {
            const thresholds: Partial<EventThresholds> = {};
            const {
                siren_confidence,
                vocal_confidence,
                applause_confidence,
                impact_confidence,
                bass_drop_multiplier,
                build_up_duration,
                silence_threshold,
                silence_duration,
            } = aiConfig.thresholds as Record<string, unknown>;

            if (typeof siren_confidence === 'number' && Number.isFinite(siren_confidence)) {
                thresholds.sirenConfidence = siren_confidence;
            }
            if (typeof vocal_confidence === 'number' && Number.isFinite(vocal_confidence)) {
                thresholds.vocalConfidence = vocal_confidence;
            }
            if (typeof applause_confidence === 'number' && Number.isFinite(applause_confidence)) {
                thresholds.applauseConfidence = applause_confidence;
            }
            if (typeof impact_confidence === 'number' && Number.isFinite(impact_confidence)) {
                thresholds.impactConfidence = impact_confidence;
            }
            if (typeof bass_drop_multiplier === 'number' && Number.isFinite(bass_drop_multiplier)) {
                thresholds.bassDropMultiplier = bass_drop_multiplier;
            }
            if (typeof build_up_duration === 'number' && Number.isFinite(build_up_duration)) {
                thresholds.buildUpDuration = build_up_duration;
            }
            if (typeof silence_threshold === 'number' && Number.isFinite(silence_threshold)) {
                thresholds.silenceThreshold = silence_threshold;
            }
            if (typeof silence_duration === 'number' && Number.isFinite(silence_duration)) {
                thresholds.silenceDuration = silence_duration;
            }

            if (Object.keys(thresholds).length > 0) {
                parsed.thresholds = thresholds;
            }
        }

        return parsed;
    } catch (error) {
        console.error('Main: Failed to load audio intelligence config:', error);
        return null;
    }
}

function resolveAudioIntelligenceEnabled(config: AudioIntelligenceConfig | null): boolean {
    if (envAudioIntelligenceSetting === '1') {
        return true;
    }
    if (envAudioIntelligenceSetting === '0') {
        return false;
    }
    return config?.enabled ?? false;
}

function createWindow() {
    const preloadPath = path.join(__dirname, 'preload.js');

    mainWindow = new BrowserWindow({
        width: 1500,
        height: 1000,
        minWidth: 1300,
        minHeight: 800,
        title: 'NodeShow - Professional Light Show Control',
        titleBarStyle: 'default',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: preloadPath,
            webSecurity: false,
            allowRunningInsecureContent: true,
            experimentalFeatures: true,
        },
        show: false,
    });

    mainWindow.loadFile('index.html').catch((error) => {
        console.error('Main: Failed to load index.html:', error);
    });

    mainWindow.once('ready-to-show', async () => {
        mainWindow.show();
        if (!app.isPackaged && process.env.NODE_SHOW_DEVTOOLS === '1') {
            mainWindow.webContents.openDevTools();
        }

        audioService = new AudioService(mainWindow);
        lightShowService = new LightShowService();
        lightShowService.start();
        videoPlayerService = new VideoPlayerService();

        const aiConfig = loadAudioIntelligenceConfig(app.getAppPath());
        const aiEnabled = resolveAudioIntelligenceEnabled(aiConfig);
        if (aiEnabled) {
            const modelPath = process.env.NODE_SHOW_YAMNET_MODEL_URL || aiConfig?.modelPath;
            if (!modelPath) {
                console.error(
                    'Main: Audio intelligence enabled but no model path configured (NODE_SHOW_YAMNET_MODEL_URL or settings.json audio_intelligence.model_path).',
                );
            } else {
                audioEventDetector = new AudioEventDetector({
                    modelPath,
                    thresholds: aiConfig?.thresholds,
                    enabledEvents: aiConfig?.enabledEvents,
                    inferenceIntervalMs: aiConfig?.inferenceIntervalMs,
                });
                try {
                    await audioEventDetector.initialize();
                } catch (error) {
                    console.error('Main: Failed to initialize audio event detector:', error);
                    audioEventDetector = null;
                }
            }
        }
    });

    mainWindow.on('close', (event) => {
        if (audioService) {
            audioService.cleanup();
            audioService = null;
        }

        if (lightShowService) {
            lightShowService.stop();
            lightShowService = null;
        }

        if (videoPlayerService) {
            videoPlayerService.stop();
            videoPlayerService = null;
        }

        if (audioEventDetector) {
            audioEventDetector.dispose();
            audioEventDetector = null;
        }

        if (visualizationWindow) {
            visualizationWindow.destroy();
            visualizationWindow = null;
        }
    });

    // Handle window closed
    mainWindow.on('closed', () => {
        // Dereference the window object
        mainWindow = null;

        // Quit the application
        app.quit();
    });
}

// This method will be called when Electron has finished initialization
app.whenReady().then(() => {
    // Intercept console.log to filter out DMX buffer messages
    const originalWrite = process.stdout.write;
    process.stdout.write = (...args: any[]) => {
        const message = args[0];
        if (typeof message === 'string' && message.startsWith('<Buffer')) {
            return true; // Suppress the message
        }
        return originalWrite.apply(process.stdout, args);
    };

    createWindow();
});

app.on('window-all-closed', () => {
    // Cleanup AudioService
    if (audioService) {
        audioService.cleanup();
        audioService = null;
    }

    // Stop LightShowService
    if (lightShowService) {
        lightShowService.stop();
        lightShowService = null;
    }

    // Stop VideoPlayerService
    if (videoPlayerService) {
        videoPlayerService.stop();
        videoPlayerService = null;
    }

    if (audioEventDetector) {
        audioEventDetector.dispose();
        audioEventDetector = null;
    }

    // Always quit the application when all windows are closed
    app.quit();
});

app.on('activate', () => {
    // On macOS re-create window when dock icon is clicked
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});

function createVisualizationWindow() {
    const displays = screen.getAllDisplays();
    const primaryDisplay = screen.getPrimaryDisplay();
    let targetDisplay = displays.find((display) => display.id !== primaryDisplay.id);

    if (!targetDisplay) {
        targetDisplay = primaryDisplay;
    }

    const { x, y, width, height } = targetDisplay.bounds;

    visualizationWindow = new BrowserWindow({
        x: x,
        y: y,
        width: width,
        height: height,
        fullscreen: true,
        frame: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.js'),
            webSecurity: false,
            allowRunningInsecureContent: true,
            experimentalFeatures: true,
        },
    });

    visualizationWindow.loadFile('visualization.html').catch((error) => {
        console.error('Main: Failed to load visualization.html:', error);
    });

    visualizationWindow.on('closed', () => {
        visualizationWindow = null;
    });

    return visualizationWindow;
}

app.on('web-contents-created', (event, contents) => {
    contents.session.setPermissionRequestHandler((webContents, permission, callback) => {
        callback(permission === 'media');
    });
});

// Handle IPC communications for backend integration
ipcMain.handle('get-audio-data', async () => {
    // This will be implemented to get real-time audio data
    return { level: 0, bands: { bass: 0, mid: 0, treble: 0 } };
});

ipcMain.on('audio-data-from-renderer', (event, audioData) => {
    let visualizationSnapshot = null;
    // Apply conservative audio gain boost (2x amplification)
    const gainBoost = 2;

    // Reduced debug logging - audio data received

    if (lightShowService && audioData) {
        const musicData = {
            tempo: audioData.tempo || 120,
            energy: Math.min(1, (audioData.energy || audioData.current_level || 0) * gainBoost),
            frequencies: {
                bass: Math.min(1, (audioData.frequencies?.bass || audioData.bass || 0) * gainBoost),
                mid: Math.min(1, (audioData.frequencies?.mid || audioData.mid || 0) * gainBoost),
                treble: Math.min(1, (audioData.frequencies?.treble || audioData.treble || 0) * gainBoost),
            },
            beat_detected: audioData.beat_detected || audioData.beat || false,
            confidence: audioData.confidence || 0,
            current_level: audioData.current_level || audioData.level || 0,
        };

        lightShowService.updateAudioData(musicData);
        visualizationSnapshot = lightShowService.getVisualizationSnapshot();

        if (audioEventDetector && audioData?.time_data) {
            const timeData = audioData.time_data as ArrayLike<number>;
            const samples = AudioEventDetector.decodeTimeData(timeData);
            const sampleRate = audioData.sample_rate ?? 44100;
            audioEventDetector
                .processFrame({
                    samples,
                    sampleRate,
                    timestamp: Date.now(),
                    energy: musicData.energy,
                    frequencies: musicData.frequencies,
                })
                .then((events) => {
                    if (events.length > 0 && lightShowService) {
                        lightShowService.updateAudioEvents(events);
                        const now = Date.now();
                        for (const detectedEvent of events) {
                            const lastLogged = lastAudioEventLogTimes[detectedEvent.type] ?? 0;
                            if (now - lastLogged < audioEventLogCooldownMs) {
                                continue;
                            }
                            lastAudioEventLogTimes[detectedEvent.type] = now;
                            console.log(
                                `[AI EVENT] type=${detectedEvent.type} confidence=${detectedEvent.confidence.toFixed(2)}`,
                            );
                        }
                    }
                })
                .catch((error) => {
                    console.error('Main: Audio event detection failed:', error);
                });
        }
    }

    if (visualizationWindow) {
        const frequencyData = audioData.frequencies || {};
        const audioPayload = {
            level: Math.min(1, (audioData.current_level ?? audioData.level ?? 0) * gainBoost),
            bass: Math.min(1, (frequencyData.bass ?? audioData.bass ?? 0) * gainBoost),
            mid: Math.min(1, (frequencyData.mid ?? audioData.mid ?? 0) * gainBoost),
            treble: Math.min(1, (frequencyData.treble ?? audioData.treble ?? 0) * gainBoost),
            beat: audioData.beat_detected ?? audioData.beat ?? false,
            tempo: audioData.tempo ?? 120,
            energy: Math.min(1, (audioData.energy ?? audioData.current_level ?? 0) * gainBoost),
            confidence: audioData.confidence ?? 0,
        };

        visualizationWindow.webContents.send('audio-data-update', {
            audio: audioPayload,
            visualization: visualizationSnapshot,
        });
    }
});

ipcMain.handle('set-lighting-effect', async (event, effectName) => {
    return { success: true };
});

ipcMain.handle('set-reactivity-mode', async (event, mode) => {
    return { success: true };
});

ipcMain.handle('create-visualization-window', async () => {
    try {
        if (!visualizationWindow) {
            createVisualizationWindow();
            return { success: true, message: 'Visualization window created' };
        } else {
            return { success: false, message: 'Visualization window already exists' };
        }
    } catch (error) {
        console.error('Failed to create visualization window:', error);
        return { success: false, message: error.message };
    }
});

ipcMain.handle('close-visualization-window', async () => {
    try {
        if (visualizationWindow) {
            visualizationWindow.close();
            visualizationWindow = null;
            return { success: true, message: 'Visualization window closed' };
        } else {
            return { success: false, message: 'No visualization window to close' };
        }
    } catch (error) {
        console.error('Failed to close visualization window:', error);
        return { success: false, message: error.message };
    }
});

ipcMain.handle('toggle-visualization-window', async () => {
    try {
        if (visualizationWindow) {
            visualizationWindow.close();
            visualizationWindow = null;
            return { success: true, message: 'Visualization window closed' };
        } else {
            createVisualizationWindow();
            return { success: true, message: 'Visualization window created' };
        }
    } catch (error) {
        console.error('Failed to toggle visualization window:', error);
        return { success: false, message: error.message };
    }
});

ipcMain.handle('set-visualization-mode', async (event, mode) => {
    try {
        if (visualizationWindow) {
            visualizationWindow.webContents.send('set-visualization-mode', mode);
            return { success: true, message: `Visualization mode set to ${mode}` };
        } else {
            return { success: false, message: 'No visualization window available' };
        }
    } catch (error) {
        console.error('Failed to set visualization mode:', error);
        return { success: false, message: error.message };
    }
});

ipcMain.handle('audio-service-get-diagnostics', async () => {
    return audioService?.getDiagnostics();
});

ipcMain.handle('get-songs-config', async () => {
    const songsPath = path.join(app.getAppPath(), 'config', 'songs.json');
    if (fs.existsSync(songsPath)) {
        const songsData = fs.readFileSync(songsPath, 'utf8');
        return JSON.parse(songsData);
    }
    return null;
});

ipcMain.handle('save-songs-config', async (event, songsConfig) => {
    const songsPath = path.join(app.getAppPath(), 'config', 'songs.json');
    const configDir = path.dirname(songsPath);
    if (!fs.existsSync(configDir)) {
        fs.mkdirSync(configDir, { recursive: true });
    }
    fs.writeFileSync(songsPath, JSON.stringify(songsConfig, null, 2));
    return { success: true };
});

ipcMain.handle('light-show-start', async () => {
    lightShowService?.start();
    return { success: true };
});

ipcMain.handle('light-show-stop', async () => {
    lightShowService?.stop();
    return { success: true };
});

ipcMain.handle('light-show-set-effect', async (event, effectName) => {
    lightShowService?.setEffect(effectName);
    return { success: true };
});

ipcMain.handle('light-show-set-song-config', async (event, songConfig) => {
    lightShowService?.updateSongConfig(songConfig);
    return { success: true };
});

ipcMain.handle('light-show-set-silence-settings', async (event, threshold: number, durationSeconds: number) => {
    lightShowService?.setSilenceSettings(threshold, durationSeconds);
    return { success: true };
});

ipcMain.handle('moving-head-set-pattern', async (event, pattern) => {
    lightShowService?.setMovingHeadPattern(pattern);
    return { success: true };
});

ipcMain.handle('moving-head-set-speed', async (event, speed) => {
    lightShowService?.setMovingHeadSpeed(speed);
    return { success: true };
});

ipcMain.handle('moving-head-get-pattern', async () => {
    return lightShowService?.getMovingHeadPattern() || 'sweep';
});

ipcMain.handle('moving-head-get-speed', async () => {
    return lightShowService?.getMovingHeadSpeed() || 1.0;
});

ipcMain.handle('moving-head-set-dimmer', async (event, level) => {
    lightShowService?.setMovingHeadDimmer(level);
    return { success: true };
});

ipcMain.handle('moving-head-get-dimmer', async () => {
    return lightShowService?.getMovingHeadDimmer() || 0.2;
});

ipcMain.handle('video-play', async (event, videoPath, fullscreenDisplay) => {
    return videoPlayerService?.playVideo(videoPath, fullscreenDisplay);
});

ipcMain.handle('video-stop', async () => {
    videoPlayerService?.stop();
    return { success: true };
});

ipcMain.handle('get-settings-config', async () => {
    const settingsPath = path.join(app.getAppPath(), 'config', 'settings.json');
    if (fs.existsSync(settingsPath)) {
        const settingsData = fs.readFileSync(settingsPath, 'utf8');
        return JSON.parse(settingsData);
    }
    return null;
});

ipcMain.handle('save-settings-config', async (event, settingsConfig) => {
    const settingsPath = path.join(app.getAppPath(), 'config', 'settings.json');
    const configDir = path.dirname(settingsPath);
    if (!fs.existsSync(configDir)) {
        fs.mkdirSync(configDir, { recursive: true });
    }
    fs.writeFileSync(settingsPath, JSON.stringify(settingsConfig, null, 2));
    return { success: true };
});

ipcMain.handle('get-app-path', async () => {
    return app.getAppPath();
});
