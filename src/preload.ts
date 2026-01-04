// Electron preload script - maintain compatibility with contextBridge
import { contextBridge, ipcRenderer } from 'electron';

console.log('Preload script starting...');
console.log('Preload script: Required modules loaded successfully');

// Expose Electron APIs through contextBridge
contextBridge.exposeInMainWorld('electronAPI', {
    invoke: (channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args),
    send: (channel: string, ...args: unknown[]) => ipcRenderer.send(channel, ...args),
    on: (channel: string, callback: (...args: unknown[]) => void) => {
        const subscription = (_event: unknown, ...data: unknown[]) => callback(...data);
        ipcRenderer.on(channel, subscription);
        return () => ipcRenderer.removeListener(channel, subscription as any);
    },
    removeListener: (channel: string, callback: (...args: unknown[]) => void) =>
        ipcRenderer.removeListener(channel, callback as any),
    removeAllListeners: (channel: string) => ipcRenderer.removeAllListeners(channel),

    getSongsConfig: () => ipcRenderer.invoke('get-songs-config'),
    saveSongsConfig: (songsConfig: unknown) => ipcRenderer.invoke('save-songs-config', songsConfig),
    getSettingsConfig: () => ipcRenderer.invoke('get-settings-config'),
    saveSettingsConfig: (settingsConfig: unknown) => ipcRenderer.invoke('save-settings-config', settingsConfig),
    getAppPath: () => ipcRenderer.invoke('get-app-path'),

    lightShowStart: () => ipcRenderer.invoke('light-show-start'),
    lightShowStop: () => ipcRenderer.invoke('light-show-stop'),
    lightShowSetEffect: (effectName: string) => ipcRenderer.invoke('light-show-set-effect', effectName),
    lightShowSetSongConfig: (songConfig: unknown) => ipcRenderer.invoke('light-show-set-song-config', songConfig),
    lightShowSetSilenceSettings: (threshold: number, durationSeconds: number) =>
        ipcRenderer.invoke('light-show-set-silence-settings', threshold, durationSeconds),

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
