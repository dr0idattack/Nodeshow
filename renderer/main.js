// NodeShow Renderer - Professional Light Show Control Interface
console.log('Main renderer script loading...');
window.debugRenderer = { loaded: true, timestamp: Date.now() };

class NodeShowRenderer {
    constructor() {
        this.webAudioAnalyzer = null;
        this.lightShowEngine = null;
        this.colorEngine = null;
        this.dmxController = null;
        this.visualizationController = null;

        this.isConnected = false;
        this.currentEffect = 'darkness';
        this.beatSyncEnabled = true;
        this.autoModeEnabled = true;

        this.animationFrame = null;
        this.lastBeatTime = 0;

        // Visualization system
        this.visualizationActive = false;
        this.currentVisualization = 'psychedelic';
        this.fpsCounter = 0;
        this.lastFpsUpdate = 0;

        // Real audio data from main process
        this.realAudioData = null;

        // Song configuration system
        this.songsConfig = null;
        this.currentSong = null;
        this.settingsConfig = null;

        this.biasColorMap = {
            red: { hue: 0, saturation: 100, brightness: 80 },
            orange: { hue: 30, saturation: 100, brightness: 75 },
            amber: { hue: 45, saturation: 100, brightness: 78 },
            gold: { hue: 48, saturation: 96, brightness: 74 },
            yellow: { hue: 60, saturation: 100, brightness: 80 },
            green: { hue: 130, saturation: 70, brightness: 70 },
            lime: { hue: 95, saturation: 90, brightness: 78 },
            teal: { hue: 170, saturation: 65, brightness: 70 },
            cyan: { hue: 185, saturation: 80, brightness: 75 },
            aqua: { hue: 190, saturation: 70, brightness: 78 },
            blue: { hue: 210, saturation: 90, brightness: 70 },
            indigo: { hue: 230, saturation: 85, brightness: 68 },
            purple: { hue: 265, saturation: 85, brightness: 72 },
            violet: { hue: 280, saturation: 80, brightness: 70 },
            magenta: { hue: 300, saturation: 90, brightness: 75 },
            pink: { hue: 330, saturation: 80, brightness: 78 },
            white: { hue: 0, saturation: 0, brightness: 92 },
            default: { hue: 210, saturation: 15, brightness: 80 },
        };

        this.init();
    }

    async init() {
        try {
            await this.initializeBackend();
            this.setupEventListeners();
            this.setupSettingsModal();
            this.setupVisualizationControls();
            this.setupSongConfiguration();
            this.setupSongEditor();
            this.setupDiagnostics();
            this.loadSongConfiguration();
            this.startUpdateLoop();
            await this.applyPersistedSettings();
            this.logActivity('NodeShow initialized successfully');
        } catch (error) {
            console.error('Failed to initialize NodeShow:', error);
            this.logActivity(`Error: ${error.message}`, 'error');
        }
    }

    async initializeBackend() {
        try {
            this.visualizationController = new VisualizationController();

            // Initialize Web Audio API analyzer (primary audio source)
            await this.initializeWebAudio();

            // If WebAudio worked, we're connected
            if (this.webAudioAnalyzer) {
                this.isConnected = true;
                this.updateConnectionStatus('audio', true);
                this.updateConnectionStatus('dmx', true);
                this.logActivity('Direct Web Audio API connection established');
                window.electronAPI.lightShowStart();
                return; // Skip IPC setup since we have direct audio
            }

            // Fallback: Try IPC-based audio service
            console.log('WebAudio failed, trying IPC audio service...');
            this.setupAudioIPC();

            if (window.electronAPI && window.electronAPI.invoke) {
                const audioStartResult = await window.electronAPI.invoke('audio-service-start');
                if (audioStartResult.success) {
                    this.isConnected = true;
                    this.updateConnectionStatus('audio', true);
                    this.updateConnectionStatus('dmx', true);
                    this.logActivity('IPC Audio service connected successfully');
                    window.electronAPI.lightShowStart();
                    return;
                }
            }

            throw new Error('Both WebAudio and IPC audio failed');
        } catch (error) {
            console.warn('All audio methods failed, using demo mode:', error);
            this.logActivity(`Audio initialization failed: ${error.message}. Using demo mode.`, 'warning');
            this.initializeDemoMode();
        }
    }

    async initializeWebAudio() {
        try {
            console.log('NodeShow: Initializing Web Audio API...');
            console.log('NodeShow: WebAudioAnalyzer class:', typeof WebAudioAnalyzer);

            if (typeof WebAudioAnalyzer === 'undefined') {
                throw new Error('WebAudioAnalyzer class not found - script not loaded');
            }

            this.webAudioAnalyzer = new WebAudioAnalyzer();
            console.log('NodeShow: WebAudioAnalyzer instance created');

            // Auto-retry mechanism for getUserMedia permission
            let retries = 0;
            const maxRetries = 3;

            while (retries < maxRetries) {
                try {
                    await this.webAudioAnalyzer.initialize();
                    console.log('NodeShow: Web Audio API initialized successfully');
                    break;
                } catch (error) {
                    retries++;
                    console.warn(
                        `NodeShow: Audio initialization attempt ${retries}/${maxRetries} failed:`,
                        error.message,
                    );
                    if (retries < maxRetries) {
                        // Wait 2 seconds before retry
                        await new Promise((resolve) => setTimeout(resolve, 2000));
                    } else {
                        throw error;
                    }
                }
            }
            this.logActivity('Real microphone audio connected via Web Audio API');

            // Mark as connected for diagnostics
            this.isConnected = true;

            // Update UI to show real audio is connected
            const audioStatus = document.getElementById('audio-status');
            if (audioStatus) {
                audioStatus.textContent = 'Real Audio';
                audioStatus.classList.remove('offline');
                audioStatus.classList.add('online');
            }
        } catch (error) {
            console.error('NodeShow: Failed to initialize Web Audio API:', error);
            this.logActivity(`Web Audio API failed: ${error.message}. Retrying on user interaction.`, 'warning');

            // Add click listener to retry audio initialization on user interaction
            const retryAudio = async () => {
                try {
                    console.log('NodeShow: Retrying audio initialization after user interaction...');
                    this.webAudioAnalyzer = new WebAudioAnalyzer();
                    await this.webAudioAnalyzer.initialize();
                    this.startAudioLoop();
                    this.isConnected = true;

                    // Update UI to show real audio is connected
                    const audioStatus = document.getElementById('audio-status');
                    if (audioStatus) {
                        audioStatus.textContent = 'Real Audio';
                        audioStatus.classList.remove('offline');
                        audioStatus.classList.add('online');
                    }

                    this.logActivity('Real microphone audio connected via Web Audio API');
                    document.removeEventListener('click', retryAudio);
                } catch (retryError) {
                    console.error('NodeShow: Retry failed:', retryError);
                }
            };

            document.addEventListener('click', retryAudio);

            // Update UI to show waiting for user interaction
            const audioStatus = document.getElementById('audio-status');
            if (audioStatus) {
                audioStatus.textContent = 'Click to Start';
                audioStatus.classList.remove('online');
                audioStatus.classList.add('offline');
            }
        }
    }

    setupAudioIPC() {
        // Listen for real-time audio data from main process
        if (window.electronAPI && window.electronAPI.on) {
            window.electronAPI.on('audio-data-update', (audioUpdateData) => {
                try {
                    const { musicData, performanceStats, currentLevel, diagnostics } = audioUpdateData;

                    if (!musicData || !diagnostics.isConnected) {
                        // Audio service error - fall back to demo mode
                        if (this.isConnected) {
                            this.logActivity('Lost audio connection, switching to demo mode', 'warning');
                            this.isConnected = false;
                            this.updateConnectionStatus('audio', false);
                        }
                        return;
                    }

                    // Store real audio data for use by update methods
                    this.realAudioData = {
                        musicData,
                        performanceStats,
                        currentLevel,
                        diagnostics,
                    };

                    // Ensure we're marked as connected
                    if (!this.isConnected) {
                        this.isConnected = true;
                        this.updateConnectionStatus('audio', true);
                        this.logActivity('Audio connection restored');
                    }
                } catch (error) {
                    console.error('Error processing audio data from IPC:', error);
                    this.logActivity(`Audio data processing error: ${error.message}`, 'error');
                }
            });
        }
    }

    initializeDemoMode() {
        console.log('NodeShow: Starting AGGRESSIVE demo mode with audio simulation');
        this.logActivity('Running in demo mode with AGGRESSIVE audio simulation');

        // Force connected state for aggressive simulation
        this.isConnected = true;
        this.startAggressiveSimulation();

        // Update UI to show simulation is active
        const audioStatus = document.getElementById('audio-status');
        if (audioStatus) {
            audioStatus.textContent = 'Simulation Active';
            audioStatus.classList.remove('offline');
            audioStatus.classList.add('online');
        }
    }

    startAggressiveSimulation() {
        console.log('NodeShow: Starting aggressive audio simulation with 20 FPS updates');

        setInterval(() => {
            const time = Date.now() / 1000;

            // Generate VERY aggressive fake audio data
            const bassLevel = 0.9 + Math.sin(time * 0.8) * 0.1;
            const audioData = {
                level: 0.8 + Math.sin(time * 2) * 0.2,
                current_level: 0.8 + Math.sin(time * 2) * 0.2,
                bass: bassLevel,
                mid: 0.7 + Math.sin(time * 1.2) * 0.3,
                treble: 0.6 + Math.sin(time * 1.8) * 0.4,
                beat_detected: Math.sin(time * 2.4) > 0.8, // Rhythmic beats aligned with bass
                beat: Math.sin(time * 2.4) > 0.8,
                tempo: 140 + Math.sin(time * 0.2) * 30,
                energy: 0.75 + Math.sin(time * 0.5) * 0.25,
                confidence: 0.85,
                frequencies: {
                    bass: bassLevel,
                    mid: 0.7 + Math.sin(time * 1.2) * 0.3,
                    treble: 0.6 + Math.sin(time * 1.8) * 0.4,
                },
            };

            // Send to main process via IPC for lighting
            if (window.electronAPI && window.electronAPI.send) {
                window.electronAPI.send('audio-data-from-renderer', audioData);
            }

            // Also send to realAudioData for internal processing
            this.realAudioData = {
                musicData: {
                    tempo: audioData.tempo,
                    energy: audioData.energy,
                    frequencies: audioData.frequencies,
                    beat_detected: audioData.beat_detected,
                    confidence: audioData.confidence,
                    current_level: audioData.current_level,
                },
            };

            if (Math.random() > 0.9) {
                // Occasional debug
                console.log(
                    '🎵 Simulation:',
                    audioData.level.toFixed(2),
                    'beat:',
                    audioData.beat_detected,
                    'bass:',
                    audioData.bass.toFixed(2),
                );
            }
        }, 50); // 20 FPS updates for smooth lighting
    }

    setupEventListeners() {
        // Effect selector
        const effectSelector = document.getElementById('effect-selector');
        effectSelector.addEventListener('change', (e) => {
            this.setEffect(e.target.value);
        });

        // Reactivity mode
        const reactivityMode = document.getElementById('reactivity-mode');
        reactivityMode.addEventListener('change', (e) => {
            this.setReactivityMode(e.target.value);
        });

        // Color controls
        this.setupColorControls();

        // Light group controls
        this.setupLightGroupControls();

        // Manual color controls
        this.setupManualColorControls();

        // Quick action buttons
        this.setupQuickActions();

        // Configuration buttons
        this.setupConfigurationControls();
    }

    setupColorControls() {
        const hueSlider = document.getElementById('hue-slider');
        const saturationSlider = document.getElementById('saturation-slider');
        const brightnessSlider = document.getElementById('brightness-slider');

        if (!hueSlider || !saturationSlider || !brightnessSlider) {
            return;
        }

        const updateColor = () => {
            const hue = parseInt(hueSlider.value);
            const saturation = parseInt(saturationSlider.value);
            const brightness = parseInt(brightnessSlider.value);

            // Update display values
            const hueValue = document.getElementById('hue-value');
            const satValue = document.getElementById('saturation-value');
            const brightValue = document.getElementById('brightness-value');

            if (hueValue) hueValue.textContent = `${hue}°`;
            if (satValue) satValue.textContent = `${saturation}%`;
            if (brightValue) brightValue.textContent = `${brightness}%`;

            // Update color preview
            const preview = document.getElementById('color-preview');
            if (preview) {
                preview.style.background = `hsl(${hue}, ${saturation}%, ${brightness / 2}%)`;
            }

            // Send color to lighting engine
            this.setManualColor(hue, saturation / 100, brightness / 100);
        };

        hueSlider.addEventListener('input', updateColor);
        saturationSlider.addEventListener('input', updateColor);
        brightnessSlider.addEventListener('input', updateColor);

        // Initialize color preview
        updateColor();
    }

    setupLightGroupControls() {
        const groupButtons = {
            'wash-group': 'wash',
            'par-group': 'par',
            'accent-group': 'accent',
            'all-lights': 'all',
        };

        Object.entries(groupButtons).forEach(([buttonId, group]) => {
            const button = document.getElementById(buttonId);
            button.addEventListener('click', () => {
                this.selectLightGroup(group);
                this.updateGroupButtonStates(buttonId);
            });
        });
    }

    updateGroupButtonStates(activeButtonId) {
        const groupButtons = ['wash-group', 'par-group', 'accent-group', 'all-lights'];
        groupButtons.forEach((buttonId) => {
            const button = document.getElementById(buttonId);
            button.classList.toggle('active', buttonId === activeButtonId);
        });
    }

    setupManualColorControls() {
        const colorModeSelect = document.getElementById('manual-color-mode');
        const manualColorsDiv = document.getElementById('manual-colors');
        const primaryColorSelect = document.getElementById('manual-primary-color');
        const secondaryColorSelect = document.getElementById('manual-secondary-color');

        if (!colorModeSelect || !manualColorsDiv || !primaryColorSelect || !secondaryColorSelect) {
            return;
        }

        // Toggle manual colors visibility based on color mode
        colorModeSelect.addEventListener('change', (e) => {
            const isManual = e.target.value === 'manual';
            manualColorsDiv.style.display = isManual ? 'block' : 'none';

            if (e.target.value === 'cycle') {
                // Enable random color cycling
                this.enableRandomColorCycle();
                this.logActivity('Color cycling enabled');
            } else {
                // Disable random color cycling
                this.disableRandomColorCycle();
                // Apply current manual colors
                this.applyManualColors();
            }
        });

        // Primary color change
        primaryColorSelect.addEventListener('change', () => {
            if (colorModeSelect.value === 'manual') {
                this.applyManualColors();
            }
        });

        // Secondary color change
        secondaryColorSelect.addEventListener('change', () => {
            if (colorModeSelect.value === 'manual') {
                this.applyManualColors();
            }
        });

        // Initialize with manual mode
        manualColorsDiv.style.display = 'block';
    }

    applyManualColors() {
        // Only apply manual colors if no song is selected (Manual Control mode)
        if (this.currentSong && this.currentSong.name !== 'Manual Control') {
            return;
        }

        const primaryColor = document.getElementById('manual-primary-color').value;
        const secondaryColor = document.getElementById('manual-secondary-color').value;

        // Create a minimal song config with just the colors
        const colorConfig = {
            color_bias: primaryColor,
            secondary_color_bias: secondaryColor,
            reactivity_mode: 'medium',
            intensity: 255,
            random_color_percentage: 0,
        };

        window.electronAPI.lightShowSetSongConfig(colorConfig);
        this.logActivity(`Colors set: ${primaryColor}/${secondaryColor}`);
    }

    enableRandomColorCycle() {
        if (this.colorCycleInterval) {
            clearInterval(this.colorCycleInterval);
        }

        const colors = ['red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'white'];

        this.colorCycleInterval = setInterval(() => {
            // Only apply if no song is selected (Manual Control mode)
            if (this.currentSong && this.currentSong.name !== 'Manual Control') {
                return;
            }

            const primary = colors[Math.floor(Math.random() * colors.length)];
            let secondary = colors[Math.floor(Math.random() * colors.length)];

            // Ensure secondary is different from primary
            while (secondary === primary && colors.length > 1) {
                secondary = colors[Math.floor(Math.random() * colors.length)];
            }

            const colorConfig = {
                color_bias: primary,
                secondary_color_bias: secondary,
                reactivity_mode: 'medium',
                intensity: 255,
                random_color_percentage: 100,
            };

            window.electronAPI.lightShowSetSongConfig(colorConfig);
        }, 3000); // Change colors every 3 seconds
    }

    disableRandomColorCycle() {
        if (this.colorCycleInterval) {
            clearInterval(this.colorCycleInterval);
            this.colorCycleInterval = null;
        }
    }

    setupQuickActions() {
        const lightsOffBtn = document.getElementById('lights-off');
        if (lightsOffBtn) {
            lightsOffBtn.addEventListener('click', () => {
                this.allLightsOff();
            });
        }

        const beatSyncBtn = document.getElementById('beat-sync');
        if (beatSyncBtn) {
            beatSyncBtn.classList.toggle('active', this.beatSyncEnabled);
            beatSyncBtn.addEventListener('click', (e) => {
                this.beatSyncEnabled = !this.beatSyncEnabled;
                e.target.classList.toggle('active', this.beatSyncEnabled);
                this.logActivity(`Beat sync ${this.beatSyncEnabled ? 'enabled' : 'disabled'}`);
            });
        }

        const autoModeBtn = document.getElementById('auto-mode');
        if (autoModeBtn) {
            autoModeBtn.addEventListener('click', (e) => {
                this.autoModeEnabled = !this.autoModeEnabled;
                e.target.classList.toggle('active', this.autoModeEnabled);
                this.logActivity(`Auto mode ${this.autoModeEnabled ? 'enabled' : 'disabled'}`);
            });
        }
    }

    setupConfigurationControls() {
        const loadConfigBtn = document.getElementById('load-config');
        if (loadConfigBtn) {
            loadConfigBtn.addEventListener('click', () => {
                this.loadConfiguration();
            });
        }

        const saveConfigBtn = document.getElementById('save-config');
        if (saveConfigBtn) {
            saveConfigBtn.addEventListener('click', () => {
                this.saveConfiguration();
            });
        }

        const settingsBtn = document.getElementById('settings');
        if (settingsBtn) {
            settingsBtn.addEventListener('click', () => {
                this.openSettings();
            });
        }
    }

    startUpdateLoop() {
        const update = () => {
            if (this.webAudioAnalyzer) {
                this.updateWebAudioData();
            } else if (this.isConnected && this.audioAnalyzer) {
                this.updateRealTimeData();
            } else {
                this.updateDemoData();
            }
            this.animationFrame = requestAnimationFrame(update);
        };
        update();
    }

    updateWebAudioData() {
        try {
            if (!this.webAudioAnalyzer) {
                return;
            }

            // Get audio level
            const audioLevel = this.webAudioAnalyzer.getAudioLevel();
            this.updateAudioLevel(audioLevel);

            // Get music characteristics (frequency bands, energy, tempo)
            const musicData = this.webAudioAnalyzer.getMusicCharacteristics();
            this.updateFrequencyBands(musicData.frequencies);
            this.updateTempo(musicData.tempo);

            // Get performance stats
            const performanceStats = this.webAudioAnalyzer.getPerformanceStats();
            this.updatePerformanceStats(performanceStats, musicData.confidence * 100);

            // Store real audio data locally for diagnostics
            this.realAudioData = {
                musicData,
                performanceStats,
                currentLevel: audioLevel,
                diagnostics: {
                    isConnected: true,
                    averageLatency: performanceStats.latency || 0,
                    config: {
                        sampleRate: this.webAudioAnalyzer.sampleRate || 44100,
                    },
                },
            };

            // Get beat detection status
            const beatDetected = this.webAudioAnalyzer.getBeatDetected();

            // Update beat indicator
            if (beatDetected && Date.now() - this.lastBeatTime > 100) {
                this.triggerBeatIndicator();
                this.lastBeatTime = Date.now();
                // Log occasional beats to verify detection
                if (Math.random() < 0.3) {
                    console.log(
                        '🥁 Beat detected - Tempo:',
                        musicData.tempo,
                        'Confidence:',
                        (musicData.confidence * 100).toFixed(0) + '%',
                    );
                }
            }

            const timeData = this.webAudioAnalyzer.getTimeData();
            const sampleRate = this.webAudioAnalyzer.getSampleRate();

            // Always send audio data to main process for DMX control and visualization
            window.electronAPI.send('audio-data-from-renderer', {
                current_level: audioLevel,
                energy: musicData.energy,
                frequencies: {
                    bass: musicData.frequencies.bass,
                    mid: musicData.frequencies.mid,
                    treble: musicData.frequencies.treble,
                },
                beat_detected: beatDetected,
                tempo: musicData.tempo,
                confidence: musicData.confidence || 0,
                time_data: timeData,
                sample_rate: sampleRate,
            });
        } catch (error) {
            console.warn('Error updating Web Audio data:', error);
            this.logActivity(`Web Audio data error: ${error.message}`, 'error');
        }
    }

    updateRealTimeData() {
        try {
            // Use real audio data from IPC instead of local audio analyzer
            if (!this.realAudioData || !this.realAudioData.musicData) {
                return; // No real audio data available
            }

            const { musicData, performanceStats, currentLevel, diagnostics } = this.realAudioData;

            // Update audio level
            this.updateAudioLevel(currentLevel);

            // Update frequency bands
            this.updateFrequencyBands(musicData.frequencies);

            // Update tempo
            this.updateTempo(musicData.tempo);

            // Update beat indicator
            if (musicData.beat_detected && Date.now() - this.lastBeatTime > 100) {
                this.triggerBeatIndicator();
                this.lastBeatTime = Date.now();
            }

            // Update performance stats (include IPC diagnostics)
            this.updatePerformanceStats(performanceStats, musicData.confidence, diagnostics);

            // Update visualization system with real audio data
            if (this.visualizationActive) {
                window.electronAPI.send('audio-data-from-renderer', {
                    current_level: currentLevel,
                    energy: musicData.energy,
                    frequencies: {
                        bass: musicData.frequencies.bass,
                        mid: musicData.frequencies.mid,
                        treble: musicData.frequencies.treble,
                    },
                    beat_detected: musicData.beat_detected,
                    tempo: musicData.tempo,
                    confidence: musicData.confidence,
                });
            }
        } catch (error) {
            console.warn('Error updating real-time data:', error);
            this.logActivity(`Real-time data error: ${error.message}`, 'error');
        }
    }

    updateDemoData() {
        // Simulate audio data for demo
        const time = Date.now() / 1000;

        // Simulate audio level (0-1)
        const audioLevel = ((Math.sin(time * 2) + 1) / 2) * 0.8;
        this.updateAudioLevel(audioLevel);

        // Simulate frequency bands
        const bass = ((Math.sin(time * 1.5) + 1) / 2) * 0.9;
        const mid = ((Math.sin(time * 2.2) + 1) / 2) * 0.7;
        const treble = ((Math.sin(time * 3.1) + 1) / 2) * 0.6;
        this.updateFrequencyBands({ bass, mid, treble });

        // Simulate tempo
        this.updateTempo(128 + Math.sin(time * 0.1) * 8);

        // Simulate beats
        if (Math.sin(time * 4) > 0.7 && Date.now() - this.lastBeatTime > 400) {
            this.triggerBeatIndicator();
            this.lastBeatTime = Date.now();
        }

        // Simulate performance stats
        this.updatePerformanceStats(
            {
                processingTime: 2.5 + Math.random() * 2,
                frameRate: 58 + Math.random() * 4,
            },
            85 + Math.random() * 10,
        );

        // Update visualization system with demo data
        if (this.videoController && this.visualizationActive) {
            this.videoController.updateAudioData({
                level: audioLevel,
                bass: bass,
                mid: mid,
                treble: treble,
                beat: Math.sin(time * 4) > 0.7,
                tempo: 128 + Math.sin(time * 0.1) * 8,
            });
        }
    }

    updateAudioLevel(level) {
        const percentage = Math.round(level * 100);
        const bar = document.getElementById('audio-level-bar');
        const value = document.getElementById('audio-level-value');

        bar.style.width = `${percentage}%`;
        value.textContent = `${percentage}%`;
    }

    updateFrequencyBands(bands) {
        const updateBand = (name, value) => {
            const clampedValue = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
            const percentage = Math.round(clampedValue * 100);
            const bar = document.getElementById(`${name}-bar`);
            const valueEl = document.getElementById(`${name}-value`);

            bar.style.width = `${percentage}%`;
            valueEl.textContent = `${percentage}%`;

            // Debug: Log what's being set in UI (commented out - too noisy)
            // console.log(`UI Update: ${name} bar set to ${percentage}% (value: ${value.toFixed(3)})`);
        };

        updateBand('bass', bands.bass);
        updateBand('mid', bands.mid);
        updateBand('treble', bands.treble);
    }

    updateTempo(tempo) {
        const tempoValue = document.getElementById('tempo-value');
        if (tempo > 0) {
            tempoValue.textContent = `${Math.round(tempo)} BPM`;
        } else {
            tempoValue.textContent = '-- BPM';
        }
    }

    triggerBeatIndicator() {
        const indicator = document.getElementById('beat-indicator');
        indicator.classList.add('beat');
        setTimeout(() => {
            indicator.classList.remove('beat');
        }, 150);
    }

    updatePerformanceStats(stats, confidence) {
        // Audio latency
        const latency = stats.processingTime || 2 + Math.random() * 3;
        document.getElementById('audio-latency').textContent = `${latency.toFixed(1)} ms`;

        // Processing load
        const load = Math.round((latency / 10) * 100);
        document.getElementById('processing-load').textContent = `${load}%`;

        // Beat confidence
        document.getElementById('beat-confidence').textContent = `${Math.round(confidence)}%`;
    }

    updateConnectionStatus(system, online) {
        const indicator = document.getElementById(`${system}-status`);
        indicator.classList.toggle('online', online);
        indicator.classList.toggle('offline', !online);
    }

    // Control Methods
    setEffect(effectName) {
        this.currentEffect = effectName;
        window.electronAPI.lightShowSetEffect(effectName);
        this.logActivity(`Effect changed to: ${effectName}`);
    }

    async setReactivityMode(mode) {
        if (this.isConnected && window.electronAPI) {
            try {
                // Assuming audioService.setReactivity exists and is exposed via electronAPI
                const result = await window.electronAPI.audioService.setReactivity(mode);
                if (result.success) {
                    this.logActivity(`Reactivity mode: ${mode}`);
                } else {
                    this.logActivity(`Failed to set reactivity mode: ${mode}`, 'error');
                }
            } catch (error) {
                this.logActivity(`Error setting reactivity: ${error.message}`, 'error');
            }
        } else {
            this.logActivity(`Reactivity mode change ignored (demo mode): ${mode}`, 'warning');
        }
    }

    setManualColor(hue, saturation, value) {
        if (this.lightShowEngine && !this.autoModeEnabled) {
            try {
                // Convert HSV to RGB (simplified)
                const rgb = this.hsvToRgb(hue / 360, saturation, value);
                this.dmxController.updateLights(rgb, value);
            } catch (error) {
                console.warn('Error setting manual color:', error);
            }
        }
    }

    selectLightGroup(group) {
        this.logActivity(`Selected light group: ${group}`);
        // Light group selection logic would be implemented here
    }

    allLightsOff() {
        window.electronAPI.lightShowStop();
        this.logActivity('All lights turned off');
    }

    loadConfiguration() {
        this.logActivity('Configuration loaded');
        // Configuration loading logic
    }

    saveConfiguration() {
        this.logActivity('Configuration saved');
        // Configuration saving logic
    }

    async openSettings() {
        this.logActivity('Opening settings...');
        const modal = document.getElementById('settings-modal');
        modal.classList.remove('hidden');

        // Load current settings
        await this.loadCurrentSettings();
    }

    async loadCurrentSettings() {
        // Load current settings into the modal
        try {
            const defaults = this.getDefaultSettings();
            let settingsConfig = null;
            if (window.electronAPI && window.electronAPI.getSettingsConfig) {
                settingsConfig = await window.electronAPI.getSettingsConfig();
            }
            this.settingsConfig = settingsConfig;
            const settings = this.resolveSettingsFromConfig(settingsConfig, defaults);

            document.getElementById('sample-rate').value = settings.audio.sampleRate;
            document.getElementById('chunk-size').value = settings.audio.chunkSize;
            document.getElementById('ultra-low-latency').checked = settings.audio.ultraLowLatency;
            document.getElementById('dmx-port').value = settings.dmx.port;
            document.getElementById('dmx-universe').value = settings.dmx.universe;
            document.getElementById('dmx-simulation').checked = settings.dmx.simulation;
            document.getElementById('gui-update-rate').value = settings.performance.guiUpdateRate;
            document.getElementById('beat-sensitivity').value = settings.performance.beatSensitivity;
            document.getElementById('lights-config-path').value = settings.lighting.configPath;
            document.getElementById('auto-save-config').checked = settings.lighting.autoSave;

            document.getElementById('ai-enabled').checked = settings.audioIntelligence.enabled;
            document.getElementById('ai-model-path').value = settings.audioIntelligence.modelPath;
            document.getElementById('ai-inference-interval').value = settings.audioIntelligence.inferenceIntervalMs;
            document.getElementById('ai-siren-confidence').value = settings.audioIntelligence.thresholds.sirenConfidence;
            document.getElementById('ai-vocal-confidence').value = settings.audioIntelligence.thresholds.vocalConfidence;
            document.getElementById('ai-applause-confidence').value = settings.audioIntelligence.thresholds.applauseConfidence;
            document.getElementById('ai-impact-confidence').value = settings.audioIntelligence.thresholds.impactConfidence;
            document.getElementById('ai-bass-drop-multiplier').value =
                settings.audioIntelligence.thresholds.bassDropMultiplier;
            document.getElementById('ai-build-up-duration').value =
                settings.audioIntelligence.thresholds.buildUpDuration;
            document.getElementById('ai-silence-threshold').value =
                settings.audioIntelligence.thresholds.silenceThreshold;
            document.getElementById('ai-silence-duration').value =
                settings.audioIntelligence.thresholds.silenceDuration;

            const eventToggles = document.querySelectorAll('.ai-event-toggle');
            eventToggles.forEach((checkbox) => {
                checkbox.checked = settings.audioIntelligence.enabledEvents.includes(checkbox.value);
            });

            // Silence settings
            const silenceSettings = settings.silence || { threshold: 0.15, duration: 3 };
            const silenceThresholdEl = document.getElementById('silence-threshold');
            const silenceDurationEl = document.getElementById('silence-duration');
            if (silenceThresholdEl) {
                silenceThresholdEl.value = silenceSettings.threshold;
                silenceThresholdEl.nextElementSibling.textContent = `${Math.round(silenceSettings.threshold * 100)}%`;
            }
            if (silenceDurationEl) {
                silenceDurationEl.value = silenceSettings.duration;
                silenceDurationEl.nextElementSibling.textContent = `${silenceSettings.duration}s`;
            }

            // Update range value display
            document.querySelector('#beat-sensitivity + .range-value').textContent =
                `${settings.performance.beatSensitivity}x`;
        } catch (error) {
            console.warn('Error loading settings:', error);
            this.logActivity('Error loading settings, using defaults', 'warning');
        }
    }

    getDefaultSettings() {
        return {
            audio: {
                sampleRate: 44100,
                chunkSize: 128,
                ultraLowLatency: false,
                device: 'default',
            },
            dmx: {
                port: 'simulation',
                universe: 1,
                simulation: true,
            },
            performance: {
                guiUpdateRate: 60,
                beatSensitivity: 2.2,
            },
            lighting: {
                configPath: 'config/lights.json',
                autoSave: true,
            },
            silence: {
                threshold: 0.15,
                duration: 3,
            },
            audioIntelligence: {
                enabled: false,
                modelPath: '',
                inferenceIntervalMs: 500,
                enabledEvents: [
                    'siren',
                    'vocal_start',
                    'vocal_end',
                    'bass_drop',
                    'build_up',
                    'applause',
                    'impact',
                    'silence',
                ],
                thresholds: {
                    sirenConfidence: 0.7,
                    vocalConfidence: 0.6,
                    applauseConfidence: 0.65,
                    impactConfidence: 0.7,
                    bassDropMultiplier: 3.0,
                    buildUpDuration: 4000,
                    silenceThreshold: 0.05,
                    silenceDuration: 2000,
                },
            },
        };
    }

    resolveSettingsFromConfig(config, defaults) {
        const settings = JSON.parse(JSON.stringify(defaults));
        if (!config) {
            const cached = localStorage.getItem('nodeshow-settings');
            return cached ? { ...settings, ...JSON.parse(cached) } : settings;
        }

        if (config.audio) {
            settings.audio.sampleRate = config.audio.sample_rate ?? settings.audio.sampleRate;
            settings.audio.chunkSize = config.audio.chunk_size ?? settings.audio.chunkSize;
            settings.audio.ultraLowLatency = config.audio.ultra_low_latency ?? settings.audio.ultraLowLatency;
            settings.audio.device = config.audio.input_device ?? settings.audio.device;
            settings.performance.beatSensitivity = config.audio.beat_sensitivity ?? settings.performance.beatSensitivity;
        }
        if (config.dmx) {
            settings.dmx.port = config.dmx.port ?? settings.dmx.port;
            settings.dmx.universe = config.dmx.universe_size ?? settings.dmx.universe;
            settings.dmx.simulation = config.dmx.simulate_mode ?? settings.dmx.simulation;
        }
        if (config.ui) {
            settings.performance.guiUpdateRate = config.ui.update_rate_fps ?? settings.performance.guiUpdateRate;
        }
        if (config.lighting) {
            settings.lighting.configPath = config.lighting.config_path ?? settings.lighting.configPath;
            settings.lighting.autoSave = config.lighting.auto_save ?? settings.lighting.autoSave;
        }
        if (config.silence) {
            settings.silence.threshold = config.silence.threshold ?? settings.silence.threshold;
            settings.silence.duration = config.silence.duration ?? settings.silence.duration;
        }
        if (config.audio_intelligence) {
            settings.audioIntelligence.enabled = config.audio_intelligence.enabled ?? settings.audioIntelligence.enabled;
            settings.audioIntelligence.modelPath = config.audio_intelligence.model_path ?? settings.audioIntelligence.modelPath;
            settings.audioIntelligence.inferenceIntervalMs =
                config.audio_intelligence.inference_interval_ms ?? settings.audioIntelligence.inferenceIntervalMs;
            settings.audioIntelligence.enabledEvents =
                config.audio_intelligence.enabled_events ?? settings.audioIntelligence.enabledEvents;
            const thresholds = config.audio_intelligence.thresholds || {};
            settings.audioIntelligence.thresholds.sirenConfidence =
                thresholds.siren_confidence ?? settings.audioIntelligence.thresholds.sirenConfidence;
            settings.audioIntelligence.thresholds.vocalConfidence =
                thresholds.vocal_confidence ?? settings.audioIntelligence.thresholds.vocalConfidence;
            settings.audioIntelligence.thresholds.applauseConfidence =
                thresholds.applause_confidence ?? settings.audioIntelligence.thresholds.applauseConfidence;
            settings.audioIntelligence.thresholds.impactConfidence =
                thresholds.impact_confidence ?? settings.audioIntelligence.thresholds.impactConfidence;
            settings.audioIntelligence.thresholds.bassDropMultiplier =
                thresholds.bass_drop_multiplier ?? settings.audioIntelligence.thresholds.bassDropMultiplier;
            settings.audioIntelligence.thresholds.buildUpDuration =
                thresholds.build_up_duration ?? settings.audioIntelligence.thresholds.buildUpDuration;
            settings.audioIntelligence.thresholds.silenceThreshold =
                thresholds.silence_threshold ?? settings.audioIntelligence.thresholds.silenceThreshold;
            settings.audioIntelligence.thresholds.silenceDuration =
                thresholds.silence_duration ?? settings.audioIntelligence.thresholds.silenceDuration;
        }

        return settings;
    }

    async applyPersistedSettings() {
        const defaults = this.getDefaultSettings();
        let settingsConfig = null;
        if (window.electronAPI && window.electronAPI.getSettingsConfig) {
            settingsConfig = await window.electronAPI.getSettingsConfig();
        }
        this.settingsConfig = settingsConfig;
        const settings = this.resolveSettingsFromConfig(settingsConfig, defaults);
        this.applySettingsToSystems(settings);
    }

    mergeSettingsConfig(baseConfig, settings) {
        const config = baseConfig ? JSON.parse(JSON.stringify(baseConfig)) : {};
        config.audio = {
            ...(config.audio || {}),
            sample_rate: settings.audio.sampleRate,
            chunk_size: settings.audio.chunkSize,
            ultra_low_latency: settings.audio.ultraLowLatency,
            input_device: settings.audio.device,
            beat_sensitivity: settings.performance.beatSensitivity,
        };
        config.dmx = {
            ...(config.dmx || {}),
            port: settings.dmx.port,
            universe_size: settings.dmx.universe,
            simulate_mode: settings.dmx.simulation,
        };
        config.ui = {
            ...(config.ui || {}),
            update_rate_fps: settings.performance.guiUpdateRate,
        };
        config.lighting = {
            ...(config.lighting || {}),
            config_path: settings.lighting.configPath,
            auto_save: settings.lighting.autoSave,
        };
        config.silence = {
            threshold: settings.silence.threshold,
            duration: settings.silence.duration,
        };
        config.audio_intelligence = {
            enabled: settings.audioIntelligence.enabled,
            model_path: settings.audioIntelligence.modelPath,
            inference_interval_ms: settings.audioIntelligence.inferenceIntervalMs,
            enabled_events: settings.audioIntelligence.enabledEvents,
            thresholds: {
                siren_confidence: settings.audioIntelligence.thresholds.sirenConfidence,
                vocal_confidence: settings.audioIntelligence.thresholds.vocalConfidence,
                applause_confidence: settings.audioIntelligence.thresholds.applauseConfidence,
                impact_confidence: settings.audioIntelligence.thresholds.impactConfidence,
                bass_drop_multiplier: settings.audioIntelligence.thresholds.bassDropMultiplier,
                build_up_duration: settings.audioIntelligence.thresholds.buildUpDuration,
                silence_threshold: settings.audioIntelligence.thresholds.silenceThreshold,
                silence_duration: settings.audioIntelligence.thresholds.silenceDuration,
            },
        };

        return config;
    }

    setupSettingsModal() {
        // Close settings modal
        document.getElementById('close-settings').addEventListener('click', () => {
            document.getElementById('settings-modal').classList.add('hidden');
        });

        // Click outside to close
        document.getElementById('settings-modal').addEventListener('click', (e) => {
            if (e.target.id === 'settings-modal') {
                document.getElementById('settings-modal').classList.add('hidden');
            }
        });

        // Beat sensitivity range update
        const beatSensitivity = document.getElementById('beat-sensitivity');
        const rangeValue = beatSensitivity.nextElementSibling;
        beatSensitivity.addEventListener('input', () => {
            rangeValue.textContent = `${beatSensitivity.value}x`;
        });

        // Silence threshold range update
        const silenceThreshold = document.getElementById('silence-threshold');
        if (silenceThreshold) {
            silenceThreshold.addEventListener('input', () => {
                silenceThreshold.nextElementSibling.textContent = `${Math.round(silenceThreshold.value * 100)}%`;
            });
        }

        // Silence duration range update
        const silenceDuration = document.getElementById('silence-duration');
        if (silenceDuration) {
            silenceDuration.addEventListener('input', () => {
                silenceDuration.nextElementSibling.textContent = `${silenceDuration.value}s`;
            });
        }

        // Apply settings
        document.getElementById('apply-settings').addEventListener('click', () => {
            this.applySettings().catch((error) => {
                this.logActivity(`Error applying settings: ${error.message}`, 'error');
            });
        });

        // Reset settings
        document.getElementById('reset-settings').addEventListener('click', () => {
            this.resetSettings();
        });

        // Browse config file (placeholder)
        document.getElementById('browse-config').addEventListener('click', () => {
            this.logActivity('File browser not yet implemented', 'warning');
        });
    }

    async applySettings() {
        try {
            const silenceThresholdEl = document.getElementById('silence-threshold');
            const silenceDurationEl = document.getElementById('silence-duration');
            const eventToggles = document.querySelectorAll('.ai-event-toggle');
            const enabledEvents = Array.from(eventToggles)
                .filter((checkbox) => checkbox.checked)
                .map((checkbox) => checkbox.value);

            const settings = {
                audio: {
                    sampleRate: parseInt(document.getElementById('sample-rate').value),
                    chunkSize: parseInt(document.getElementById('chunk-size').value),
                    ultraLowLatency: document.getElementById('ultra-low-latency').checked,
                    device: document.getElementById('audio-device').value,
                },
                dmx: {
                    port: document.getElementById('dmx-port').value,
                    universe: parseInt(document.getElementById('dmx-universe').value),
                    simulation: document.getElementById('dmx-simulation').checked,
                },
                performance: {
                    guiUpdateRate: parseInt(document.getElementById('gui-update-rate').value),
                    beatSensitivity: parseFloat(document.getElementById('beat-sensitivity').value),
                },
                lighting: {
                    configPath: document.getElementById('lights-config-path').value,
                    autoSave: document.getElementById('auto-save-config').checked,
                },
                silence: {
                    threshold: silenceThresholdEl ? parseFloat(silenceThresholdEl.value) : 0.15,
                    duration: silenceDurationEl ? parseFloat(silenceDurationEl.value) : 3,
                },
                audioIntelligence: {
                    enabled: document.getElementById('ai-enabled').checked,
                    modelPath: document.getElementById('ai-model-path').value.trim(),
                    inferenceIntervalMs: parseInt(document.getElementById('ai-inference-interval').value),
                    enabledEvents,
                    thresholds: {
                        sirenConfidence: parseFloat(document.getElementById('ai-siren-confidence').value),
                        vocalConfidence: parseFloat(document.getElementById('ai-vocal-confidence').value),
                        applauseConfidence: parseFloat(document.getElementById('ai-applause-confidence').value),
                        impactConfidence: parseFloat(document.getElementById('ai-impact-confidence').value),
                        bassDropMultiplier: parseFloat(document.getElementById('ai-bass-drop-multiplier').value),
                        buildUpDuration: parseFloat(document.getElementById('ai-build-up-duration').value),
                        silenceThreshold: parseFloat(document.getElementById('ai-silence-threshold').value),
                        silenceDuration: parseFloat(document.getElementById('ai-silence-duration').value),
                    },
                },
            };

            // Save settings
            localStorage.setItem('nodeshow-settings', JSON.stringify(settings));
            const mergedConfig = this.mergeSettingsConfig(this.settingsConfig, settings);
            if (window.electronAPI && window.electronAPI.saveSettingsConfig) {
                await window.electronAPI.saveSettingsConfig(mergedConfig);
                this.settingsConfig = mergedConfig;
            }

            // Apply settings to running systems
            this.applySettingsToSystems(settings);

            // Close modal
            document.getElementById('settings-modal').classList.add('hidden');

            this.logActivity('Settings applied successfully');
        } catch (error) {
            throw error;
        }
    }

    applySettingsToSystems(settings) {
        // Apply audio settings
        if (this.webAudioAnalyzer) {
            try {
                this.webAudioAnalyzer.setBeatSensitivity(settings.performance.beatSensitivity);
            } catch (error) {
                console.warn('Error applying audio settings:', error);
            }
        }

        // Apply performance settings
        if (this.animationFrame) {
            cancelAnimationFrame(this.animationFrame);
            this.startUpdateLoop(settings.performance.guiUpdateRate);
        }

        // Apply silence detection settings
        if (settings.silence && window.electronAPI && window.electronAPI.lightShowSetSilenceSettings) {
            window.electronAPI.lightShowSetSilenceSettings(settings.silence.threshold, settings.silence.duration);
            this.logActivity(
                `Silence detection: ${Math.round(settings.silence.threshold * 100)}% threshold, ${settings.silence.duration}s duration`,
            );
        }

        this.logActivity(
            `Applied: ${settings.audio.sampleRate}Hz, ${settings.audio.chunkSize} samples, ${settings.performance.guiUpdateRate}fps`,
        );
    }

    resetSettings() {
        const defaults = this.getDefaultSettings();

        // Reset all form fields
        document.getElementById('sample-rate').value = defaults.audio.sampleRate;
        document.getElementById('chunk-size').value = defaults.audio.chunkSize;
        document.getElementById('ultra-low-latency').checked = defaults.audio.ultraLowLatency;
        document.getElementById('dmx-port').value = defaults.dmx.port;
        document.getElementById('dmx-universe').value = defaults.dmx.universe;
        document.getElementById('dmx-simulation').checked = defaults.dmx.simulation;
        document.getElementById('gui-update-rate').value = defaults.performance.guiUpdateRate;
        document.getElementById('beat-sensitivity').value = defaults.performance.beatSensitivity;
        document.getElementById('lights-config-path').value = defaults.lighting.configPath;
        document.getElementById('auto-save-config').checked = defaults.lighting.autoSave;
        document.getElementById('ai-enabled').checked = defaults.audioIntelligence.enabled;
        document.getElementById('ai-model-path').value = defaults.audioIntelligence.modelPath;
        document.getElementById('ai-inference-interval').value = defaults.audioIntelligence.inferenceIntervalMs;
        document.getElementById('ai-siren-confidence').value = defaults.audioIntelligence.thresholds.sirenConfidence;
        document.getElementById('ai-vocal-confidence').value = defaults.audioIntelligence.thresholds.vocalConfidence;
        document.getElementById('ai-applause-confidence').value =
            defaults.audioIntelligence.thresholds.applauseConfidence;
        document.getElementById('ai-impact-confidence').value =
            defaults.audioIntelligence.thresholds.impactConfidence;
        document.getElementById('ai-bass-drop-multiplier').value =
            defaults.audioIntelligence.thresholds.bassDropMultiplier;
        document.getElementById('ai-build-up-duration').value =
            defaults.audioIntelligence.thresholds.buildUpDuration;
        document.getElementById('ai-silence-threshold').value =
            defaults.audioIntelligence.thresholds.silenceThreshold;
        document.getElementById('ai-silence-duration').value =
            defaults.audioIntelligence.thresholds.silenceDuration;

        const eventToggles = document.querySelectorAll('.ai-event-toggle');
        eventToggles.forEach((checkbox) => {
            checkbox.checked = defaults.audioIntelligence.enabledEvents.includes(checkbox.value);
        });

        // Reset silence settings
        const silenceThresholdEl = document.getElementById('silence-threshold');
        const silenceDurationEl = document.getElementById('silence-duration');
        if (silenceThresholdEl) {
            silenceThresholdEl.value = defaults.silence.threshold;
            silenceThresholdEl.nextElementSibling.textContent = `${Math.round(defaults.silence.threshold * 100)}%`;
        }
        if (silenceDurationEl) {
            silenceDurationEl.value = defaults.silence.duration;
            silenceDurationEl.nextElementSibling.textContent = `${defaults.silence.duration}s`;
        }

        // Update range value display
        document.querySelector('#beat-sensitivity + .range-value').textContent =
            `${defaults.performance.beatSensitivity}x`;

        this.logActivity('Settings reset to defaults');
    }

    // Visualization Control Methods
    setupVisualizationControls() {
        const vizModeSelector = document.getElementById('visualization-mode');
        if (vizModeSelector) {
            vizModeSelector.addEventListener('change', (e) => {
                console.log('Visualization mode changed to:', e.target.value);
                this.setVisualizationMode(e.target.value);
            });
        }

        const toggleVizBtn = document.getElementById('toggle-visualization');
        if (toggleVizBtn) {
            toggleVizBtn.addEventListener('click', () => {
                this.openVisualizationWindow();
            });
        }

        const closeVizBtn = document.getElementById('close-visualization');
        if (closeVizBtn) {
            closeVizBtn.addEventListener('click', () => {
                this.closeVisualizationWindow();
            });
        }

        // Moving head controls
        const movingHeadPattern = document.getElementById('moving-head-pattern');
        if (movingHeadPattern) {
            movingHeadPattern.addEventListener('change', async (e) => {
                const pattern = e.target.value;
                await window.electronAPI.movingHead.setPattern(pattern);
                this.logActivity(`Moving head pattern: ${pattern}`);
            });
        }

        const movingHeadSpeed = document.getElementById('moving-head-speed');
        const movingHeadSpeedValue = document.getElementById('moving-head-speed-value');
        if (movingHeadSpeed && movingHeadSpeedValue) {
            movingHeadSpeed.addEventListener('input', async (e) => {
                const speed = parseFloat(e.target.value);
                movingHeadSpeedValue.textContent = `${speed.toFixed(1)}x`;
                await window.electronAPI.movingHead.setSpeed(speed);
            });
        }

        const movingHeadDimmer = document.getElementById('moving-head-dimmer');
        const movingHeadDimmerValue = document.getElementById('moving-head-dimmer-value');
        if (movingHeadDimmer && movingHeadDimmerValue) {
            movingHeadDimmer.addEventListener('input', async (e) => {
                const level = parseFloat(e.target.value);
                movingHeadDimmerValue.textContent = `${Math.round(level * 100)}%`;
                await window.electronAPI.movingHead.setDimmer(level);
            });
        }

        // Load current moving head settings
        this.loadMovingHeadSettings();
    }

    async loadMovingHeadSettings() {
        try {
            const pattern = await window.electronAPI.movingHead.getPattern();
            const speed = await window.electronAPI.movingHead.getSpeed();
            const dimmer = await window.electronAPI.movingHead.getDimmer();

            const patternSelect = document.getElementById('moving-head-pattern');
            const speedSlider = document.getElementById('moving-head-speed');
            const speedValue = document.getElementById('moving-head-speed-value');
            const dimmerSlider = document.getElementById('moving-head-dimmer');
            const dimmerValue = document.getElementById('moving-head-dimmer-value');

            if (patternSelect) patternSelect.value = pattern;
            if (speedSlider) speedSlider.value = speed;
            if (speedValue) speedValue.textContent = `${speed.toFixed(1)}x`;
            if (dimmerSlider) dimmerSlider.value = dimmer;
            if (dimmerValue) dimmerValue.textContent = `${Math.round(dimmer * 100)}%`;
        } catch (error) {
            console.error('Failed to load moving head settings:', error);
        }
    }

    async setVisualizationMode(mode) {
        console.log('setVisualizationMode called with:', mode);
        this.currentVisualization = mode;
        if (this.visualizationController && this.visualizationActive) {
            this.visualizationController.setVisualizationMode(mode);
            this.logActivity(`Visualization mode: ${mode}`);
        }

        // Also update external visualization window
        try {
            if (window.electronAPI && window.electronAPI.invoke) {
                console.log('Sending visualization mode to main process:', mode);
                await window.electronAPI.setVisualizationMode(mode);
            }
        } catch (error) {
            console.warn('Failed to update external visualization mode:', error);
        }

        this.updateSongSummary(this.currentSong);
    }

    async openVisualizationWindow() {
        const statusText = document.getElementById('viz-status-text');

        try {
            if (window.electronAPI && window.electronAPI.invoke) {
                const result = await window.electronAPI.createVisualizationWindow();
                if (result.success) {
                    this.visualizationActive = true;
                    if (statusText) statusText.textContent = 'Visualization Window Open';
                    this.logActivity(`Opened visualization window on external screen`);

                    // Set the visualization mode
                    await window.electronAPI.setVisualizationMode(this.currentVisualization);
                } else {
                    if (statusText) statusText.textContent = `Error: ${result.message}`;
                    this.logActivity(`Failed to open visualization window: ${result.message}`, 'error');
                }
            }
        } catch (error) {
            console.warn('Failed to create external visualization window:', error);
            if (statusText) statusText.textContent = 'Error creating visualization window';
        }
    }

    async closeVisualizationWindow() {
        const statusText = document.getElementById('viz-status-text');

        try {
            if (window.electronAPI && window.electronAPI.invoke) {
                const result = await window.electronAPI.closeVisualizationWindow();
                if (result.success) {
                    this.visualizationActive = false;
                    if (statusText) statusText.textContent = 'Ready';
                    this.logActivity('Closed external visualization window');
                } else {
                    if (statusText) statusText.textContent = `Error: ${result.message}`;
                    this.logActivity(`Failed to close visualization window: ${result.message}`, 'error');
                }
            }
        } catch (error) {
            console.warn('Failed to close external visualization window:', error);
            if (statusText) statusText.textContent = 'Error closing visualization window';
        }
    }

    // Audio Diagnostics Methods
    setupDiagnostics() {
        // Refresh diagnostics button
        document.getElementById('refresh-diagnostics').addEventListener('click', () => {
            this.refreshDiagnostics();
        });

        // Initial diagnostics load
        this.refreshDiagnostics();
    }

    async refreshDiagnostics() {
        try {
            if (this.webAudioAnalyzer && this.isConnected) {
                // Show Web Audio API status (real microphone)
                this.updateDiagnosticsDisplay({
                    isRunning: true,
                    config: { sampleRate: 44100, device: 'Microphone' },
                    isConnected: true,
                    averageLatency: 0.5, // WebAudioAnalyzer has very low latency (direct processing)
                    processingTime: this.webAudioAnalyzer.processingTime || 0,
                });
            } else if (window.electronAPI && this.isConnected) {
                // Get diagnostics from main process (IPC audio)
                const diagnostics = await window.electronAPI.audioService.getDiagnostics();
                this.updateDiagnosticsDisplay(diagnostics);
            } else {
                // Show demo mode diagnostics
                this.updateDiagnosticsDisplay({
                    isRunning: false,
                    config: { sampleRate: 'Demo Mode', device: 'Simulated' },
                    error: 'Demo Mode Active',
                });
            }
        } catch (error) {
            console.error('Failed to refresh diagnostics:', error);
            this.logActivity(`Diagnostics error: ${error.message}`, 'error');
        }
    }

    updateDiagnosticsDisplay(diagnostics) {
        // Microphone status
        const micStatus = document.getElementById('mic-status');
        if (diagnostics.isRunning && this.isConnected) {
            micStatus.textContent = 'Connected';
            micStatus.className = 'diagnostic-value success';
        } else if (diagnostics.error) {
            micStatus.textContent = 'Error';
            micStatus.className = 'diagnostic-value error';
        } else {
            micStatus.textContent = 'Demo Mode';
            micStatus.className = 'diagnostic-value warning';
        }

        // Sample rate
        const sampleRateStatus = document.getElementById('sample-rate-status');
        if (diagnostics.config && diagnostics.config.sampleRate) {
            sampleRateStatus.textContent = `${diagnostics.config.sampleRate}Hz`;
            sampleRateStatus.className = 'diagnostic-value success';
        } else {
            sampleRateStatus.textContent = 'Unknown';
            sampleRateStatus.className = 'diagnostic-value error';
        }

        // FFT Analysis
        const fftStatus = document.getElementById('fft-status');
        if (this.webAudioAnalyzer && this.isConnected) {
            // For WebAudioAnalyzer, always show as active when connected
            fftStatus.textContent = 'Active';
            fftStatus.className = 'diagnostic-value success';
        } else if (this.realAudioData && this.realAudioData.musicData) {
            const hasFreqData = this.realAudioData.musicData.frequencies;
            if (hasFreqData && (hasFreqData.bass > 0 || hasFreqData.mid > 0 || hasFreqData.treble > 0)) {
                fftStatus.textContent = 'Active';
                fftStatus.className = 'diagnostic-value success';
            } else {
                fftStatus.textContent = 'No Signal';
                fftStatus.className = 'diagnostic-value warning';
            }
        } else {
            fftStatus.textContent = 'Inactive';
            fftStatus.className = 'diagnostic-value error';
        }

        // IPC Latency
        const ipcLatency = document.getElementById('ipc-latency');
        if (diagnostics.averageLatency !== undefined) {
            ipcLatency.textContent = `${diagnostics.averageLatency.toFixed(1)} ms`;
            if (diagnostics.averageLatency < 5) {
                ipcLatency.className = 'diagnostic-value success';
            } else if (diagnostics.averageLatency < 10) {
                ipcLatency.className = 'diagnostic-value warning';
            } else {
                ipcLatency.className = 'diagnostic-value error';
            }
        } else {
            ipcLatency.textContent = 'Unknown';
            ipcLatency.className = 'diagnostic-value error';
        }
    }

    // Utility Methods
    hsvToRgb(h, s, v) {
        let r, g, b;
        const i = Math.floor(h * 6);
        const f = h * 6 - i;
        const p = v * (1 - s);
        const q = v * (1 - f * s);
        const t = v * (1 - (1 - f) * s);

        switch (i % 6) {
            case 0:
                ((r = v), (g = t), (b = p));
                break;
            case 1:
                ((r = q), (g = v), (b = p));
                break;
            case 2:
                ((r = p), (g = v), (b = t));
                break;
            case 3:
                ((r = p), (g = q), (b = v));
                break;
            case 4:
                ((r = t), (g = p), (b = v));
                break;
            case 5:
                ((r = v), (g = p), (b = q));
                break;
        }

        return {
            r: Math.round(r * 255),
            g: Math.round(g * 255),
            b: Math.round(b * 255),
        };
    }

    logActivity(message, type = 'info') {
        const logContainer = document.getElementById('log-container');
        const timestamp = new Date().toLocaleTimeString();
        const logEntry = document.createElement('div');
        logEntry.className = 'log-entry';
        logEntry.textContent = `[${timestamp}] ${message}`;

        if (type === 'error') {
            logEntry.style.color = 'var(--status-offline)';
        } else if (type === 'warning') {
            logEntry.style.color = 'var(--status-warning)';
        }

        logContainer.appendChild(logEntry);
        logContainer.scrollTop = logContainer.scrollHeight;

        // Keep only last 50 entries
        while (logContainer.children.length > 50) {
            logContainer.removeChild(logContainer.firstChild);
        }
    }

    startDemoData() {
        // Enhanced demo mode with more realistic simulation
        this.logActivity('Demo mode: Simulating audio-reactive lighting');

        // Periodically simulate different effects
        setInterval(() => {
            if (!this.isConnected) {
                const effects = ['par_impact', 'wash_pulse', 'color_chase', 'soft_pulse'];
                const randomEffect = effects[Math.floor(Math.random() * effects.length)];
                document.getElementById('effect-selector').value = randomEffect;
                this.logActivity(`Demo: Auto-switched to ${randomEffect}`);
            }
        }, 15000);
    }

    // Song Configuration System
    setupSongConfiguration() {
        // Song list click events - delegate to handle dynamically added songs
        document.getElementById('song-list').addEventListener('click', (e) => {
            const songItem = e.target.closest('.song-item');
            if (songItem) {
                if (e.target.classList.contains('load-btn')) {
                    // Select song button clicked
                    const songName = songItem.dataset.song;
                    this.selectSong(songName);
                    // Update active state
                    document.querySelectorAll('.song-item').forEach((item) => item.classList.remove('active'));
                    songItem.classList.add('active');
                } else if (e.target.classList.contains('edit-btn')) {
                    // Edit song button clicked
                    const songName = songItem.dataset.song;
                    if (songName) {
                        this.openSongEditor(songName);
                    }
                } else if (e.target.classList.contains('delete-btn')) {
                    // Delete song button clicked
                    const songName = songItem.dataset.song;
                    if (songName && confirm(`Delete song "${songName}"?`)) {
                        this.deleteSongFromList(songName);
                    }
                }
            }
        });

        // New song button
        document.getElementById('new-song-config').addEventListener('click', () => {
            this.openSongEditor();
        });
    }

    async loadSongConfiguration() {
        try {
            const songsData = await window.electronAPI.getSongsConfig();
            if (songsData) {
                this.songsConfig = songsData;
                this.populateSongSelector();
                this.logActivity('Song configuration loaded successfully');
                this.updateSongSummary(this.currentSong);
            } else {
                console.warn('Songs configuration file not found:');
                this.logActivity('No songs configuration file found', 'warning');
                this.updateSongSummary(this.currentSong);
            }
        } catch (error) {
            console.error('Failed to load songs configuration:', error);
            this.logActivity(`Failed to load songs: ${error.message}`, 'error');
            this.updateSongSummary(this.currentSong);
        }
    }

    setupSongDragAndDrop(songItem) {
        songItem.addEventListener('dragstart', (e) => {
            songItem.classList.add('dragging');
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', songItem.dataset.song);
        });

        songItem.addEventListener('dragend', (e) => {
            songItem.classList.remove('dragging');
            document.querySelectorAll('.song-item').forEach((item) => {
                item.classList.remove('drag-over');
            });
        });

        songItem.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';

            const draggingItem = document.querySelector('.dragging');
            if (draggingItem && draggingItem !== songItem && !songItem.classList.contains('manual-control')) {
                songItem.classList.add('drag-over');
            }
        });

        songItem.addEventListener('dragleave', (e) => {
            songItem.classList.remove('drag-over');
        });

        songItem.addEventListener('drop', (e) => {
            e.preventDefault();
            songItem.classList.remove('drag-over');

            if (songItem.classList.contains('manual-control')) {
                return;
            }

            const draggingItem = document.querySelector('.dragging');
            if (draggingItem && draggingItem !== songItem) {
                this.reorderSongs(draggingItem.dataset.song, songItem.dataset.song);
            }
        });
    }

    async reorderSongs(draggedSongName, targetSongName) {
        if (!this.songsConfig || !this.songsConfig.songs) return;

        const songNames = Object.keys(this.songsConfig.songs);
        const currentOrder = songNames
            .map((name) => ({
                name,
                order: this.songsConfig.songs[name].order ?? 999999,
            }))
            .sort((a, b) => {
                if (a.order !== b.order) return a.order - b.order;
                return a.name.localeCompare(b.name);
            });

        const draggedIndex = currentOrder.findIndex((s) => s.name === draggedSongName);
        const targetIndex = currentOrder.findIndex((s) => s.name === targetSongName);

        if (draggedIndex === -1 || targetIndex === -1) return;

        const [removed] = currentOrder.splice(draggedIndex, 1);
        currentOrder.splice(targetIndex, 0, removed);

        currentOrder.forEach((song, index) => {
            this.songsConfig.songs[song.name].order = index;
        });

        await window.electronAPI.saveSongsConfig(this.songsConfig);
        this.populateSongSelector();
        this.logActivity(`Reordered: ${draggedSongName}`);
    }

    populateSongSelector() {
        const songList = document.getElementById('song-list');
        if (!songList) {
            console.error('populateSongSelector: song-list element not found');
            return;
        }

        console.log('populateSongSelector: Starting to populate song list');
        console.log('populateSongSelector: songsConfig exists?', !!this.songsConfig);
        console.log('populateSongSelector: songs object exists?', !!(this.songsConfig && this.songsConfig.songs));
        console.log(
            'populateSongSelector: number of songs:',
            this.songsConfig?.songs ? Object.keys(this.songsConfig.songs).length : 0,
        );

        // Keep Manual Control item and clear others
        const manualControl = songList.querySelector('.manual-control');
        songList.innerHTML = '';
        if (manualControl) {
            songList.appendChild(manualControl);
        }

        if (this.songsConfig && this.songsConfig.songs) {
            // Sort by custom order field, then alphabetically
            const sortedSongNames = Object.keys(this.songsConfig.songs).sort((a, b) => {
                const orderA = this.songsConfig.songs[a].order ?? 999999;
                const orderB = this.songsConfig.songs[b].order ?? 999999;
                if (orderA !== orderB) {
                    return orderA - orderB;
                }
                return a.localeCompare(b);
            });

            sortedSongNames.forEach((songName) => {
                const songConfig = this.songsConfig.songs[songName];
                const songItem = document.createElement('div');
                songItem.className = 'song-item';
                songItem.dataset.song = songName;
                songItem.draggable = true;

                const artistLabel = songConfig.artist || '';
                const vizModeRaw =
                    songConfig.visualization_mode || (songConfig.media_mode === 'visualization' ? 'auto' : 'off');
                const vizLabel =
                    vizModeRaw === 'none' || vizModeRaw === 'off' ? 'Off' : this.formatDisplayName(vizModeRaw, 'Auto');
                const reactivityLabel = this.formatDisplayName(songConfig.reactivity_mode, 'Med');
                const primaryColorLabel = this.formatDisplayName(songConfig.color_bias, 'White');
                const secondaryColorLabel = this.formatDisplayName(songConfig.secondary_color_bias, 'Blue');

                const detailsText = artistLabel
                    ? `${artistLabel} • ${vizLabel} • ${reactivityLabel} • ${primaryColorLabel}/${secondaryColorLabel}`
                    : `${vizLabel} • ${reactivityLabel} • ${primaryColorLabel}/${secondaryColorLabel}`;

                songItem.innerHTML = `
                    <div class="song-info">
                        <div class="song-name">${songName}</div>
                        <div class="song-details">${detailsText}</div>
                    </div>
                    <div class="song-actions">
                        <button class="load-btn">Select</button>
                        <button class="edit-btn">Edit</button>
                        <button class="delete-btn">×</button>
                    </div>
                `;

                this.setupSongDragAndDrop(songItem);
                songList.appendChild(songItem);
            });

            this.logActivity(`Loaded ${Object.keys(this.songsConfig.songs).length} song configurations`);
        }
    }

    async selectSong(songName) {
        // Stop any currently playing video
        try {
            await window.electronAPI.videoStop();
        } catch (error) {
            console.error('Failed to stop video:', error);
        }

        if (this.songsConfig && this.songsConfig.songs && this.songsConfig.songs[songName]) {
            const rawSong = this.songsConfig.songs[songName];
            const derivedMediaMode = rawSong.media_mode || (rawSong.video_path ? 'video' : 'visualization');
            const normalizedSong = {
                ...rawSong,
                name: songName,
                media_mode: derivedMediaMode,
            };

            this.currentSong = normalizedSong;

            // Send song configuration to light show service using normalized media mode
            await window.electronAPI.lightShowSetSongConfig(this.currentSong);

            // Auto-load visualization ONLY if media_mode is visualization (not for video songs)
            const vizMode =
                this.currentSong.visualization_mode && this.currentSong.visualization_mode !== 'none'
                    ? this.currentSong.visualization_mode
                    : null;

            if (this.currentSong.media_mode === 'visualization' && vizMode) {
                // Update UI dropdown
                document.getElementById('visualization-mode').value = vizMode;

                // Open visualization window if not already open
                if (!this.visualizationActive) {
                    await this.openVisualizationWindow();
                    // Give window time to fully initialize
                    await new Promise((resolve) => setTimeout(resolve, 500));
                }

                // Set visualization mode AFTER window is open
                await this.setVisualizationMode(vizMode);

                this.logActivity(`Auto-loaded ${vizMode} visualization for ${songName}`);
            }

            // Close visualization window if this is a video song
            if (this.currentSong.media_mode === 'video' && this.visualizationActive) {
                await this.closeVisualizationWindow();
                this.logActivity(`Closed visualization for video song: ${songName}`);
            }

            // Auto-play video if configured for song
            if (this.currentSong.media_mode === 'video' && this.currentSong.video_path) {
                try {
                    const result = await window.electronAPI.videoPlay(this.currentSong.video_path, 2);
                    if (result) {
                        this.logActivity(`Playing video: ${this.currentSong.video_path}`);
                    } else {
                        this.logActivity(`Failed to play video: ${this.currentSong.video_path}`, 'error');
                    }
                } catch (error) {
                    console.error('Video playback error:', error);
                    this.logActivity(`Video playback error: ${error.message}`, 'error');
                }
            }

            this.logActivity(`Selected song: ${songName}`);
            this.updateSongSummary(this.currentSong);
        } else {
            this.currentSong = null;

            // Stop any playing video
            try {
                await window.electronAPI.videoStop();
            } catch (error) {
                console.error('Failed to stop video:', error);
            }

            // Clear song configuration (manual control)
            window.electronAPI.lightShowSetSongConfig(null);

            this.logActivity('Switched to manual control');
            this.updateSongSummary(null);
        }
    }

    loadSongConfig(songName) {
        if (!this.currentSong) {
            this.selectSong(songName);
        }

        if (this.currentSong) {
            try {
                // Apply reactivity mode
                if (this.currentSong.reactivity_mode) {
                    document.getElementById('reactivity-mode').value = this.currentSong.reactivity_mode;
                }

                // Set visualization mode if configured
                if (this.currentSong.visualization_mode && this.currentSong.visualization_mode !== 'none') {
                    document.getElementById('visualization-mode').value = this.currentSong.visualization_mode;
                    this.setVisualizationMode(this.currentSong.visualization_mode);
                }

                // Apply colors (convert color names to HSL)
                if (this.currentSong.color_bias) {
                    this.setColorFromBias(this.currentSong.color_bias, 'primary');
                }

                if (this.currentSong.secondary_color_bias) {
                    this.setColorFromBias(this.currentSong.secondary_color_bias, 'secondary');
                }

                // Start visualization automatically if configured
                if (this.currentSong.media_mode === 'visualization' && !this.visualizationActive) {
                    this.openVisualizationWindow();
                }

                this.logActivity(`Applied configuration for: ${songName}`);
                this.logActivity(
                    `Colors: ${this.currentSong.color_bias} / ${this.currentSong.secondary_color_bias || 'none'}`,
                );
                this.logActivity(
                    `Mode: ${this.currentSong.reactivity_mode}, Viz: ${this.currentSong.visualization_mode || 'none'}`,
                );
            } catch (error) {
                console.error('Failed to apply song configuration:', error);
                this.logActivity(`Failed to apply song config: ${error.message}`, 'error');
            }
        }
    }

    getBiasColorDefinition(colorName) {
        if (!colorName) {
            return this.biasColorMap.default;
        }
        const key = colorName.toLowerCase();
        return this.biasColorMap[key] || this.biasColorMap.default;
    }

    setColorFromBias(colorName, type = 'primary') {
        const color = this.getBiasColorDefinition(colorName);
        if (color) {
            document.getElementById('hue-slider').value = color.hue;
            document.getElementById('saturation-slider').value = color.saturation;
            document.getElementById('brightness-slider').value = color.brightness;
            this.updateColorPreview();
        }
    }

    setSummaryColor(type, colorName) {
        const chip = document.getElementById(`summary-${type}-chip`);
        const nameEl = document.getElementById(`summary-${type}-name`);
        if (!chip || !nameEl) {
            return;
        }

        if (!colorName) {
            chip.style.background = 'transparent';
            chip.style.borderColor = 'var(--border-secondary)';
            nameEl.textContent = '—';
            return;
        }

        const colorDef = this.getBiasColorDefinition(colorName);
        const cssColor = `hsl(${colorDef.hue}, ${colorDef.saturation}%, ${colorDef.brightness}%)`;
        chip.style.background = cssColor;
        chip.style.borderColor = 'rgba(255, 255, 255, 0.25)';
        nameEl.textContent = this.formatDisplayName(colorName, colorName);
    }

    formatDisplayName(value, fallback = '—') {
        if (!value) {
            return fallback;
        }
        return String(value)
            .replace(/_/g, ' ')
            .replace(/\b\w/g, (char) => char.toUpperCase());
    }

    updateSongSummary(songConfig) {
        const titleEl = document.getElementById('summary-song-title');
        if (!titleEl) {
            return;
        }

        const artistEl = document.getElementById('summary-artist');
        const reactivityEl = document.getElementById('summary-reactivity');
        const vizEl = document.getElementById('summary-visualization');
        const mediaEl = document.getElementById('summary-media-mode');

        if (!songConfig) {
            titleEl.textContent = 'Manual Control';
            artistEl.textContent = '—';
            reactivityEl.textContent = 'Manual';
            vizEl.textContent = this.formatDisplayName(this.currentVisualization, 'Manual');
            mediaEl.textContent = 'Manual';
            this.setSummaryColor('primary', null);
            this.setSummaryColor('secondary', null);
            return;
        }

        titleEl.textContent = songConfig.name || 'Preset';
        artistEl.textContent = songConfig.artist || '—';
        reactivityEl.textContent = this.formatDisplayName(songConfig.reactivity_mode, 'Default');

        let vizDisplay = 'Off';
        if (songConfig.visualization_mode && songConfig.visualization_mode !== 'none') {
            vizDisplay = this.formatDisplayName(songConfig.visualization_mode, 'Off');
        } else if (songConfig.media_mode === 'visualization') {
            vizDisplay = 'Auto';
        }
        vizEl.textContent = vizDisplay;

        const mediaMode = songConfig.media_mode || 'manual';
        mediaEl.textContent = this.formatDisplayName(mediaMode, mediaMode === 'manual' ? 'Manual' : 'Default');

        this.setSummaryColor('primary', songConfig.color_bias);
        this.setSummaryColor('secondary', songConfig.secondary_color_bias);
    }

    updateColorPreview() {
        const hue = document.getElementById('hue-slider').value;
        const saturation = document.getElementById('saturation-slider').value;
        const brightness = document.getElementById('brightness-slider').value;

        const colorPreview = document.getElementById('color-preview');
        if (colorPreview) {
            colorPreview.style.background = `hsl(${hue}, ${saturation}%, ${brightness}%)`;
        }

        // Update value displays
        document.getElementById('hue-value').textContent = `${hue}°`;
        document.getElementById('saturation-value').textContent = `${saturation}%`;
        document.getElementById('brightness-value').textContent = `${brightness}%`;
    }

    // Song Editor Methods
    setupSongEditor() {
        // Close button
        document.getElementById('close-song-editor').addEventListener('click', () => {
            this.closeSongEditor();
        });

        // Save button
        document.getElementById('save-song-config').addEventListener('click', () => {
            this.saveSongConfig();
        });

        // Delete button
        document.getElementById('delete-song-config').addEventListener('click', () => {
            this.deleteSongConfig();
        });

        // Test configuration button
        document.getElementById('test-song-config').addEventListener('click', () => {
            this.testSongConfig();
        });

        // Color change listeners
        document.getElementById('edit-primary-color').addEventListener('change', () => {
            this.updateColorPreview();
        });

        document.getElementById('edit-secondary-color').addEventListener('change', () => {
            this.updateColorPreview();
        });

        // Range input listeners
        const rangeInputs = ['edit-intensity', 'edit-mic-sensitivity', 'edit-random-color-percent'];

        rangeInputs.forEach((id) => {
            const element = document.getElementById(id);
            if (element) {
                element.addEventListener('input', (e) => {
                    const valueSpan = e.target.nextElementSibling;
                    if (valueSpan && valueSpan.classList.contains('range-value')) {
                        if (id === 'edit-random-color-percent') {
                            valueSpan.textContent = `${e.target.value}%`;
                        } else {
                            valueSpan.textContent = e.target.value;
                        }
                    }
                    this.updatePreviewValues();
                });
            }
        });

        // Form change listeners for preview
        const formElements = ['song-name', 'edit-reactivity-mode', 'edit-media-mode', 'edit-visualization-mode'];

        formElements.forEach((id) => {
            const element = document.getElementById(id);
            if (element) {
                element.addEventListener('change', () => {
                    this.updatePreviewValues();
                });
            }
        });
    }

    openSongEditor(songName = null) {
        this.currentEditingSong = songName;
        const modal = document.getElementById('song-editor-modal');
        modal.classList.remove('hidden');

        if (songName && this.songsConfig && this.songsConfig.songs[songName]) {
            // Edit existing song
            this.loadSongIntoEditor(this.songsConfig.songs[songName], songName);
            document.getElementById('delete-song-config').style.display = 'inline-block';
        } else {
            // New song
            this.clearSongEditor();
            document.getElementById('delete-song-config').style.display = 'none';
        }

        this.updateColorPreview();
        this.updatePreviewValues();
        this.logActivity(songName ? `Editing song: ${songName}` : 'Creating new song');
    }

    closeSongEditor() {
        document.getElementById('song-editor-modal').classList.add('hidden');
        this.currentEditingSong = null;
    }

    loadSongIntoEditor(song, songName) {
        // Basic info
        document.getElementById('song-name').value = songName || '';
        document.getElementById('song-artist').value = song.artist || '';

        // Audio settings
        document.getElementById('edit-reactivity-mode').value = song.reactivity_mode || 'medium';
        document.getElementById('edit-intensity').value = song.intensity || 255;
        document.getElementById('edit-mic-sensitivity').value = song.mic_sensitivity || 0.4;

        // Color settings
        document.getElementById('edit-primary-color').value = song.color_bias || 'white';
        document.getElementById('edit-secondary-color').value = song.secondary_color_bias || 'blue';
        document.getElementById('edit-random-color-percent').value = song.random_color_percentage || 50;

        // Media settings
        document.getElementById('edit-media-mode').value = song.media_mode || 'visualization';
        document.getElementById('edit-visualization-mode').value = song.visualization_mode || 'psychedelic';
        document.getElementById('edit-video-path').value = song.video_path || '';

        // Notes
        document.getElementById('edit-notes').value = song.notes || '';

        // Update range value displays
        document.querySelector('#edit-intensity + .range-value').textContent = song.intensity || 255;
        document.querySelector('#edit-mic-sensitivity + .range-value').textContent = song.mic_sensitivity || 0.4;
        document.querySelector('#edit-random-color-percent + .range-value').textContent =
            `${song.random_color_percentage || 50}%`;
    }

    clearSongEditor() {
        // Clear all form fields
        document.getElementById('song-name').value = '';
        document.getElementById('song-artist').value = '';
        document.getElementById('edit-reactivity-mode').value = 'medium';
        document.getElementById('edit-intensity').value = 255;
        document.getElementById('edit-mic-sensitivity').value = 0.4;
        document.getElementById('edit-primary-color').value = 'white';
        document.getElementById('edit-secondary-color').value = 'blue';
        document.getElementById('edit-random-color-percent').value = 50;
        document.getElementById('edit-media-mode').value = 'visualization';
        document.getElementById('edit-visualization-mode').value = 'psychedelic';
        document.getElementById('edit-video-path').value = '';
        document.getElementById('edit-notes').value = '';

        // Update range displays
        document.querySelector('#edit-intensity + .range-value').textContent = '255';
        document.querySelector('#edit-mic-sensitivity + .range-value').textContent = '0.4';
        document.querySelector('#edit-random-color-percent + .range-value').textContent = '50%';
    }

    updateColorPreview() {
        const primaryColor = document.getElementById('edit-primary-color').value;
        const secondaryColor = document.getElementById('edit-secondary-color').value;

        const colorMap = {
            red: '#ff4444',
            orange: '#ff8844',
            yellow: '#ffff44',
            green: '#44ff44',
            blue: '#4444ff',
            purple: '#8844ff',
            pink: '#ff44ff',
            white: '#ffffff',
        };

        const primaryPreview = document.getElementById('primary-color-preview');
        const secondaryPreview = document.getElementById('secondary-color-preview');

        if (primaryPreview) {
            primaryPreview.style.background = colorMap[primaryColor] || '#ffffff';
        }

        if (secondaryPreview) {
            secondaryPreview.style.background = colorMap[secondaryColor] || '#4444ff';
        }
    }

    updatePreviewValues() {
        const primaryColor = document.getElementById('edit-primary-color').value;
        const secondaryColor = document.getElementById('edit-secondary-color').value;
        const reactivityMode = document.getElementById('edit-reactivity-mode').value;
        const visualizationMode = document.getElementById('edit-visualization-mode').value;
        const randomPercent = document.getElementById('edit-random-color-percent').value;

        // Update preview display
        document.getElementById('preview-colors').textContent = `${primaryColor} / ${secondaryColor}`;
        document.getElementById('preview-mode').textContent = `${reactivityMode} + ${visualizationMode}`;
        document.getElementById('preview-random').textContent = `${randomPercent}%`;
    }

    async saveSongConfig() {
        try {
            const songName = document.getElementById('song-name').value.trim();
            if (!songName) {
                this.logActivity('Please enter a song name', 'error');
                return;
            }

            // Create song config object
            const songConfig = {
                intensity: parseInt(document.getElementById('edit-intensity').value),
                reactivity_mode: document.getElementById('edit-reactivity-mode').value,
                mic_sensitivity: parseFloat(document.getElementById('edit-mic-sensitivity').value),
                color_bias: document.getElementById('edit-primary-color').value,
                secondary_color_bias: document.getElementById('edit-secondary-color').value,
                random_color_percentage: parseInt(document.getElementById('edit-random-color-percent').value),
                media_mode: document.getElementById('edit-media-mode').value,
                visualization_mode: document.getElementById('edit-visualization-mode').value,
                video_path: document.getElementById('edit-video-path').value.trim(),
                notes: document.getElementById('edit-notes').value.trim(),
                artist: document.getElementById('song-artist').value.trim(),
            };

            // Add to songs config
            if (!this.songsConfig) {
                this.songsConfig = { songs: {} };
            }

            // Preserve existing order when updating, or assign new order for new songs
            const existingOrder = this.songsConfig.songs[songName]?.order;
            if (existingOrder !== undefined) {
                songConfig.order = existingOrder;
            } else {
                // New song - put at end
                const maxOrder = Math.max(
                    -1,
                    ...Object.values(this.songsConfig.songs).map((s) => s.order ?? -1)
                );
                songConfig.order = maxOrder + 1;
            }

            this.songsConfig.songs[songName] = songConfig;

            // Save to file
            await this.saveSongConfigurationFile();

            // Refresh song selector
            this.populateSongSelector();

            // Close editor
            this.closeSongEditor();

            this.logActivity(`Song configuration saved: ${songName}`);
        } catch (error) {
            console.error('Failed to save song configuration:', error);
            this.logActivity(`Failed to save song: ${error.message}`, 'error');
        }
    }

    async deleteSongConfig() {
        if (!this.currentEditingSong) return;

        if (confirm(`Are you sure you want to delete the song configuration for "${this.currentEditingSong}"?`)) {
            try {
                if (this.songsConfig && this.songsConfig.songs) {
                    delete this.songsConfig.songs[this.currentEditingSong];
                    await this.saveSongConfigurationFile();
                    this.populateSongSelector();
                    this.closeSongEditor();
                    this.logActivity(`Deleted song: ${this.currentEditingSong}`);
                }
            } catch (error) {
                console.error('Failed to delete song:', error);
                this.logActivity(`Failed to delete song: ${error.message}`, 'error');
            }
        }
    }

    async deleteSongFromList(songName) {
        try {
            if (this.songsConfig && this.songsConfig.songs && this.songsConfig.songs[songName]) {
                delete this.songsConfig.songs[songName];
                await this.saveSongConfigurationFile();
                this.populateSongSelector();
                this.logActivity(`Deleted song: ${songName}`);

                // If current song was deleted, switch to manual control
                if (this.currentSong && this.currentSong.name === songName) {
                    this.selectSong('');
                    document.querySelector('.manual-control').classList.add('active');
                }
            }
        } catch (error) {
            console.error('Failed to delete song:', error);
            this.logActivity(`Failed to delete song: ${error.message}`, 'error');
        }
    }

    testSongConfig() {
        // Apply current editor settings temporarily for testing
        const testConfig = {
            reactivity_mode: document.getElementById('edit-reactivity-mode').value,
            color_bias: document.getElementById('edit-primary-color').value,
            secondary_color_bias: document.getElementById('edit-secondary-color').value,
            visualization_mode: document.getElementById('edit-visualization-mode').value,
            media_mode: document.getElementById('edit-media-mode').value,
        };

        // Apply reactivity mode
        if (this.webAudioAnalyzer) {
            this.webAudioAnalyzer.setReactivityMode(testConfig.reactivity_mode);
        }

        // Apply colors
        this.setColorFromBias(testConfig.color_bias);

        // Start visualization if configured
        if (testConfig.media_mode === 'visualization' && !this.visualizationActive) {
            this.setVisualizationMode(testConfig.visualization_mode);
            this.openVisualizationWindow();
        }

        this.logActivity('Testing song configuration...');
    }

    async saveSongConfigurationFile() {
        try {
            await window.electronAPI.saveSongsConfig(this.songsConfig);
            this.logActivity('Song configuration file saved');
        } catch (error) {
            console.error('Failed to save song configuration file:', error);
            throw error;
        }
    }
}

// Initialize the application when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.nodeShow = new NodeShowRenderer();
});

// Handle window close
window.addEventListener('beforeunload', () => {
    if (window.nodeShow && window.nodeShow.animationFrame) {
        cancelAnimationFrame(window.nodeShow.animationFrame);
    }
});
