const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
    invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
    send: (channel, ...args) => ipcRenderer.send(channel, ...args),
    on: (channel, callback) => {
        const subscription = (_event, ...data) => callback(...data);
        ipcRenderer.on(channel, subscription);
        return () => ipcRenderer.removeListener(channel, subscription);
    },
    removeListener: (channel, callback) => ipcRenderer.removeListener(channel, callback),
    removeAllListeners: (channel) => ipcRenderer.removeAllListeners(channel),

    // Configuration helpers
    getSongsConfig: () => ipcRenderer.invoke('get-songs-config'),
    saveSongsConfig: (songsConfig) => ipcRenderer.invoke('save-songs-config', songsConfig),
    getAppPath: () => ipcRenderer.invoke('get-app-path'),

    // Light show controls
    lightShowStart: () => ipcRenderer.invoke('light-show-start'),
    lightShowStop: () => ipcRenderer.invoke('light-show-stop'),
    lightShowSetEffect: (effectName) => ipcRenderer.invoke('light-show-set-effect', effectName),
    lightShowSetSongConfig: (songConfig) => ipcRenderer.invoke('light-show-set-song-config', songConfig),

    // Lighting effect shortcuts (legacy aliases)
    setLightingEffect: (effectName) => ipcRenderer.invoke('set-lighting-effect', effectName),
    setReactivityMode: (mode) => ipcRenderer.invoke('set-reactivity-mode', mode),

    // Video controls
    videoPlay: (videoPath, fullscreenDisplay) => ipcRenderer.invoke('video-play', videoPath, fullscreenDisplay),
    videoStop: () => ipcRenderer.invoke('video-stop'),

    // Audio diagnostics
    audioService: {
        getDiagnostics: () => ipcRenderer.invoke('audio-service-get-diagnostics'),
        setReactivity: (mode) => ipcRenderer.invoke('audio-service-reactivity', mode),
    },

    // Visualization window controls
    createVisualizationWindow: () => ipcRenderer.invoke('create-visualization-window'),
    closeVisualizationWindow: () => ipcRenderer.invoke('close-visualization-window'),
    toggleVisualizationWindow: () => ipcRenderer.invoke('toggle-visualization-window'),
    setVisualizationMode: (mode) => ipcRenderer.invoke('set-visualization-mode', mode),
});
