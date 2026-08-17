// Electron preload script - maintain compatibility with contextBridge
import { contextBridge, ipcRenderer } from 'electron';
import type { IpcRendererEvent } from 'electron';

console.log('Preload script starting...');
console.log('Preload script: Required modules loaded successfully');

// Expose Electron APIs through contextBridge
contextBridge.exposeInMainWorld('electronAPI', {
    invoke: (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args),
    send: (channel: string, ...args: unknown[]) => ipcRenderer.send(channel, ...args),
    on: (channel: string, callback: (...args: unknown[]) => void) => {
        const subscription = (_event: IpcRendererEvent, ...data: unknown[]) => callback(...data);
        ipcRenderer.on(channel, subscription);
        return () => ipcRenderer.removeListener(channel, subscription);
    },
    removeListener: (channel: string, callback: (...args: unknown[]) => void) =>
        ipcRenderer.removeListener(channel, (_event: IpcRendererEvent, ...data: unknown[]) => callback(...data)),
    removeAllListeners: (channel: string) => ipcRenderer.removeAllListeners(channel),

    getSongsConfig: () => ipcRenderer.invoke('get-songs-config'),
    getSongFingerprints: () => ipcRenderer.invoke('get-song-fingerprints'),
    saveSongsConfig: (songsConfig: unknown) => ipcRenderer.invoke('save-songs-config', songsConfig),
    getSettingsConfig: () => ipcRenderer.invoke('get-settings-config'),
    saveSettingsConfig: (settingsConfig: unknown) => ipcRenderer.invoke('save-settings-config', settingsConfig),
    getLightsConfig: (configPath?: string) => ipcRenderer.invoke('get-lights-config', configPath),
    saveLightsConfig: (configPath: string | undefined, lightsConfig: unknown) =>
        ipcRenderer.invoke('save-lights-config', configPath, lightsConfig),
    getAppPath: () => ipcRenderer.invoke('get-app-path'),

    lightShowStart: () => ipcRenderer.invoke('light-show-start'),
    lightShowStop: () => ipcRenderer.invoke('light-show-stop'),
    lightShowSetEffect: (effectName: string) => ipcRenderer.invoke('light-show-set-effect', effectName),
    lightShowSetSongConfig: (songConfig: unknown) => ipcRenderer.invoke('light-show-set-song-config', songConfig),
    lightShowSetSilenceSettings: (threshold: number, durationSeconds: number) =>
        ipcRenderer.invoke('light-show-set-silence-settings', threshold, durationSeconds),
    lightShowReloadLightsConfig: (configPath?: string) =>
        ipcRenderer.invoke('light-show-reload-lights-config', configPath),
    lightShowSetVideoColor: (color: { r: number; g: number; b: number } | null) =>
        ipcRenderer.invoke('light-show-set-video-color', color),
    lightShowSetVideoSettings: (settings: { brightness?: number; smoothing?: number } | null) =>
        ipcRenderer.invoke('light-show-set-video-settings', settings),

    // Legacy aliases used by some UI handlers
    setLightingEffect: (effectName: string) => ipcRenderer.invoke('set-lighting-effect', effectName),
    setReactivityMode: (mode: string) => ipcRenderer.invoke('set-reactivity-mode', mode),

    videoPlay: (videoPath: string, fullscreenDisplay: number) =>
        ipcRenderer.invoke('video-play', videoPath, fullscreenDisplay),
    videoStop: () => ipcRenderer.invoke('video-stop'),

    audioService: {
        getDiagnostics: () => ipcRenderer.invoke('audio-service-get-diagnostics'),
        setReactivity: (mode: string) => ipcRenderer.invoke('audio-service-reactivity', mode),
    },
    lyricsService: {
        updateConfig: (config: unknown) => ipcRenderer.invoke('lyrics-update-config', config),
        sendTranscript: (payload: { text: string; confidence?: number } | string) =>
            ipcRenderer.send('lyrics-transcript', payload),
    },

    createVisualizationWindow: () => ipcRenderer.invoke('create-visualization-window'),
    closeVisualizationWindow: () => ipcRenderer.invoke('close-visualization-window'),
    toggleVisualizationWindow: () => ipcRenderer.invoke('toggle-visualization-window'),
    setVisualizationMode: (mode: string) => ipcRenderer.invoke('set-visualization-mode', mode),

    movingHead: {
        setPattern: (pattern: string) => ipcRenderer.invoke('moving-head-set-pattern', pattern),
        setSpeed: (speed: number) => ipcRenderer.invoke('moving-head-set-speed', speed),
        getPattern: () => ipcRenderer.invoke('moving-head-get-pattern'),
        getSpeed: () => ipcRenderer.invoke('moving-head-get-speed'),
        setDimmer: (level: number) => ipcRenderer.invoke('moving-head-set-dimmer', level),
        getDimmer: () => ipcRenderer.invoke('moving-head-get-dimmer'),
    },
});
console.log('Preload script: contextBridge APIs exposed successfully');
