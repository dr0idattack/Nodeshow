// Web Audio API will be handled in renderer process
// import { WebAudioAnalyzer } from '../audio/WebAudioAnalyzer';
// Web Audio API will be handled in renderer process
// import { WebAudioAnalyzer } from '../audio/WebAudioAnalyzer';
import type { BrowserWindow } from 'electron';
import { ipcMain } from 'electron';

interface AudioServiceConfig {
    sampleRate: number;
    chunkSize: number;
    channels: number;
    inputDevice: string | number | null;
    reactivityMode: 'easy' | 'medium' | 'very_reactive' | 'rave' | 'raw' | 'video';
    ultraLowLatency: boolean;
    simulationMode: boolean;
}

interface AudioAnalyzerBridge {
    setReactivityMode(mode: AudioServiceConfig['reactivityMode']): void;
    getMusicCharacteristics(): unknown;
    getPerformanceStats(): unknown;
    getAudioLevel(): number;
    getBeatDetected(): boolean;
    cleanup(): Promise<void>;
}

interface AudioInputDevice {
    maxInputChannels: number;
    [key: string]: unknown;
}

export class AudioService {
    private audioAnalyzer: AudioAnalyzerBridge | null = null; // Will be handled in renderer process
    private mainWindow: BrowserWindow | null = null;
    private isRunning: boolean = false;
    private updateInterval: NodeJS.Timeout | null = null;
    private config: AudioServiceConfig;

    // Audio diagnostics
    private lastUpdateTime: number = 0;
    private updateCount: number = 0;
    private averageLatency: number = 0;
    private errors: string[] = [];
    private readonly verboseLogging: boolean = process.env.NODE_SHOW_AUDIO_DEBUG === '1';

    constructor(mainWindow: BrowserWindow) {
        this.mainWindow = mainWindow;
        this.config = {
            sampleRate: 44100,
            chunkSize: 128,
            channels: 2,
            inputDevice: null,
            reactivityMode: 'medium',
            ultraLowLatency: false,
            simulationMode: false,
        };

        this.setupIpcHandlers();
        this.initializeAudioAnalyzer();
    }

    private setupIpcHandlers(): void {
        // Start audio service
        ipcMain.handle('audio-service-start', async () => {
            return this.start();
        });

        // Stop audio service
        ipcMain.handle('audio-service-stop', async () => {
            return this.stop();
        });

        // Update audio configuration
        ipcMain.handle('audio-service-config', async (_event, newConfig: Partial<AudioServiceConfig>) => {
            return this.updateConfig(newConfig);
        });

        // Get audio diagnostics
        ipcMain.handle('audio-service-diagnostics', async () => {
            return this.getDiagnostics();
        });

        // Get available audio devices
        ipcMain.handle('audio-service-devices', async () => {
            return this.getAudioDevices();
        });

        // Set reactivity mode
        ipcMain.handle(
            'audio-service-reactivity',
            async (_event, mode: 'easy' | 'medium' | 'very_reactive' | 'rave' | 'raw' | 'video') => {
                return this.setReactivityMode(mode);
            },
        );
    }

    private async initializeAudioAnalyzer(): Promise<boolean> {
        if (this.verboseLogging) {
            console.log('AudioService: Audio processing will be handled in renderer process');
            console.log('AudioService: Main process will only handle IPC communication');
        }
        return true;
    }

    public async start(): Promise<{ success: boolean; error?: string }> {
        if (this.isRunning) {
            return { success: true };
        }

        try {
            if (!this.audioAnalyzer) {
                const initialized = await this.initializeAudioAnalyzer();
                if (!initialized) {
                    return {
                        success: false,
                        error: 'Failed to initialize audio analyzer',
                    };
                }
            }

            // Start regular audio data broadcasting
            this.updateInterval = setInterval(() => {
                this.broadcastAudioData();
            }, 50); // 20Hz update rate for smooth visuals

            this.isRunning = true;
            this.lastUpdateTime = Date.now();

            if (this.verboseLogging) {
                console.log('AudioService: Started successfully');
            }
            return { success: true };
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            const errorMsg = `AudioService: Failed to start: ${message}`;
            console.error(errorMsg);
            this.errors.push(errorMsg);
            return { success: false, error: errorMsg };
        }
    }

    public async stop(): Promise<{ success: boolean }> {
        if (!this.isRunning) {
            return { success: true };
        }

        try {
            if (this.updateInterval) {
                clearInterval(this.updateInterval);
                this.updateInterval = null;
            }

            this.isRunning = false;
            if (this.verboseLogging) {
                console.log('AudioService: Stopped successfully');
            }
            return { success: true };
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            console.error('AudioService: Error stopping:', message);
            return { success: false };
        }
    }

    public async updateConfig(newConfig: Partial<AudioServiceConfig>): Promise<{ success: boolean; error?: string }> {
        try {
            this.config = { ...this.config, ...newConfig };

            // Restart audio analyzer with new config
            const wasRunning = this.isRunning;
            if (wasRunning) {
                await this.stop();
            }

            // Reinitialize with new config
            const initialized = await this.initializeAudioAnalyzer();
            if (!initialized) {
                return { success: false, error: 'Failed to reinitialize with new config' };
            }

            if (wasRunning) {
                return await this.start();
            }

            return { success: true };
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            const errorMsg = `AudioService: Failed to update config: ${message}`;
            console.error(errorMsg);
            this.errors.push(errorMsg);
            return { success: false, error: errorMsg };
        }
    }

    public async setReactivityMode(
        mode: 'easy' | 'medium' | 'very_reactive' | 'rave' | 'raw' | 'video',
    ): Promise<{ success: boolean }> {
        try {
            this.config.reactivityMode = mode;
            if (this.audioAnalyzer) {
                this.audioAnalyzer.setReactivityMode(mode);
            }
            return { success: true };
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            console.error('AudioService: Failed to set reactivity mode:', message);
            return { success: false };
        }
    }

    private broadcastAudioData(): void {
        if (!this.mainWindow || !this.isRunning) {
            return;
        }

        try {
            const startTime = performance.now();
            let musicData, performanceStats, currentLevel, beatDetected;

            if (this.audioAnalyzer && !this.config.simulationMode) {
                // Get current music characteristics from real audio
                musicData = this.audioAnalyzer.getMusicCharacteristics();
                performanceStats = this.audioAnalyzer.getPerformanceStats();
                currentLevel = this.audioAnalyzer.getAudioLevel();
                beatDetected = this.audioAnalyzer.getBeatDetected();
            } else {
                // Generate simulated audio data
                const time = Date.now() / 1000;
                musicData = {
                    tempo: 120 + Math.sin(time * 0.1) * 20,
                    energy: 0.5 + Math.sin(time * 0.2) * 0.3,
                    frequencies: {
                        bass: Math.max(0, 0.4 + Math.sin(time * 2) * 0.3),
                        mid: Math.max(0, 0.3 + Math.sin(time * 1.5) * 0.4),
                        treble: Math.max(0, 0.2 + Math.sin(time * 3) * 0.3),
                    },
                };
                performanceStats = {
                    latency: 2.5,
                    cpuUsage: 15.0,
                    memoryUsage: 45.2,
                };
                currentLevel = 0.3 + Math.sin(time * 1.8) * 0.2;
                beatDetected = false; // No random beats in simulation
            }

            // Calculate our own latency metrics
            const now = Date.now();
            const timeSinceLastUpdate = now - this.lastUpdateTime;
            this.lastUpdateTime = now;

            // Update diagnostics
            this.updateCount++;
            const processingTime = performance.now() - startTime;
            this.averageLatency = this.averageLatency * 0.9 + processingTime * 0.1;

            // Broadcast to renderer process
            this.mainWindow.webContents.send('audio-data-update', {
                musicData,
                performanceStats,
                currentLevel,
                beatDetected,
                diagnostics: {
                    updateInterval: timeSinceLastUpdate,
                    processingTime,
                    averageLatency: this.averageLatency,
                    updateCount: this.updateCount,
                    isConnected: !this.config.simulationMode,
                    simulationMode: this.config.simulationMode,
                },
            });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            console.error('AudioService: Error broadcasting audio data:', message);
            this.errors.push(`Broadcast error: ${message}`);

            // Send error state to renderer
            if (this.mainWindow) {
                this.mainWindow.webContents.send('audio-data-update', {
                    musicData: null,
                    performanceStats: null,
                    currentLevel: 0,
                    diagnostics: {
                        error: message,
                        isConnected: false,
                    },
                });
            }
        }
    }

    public getDiagnostics() {
        return {
            isRunning: this.isRunning,
            config: this.config,
            updateCount: this.updateCount,
            averageLatency: this.averageLatency,
            lastUpdateTime: this.lastUpdateTime,
            errors: this.errors.slice(-10), // Last 10 errors
            hasAudioAnalyzer: !!this.audioAnalyzer,
        };
    }

    public getAudioDevices() {
        try {
            // Import naudiodon here to get available devices (lazy load to avoid bundling native deps)
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            const naudiodon = require('naudiodon');
            const devices = naudiodon.getDevices();

            return {
                success: true,
                devices: (devices as AudioInputDevice[]).filter((device) => device.maxInputChannels > 0),
            };
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            console.error('AudioService: Failed to get audio devices:', message);
            return {
                success: false,
                error: message,
                devices: [],
            };
        }
    }

    public async cleanup(): Promise<void> {
        if (this.verboseLogging) {
            console.log('AudioService: Cleaning up...');
        }

        // Stop the service
        await this.stop();

        // Cleanup audio analyzer
        if (this.audioAnalyzer) {
            await this.audioAnalyzer.cleanup();
            this.audioAnalyzer = null;
        }

        // Remove IPC handlers
        ipcMain.removeHandler('audio-service-start');
        ipcMain.removeHandler('audio-service-stop');
        ipcMain.removeHandler('audio-service-config');
        ipcMain.removeHandler('audio-service-diagnostics');
        ipcMain.removeHandler('audio-service-devices');
        ipcMain.removeHandler('audio-service-reactivity');

        if (this.verboseLogging) {
            console.log('AudioService: Cleanup complete');
        }
    }
}
