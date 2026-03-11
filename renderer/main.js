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
        this.lyricRulesDraft = [];
        this.activeLyricRuleId = null;
        this.lyricModalMode = 'global';
        this.songLyricEditorState = null;
        this.fixturesDraft = [];
        this.activeFixtureId = null;
        this.fixtureConfigPath = null;
        this.lastLyricTranscript = null;
        this.ipcListenersReady = false;
        this.videoSamplerActive = false;
        this.videoSamplerStream = null;
        this.videoSamplerTimer = null;
        this.videoSamplerCanvas = null;
        this.videoSamplerContext = null;
        this.videoSampleBox = { x: 0.35, y: 0.35, width: 0.3, height: 0.3 };
        this.videoSampleIntervalMs = 200;
        this.videoModeBrightness = 0.45;
        this.videoModeCameraId = '';
        this.audioDeviceLabels = {};
        this.audioInputDeviceId = 'default';
        this.songFingerprintData = null;
        this.songFingerprintFrames = {};
        this.songFingerprintFrameHz = 5;
        this.songMatchBuffer = [];
        this.songMatchLastSampleTime = 0;
        this.songMatchLastMatchTime = 0;
        this.songMatchCooldownUntil = 0;
        this.songMatchConfig = null;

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
            this.setupIpcEventListeners();
            await this.initializeBackend();
            this.setupEventListeners();
            this.setupSettingsModal();
            this.setupVideoSamplerControls();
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
            this.setupIpcEventListeners();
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

    setupIpcEventListeners() {
        if (this.ipcListenersReady) {
            return;
        }
        if (!window.electronAPI || !window.electronAPI.on) {
            return;
        }

        window.electronAPI.on('activity-log', (payload) => {
            if (!payload) {
                return;
            }
            this.logActivity(payload.message, payload.type || 'info');
        });

        window.electronAPI.on('lyrics-transcript', (payload) => {
            if (!payload || !payload.text) {
                return;
            }
            this.lastLyricTranscript = payload;
        });

        this.ipcListenersReady = true;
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
            this.updateSongMatch(musicData);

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
            this.updateSongMatch(musicData);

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

        this.updateVideoSamplerState(mode);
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
            this.applyFrequencyRangeInputs(settings.audio.frequencyRanges);
            this.applyBandSensitivityInputs(settings.audio.bandSensitivity);
            document.getElementById('dmx-port').value = settings.dmx.port;
            document.getElementById('dmx-universe').value = settings.dmx.universe;
            document.getElementById('dmx-simulation').checked = settings.dmx.simulation;
            document.getElementById('gui-update-rate').value = settings.performance.guiUpdateRate;
            document.getElementById('beat-sensitivity').value = settings.performance.beatSensitivity;
            document.getElementById('lights-config-path').value = settings.lighting.configPath;
            document.getElementById('auto-save-config').checked = settings.lighting.autoSave;
            await this.refreshAudioDeviceList(settings.audio.device);
            const audioDeviceSelect = document.getElementById('audio-device');
            if (audioDeviceSelect) {
                audioDeviceSelect.value = settings.audio.device || 'default';
            }
            this.audioInputDeviceId = settings.audio.device || 'default';
            this.updateAudioInputStatus();

            const songMatchEnabled = document.getElementById('song-match-enabled');
            if (songMatchEnabled) {
                songMatchEnabled.checked = settings.songMatch.enabled;
            }
            const songMatchWindow = document.getElementById('song-match-window');
            if (songMatchWindow) {
                songMatchWindow.value = settings.songMatch.matchWindowSeconds;
            }
            const songMatchInterval = document.getElementById('song-match-interval');
            if (songMatchInterval) {
                songMatchInterval.value = settings.songMatch.matchIntervalMs;
            }
            const songMatchScore = document.getElementById('song-match-score');
            if (songMatchScore) {
                songMatchScore.value = settings.songMatch.minScore;
                songMatchScore.nextElementSibling.textContent = settings.songMatch.minScore.toFixed(2);
            }
            const songMatchCooldown = document.getElementById('song-match-cooldown');
            if (songMatchCooldown) {
                songMatchCooldown.value = settings.songMatch.cooldownMs;
            }
            this.songMatchConfig = settings.songMatch;
            this.updateSongMatchStatus();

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

            const lyricsEnabled = document.getElementById('lyrics-enabled');
            if (lyricsEnabled) {
                lyricsEnabled.checked = settings.lyricsIntelligence.enabled;
            }
            const lyricsProvider = document.getElementById('lyrics-provider');
            if (lyricsProvider) {
                lyricsProvider.value = settings.lyricsIntelligence.provider;
            }
            const lyricsModelPath = document.getElementById('lyrics-model-path');
            if (lyricsModelPath) {
                lyricsModelPath.value = settings.lyricsIntelligence.modelPath;
            }
            const lyricsLanguage = document.getElementById('lyrics-language');
            if (lyricsLanguage) {
                lyricsLanguage.value = settings.lyricsIntelligence.language;
            }
            const lyricsMinConfidence = document.getElementById('lyrics-min-confidence');
            if (lyricsMinConfidence) {
                lyricsMinConfidence.value = settings.lyricsIntelligence.minConfidence;
            }
            const lyricsCooldown = document.getElementById('lyrics-cooldown-ms');
            if (lyricsCooldown) {
                lyricsCooldown.value = settings.lyricsIntelligence.cooldownMs;
            }
            this.setLyricRulesDraft(settings.lyricsIntelligence.rules);

            const videoBrightness = document.getElementById('video-mode-brightness');
            if (videoBrightness) {
                videoBrightness.value = settings.videoMode.brightness;
                videoBrightness.nextElementSibling.textContent = `${Math.round(settings.videoMode.brightness * 100)}%`;
            }
            const videoInterval = document.getElementById('video-mode-sample-interval');
            if (videoInterval) {
                videoInterval.value = settings.videoMode.sampleIntervalMs;
            }
            const videoSmoothing = document.getElementById('video-mode-smoothing');
            if (videoSmoothing) {
                videoSmoothing.value = settings.videoMode.smoothing;
                videoSmoothing.nextElementSibling.textContent = settings.videoMode.smoothing.toFixed(2);
            }
            await this.refreshVideoDeviceList(settings.videoMode.cameraId);
            const videoCamera = document.getElementById('video-mode-camera');
            if (videoCamera) {
                videoCamera.value = settings.videoMode.cameraId || '';
            }
            this.videoModeCameraId = settings.videoMode.cameraId || '';
            if (settings.videoMode.sampleBox) {
                this.videoSampleBox = { ...settings.videoMode.sampleBox };
                this.applyVideoSampleBoxStyle();
            }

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
            this.updateBandSensitivityValueLabels(settings.audio.bandSensitivity);
        } catch (error) {
            console.warn('Error loading settings:', error);
            this.logActivity('Error loading settings, using defaults', 'warning');
        }
    }

    getDefaultSettings() {
        const defaultLyricRules = [
            {
                id: 'police',
                label: 'Police / Law',
                keywords: ['police', 'law', 'cop', 'siren', 'sheriff'],
                targets: ['wash', 'par', 'movingHead'],
                mode: 'replace',
                intensity: 1,
                durationMs: 2000,
                cooldownMs: 2000,
                priority: 90,
                color: '#ff0000',
                altColor: '#0000ff',
                rateMs: 200,
                movingHeadMode: 'spotlight',
            },
            {
                id: 'heaven',
                label: 'Heaven',
                keywords: ['heaven', 'angel', 'angels'],
                targets: ['wash', 'par', 'movingHead'],
                mode: 'replace',
                intensity: 0.9,
                durationMs: 1800,
                cooldownMs: 1500,
                priority: 80,
                color: '#ffffff',
                altColor: '#3a8bff',
                rateMs: 400,
                movingHeadMode: 'spotlight',
            },
            {
                id: 'love',
                label: 'Love',
                keywords: ['love', 'loving', 'lover'],
                targets: ['wash', 'par'],
                mode: 'replace',
                intensity: 0.9,
                durationMs: 1600,
                cooldownMs: 1500,
                priority: 78,
                color: '#ff3b3b',
                altColor: '#ffffff',
                rateMs: 350,
            },
            {
                id: 'walls',
                label: 'Walls',
                keywords: ['wall', 'walls'],
                targets: ['wash', 'par'],
                mode: 'overlay',
                intensity: 0.8,
                durationMs: 1800,
                cooldownMs: 1500,
                priority: 72,
                color: '#2f7d3b',
                altColor: '#6b4a2b',
                rateMs: 450,
            },
        ];

        return {
            audio: {
                sampleRate: 44100,
                chunkSize: 128,
                ultraLowLatency: false,
                device: 'default',
                frequencyRanges: {
                    bassLowHz: 40,
                    bassHighHz: 220,
                    midHighHz: 2000,
                    trebleHighHz: 9000,
                },
                bandSensitivity: {
                    bass: 1,
                    mid: 1,
                    treble: 1,
                },
            },
            songMatch: {
                enabled: false,
                matchWindowSeconds: 12,
                matchIntervalMs: 2500,
                minScore: 0.72,
                cooldownMs: 20000,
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
            lyricsIntelligence: {
                enabled: false,
                provider: 'macos_speech',
                modelPath: '',
                language: 'en-US',
                minConfidence: 0.6,
                cooldownMs: 1500,
                rules: defaultLyricRules,
            },
            videoMode: {
                brightness: 0.45,
                sampleIntervalMs: 200,
                smoothing: 0.08,
                cameraId: '',
                sampleBox: {
                    x: 0.35,
                    y: 0.35,
                    width: 0.3,
                    height: 0.3,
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
            if (config.audio.frequency_ranges) {
                settings.audio.frequencyRanges = {
                    bassLowHz: config.audio.frequency_ranges.bass_low_hz ?? settings.audio.frequencyRanges.bassLowHz,
                    bassHighHz:
                        config.audio.frequency_ranges.bass_high_hz ?? settings.audio.frequencyRanges.bassHighHz,
                    midHighHz: config.audio.frequency_ranges.mid_high_hz ?? settings.audio.frequencyRanges.midHighHz,
                    trebleHighHz:
                        config.audio.frequency_ranges.treble_high_hz ?? settings.audio.frequencyRanges.trebleHighHz,
                };
            }
            if (config.audio.band_sensitivity) {
                settings.audio.bandSensitivity = this.sanitizeBandSensitivity({
                    bass: config.audio.band_sensitivity.bass ?? settings.audio.bandSensitivity.bass,
                    mid: config.audio.band_sensitivity.mid ?? settings.audio.bandSensitivity.mid,
                    treble: config.audio.band_sensitivity.treble ?? settings.audio.bandSensitivity.treble,
                });
            }
        }
        if (config.song_match) {
            settings.songMatch.enabled = config.song_match.enabled ?? settings.songMatch.enabled;
            settings.songMatch.matchWindowSeconds =
                config.song_match.match_window_seconds ?? settings.songMatch.matchWindowSeconds;
            settings.songMatch.matchIntervalMs =
                config.song_match.match_interval_ms ?? settings.songMatch.matchIntervalMs;
            settings.songMatch.minScore = config.song_match.min_score ?? settings.songMatch.minScore;
            settings.songMatch.cooldownMs = config.song_match.cooldown_ms ?? settings.songMatch.cooldownMs;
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
        if (config.video_mode) {
            settings.videoMode.brightness = config.video_mode.brightness ?? settings.videoMode.brightness;
            settings.videoMode.sampleIntervalMs =
                config.video_mode.sample_interval_ms ?? settings.videoMode.sampleIntervalMs;
            settings.videoMode.smoothing = config.video_mode.smoothing ?? settings.videoMode.smoothing;
            settings.videoMode.cameraId = config.video_mode.camera_id ?? settings.videoMode.cameraId;
            if (config.video_mode.sample_box) {
                settings.videoMode.sampleBox = {
                    x: config.video_mode.sample_box.x ?? settings.videoMode.sampleBox.x,
                    y: config.video_mode.sample_box.y ?? settings.videoMode.sampleBox.y,
                    width: config.video_mode.sample_box.width ?? settings.videoMode.sampleBox.width,
                    height: config.video_mode.sample_box.height ?? settings.videoMode.sampleBox.height,
                };
            }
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
        if (config.lyrics_intelligence) {
            settings.lyricsIntelligence.enabled =
                config.lyrics_intelligence.enabled ?? settings.lyricsIntelligence.enabled;
            settings.lyricsIntelligence.provider =
                config.lyrics_intelligence.provider ?? settings.lyricsIntelligence.provider;
            settings.lyricsIntelligence.modelPath =
                config.lyrics_intelligence.model_path ?? settings.lyricsIntelligence.modelPath;
            settings.lyricsIntelligence.language =
                config.lyrics_intelligence.language ?? settings.lyricsIntelligence.language;
            settings.lyricsIntelligence.minConfidence =
                config.lyrics_intelligence.min_confidence ?? settings.lyricsIntelligence.minConfidence;
            settings.lyricsIntelligence.cooldownMs =
                config.lyrics_intelligence.cooldown_ms ?? settings.lyricsIntelligence.cooldownMs;

            if (Array.isArray(config.lyrics_intelligence.rules)) {
                settings.lyricsIntelligence.rules = config.lyrics_intelligence.rules.map((rule, index) => {
                    const safeRule = rule || {};
                    return {
                        id: safeRule.id ?? `rule_${index + 1}`,
                        label: safeRule.label ?? `Rule ${index + 1}`,
                        keywords: Array.isArray(safeRule.keywords) ? safeRule.keywords : [],
                        targets: Array.isArray(safeRule.targets) ? safeRule.targets : [],
                        mode: safeRule.mode ?? 'replace',
                        intensity: safeRule.intensity ?? 1,
                        durationMs: safeRule.duration_ms ?? 1500,
                        cooldownMs: safeRule.cooldown_ms ?? 1500,
                        priority: safeRule.priority ?? 80,
                        color: safeRule.color ?? '#ffffff',
                        altColor: safeRule.alt_color ?? undefined,
                        rateMs: safeRule.rate_ms ?? undefined,
                        movingHeadMode: safeRule.moving_head_mode ?? undefined,
                    };
                });
            }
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
        await this.applySettingsToSystems(settings);
        const reactivityMode = document.getElementById('reactivity-mode');
        if (reactivityMode) {
            this.updateVideoSamplerState(reactivityMode.value);
        }
        await this.refreshAudioDeviceList(settings.audio.device);
        await this.loadSongFingerprints();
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
            frequency_ranges: {
                bass_low_hz: settings.audio.frequencyRanges.bassLowHz,
                bass_high_hz: settings.audio.frequencyRanges.bassHighHz,
                mid_high_hz: settings.audio.frequencyRanges.midHighHz,
                treble_high_hz: settings.audio.frequencyRanges.trebleHighHz,
            },
            band_sensitivity: {
                bass: settings.audio.bandSensitivity.bass,
                mid: settings.audio.bandSensitivity.mid,
                treble: settings.audio.bandSensitivity.treble,
            },
        };
        config.song_match = {
            enabled: settings.songMatch.enabled,
            match_window_seconds: settings.songMatch.matchWindowSeconds,
            match_interval_ms: settings.songMatch.matchIntervalMs,
            min_score: settings.songMatch.minScore,
            cooldown_ms: settings.songMatch.cooldownMs,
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
        config.video_mode = {
            brightness: settings.videoMode.brightness,
            sample_interval_ms: settings.videoMode.sampleIntervalMs,
            smoothing: settings.videoMode.smoothing,
            camera_id: settings.videoMode.cameraId,
            sample_box: settings.videoMode.sampleBox,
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
        config.lyrics_intelligence = {
            enabled: settings.lyricsIntelligence.enabled,
            provider: settings.lyricsIntelligence.provider,
            model_path: settings.lyricsIntelligence.modelPath,
            language: settings.lyricsIntelligence.language,
            min_confidence: settings.lyricsIntelligence.minConfidence,
            cooldown_ms: settings.lyricsIntelligence.cooldownMs,
            rules: settings.lyricsIntelligence.rules.map((rule) => ({
                id: rule.id,
                label: rule.label,
                keywords: rule.keywords,
                targets: rule.targets,
                mode: rule.mode,
                intensity: rule.intensity,
                duration_ms: rule.durationMs,
                cooldown_ms: rule.cooldownMs,
                priority: rule.priority,
                color: rule.color,
                alt_color: rule.altColor,
                rate_ms: rule.rateMs,
                moving_head_mode: rule.movingHeadMode,
            })),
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

        ['bass', 'mid', 'treble'].forEach((band) => {
            const input = document.getElementById(`band-sensitivity-${band}`);
            if (!input) {
                return;
            }
            input.addEventListener('input', () => {
                this.updateSingleBandSensitivityValueLabel(band, parseFloat(input.value));
            });
        });

        const songMatchScore = document.getElementById('song-match-score');
        if (songMatchScore) {
            songMatchScore.addEventListener('input', () => {
                songMatchScore.nextElementSibling.textContent = parseFloat(songMatchScore.value).toFixed(2);
            });
        }

        const frequencyInputs = [
            document.getElementById('freq-bass-low'),
            document.getElementById('freq-bass-high'),
            document.getElementById('freq-mid-high'),
            document.getElementById('freq-treble-high'),
        ].filter(Boolean);
        if (frequencyInputs.length) {
            const syncFrequencyInputs = () => {
                const ranges = this.sanitizeFrequencyRanges({
                    bassLowHz: parseFloat(document.getElementById('freq-bass-low').value),
                    bassHighHz: parseFloat(document.getElementById('freq-bass-high').value),
                    midHighHz: parseFloat(document.getElementById('freq-mid-high').value),
                    trebleHighHz: parseFloat(document.getElementById('freq-treble-high').value),
                });
                this.applyFrequencyRangeInputs(ranges);
            };
            frequencyInputs.forEach((input) => {
                input.addEventListener('change', syncFrequencyInputs);
            });
        }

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

        const videoBrightness = document.getElementById('video-mode-brightness');
        if (videoBrightness) {
            videoBrightness.addEventListener('input', () => {
                videoBrightness.nextElementSibling.textContent = `${Math.round(videoBrightness.value * 100)}%`;
            });
        }
        const videoSmoothing = document.getElementById('video-mode-smoothing');
        if (videoSmoothing) {
            videoSmoothing.addEventListener('input', () => {
                videoSmoothing.nextElementSibling.textContent = parseFloat(videoSmoothing.value).toFixed(2);
            });
        }
        const videoCamera = document.getElementById('video-mode-camera');
        if (videoCamera) {
            videoCamera.addEventListener('change', () => {
                this.videoModeCameraId = videoCamera.value || '';
                if (this.videoSamplerActive) {
                    this.stopVideoSampler();
                    this.startVideoSampler();
                }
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

        const manageLyricRulesBtn = document.getElementById('lyrics-manage-rules');
        if (manageLyricRulesBtn) {
            manageLyricRulesBtn.addEventListener('click', () => {
                this.lyricModalMode = 'global';
                this.openLyricRulesModal();
            });
        }

        const addLyricRuleBtn = document.getElementById('lyrics-add-rule');
        if (addLyricRuleBtn) {
            addLyricRuleBtn.addEventListener('click', () => {
                this.addLyricRule();
            });
        }

        const lyricRulesList = document.getElementById('lyrics-rule-list');
        if (lyricRulesList) {
            lyricRulesList.addEventListener('click', (event) => {
                const target = event.target;
                if (!(target instanceof HTMLElement)) {
                    return;
                }
                const button = target.closest('.lyrics-rule-item');
                if (!button) {
                    return;
                }
                const ruleId = button.dataset.ruleId;
                if (ruleId) {
                    this.selectLyricRule(ruleId);
                }
            });
        }

        const lyricEditor = document.getElementById('lyrics-rule-editor');
        if (lyricEditor) {
            lyricEditor.addEventListener('input', (event) => {
                const target = event.target;
                if (target && target.matches('[data-field="color-picker"]')) {
                    lyricEditor.querySelector('[data-field="color"]').value = target.value;
                }
                if (target && target.matches('[data-field="alt-color-picker"]')) {
                    lyricEditor.querySelector('[data-field="alt-color"]').value = target.value;
                }
                this.syncActiveLyricRule();
                this.renderLyricRuleList();
            });
            lyricEditor.addEventListener('change', (event) => {
                const target = event.target;
                if (target && target.matches('[data-field="color"]')) {
                    lyricEditor.querySelector('[data-field="color-picker"]').value =
                        this.normalizeColorValue(target.value);
                }
                if (target && target.matches('[data-field="alt-color"]')) {
                    lyricEditor.querySelector('[data-field="alt-color-picker"]').value =
                        this.normalizeColorValue(target.value);
                }
                this.syncActiveLyricRule();
                this.renderLyricRuleList();
            });
        }

        const deleteLyricRuleBtn = document.getElementById('lyrics-delete-rule');
        if (deleteLyricRuleBtn) {
            deleteLyricRuleBtn.addEventListener('click', () => {
                this.deleteActiveLyricRule();
            });
        }

        const closeLyricsModal = () => {
            this.closeLyricRulesModal();
        };
        const closeLyricsBtn = document.getElementById('close-lyrics-rules');
        if (closeLyricsBtn) {
            closeLyricsBtn.addEventListener('click', closeLyricsModal);
        }
        const closeLyricsFooter = document.getElementById('close-lyrics-rules-footer');
        if (closeLyricsFooter) {
            closeLyricsFooter.addEventListener('click', closeLyricsModal);
        }
        const lyricsModal = document.getElementById('lyrics-rule-modal');
        if (lyricsModal) {
            lyricsModal.addEventListener('click', (event) => {
                if (event.target && event.target.id === 'lyrics-rule-modal') {
                    closeLyricsModal();
                }
            });
        }

        const lyricTestBtn = document.getElementById('lyrics-test-btn');
        if (lyricTestBtn) {
            lyricTestBtn.addEventListener('click', () => {
                const testInput = document.getElementById('lyrics-test-input');
                if (!testInput || !window.electronAPI?.lyricsService?.sendTranscript) {
                    return;
                }
                const text = testInput.value.trim();
                if (!text) {
                    return;
                }
                window.electronAPI.lyricsService.sendTranscript({ text, confidence: 0.9 });
                this.logActivity(`Lyric test sent: \"${text}\"`);
            });
        }

        const manageFixturesBtn = document.getElementById('manage-fixtures');
        if (manageFixturesBtn) {
            manageFixturesBtn.addEventListener('click', () => {
                this.openFixturesModal();
            });
        }

        const audioDeviceSelect = document.getElementById('audio-device');
        if (audioDeviceSelect) {
            audioDeviceSelect.addEventListener('change', () => {
                this.audioInputDeviceId = audioDeviceSelect.value || 'default';
                this.updateAudioInputStatus();
            });
        }

        const songMatchReload = document.getElementById('song-match-reload');
        if (songMatchReload) {
            songMatchReload.addEventListener('click', () => {
                this.loadSongFingerprints(true);
            });
        }

        const addFixtureBtn = document.getElementById('fixtures-add');
        if (addFixtureBtn) {
            addFixtureBtn.addEventListener('click', () => {
                this.addFixture();
            });
        }

        const fixturesList = document.getElementById('fixtures-list');
        if (fixturesList) {
            fixturesList.addEventListener('click', (event) => {
                const target = event.target;
                if (!(target instanceof HTMLElement)) {
                    return;
                }
                const button = target.closest('.fixtures-item');
                if (!button) {
                    return;
                }
                const fixtureId = button.dataset.fixtureId;
                if (fixtureId) {
                    this.selectFixture(fixtureId);
                }
            });
        }

        const fixturesEditor = document.getElementById('fixtures-editor');
        if (fixturesEditor) {
            fixturesEditor.addEventListener('input', () => {
                this.syncActiveFixture();
                this.renderFixturesList();
            });
            fixturesEditor.addEventListener('change', () => {
                this.syncActiveFixture();
                this.renderFixturesList();
            });
        }

        const deleteFixtureBtn = document.getElementById('fixtures-delete');
        if (deleteFixtureBtn) {
            deleteFixtureBtn.addEventListener('click', () => {
                this.deleteActiveFixture();
            });
        }

        const saveFixturesBtn = document.getElementById('fixtures-save');
        if (saveFixturesBtn) {
            saveFixturesBtn.addEventListener('click', () => {
                this.saveFixtures();
            });
        }

        const applyFixtureTemplateBtn = document.getElementById('fixtures-apply-template');
        if (applyFixtureTemplateBtn) {
            applyFixtureTemplateBtn.addEventListener('click', () => {
                this.applyFixtureTemplate();
            });
        }

        const closeFixturesBtn = document.getElementById('close-fixtures');
        if (closeFixturesBtn) {
            closeFixturesBtn.addEventListener('click', () => {
                this.closeFixturesModal();
            });
        }

        const cancelFixturesBtn = document.getElementById('fixtures-cancel');
        if (cancelFixturesBtn) {
            cancelFixturesBtn.addEventListener('click', () => {
                this.closeFixturesModal();
            });
        }

        const fixturesModal = document.getElementById('fixtures-modal');
        if (fixturesModal) {
            fixturesModal.addEventListener('click', (event) => {
                if (event.target && event.target.id === 'fixtures-modal') {
                    this.closeFixturesModal();
                }
            });
        }
    }

    setupVideoSamplerControls() {
        const openSamplerBtn = document.getElementById('video-sampler-open');
        if (openSamplerBtn) {
            openSamplerBtn.addEventListener('click', () => {
                this.openVideoSamplerModal();
            });
        }

        const closeSamplerBtn = document.getElementById('close-video-sampler');
        if (closeSamplerBtn) {
            closeSamplerBtn.addEventListener('click', () => {
                this.closeVideoSamplerModal();
            });
        }

        const closeSamplerFooter = document.getElementById('close-video-sampler-footer');
        if (closeSamplerFooter) {
            closeSamplerFooter.addEventListener('click', () => {
                this.closeVideoSamplerModal();
            });
        }

        const samplerModal = document.getElementById('video-sampler-modal');
        if (samplerModal) {
            samplerModal.addEventListener('click', (event) => {
                if (event.target && event.target.id === 'video-sampler-modal') {
                    this.closeVideoSamplerModal();
                }
            });
        }

        const sampleBox = document.getElementById('video-sample-box');
        const stage = document.getElementById('video-sampler-stage');
        if (sampleBox && stage) {
            let isDragging = false;
            let dragOffsetX = 0;
            let dragOffsetY = 0;
            let isResizing = false;
            let resizeStartX = 0;
            let resizeStartY = 0;
            let startWidth = 0;
            let startHeight = 0;

            this.applyVideoSampleBoxStyle();

            const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

            const onMove = (event) => {
                if (!isDragging && !isResizing) {
                    return;
                }
                const rect = stage.getBoundingClientRect();
                const boxRect = sampleBox.getBoundingClientRect();
                const clientX = event.touches ? event.touches[0].clientX : event.clientX;
                const clientY = event.touches ? event.touches[0].clientY : event.clientY;
                if (isResizing) {
                    const deltaX = clientX - resizeStartX;
                    const deltaY = clientY - resizeStartY;
                    const minSize = 40;
                    const maxWidth = rect.width - (boxRect.left - rect.left);
                    const maxHeight = rect.height - (boxRect.top - rect.top);
                    const nextWidth = clamp(startWidth + deltaX, minSize, maxWidth);
                    const nextHeight = clamp(startHeight + deltaY, minSize, maxHeight);
                    this.videoSampleBox.width = nextWidth / rect.width;
                    this.videoSampleBox.height = nextHeight / rect.height;
                    this.applyVideoSampleBoxStyle();
                } else {
                    const nextLeft = clamp(clientX - rect.left - dragOffsetX, 0, rect.width - boxRect.width);
                    const nextTop = clamp(clientY - rect.top - dragOffsetY, 0, rect.height - boxRect.height);
                    this.videoSampleBox.x = nextLeft / rect.width;
                    this.videoSampleBox.y = nextTop / rect.height;
                    this.applyVideoSampleBoxStyle();
                }
            };

            const onUp = () => {
                isDragging = false;
                isResizing = false;
                document.removeEventListener('mousemove', onMove);
                document.removeEventListener('touchmove', onMove);
                document.removeEventListener('mouseup', onUp);
                document.removeEventListener('touchend', onUp);
            };

            const onDown = (event) => {
                event.preventDefault();
                isDragging = true;
                const rect = stage.getBoundingClientRect();
                const boxRect = sampleBox.getBoundingClientRect();
                const clientX = event.touches ? event.touches[0].clientX : event.clientX;
                const clientY = event.touches ? event.touches[0].clientY : event.clientY;
                dragOffsetX = clientX - boxRect.left;
                dragOffsetY = clientY - boxRect.top;
                this.videoSampleBox.width = boxRect.width / rect.width;
                this.videoSampleBox.height = boxRect.height / rect.height;
                document.addEventListener('mousemove', onMove);
                document.addEventListener('touchmove', onMove);
                document.addEventListener('mouseup', onUp);
                document.addEventListener('touchend', onUp);
            };

            sampleBox.addEventListener('mousedown', onDown);
            sampleBox.addEventListener('touchstart', onDown);

            const resizeHandle = sampleBox.querySelector('.video-sample-handle');
            if (resizeHandle) {
                const onResizeStart = (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    isResizing = true;
                    const rect = stage.getBoundingClientRect();
                    const boxRect = sampleBox.getBoundingClientRect();
                    const clientX = event.touches ? event.touches[0].clientX : event.clientX;
                    const clientY = event.touches ? event.touches[0].clientY : event.clientY;
                    resizeStartX = clientX;
                    resizeStartY = clientY;
                    startWidth = boxRect.width;
                    startHeight = boxRect.height;
                    this.videoSampleBox.x = (boxRect.left - rect.left) / rect.width;
                    this.videoSampleBox.y = (boxRect.top - rect.top) / rect.height;
                    document.addEventListener('mousemove', onMove);
                    document.addEventListener('touchmove', onMove);
                    document.addEventListener('mouseup', onUp);
                    document.addEventListener('touchend', onUp);
                };
                resizeHandle.addEventListener('mousedown', onResizeStart);
                resizeHandle.addEventListener('touchstart', onResizeStart);
            }
        }
    }

    async openVideoSamplerModal() {
        const modal = document.getElementById('video-sampler-modal');
        if (modal) {
            modal.classList.remove('hidden');
        }
        this.applyVideoSampleBoxStyle();
        await this.startVideoSampler();
    }

    closeVideoSamplerModal() {
        const modal = document.getElementById('video-sampler-modal');
        if (modal) {
            modal.classList.add('hidden');
        }
        this.persistVideoSampleBox().catch((error) => {
            console.warn('Failed to persist video sample box:', error);
        });
    }

    async startVideoSampler() {
        if (this.videoSamplerActive) {
            return;
        }
        const videoElement = document.getElementById('video-sampler-preview');
        const sampleBox = document.getElementById('video-sample-box');
        const stage = document.getElementById('video-sampler-stage');
        if (!videoElement || !navigator.mediaDevices?.getUserMedia) {
            this.logActivity('Camera not available for video mode.', 'warning');
            return;
        }
        try {
            const constraints = this.videoModeCameraId
                ? { video: { deviceId: { exact: this.videoModeCameraId } }, audio: false }
                : { video: true, audio: false };
            const stream = await navigator.mediaDevices.getUserMedia(constraints);
            this.videoSamplerStream = stream;
            videoElement.srcObject = stream;
            await videoElement.play();
            if (sampleBox && stage) {
                this.applyVideoSampleBoxStyle();
                const stageRect = stage.getBoundingClientRect();
                const boxRect = sampleBox.getBoundingClientRect();
                this.videoSampleBox.width = boxRect.width / stageRect.width;
                this.videoSampleBox.height = boxRect.height / stageRect.height;
            }
            this.videoSamplerActive = true;
            await this.refreshVideoDeviceList(this.videoModeCameraId);
            this.restartVideoSamplerTimer();
        } catch (error) {
            console.error('Video sampler start failed:', error);
            this.logActivity(`Camera access failed: ${error.message}`, 'warning');
        }
    }

    stopVideoSampler() {
        if (this.videoSamplerTimer) {
            clearInterval(this.videoSamplerTimer);
            this.videoSamplerTimer = null;
        }
        if (this.videoSamplerStream) {
            this.videoSamplerStream.getTracks().forEach((track) => track.stop());
            this.videoSamplerStream = null;
        }
        const videoElement = document.getElementById('video-sampler-preview');
        if (videoElement) {
            videoElement.srcObject = null;
        }
        this.videoSamplerActive = false;
    }

    async refreshVideoDeviceList(selectedId = '') {
        const cameraSelect = document.getElementById('video-mode-camera');
        if (!cameraSelect || !navigator.mediaDevices?.enumerateDevices) {
            return;
        }
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const cameras = devices.filter((device) => device.kind === 'videoinput');
            cameraSelect.innerHTML = '';
            const defaultOption = document.createElement('option');
            defaultOption.value = '';
            defaultOption.textContent = 'Default Camera';
            cameraSelect.appendChild(defaultOption);
            cameras.forEach((camera, index) => {
                const option = document.createElement('option');
                option.value = camera.deviceId;
                option.textContent = camera.label || `Camera ${index + 1}`;
                cameraSelect.appendChild(option);
            });
            cameraSelect.value = selectedId || '';
        } catch (error) {
            console.warn('Failed to list cameras:', error);
        }
    }

    applyVideoSampleBoxStyle() {
        const sampleBox = document.getElementById('video-sample-box');
        if (!sampleBox) {
            return;
        }
        sampleBox.style.left = `${this.videoSampleBox.x * 100}%`;
        sampleBox.style.top = `${this.videoSampleBox.y * 100}%`;
        sampleBox.style.width = `${this.videoSampleBox.width * 100}%`;
        sampleBox.style.height = `${this.videoSampleBox.height * 100}%`;
    }

    async persistVideoSampleBox() {
        const sampleBox = { ...this.videoSampleBox };
        let config = this.settingsConfig;
        if (!config && window.electronAPI?.getSettingsConfig) {
            config = await window.electronAPI.getSettingsConfig();
            this.settingsConfig = config;
        }
        const updated = config ? JSON.parse(JSON.stringify(config)) : {};
        updated.video_mode = {
            ...(updated.video_mode || {}),
            sample_box: sampleBox,
        };
        if (window.electronAPI?.saveSettingsConfig) {
            await window.electronAPI.saveSettingsConfig(updated);
            this.settingsConfig = updated;
        }
    }

    restartVideoSamplerTimer() {
        if (!this.videoSamplerActive) {
            return;
        }
        if (this.videoSamplerTimer) {
            clearInterval(this.videoSamplerTimer);
        }
        this.videoSamplerTimer = setInterval(() => {
            this.sampleVideoColor();
        }, this.videoSampleIntervalMs);
    }

    sampleVideoColor() {
        const videoElement = document.getElementById('video-sampler-preview');
        const stage = document.getElementById('video-sampler-stage');
        if (!videoElement || !stage || videoElement.readyState < 2) {
            return;
        }
        if (!this.videoSamplerCanvas) {
            this.videoSamplerCanvas = document.createElement('canvas');
            this.videoSamplerContext = this.videoSamplerCanvas.getContext('2d');
        }
        if (!this.videoSamplerContext) {
            return;
        }
        const box = this.videoSampleBox;
        const sx = box.x * videoElement.videoWidth;
        const sy = box.y * videoElement.videoHeight;
        const sw = Math.max(2, box.width * videoElement.videoWidth);
        const sh = Math.max(2, box.height * videoElement.videoHeight);

        this.videoSamplerCanvas.width = sw;
        this.videoSamplerCanvas.height = sh;

        this.videoSamplerContext.drawImage(videoElement, sx, sy, sw, sh, 0, 0, sw, sh);
        const imageData = this.videoSamplerContext.getImageData(0, 0, sw, sh);
        const data = imageData.data;
        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;
        let hueX = 0;
        let hueY = 0;
        let satSum = 0;
        let lightSum = 0;
        let weightSum = 0;
        const stride = 4 * 6;
        for (let i = 0; i < data.length; i += stride) {
            const rr = data[i] / 255;
            const gg = data[i + 1] / 255;
            const bb = data[i + 2] / 255;
            r += data[i];
            g += data[i + 1];
            b += data[i + 2];
            count += 1;

            const hsl = this.rgbToHsl({ r: rr, g: gg, b: bb });
            const weight = Math.max(0.05, hsl.s * hsl.s) * (0.35 + hsl.l * 0.65);
            const angle = hsl.h * Math.PI * 2;
            hueX += Math.cos(angle) * weight;
            hueY += Math.sin(angle) * weight;
            satSum += hsl.s * weight;
            lightSum += hsl.l * weight;
            weightSum += weight;
        }
        if (count === 0) {
            return;
        }
        const avg = { r: r / count / 255, g: g / count / 255, b: b / count / 255 };
        let adjusted = this.adjustSampledColor(avg);
        if (weightSum > 0.001) {
            const hue = (Math.atan2(hueY, hueX) / (Math.PI * 2) + 1) % 1;
            const sat = satSum / weightSum;
            const light = lightSum / weightSum;
            adjusted = this.adjustSampledColor(this.hslToRgbNormalized({ h: hue, s: sat, l: light }));
        }
        const swatch = document.getElementById('video-sample-swatch');
        if (swatch) {
            swatch.style.backgroundColor = `rgb(${Math.round(adjusted.r * 255)}, ${Math.round(
                adjusted.g * 255,
            )}, ${Math.round(adjusted.b * 255)})`;
        }
        if (window.electronAPI?.lightShowSetVideoColor) {
            window.electronAPI.lightShowSetVideoColor(adjusted);
        }
    }

    adjustSampledColor(color) {
        const hsl = this.rgbToHsl(color);
        const saturationBoost = 2.0;
        const lightnessTrim = 0.78;
        const boosted = {
            h: hsl.h,
            s: Math.min(1, hsl.s * saturationBoost),
            l: Math.max(0, Math.min(1, hsl.l * lightnessTrim)),
        };
        let rgb = this.hslToRgbNormalized(boosted);

        const max = Math.max(rgb.r, rgb.g, rgb.b);
        const mid = [rgb.r, rgb.g, rgb.b].sort((a, b) => b - a)[1];
        const dominance = max - mid;
        if (dominance > 0.12) {
            const boost = Math.min(1, max + dominance * 0.6);
            if (rgb.r === max) {
                rgb = { r: boost, g: rgb.g * 0.75, b: rgb.b * 0.75 };
            } else if (rgb.g === max) {
                rgb = { r: rgb.r * 0.75, g: boost, b: rgb.b * 0.75 };
            } else {
                rgb = { r: rgb.r * 0.75, g: rgb.g * 0.75, b: boost };
            }
        }

        return rgb;
    }

    rgbToHsl({ r, g, b }) {
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        let h = 0;
        let s = 0;
        const l = (max + min) / 2;

        if (max !== min) {
            const d = max - min;
            s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            switch (max) {
                case r:
                    h = (g - b) / d + (g < b ? 6 : 0);
                    break;
                case g:
                    h = (b - r) / d + 2;
                    break;
                case b:
                    h = (r - g) / d + 4;
                    break;
            }
            h /= 6;
        }

        return { h, s, l };
    }

    hslToRgbNormalized({ h, s, l }) {
        if (s === 0) {
            return { r: l, g: l, b: l };
        }
        const hue2rgb = (p, q, t) => {
            if (t < 0) t += 1;
            if (t > 1) t -= 1;
            if (t < 1 / 6) return p + (q - p) * 6 * t;
            if (t < 1 / 2) return q;
            if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
            return p;
        };
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
        const p = 2 * l - q;
        return {
            r: hue2rgb(p, q, h + 1 / 3),
            g: hue2rgb(p, q, h),
            b: hue2rgb(p, q, h - 1 / 3),
        };
    }

    updateVideoSamplerState(reactivityMode) {
        if (reactivityMode === 'video') {
            this.startVideoSampler();
            return;
        }
        this.stopVideoSampler();
        if (window.electronAPI?.lightShowSetVideoColor) {
            window.electronAPI.lightShowSetVideoColor(null);
        }
    }

    async refreshAudioDeviceList(selectedId = 'default') {
        const audioSelect = document.getElementById('audio-device');
        if (!audioSelect || !navigator.mediaDevices?.enumerateDevices) {
            return;
        }
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            const inputs = devices.filter((device) => device.kind === 'audioinput');
            this.audioDeviceLabels = {};
            audioSelect.innerHTML = '';
            const defaultOption = document.createElement('option');
            defaultOption.value = 'default';
            defaultOption.textContent = 'Default Microphone';
            audioSelect.appendChild(defaultOption);
            inputs.forEach((device, index) => {
                const option = document.createElement('option');
                option.value = device.deviceId;
                option.textContent = device.label || `Microphone ${index + 1}`;
                audioSelect.appendChild(option);
                this.audioDeviceLabels[device.deviceId] = option.textContent;
            });
            audioSelect.value = selectedId || 'default';
            this.audioInputDeviceId = audioSelect.value || 'default';
            this.updateAudioInputStatus();
        } catch (error) {
            console.warn('Failed to list audio devices:', error);
        }
    }

    updateAudioInputStatus() {
        const status = document.getElementById('audio-input-device');
        if (!status) {
            return;
        }
        if (!this.audioInputDeviceId || this.audioInputDeviceId === 'default') {
            status.textContent = 'Default';
            return;
        }
        const label = this.audioDeviceLabels[this.audioInputDeviceId];
        status.textContent = label || 'Microphone';
    }

    async restartAudioInputDevice(deviceId) {
        if (!this.webAudioAnalyzer) {
            return;
        }
        try {
            await this.webAudioAnalyzer.cleanup();
            if (this.webAudioAnalyzer.setInputDevice) {
                this.webAudioAnalyzer.setInputDevice(deviceId);
            }
            await this.webAudioAnalyzer.initialize();
            this.logActivity(`Audio input: ${this.audioDeviceLabels[deviceId] || 'Default'}`);
        } catch (error) {
            console.warn('Failed to restart audio input:', error);
            this.logActivity(`Audio input restart failed: ${error.message}`, 'warning');
        }
    }

    openSongLyricRulesModal() {
        let songRules = [];
        try {
            songRules = this.parseLyricRulesJsonFromEditor();
        } catch (error) {
            this.logActivity(`Invalid lyric rules JSON: ${error.message}`, 'error');
            return;
        }

        this.songLyricEditorState = {
            globalDraft: JSON.parse(JSON.stringify(this.lyricRulesDraft || [])),
            globalActiveRuleId: this.activeLyricRuleId,
        };
        this.lyricModalMode = 'song';
        this.lyricRulesDraft = Array.isArray(songRules) ? JSON.parse(JSON.stringify(songRules)) : [];
        if (!this.lyricRulesDraft.length) {
            this.lyricRulesDraft = [this.createBlankLyricRule(0)];
        }
        this.activeLyricRuleId = this.lyricRulesDraft[0]?.id ?? null;
        this.openLyricRulesModal('Song Lyric Rules');
    }

    openVisualizationGroupModal() {
        const modal = document.getElementById('viz-group-modal');
        const container = document.getElementById('viz-group-list');
        if (!modal || !container) {
            return;
        }

        const selected = new Set(
            this.parseCommaSeparatedList(document.getElementById('edit-visualization-group').value),
        );
        const modes = this.getAvailableVisualizationModes().filter((mode) => mode !== 'random');
        container.innerHTML = '';

        modes.forEach((mode) => {
            const row = document.createElement('label');
            row.className = 'viz-group-item';
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.value = mode;
            input.checked = selected.has(mode);
            const text = document.createElement('span');
            text.textContent = this.formatDisplayName(mode, mode);
            row.appendChild(input);
            row.appendChild(text);
            container.appendChild(row);
        });

        modal.classList.remove('hidden');
    }

    closeVisualizationGroupModal() {
        const modal = document.getElementById('viz-group-modal');
        if (modal) {
            modal.classList.add('hidden');
        }
    }

    applyVisualizationGroupSelection() {
        const container = document.getElementById('viz-group-list');
        const input = document.getElementById('edit-visualization-group');
        if (!container || !input) {
            return;
        }

        const selected = Array.from(container.querySelectorAll('input[type="checkbox"]:checked'))
            .map((checkbox) => checkbox.value)
            .filter((mode) => mode && mode !== 'random' && mode !== 'none' && mode !== 'off');
        input.value = selected.join(', ');
        this.closeVisualizationGroupModal();
        this.updatePreviewValues();
    }

    createBlankLyricRule(index) {
        return {
            id: `rule_${index + 1}`,
            label: `New Rule ${index + 1}`,
            keywords: [],
            targets: ['wash', 'par'],
            mode: 'replace',
            intensity: 0.9,
            durationMs: 1500,
            cooldownMs: 1500,
            priority: 75,
            color: '#ffffff',
            altColor: '',
            rateMs: 0,
            movingHeadMode: 'spotlight',
        };
    }

    escapeAttribute(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    normalizeColorValue(value) {
        if (!value || typeof value !== 'string') {
            return '#ffffff';
        }
        const trimmed = value.trim();
        const namedColors = {
            red: '#ff0000',
            orange: '#ff8000',
            amber: '#ffb333',
            yellow: '#ffff00',
            gold: '#ffd933',
            green: '#00ff00',
            lime: '#b3ff33',
            teal: '#00b3b3',
            blue: '#0000ff',
            cyan: '#00ffff',
            aqua: '#33e6ff',
            purple: '#cc00ff',
            violet: '#b333ff',
            magenta: '#ff00ff',
            pink: '#ff00cc',
            white: '#ffffff',
        };
        const named = namedColors[trimmed.toLowerCase()];
        if (named) {
            return named;
        }
        if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
            return trimmed;
        }
        if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
            return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
        }
        return '#ffffff';
    }

    setLyricRulesDraft(rules) {
        this.lyricRulesDraft = Array.isArray(rules) ? JSON.parse(JSON.stringify(rules)) : [];
        if (!this.lyricRulesDraft.length) {
            this.lyricRulesDraft = [this.createBlankLyricRule(0)];
        }
        this.activeLyricRuleId = this.lyricRulesDraft[0]?.id ?? null;
        this.renderLyricRuleList();
        this.populateLyricRuleEditor();
    }

    openLyricRulesModal(title = 'Lyric Keyword Rules') {
        this.syncActiveLyricRule();
        this.renderLyricRuleList();
        this.populateLyricRuleEditor();
        const titleEl = document.getElementById('lyrics-rule-modal-title');
        if (titleEl) {
            titleEl.textContent = title;
        }
        const modal = document.getElementById('lyrics-rule-modal');
        if (modal) {
            modal.classList.remove('hidden');
        }
    }

    closeLyricRulesModal() {
        this.syncActiveLyricRule();
        if (this.lyricModalMode === 'song') {
            const editorField = document.getElementById('edit-lyric-rules-json');
            if (editorField) {
                const rules = Array.isArray(this.lyricRulesDraft) ? this.lyricRulesDraft : [];
                editorField.value = rules.length > 0 ? JSON.stringify(rules, null, 2) : '';
            }
            if (this.songLyricEditorState) {
                this.lyricRulesDraft = Array.isArray(this.songLyricEditorState.globalDraft)
                    ? JSON.parse(JSON.stringify(this.songLyricEditorState.globalDraft))
                    : [];
                this.activeLyricRuleId = this.songLyricEditorState.globalActiveRuleId ?? null;
            }
            this.songLyricEditorState = null;
            this.lyricModalMode = 'global';
            this.updatePreviewValues();
        }
        const titleEl = document.getElementById('lyrics-rule-modal-title');
        if (titleEl) {
            titleEl.textContent = 'Lyric Keyword Rules';
        }
        const modal = document.getElementById('lyrics-rule-modal');
        if (modal) {
            modal.classList.add('hidden');
        }
    }

    renderLyricRuleList() {
        const container = document.getElementById('lyrics-rule-list');
        if (!container) {
            return;
        }
        container.innerHTML = '';

        this.lyricRulesDraft.forEach((rule) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'lyrics-rule-item';
            if (rule.id === this.activeLyricRuleId) {
                item.classList.add('active');
            }
            item.dataset.ruleId = rule.id;
            const label = document.createElement('div');
            label.textContent = rule.label || 'Untitled Rule';
            const preview = document.createElement('small');
            preview.textContent = (rule.keywords || []).join(', ') || 'No keywords yet';
            item.appendChild(label);
            item.appendChild(preview);
            container.appendChild(item);
        });
    }

    addLyricRule() {
        const nextIndex = this.lyricRulesDraft.length;
        const rule = this.createBlankLyricRule(nextIndex);
        rule.id = `rule_${Date.now()}`;
        this.lyricRulesDraft.push(rule);
        this.activeLyricRuleId = rule.id;
        this.renderLyricRuleList();
        this.populateLyricRuleEditor();
    }

    selectLyricRule(ruleId) {
        this.syncActiveLyricRule();
        this.activeLyricRuleId = ruleId;
        this.renderLyricRuleList();
        this.populateLyricRuleEditor();
    }

    populateLyricRuleEditor() {
        const editor = document.getElementById('lyrics-rule-editor');
        if (!editor) {
            return;
        }
        const rule = this.lyricRulesDraft.find((entry) => entry.id === this.activeLyricRuleId);
        const title = document.getElementById('lyrics-rule-editor-title');
        if (!rule) {
            if (title) title.textContent = 'Select a rule';
            editor.querySelectorAll('input, select').forEach((input) => {
                input.value = '';
                if (input.type === 'checkbox') {
                    input.checked = false;
                }
            });
            return;
        }

        if (title) title.textContent = rule.label || 'Untitled Rule';
        editor.querySelector('[data-field="label"]').value = rule.label || '';
        editor.querySelector('[data-field="keywords"]').value = (rule.keywords || []).join(', ');
        editor.querySelectorAll('[data-field="target"]').forEach((input) => {
            input.checked = (rule.targets || []).includes(input.value);
        });
        editor.querySelector('[data-field="mode"]').value = rule.mode || 'replace';
        editor.querySelector('[data-field="intensity"]').value = rule.intensity ?? 1;
        editor.querySelector('[data-field="duration"]').value = rule.durationMs ?? 1500;
        editor.querySelector('[data-field="cooldown"]').value = rule.cooldownMs ?? 1500;
        editor.querySelector('[data-field="priority"]').value = rule.priority ?? 80;
        editor.querySelector('[data-field="color"]').value = rule.color ?? '#ffffff';
        editor.querySelector('[data-field="alt-color"]').value = rule.altColor ?? '';
        editor.querySelector('[data-field="color-picker"]').value = this.normalizeColorValue(rule.color);
        editor.querySelector('[data-field="alt-color-picker"]').value = this.normalizeColorValue(rule.altColor);
        editor.querySelector('[data-field="rate"]').value = rule.rateMs ?? 0;
        editor.querySelector('[data-field="moving-head"]').value = rule.movingHeadMode ?? 'none';
    }

    syncActiveLyricRule() {
        const editor = document.getElementById('lyrics-rule-editor');
        if (!editor) {
            return;
        }
        const ruleIndex = this.lyricRulesDraft.findIndex((entry) => entry.id === this.activeLyricRuleId);
        if (ruleIndex === -1) {
            return;
        }

        const label = editor.querySelector('[data-field="label"]').value.trim() || 'Untitled Rule';
        const keywordsRaw = editor.querySelector('[data-field="keywords"]').value || '';
        const keywords = keywordsRaw
            .split(',')
            .map((keyword) => keyword.trim())
            .filter((keyword) => keyword.length > 0);
        const targets = Array.from(editor.querySelectorAll('[data-field="target"]:checked')).map(
            (input) => input.value,
        );
        const mode = editor.querySelector('[data-field="mode"]').value || 'replace';
        const intensity = parseFloat(editor.querySelector('[data-field="intensity"]').value || '1');
        const durationMs = parseFloat(editor.querySelector('[data-field="duration"]').value || '1500');
        const cooldownMs = parseFloat(editor.querySelector('[data-field="cooldown"]').value || '1500');
        const priority = parseFloat(editor.querySelector('[data-field="priority"]').value || '80');
        const colorInput = editor.querySelector('[data-field="color"]');
        const altColorInput = editor.querySelector('[data-field="alt-color"]');
        const colorPicker = editor.querySelector('[data-field="color-picker"]');
        const altColorPicker = editor.querySelector('[data-field="alt-color-picker"]');
        const color = colorInput.value || colorPicker.value || '#ffffff';
        const altColor = altColorInput.value || altColorPicker.value || '';
        const rateMs = parseFloat(editor.querySelector('[data-field="rate"]').value || '0');
        const movingHeadMode = editor.querySelector('[data-field="moving-head"]').value || 'none';

        this.lyricRulesDraft[ruleIndex] = {
            ...this.lyricRulesDraft[ruleIndex],
            label,
            keywords,
            targets,
            mode,
            intensity,
            durationMs,
            cooldownMs,
            priority,
            color,
            altColor: altColor.trim() || undefined,
            rateMs: Number.isFinite(rateMs) && rateMs > 0 ? rateMs : undefined,
            movingHeadMode: movingHeadMode === 'none' ? undefined : movingHeadMode,
        };
    }

    deleteActiveLyricRule() {
        const ruleIndex = this.lyricRulesDraft.findIndex((entry) => entry.id === this.activeLyricRuleId);
        if (ruleIndex === -1) {
            return;
        }
        this.lyricRulesDraft.splice(ruleIndex, 1);
        if (!this.lyricRulesDraft.length) {
            this.lyricRulesDraft = [this.createBlankLyricRule(0)];
        }
        this.activeLyricRuleId = this.lyricRulesDraft[Math.max(0, ruleIndex - 1)]?.id ?? this.lyricRulesDraft[0].id;
        this.renderLyricRuleList();
        this.populateLyricRuleEditor();
    }

    collectLyricRules() {
        this.syncActiveLyricRule();
        return Array.isArray(this.lyricRulesDraft) ? this.lyricRulesDraft : [];
    }

    createBlankFixture(index) {
        const baseAddress = 1 + index * 6;
        return {
            id: `fixture_${index + 1}`,
            name: `Fixture ${index + 1}`,
            type: 'Par',
            address: baseAddress,
            channels: {
                dimmer: baseAddress,
                red: baseAddress + 1,
                green: baseAddress + 2,
                blue: baseAddress + 3,
            },
            max_intensity: 255,
            beat_pulse_enabled: true,
        };
    }

    async openFixturesModal() {
        const configPath = document.getElementById('lights-config-path')?.value || 'config/lights.json';
        this.fixtureConfigPath = configPath;

        let config = null;
        if (window.electronAPI?.getLightsConfig) {
            try {
                config = await window.electronAPI.getLightsConfig(configPath);
            } catch (error) {
                console.warn('Failed to load lights config:', error);
            }
        }

        this.setFixturesDraft(config?.lights);
        const modal = document.getElementById('fixtures-modal');
        if (modal) {
            modal.classList.remove('hidden');
        }
    }

    closeFixturesModal() {
        const modal = document.getElementById('fixtures-modal');
        if (modal) {
            modal.classList.add('hidden');
        }
    }

    setFixturesDraft(lights) {
        const entries = lights && typeof lights === 'object' ? Object.entries(lights) : [];
        this.fixturesDraft = entries.map(([id, fixture]) => ({
            id,
            ...fixture,
            channels: { ...(fixture.channels || {}) },
        }));

        if (!this.fixturesDraft.length) {
            this.fixturesDraft = [this.createBlankFixture(0)];
        }
        this.activeFixtureId = this.fixturesDraft[0]?.id ?? null;
        this.renderFixturesList();
        this.populateFixtureEditor();
    }

    renderFixturesList() {
        const list = document.getElementById('fixtures-list');
        if (!list) {
            return;
        }
        list.innerHTML = '';

        this.fixturesDraft.forEach((fixture) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'fixtures-item';
            if (fixture.id === this.activeFixtureId) {
                item.classList.add('active');
            }
            item.dataset.fixtureId = fixture.id;
            const title = document.createElement('div');
            title.textContent = fixture.name || fixture.id;
            const meta = document.createElement('small');
            const address = fixture.address ? `CH ${fixture.address}` : 'No address';
            meta.textContent = `${fixture.type || 'Fixture'} · ${address}`;
            item.appendChild(title);
            item.appendChild(meta);
            list.appendChild(item);
        });
    }

    addFixture() {
        const index = this.fixturesDraft.length;
        const fixture = this.createBlankFixture(index);
        fixture.id = `fixture_${Date.now()}`;
        this.fixturesDraft.push(fixture);
        this.activeFixtureId = fixture.id;
        this.renderFixturesList();
        this.populateFixtureEditor();
    }

    selectFixture(fixtureId) {
        this.syncActiveFixture();
        this.activeFixtureId = fixtureId;
        this.renderFixturesList();
        this.populateFixtureEditor();
    }

    populateFixtureEditor() {
        const editor = document.getElementById('fixtures-editor');
        if (!editor) {
            return;
        }
        const fixture = this.fixturesDraft.find((entry) => entry.id === this.activeFixtureId);
        const title = document.getElementById('fixtures-editor-title');
        if (!fixture) {
            if (title) title.textContent = 'Select a fixture';
            editor.querySelectorAll('input, select').forEach((input) => {
                if (input.type === 'checkbox') {
                    input.checked = false;
                } else {
                    input.value = '';
                }
            });
            return;
        }

        if (title) title.textContent = fixture.name || fixture.id;
        editor.querySelector('[data-field="id"]').value = fixture.id || '';
        editor.querySelector('[data-field="name"]').value = fixture.name || '';
        editor.querySelector('[data-field="type"]').value = fixture.type || 'Par';
        editor.querySelector('[data-field="address"]').value = fixture.address ?? '';
        editor.querySelector('[data-field="max_intensity"]').value = fixture.max_intensity ?? '';
        editor.querySelector('[data-field="dimmer_cap"]').value = fixture.dimmer_cap ?? '';
        editor.querySelector('[data-field="beat_pulse_enabled"]').checked = fixture.beat_pulse_enabled ?? false;
        editor.querySelector('[data-field="pan_invert"]').checked = fixture.pan_invert ?? false;
        editor.querySelector('[data-field="tilt_invert"]').checked = fixture.tilt_invert ?? false;
        editor.querySelector('[data-field="steady_hold_ms"]').value = fixture.steady_hold_ms ?? '';
        editor.querySelector('[data-field="note"]').value = fixture.note ?? '';

        const channels = fixture.channels || {};
        editor.querySelector('[data-field="channel-dimmer"]').value = channels.dimmer ?? '';
        editor.querySelector('[data-field="channel-red"]').value = channels.red ?? '';
        editor.querySelector('[data-field="channel-green"]').value = channels.green ?? '';
        editor.querySelector('[data-field="channel-blue"]').value = channels.blue ?? '';
        editor.querySelector('[data-field="channel-white"]').value = channels.white ?? '';
        editor.querySelector('[data-field="channel-strobe"]').value = channels.strobe ?? '';
        editor.querySelector('[data-field="channel-mode"]').value = channels.mode ?? '';
        editor.querySelector('[data-field="channel-mode_speed"]').value = channels.mode_speed ?? '';
        editor.querySelector('[data-field="channel-pan"]').value = channels.pan ?? '';
        editor.querySelector('[data-field="channel-tilt"]').value = channels.tilt ?? '';
        editor.querySelector('[data-field="channel-speed"]').value = channels.speed ?? '';
    }

    syncActiveFixture() {
        const editor = document.getElementById('fixtures-editor');
        if (!editor) {
            return;
        }
        const fixtureIndex = this.fixturesDraft.findIndex((entry) => entry.id === this.activeFixtureId);
        if (fixtureIndex === -1) {
            return;
        }

        const newIdRaw = editor.querySelector('[data-field="id"]').value.trim();
        const newId = newIdRaw || this.fixturesDraft[fixtureIndex].id;
        const name = editor.querySelector('[data-field="name"]').value.trim() || newId;
        const type = editor.querySelector('[data-field="type"]').value || 'Par';
        const address = parseInt(editor.querySelector('[data-field="address"]').value, 10);
        const maxIntensity = parseInt(editor.querySelector('[data-field="max_intensity"]').value, 10);
        const dimmerCap = parseInt(editor.querySelector('[data-field="dimmer_cap"]').value, 10);
        const steadyHoldMs = parseInt(editor.querySelector('[data-field="steady_hold_ms"]').value, 10);
        const note = editor.querySelector('[data-field="note"]').value.trim();

        const channels = {};
        const channelFields = [
            'dimmer',
            'red',
            'green',
            'blue',
            'white',
            'strobe',
            'mode',
            'mode_speed',
            'pan',
            'tilt',
            'speed',
        ];
        channelFields.forEach((field) => {
            const value = parseInt(editor.querySelector(`[data-field="channel-${field}"]`).value, 10);
            if (Number.isFinite(value)) {
                channels[field] = value;
            }
        });

        const updated = {
            ...this.fixturesDraft[fixtureIndex],
            id: newId,
            name,
            type,
            address: Number.isFinite(address) ? address : undefined,
            channels,
            max_intensity: Number.isFinite(maxIntensity) ? maxIntensity : undefined,
            dimmer_cap: Number.isFinite(dimmerCap) ? dimmerCap : undefined,
            beat_pulse_enabled: editor.querySelector('[data-field="beat_pulse_enabled"]').checked,
            pan_invert: editor.querySelector('[data-field="pan_invert"]').checked,
            tilt_invert: editor.querySelector('[data-field="tilt_invert"]').checked,
            steady_hold_ms: Number.isFinite(steadyHoldMs) ? steadyHoldMs : undefined,
            note: note || undefined,
        };

        if (newId !== this.activeFixtureId) {
            const duplicate = this.fixturesDraft.find((entry, index) => entry.id === newId && index !== fixtureIndex);
            if (!duplicate) {
                this.activeFixtureId = newId;
            } else {
                updated.id = this.activeFixtureId;
            }
        }

        this.fixturesDraft[fixtureIndex] = updated;
    }

    deleteActiveFixture() {
        const fixtureIndex = this.fixturesDraft.findIndex((entry) => entry.id === this.activeFixtureId);
        if (fixtureIndex === -1) {
            return;
        }
        this.fixturesDraft.splice(fixtureIndex, 1);
        if (!this.fixturesDraft.length) {
            this.fixturesDraft = [this.createBlankFixture(0)];
        }
        this.activeFixtureId = this.fixturesDraft[Math.max(0, fixtureIndex - 1)]?.id ?? this.fixturesDraft[0].id;
        this.renderFixturesList();
        this.populateFixtureEditor();
    }

    async saveFixtures() {
        this.syncActiveFixture();

        const lightsConfig = { lights: {} };
        this.fixturesDraft.forEach((fixture) => {
            const { id, ...rest } = fixture;
            if (!id) {
                return;
            }
            const channels = rest.channels || {};
            const cleaned = {
                ...rest,
                channels,
            };
            lightsConfig.lights[id] = cleaned;
        });

        try {
            if (window.electronAPI?.saveLightsConfig) {
                await window.electronAPI.saveLightsConfig(this.fixtureConfigPath, lightsConfig);
                if (window.electronAPI?.lightShowReloadLightsConfig) {
                    await window.electronAPI.lightShowReloadLightsConfig(this.fixtureConfigPath);
                }
                this.logActivity('Fixtures saved and reloaded');
            }
        } catch (error) {
            console.warn('Failed to save fixtures:', error);
            this.logActivity(`Failed to save fixtures: ${error.message}`, 'error');
            return;
        }

        this.closeFixturesModal();
    }

    getFixtureTemplates() {
        return {
            par_6ch: {
                type: 'Par',
                channels: ['dimmer', 'red', 'green', 'blue', 'strobe', 'mode'],
            },
            wash_7ch: {
                type: 'Wash',
                channels: ['dimmer', 'red', 'green', 'blue', 'strobe', 'mode', 'mode_speed'],
            },
            rgb_4ch: {
                type: 'Par',
                channels: ['red', 'green', 'blue', 'dimmer'],
            },
            movinghead_9ch: {
                type: 'MovingHead',
                channels: ['pan', 'tilt', 'dimmer', 'red', 'green', 'blue', 'white', 'speed', 'mode'],
            },
        };
    }

    applyFixtureTemplate() {
        const editor = document.getElementById('fixtures-editor');
        const templateSelect = document.getElementById('fixtures-template');
        if (!editor || !templateSelect) {
            return;
        }
        const templateKey = templateSelect.value;
        if (!templateKey) {
            return;
        }

        const templates = this.getFixtureTemplates();
        const template = templates[templateKey];
        if (!template) {
            return;
        }

        const addressValue = parseInt(editor.querySelector('[data-field="address"]').value, 10);
        if (!Number.isFinite(addressValue) || addressValue <= 0) {
            this.logActivity('Set a valid address before applying a template.', 'warning');
            return;
        }

        editor.querySelector('[data-field="type"]').value = template.type;
        const channelFields = {
            dimmer: '[data-field="channel-dimmer"]',
            red: '[data-field="channel-red"]',
            green: '[data-field="channel-green"]',
            blue: '[data-field="channel-blue"]',
            white: '[data-field="channel-white"]',
            strobe: '[data-field="channel-strobe"]',
            mode: '[data-field="channel-mode"]',
            mode_speed: '[data-field="channel-mode_speed"]',
            pan: '[data-field="channel-pan"]',
            tilt: '[data-field="channel-tilt"]',
            speed: '[data-field="channel-speed"]',
        };

        let currentChannel = addressValue;
        template.channels.forEach((channelKey) => {
            const selector = channelFields[channelKey];
            const input = editor.querySelector(selector);
            if (input) {
                input.value = currentChannel;
            }
            currentChannel += 1;
        });

        this.syncActiveFixture();
        this.renderFixturesList();
        this.populateFixtureEditor();
        this.logActivity(`Applied ${templateKey.replace('_', ' ')} template`);
    }

    async applySettings() {
        try {
            const silenceThresholdEl = document.getElementById('silence-threshold');
            const silenceDurationEl = document.getElementById('silence-duration');
            const eventToggles = document.querySelectorAll('.ai-event-toggle');
            const enabledEvents = Array.from(eventToggles)
                .filter((checkbox) => checkbox.checked)
                .map((checkbox) => checkbox.value);
            const lyricRules = this.collectLyricRules();

            const frequencyRanges = this.sanitizeFrequencyRanges({
                bassLowHz: parseFloat(document.getElementById('freq-bass-low').value),
                bassHighHz: parseFloat(document.getElementById('freq-bass-high').value),
                midHighHz: parseFloat(document.getElementById('freq-mid-high').value),
                trebleHighHz: parseFloat(document.getElementById('freq-treble-high').value),
            });
            this.applyFrequencyRangeInputs(frequencyRanges);
            const bandSensitivity = this.sanitizeBandSensitivity({
                bass: parseFloat(document.getElementById('band-sensitivity-bass').value),
                mid: parseFloat(document.getElementById('band-sensitivity-mid').value),
                treble: parseFloat(document.getElementById('band-sensitivity-treble').value),
            });
            this.applyBandSensitivityInputs(bandSensitivity);

            const settings = {
                audio: {
                    sampleRate: parseInt(document.getElementById('sample-rate').value),
                    chunkSize: parseInt(document.getElementById('chunk-size').value),
                    ultraLowLatency: document.getElementById('ultra-low-latency').checked,
                    device: document.getElementById('audio-device').value,
                    frequencyRanges,
                    bandSensitivity,
                },
                songMatch: {
                    enabled: document.getElementById('song-match-enabled').checked,
                    matchWindowSeconds: parseFloat(document.getElementById('song-match-window').value),
                    matchIntervalMs: parseInt(document.getElementById('song-match-interval').value),
                    minScore: parseFloat(document.getElementById('song-match-score').value),
                    cooldownMs: parseInt(document.getElementById('song-match-cooldown').value),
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
                lyricsIntelligence: {
                    enabled: document.getElementById('lyrics-enabled').checked,
                    provider: document.getElementById('lyrics-provider').value,
                    modelPath: document.getElementById('lyrics-model-path').value.trim(),
                    language: document.getElementById('lyrics-language').value.trim() || 'en',
                    minConfidence: parseFloat(document.getElementById('lyrics-min-confidence').value),
                    cooldownMs: parseFloat(document.getElementById('lyrics-cooldown-ms').value),
                    rules: lyricRules,
                },
                videoMode: {
                    brightness: parseFloat(document.getElementById('video-mode-brightness').value),
                    sampleIntervalMs: Math.max(
                        100,
                        Math.min(1000, parseInt(document.getElementById('video-mode-sample-interval').value)),
                    ),
                    smoothing: Math.max(
                        0.01,
                        Math.min(1.5, parseFloat(document.getElementById('video-mode-smoothing').value)),
                    ),
                    cameraId: document.getElementById('video-mode-camera').value || '',
                    sampleBox: { ...this.videoSampleBox },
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
            await this.applySettingsToSystems(settings);

            // Close modal
            document.getElementById('settings-modal').classList.add('hidden');

            this.logActivity('Settings applied successfully');
        } catch (error) {
            throw error;
        }
    }

    async applySettingsToSystems(settings) {
        // Apply audio settings
        if (this.webAudioAnalyzer) {
            try {
                this.webAudioAnalyzer.setBeatSensitivity(settings.performance.beatSensitivity);
                if (settings.audio?.frequencyRanges && this.webAudioAnalyzer.setFrequencyRanges) {
                    this.webAudioAnalyzer.setFrequencyRanges(settings.audio.frequencyRanges);
                }
                if (settings.audio?.bandSensitivity && this.webAudioAnalyzer.setBandSensitivity) {
                    this.webAudioAnalyzer.setBandSensitivity(settings.audio.bandSensitivity);
                }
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

        if (settings.lyricsIntelligence && window.electronAPI?.lyricsService?.updateConfig) {
            window.electronAPI.lyricsService.updateConfig({
                enabled: settings.lyricsIntelligence.enabled,
                provider: settings.lyricsIntelligence.provider,
                language: settings.lyricsIntelligence.language,
                modelPath: settings.lyricsIntelligence.modelPath,
                minConfidence: settings.lyricsIntelligence.minConfidence,
                cooldownMs: settings.lyricsIntelligence.cooldownMs,
                rules: settings.lyricsIntelligence.rules,
            });
            this.logActivity(
                `Lyric triggers: ${settings.lyricsIntelligence.enabled ? 'enabled' : 'disabled'}, ${settings.lyricsIntelligence.rules.length} rules`,
            );
        }

        if (settings.videoMode) {
            this.videoModeBrightness = settings.videoMode.brightness;
            this.videoSampleIntervalMs = settings.videoMode.sampleIntervalMs;
            this.videoModeCameraId = settings.videoMode.cameraId || '';
            if (settings.videoMode.sampleBox) {
                this.videoSampleBox = { ...settings.videoMode.sampleBox };
                this.applyVideoSampleBoxStyle();
            }
            if (this.videoSamplerActive) {
                this.stopVideoSampler();
                this.restartVideoSamplerTimer();
                this.startVideoSampler();
            }
            if (window.electronAPI?.lightShowSetVideoSettings) {
                window.electronAPI.lightShowSetVideoSettings({
                    brightness: settings.videoMode.brightness,
                    smoothing: Math.min(1.5, Math.max(0.01, settings.videoMode.smoothing)),
                });
            }
        }

        if (settings.audio) {
            const nextDevice = settings.audio.device || 'default';
            if (this.audioInputDeviceId !== nextDevice) {
                this.audioInputDeviceId = nextDevice;
                this.updateAudioInputStatus();
                await this.restartAudioInputDevice(nextDevice);
            } else {
                this.updateAudioInputStatus();
            }
        }

        if (settings.songMatch) {
            this.songMatchConfig = {
                enabled: !!settings.songMatch.enabled,
                matchWindowSeconds: Math.max(6, settings.songMatch.matchWindowSeconds || 12),
                matchIntervalMs: Math.max(1000, settings.songMatch.matchIntervalMs || 2500),
                minScore: Math.max(0.5, Math.min(0.95, settings.songMatch.minScore || 0.72)),
                cooldownMs: Math.max(5000, settings.songMatch.cooldownMs || 20000),
            };
            this.updateSongMatchStatus();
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
        this.applyFrequencyRangeInputs(defaults.audio.frequencyRanges);
        this.applyBandSensitivityInputs(defaults.audio.bandSensitivity);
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

        const lyricsEnabled = document.getElementById('lyrics-enabled');
        if (lyricsEnabled) {
            lyricsEnabled.checked = defaults.lyricsIntelligence.enabled;
        }
        const lyricsProvider = document.getElementById('lyrics-provider');
        if (lyricsProvider) {
            lyricsProvider.value = defaults.lyricsIntelligence.provider;
        }
        const lyricsModelPath = document.getElementById('lyrics-model-path');
        if (lyricsModelPath) {
            lyricsModelPath.value = defaults.lyricsIntelligence.modelPath;
        }
        const lyricsLanguage = document.getElementById('lyrics-language');
        if (lyricsLanguage) {
            lyricsLanguage.value = defaults.lyricsIntelligence.language;
        }
        const lyricsMinConfidence = document.getElementById('lyrics-min-confidence');
        if (lyricsMinConfidence) {
            lyricsMinConfidence.value = defaults.lyricsIntelligence.minConfidence;
        }
        const lyricsCooldown = document.getElementById('lyrics-cooldown-ms');
        if (lyricsCooldown) {
            lyricsCooldown.value = defaults.lyricsIntelligence.cooldownMs;
        }
        this.setLyricRulesDraft(defaults.lyricsIntelligence.rules);
        const videoBrightness = document.getElementById('video-mode-brightness');
        if (videoBrightness) {
            videoBrightness.value = defaults.videoMode.brightness;
            videoBrightness.nextElementSibling.textContent = `${Math.round(defaults.videoMode.brightness * 100)}%`;
        }
        const videoInterval = document.getElementById('video-mode-sample-interval');
        if (videoInterval) {
            videoInterval.value = defaults.videoMode.sampleIntervalMs;
        }
        const videoSmoothing = document.getElementById('video-mode-smoothing');
        if (videoSmoothing) {
            videoSmoothing.value = defaults.videoMode.smoothing;
            videoSmoothing.nextElementSibling.textContent = defaults.videoMode.smoothing.toFixed(2);
        }
        const videoCamera = document.getElementById('video-mode-camera');
        if (videoCamera) {
            videoCamera.value = '';
        }
        this.videoSampleBox = { ...defaults.videoMode.sampleBox };
        this.applyVideoSampleBoxStyle();

        this.audioInputDeviceId = defaults.audio.device || 'default';
        this.updateAudioInputStatus();
        this.refreshAudioDeviceList(this.audioInputDeviceId);

        const songMatchEnabled = document.getElementById('song-match-enabled');
        if (songMatchEnabled) {
            songMatchEnabled.checked = defaults.songMatch.enabled;
        }
        const songMatchWindow = document.getElementById('song-match-window');
        if (songMatchWindow) {
            songMatchWindow.value = defaults.songMatch.matchWindowSeconds;
        }
        const songMatchInterval = document.getElementById('song-match-interval');
        if (songMatchInterval) {
            songMatchInterval.value = defaults.songMatch.matchIntervalMs;
        }
        const songMatchScore = document.getElementById('song-match-score');
        if (songMatchScore) {
            songMatchScore.value = defaults.songMatch.minScore;
            songMatchScore.nextElementSibling.textContent = defaults.songMatch.minScore.toFixed(2);
        }
        const songMatchCooldown = document.getElementById('song-match-cooldown');
        if (songMatchCooldown) {
            songMatchCooldown.value = defaults.songMatch.cooldownMs;
        }
        this.songMatchConfig = defaults.songMatch;
        this.updateSongMatchStatus();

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
        this.updateBandSensitivityValueLabels(defaults.audio.bandSensitivity);

        this.logActivity('Settings reset to defaults');
    }

    sanitizeFrequencyRanges(ranges) {
        const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
        const bassLow = clamp(Number(ranges.bassLowHz) || 40, 20, 400);
        const bassHigh = clamp(Number(ranges.bassHighHz) || 220, bassLow + 10, 800);
        const midHigh = clamp(Number(ranges.midHighHz) || 2000, bassHigh + 50, 5000);
        const trebleHigh = clamp(Number(ranges.trebleHighHz) || 9000, midHigh + 200, 16000);

        return {
            bassLowHz: Math.round(bassLow),
            bassHighHz: Math.round(bassHigh),
            midHighHz: Math.round(midHigh),
            trebleHighHz: Math.round(trebleHigh),
        };
    }

    sanitizeBandSensitivity(sensitivity) {
        const clamp = (value) => Math.max(0.25, Math.min(3, Number(value) || 1));
        return {
            bass: clamp(sensitivity?.bass),
            mid: clamp(sensitivity?.mid),
            treble: clamp(sensitivity?.treble),
        };
    }

    applyFrequencyRangeInputs(ranges) {
        const bassLow = document.getElementById('freq-bass-low');
        const bassHigh = document.getElementById('freq-bass-high');
        const midHigh = document.getElementById('freq-mid-high');
        const trebleHigh = document.getElementById('freq-treble-high');
        if (bassLow) {
            bassLow.value = ranges.bassLowHz;
        }
        if (bassHigh) {
            bassHigh.value = ranges.bassHighHz;
        }
        if (midHigh) {
            midHigh.value = ranges.midHighHz;
        }
        if (trebleHigh) {
            trebleHigh.value = ranges.trebleHighHz;
        }
    }

    applyBandSensitivityInputs(sensitivity) {
        const sanitized = this.sanitizeBandSensitivity(sensitivity);
        const bass = document.getElementById('band-sensitivity-bass');
        const mid = document.getElementById('band-sensitivity-mid');
        const treble = document.getElementById('band-sensitivity-treble');
        if (bass) {
            bass.value = sanitized.bass;
        }
        if (mid) {
            mid.value = sanitized.mid;
        }
        if (treble) {
            treble.value = sanitized.treble;
        }
        this.updateBandSensitivityValueLabels(sanitized);
    }

    updateBandSensitivityValueLabels(sensitivity) {
        const sanitized = this.sanitizeBandSensitivity(sensitivity);
        this.updateSingleBandSensitivityValueLabel('bass', sanitized.bass);
        this.updateSingleBandSensitivityValueLabel('mid', sanitized.mid);
        this.updateSingleBandSensitivityValueLabel('treble', sanitized.treble);
    }

    updateSingleBandSensitivityValueLabel(band, value) {
        const input = document.getElementById(`band-sensitivity-${band}`);
        if (!input || !input.nextElementSibling || !input.nextElementSibling.classList.contains('range-value')) {
            return;
        }
        input.nextElementSibling.textContent = `${Number(value).toFixed(2)}x`;
    }

    async loadSongFingerprints(showLog = false) {
        if (!window.electronAPI || !window.electronAPI.getSongFingerprints) {
            return;
        }

        try {
            const fingerprintData = await window.electronAPI.getSongFingerprints();
            this.songFingerprintData = fingerprintData;
            this.songFingerprintFrames = this.prepareSongFingerprints(fingerprintData);
            this.songFingerprintFrameHz = fingerprintData?.frame_hz || 5;
            this.updateSongMatchStatus();
            if (showLog) {
                const count = Object.keys(this.songFingerprintFrames).length;
                this.logActivity(`Loaded ${count} song fingerprints`);
            }
        } catch (error) {
            console.warn('Failed to load song fingerprints:', error);
            if (showLog) {
                this.logActivity(`Failed to load fingerprints: ${error.message}`, 'warning');
            }
        }
    }

    prepareSongFingerprints(fingerprintData) {
        if (!fingerprintData || !fingerprintData.songs) {
            return {};
        }
        const framesBySong = {};
        Object.entries(fingerprintData.songs).forEach(([songName, data]) => {
            if (!data || !Array.isArray(data.frames)) {
                return;
            }
            const normalized = data.frames.map((frame) => [
                (frame[0] || 0) / 255,
                (frame[1] || 0) / 255,
                (frame[2] || 0) / 255,
                (frame[3] || 0) / 255,
            ]);
            framesBySong[songName] = {
                frames: normalized,
                sourcePath: data.source_path || '',
            };
        });
        return framesBySong;
    }

    updateSongMatchStatus() {
        const statusEl = document.getElementById('song-match-status');
        if (!statusEl) {
            return;
        }
        const count = Object.keys(this.songFingerprintFrames).length;
        statusEl.textContent = count > 0 ? `${count} fingerprints loaded` : 'No fingerprints loaded';
    }

    updateSongMatch(musicData) {
        if (!this.songMatchConfig || !this.songMatchConfig.enabled) {
            return;
        }
        if (!musicData || !musicData.frequencies) {
            return;
        }
        if (!this.songFingerprintFrames || !Object.keys(this.songFingerprintFrames).length) {
            return;
        }

        const now = Date.now();
        const sampleInterval = Math.max(150, Math.round(1000 / (this.songFingerprintFrameHz || 5)));
        if (now - this.songMatchLastSampleTime < sampleInterval) {
            return;
        }
        this.songMatchLastSampleTime = now;

        const frame = [
            Math.max(0, Math.min(1, musicData.frequencies.bass || 0)),
            Math.max(0, Math.min(1, musicData.frequencies.mid || 0)),
            Math.max(0, Math.min(1, musicData.frequencies.treble || 0)),
            Math.max(0, Math.min(1, musicData.energy || 0)),
        ];

        this.songMatchBuffer.push(frame);
        const maxFrames = Math.max(20, Math.round(this.songMatchConfig.matchWindowSeconds * (this.songFingerprintFrameHz || 5)));
        if (this.songMatchBuffer.length > maxFrames * 3) {
            this.songMatchBuffer.splice(0, this.songMatchBuffer.length - maxFrames * 3);
        }

        if (now - this.songMatchLastMatchTime < this.songMatchConfig.matchIntervalMs) {
            return;
        }
        if (now < this.songMatchCooldownUntil) {
            return;
        }
        this.songMatchLastMatchTime = now;

        const matchFrames = this.songMatchBuffer.slice(-maxFrames);
        if (matchFrames.length < maxFrames) {
            return;
        }

        let bestSong = null;
        let bestScore = 0;
        let secondScore = 0;

        Object.entries(this.songFingerprintFrames).forEach(([songName, data]) => {
            const score = this.computeSongMatchScore(matchFrames, data.frames);
            if (score > bestScore) {
                secondScore = bestScore;
                bestScore = score;
                bestSong = songName;
            } else if (score > secondScore) {
                secondScore = score;
            }
        });

        const scoreLead = bestScore - secondScore;
        const minLead = 0.04;
        if (bestSong && bestScore >= this.songMatchConfig.minScore && scoreLead >= minLead) {
            if (!this.currentSong || this.currentSong.name !== bestSong) {
                this.songMatchCooldownUntil = now + this.songMatchConfig.cooldownMs;
                this.selectSong(bestSong);
                this.logActivity(`Auto-matched song: ${bestSong} (${bestScore.toFixed(2)})`);
            }
        }
    }

    computeSongMatchScore(liveFrames, songFrames) {
        if (!songFrames || songFrames.length < liveFrames.length) {
            return 0;
        }
        const windowSize = liveFrames.length;
        const step = 2;
        let bestScore = 0;

        for (let start = 0; start <= songFrames.length - windowSize; start += step) {
            let totalDiff = 0;
            for (let i = 0; i < windowSize; i += 1) {
                const live = liveFrames[i];
                const target = songFrames[start + i];
                totalDiff += Math.abs(live[0] - target[0]);
                totalDiff += Math.abs(live[1] - target[1]);
                totalDiff += Math.abs(live[2] - target[2]);
                totalDiff += Math.abs(live[3] - target[3]) * 0.5;
            }
            const avgDiff = totalDiff / (windowSize * 3.5);
            const score = 1 - avgDiff;
            if (score > bestScore) {
                bestScore = score;
            }
        }

        return bestScore;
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
                const hasVisualizationGroup =
                    Array.isArray(songConfig.visualization_group) && songConfig.visualization_group.length > 0;
                const vizLabel =
                    vizModeRaw === 'none' || vizModeRaw === 'off'
                        ? 'Off'
                        : hasVisualizationGroup && vizModeRaw === 'random'
                          ? `Group (${songConfig.visualization_group.length})`
                          : this.formatDisplayName(vizModeRaw, 'Auto');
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

            const vizResolution = this.resolveSongVisualizationMode(songName, this.currentSong);
            const vizMode = vizResolution.mode;
            this.currentSong.resolved_visualization_mode = vizMode;

            if (this.currentSong.media_mode === 'visualization') {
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

                if (vizResolution.source === 'saved') {
                    this.logActivity(`Auto-loaded ${vizMode} visualization for ${songName}`);
                } else if (vizResolution.source === 'group') {
                    this.logActivity(`Visualization group selected ${vizMode} for ${songName}`);
                } else if (vizResolution.source === 'random_cycle') {
                    this.logActivity(`Random cycling visualizations for ${songName}`);
                } else {
                    this.logActivity(`No saved visualization mode for ${songName}; using ${vizMode}`);
                }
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
            this.updateVideoSamplerState(this.currentSong.reactivity_mode);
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
            const reactivityMode = document.getElementById('reactivity-mode').value;
            this.updateVideoSamplerState(reactivityMode);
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
                    this.updateVideoSamplerState(this.currentSong.reactivity_mode);
                }

                // Set visualization mode if configured
                const resolvedVizMode =
                    this.currentSong.resolved_visualization_mode ||
                    this.resolveSongVisualizationMode(songName, this.currentSong).mode;
                if (resolvedVizMode && resolvedVizMode !== 'none' && resolvedVizMode !== 'off') {
                    document.getElementById('visualization-mode').value = resolvedVizMode;
                    this.setVisualizationMode(resolvedVizMode);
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
                    `Mode: ${this.currentSong.reactivity_mode}, Viz: ${
                        this.currentSong.resolved_visualization_mode || this.currentSong.visualization_mode || 'none'
                    }`,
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

    getAvailableVisualizationModes() {
        const selector = document.getElementById('visualization-mode');
        if (!selector) {
            return ['psychedelic', 'particles', 'spiral', 'waveform', 'hyperspace', 'bubbles', 'wild'];
        }
        return Array.from(selector.options)
            .map((option) => option.value)
            .filter((mode) => mode && mode !== 'none' && mode !== 'off');
    }

    normalizeVisualizationGroup(groupRaw, validModes) {
        if (!Array.isArray(groupRaw)) {
            return [];
        }

        const validSet = new Set(validModes);
        const uniqueModes = new Set();
        groupRaw.forEach((entry) => {
            if (typeof entry !== 'string') {
                return;
            }
            const mode = entry.trim().toLowerCase();
            if (!mode || mode === 'random') {
                return;
            }
            if (!validSet.has(mode)) {
                return;
            }
            uniqueModes.add(mode);
        });
        return Array.from(uniqueModes);
    }

    hashString(value) {
        const text = String(value || '');
        let hash = 2166136261;
        for (let i = 0; i < text.length; i += 1) {
            hash ^= text.charCodeAt(i);
            hash = Math.imul(hash, 16777619);
        }
        return hash >>> 0;
    }

    resolveSongVisualizationMode(songName, songConfig) {
        const allModes = this.getAvailableVisualizationModes();
        const nonRandomModes = allModes.filter((mode) => mode !== 'random');
        const savedMode = (songConfig?.visualization_mode || '').toString().trim().toLowerCase();
        const groupedModes = this.normalizeVisualizationGroup(songConfig?.visualization_group, nonRandomModes);

        if (savedMode && savedMode !== 'none' && savedMode !== 'off' && savedMode !== 'random') {
            return { mode: savedMode, source: 'saved' };
        }

        if (savedMode === 'random') {
            if (groupedModes.length > 0) {
                // Pick from group deterministically per song
                const index = this.hashString(songName) % groupedModes.length;
                return { mode: groupedModes[index], source: 'group' };
            }
            // Pass 'random' through so the visualization controller cycles modes
            return { mode: 'random', source: 'random_cycle' };
        }

        const fallbackMode =
            this.currentVisualization && this.currentVisualization !== 'none' && this.currentVisualization !== 'off'
                ? this.currentVisualization
                : 'psychedelic';
        return { mode: fallbackMode, source: 'fallback' };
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
        if (songConfig.resolved_visualization_mode && songConfig.resolved_visualization_mode !== 'none') {
            vizDisplay = this.formatDisplayName(songConfig.resolved_visualization_mode, 'Off');
        } else if (songConfig.visualization_mode && songConfig.visualization_mode !== 'none') {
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

    parseCommaSeparatedList(rawValue) {
        if (!rawValue || typeof rawValue !== 'string') {
            return [];
        }
        const unique = new Set();
        rawValue.split(',').forEach((entry) => {
            const normalized = entry.trim().toLowerCase();
            if (!normalized) {
                return;
            }
            if (normalized === 'none' || normalized === 'off' || normalized === 'random') {
                return;
            }
            unique.add(normalized);
        });
        return Array.from(unique);
    }

    parseOptionalNumberInput(elementId, min = Number.NEGATIVE_INFINITY, max = Number.POSITIVE_INFINITY) {
        const element = document.getElementById(elementId);
        if (!element) {
            return null;
        }
        const raw = element.value.trim();
        if (!raw) {
            return null;
        }
        const parsed = Number(raw);
        if (!Number.isFinite(parsed)) {
            return null;
        }
        return Math.min(max, Math.max(min, parsed));
    }

    parseLyricRulesJsonFromEditor() {
        const rulesText = document.getElementById('edit-lyric-rules-json').value.trim();
        if (!rulesText) {
            return [];
        }
        const parsed = JSON.parse(rulesText);
        if (!Array.isArray(parsed)) {
            throw new Error('Lyric rules JSON must be an array.');
        }
        return parsed;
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

        const editSongLyricRulesBtn = document.getElementById('edit-song-lyric-rules-btn');
        if (editSongLyricRulesBtn) {
            editSongLyricRulesBtn.addEventListener('click', () => {
                this.openSongLyricRulesModal();
            });
        }

        const editVisualizationGroupBtn = document.getElementById('edit-visualization-group-btn');
        if (editVisualizationGroupBtn) {
            editVisualizationGroupBtn.addEventListener('click', () => {
                this.openVisualizationGroupModal();
            });
        }

        const closeVizGroup = () => {
            this.closeVisualizationGroupModal();
        };
        const closeVizGroupBtn = document.getElementById('close-viz-group');
        if (closeVizGroupBtn) {
            closeVizGroupBtn.addEventListener('click', closeVizGroup);
        }
        const closeVizGroupFooterBtn = document.getElementById('close-viz-group-footer');
        if (closeVizGroupFooterBtn) {
            closeVizGroupFooterBtn.addEventListener('click', closeVizGroup);
        }
        const saveVizGroupBtn = document.getElementById('save-viz-group');
        if (saveVizGroupBtn) {
            saveVizGroupBtn.addEventListener('click', () => {
                this.applyVisualizationGroupSelection();
            });
        }
        const vizGroupModal = document.getElementById('viz-group-modal');
        if (vizGroupModal) {
            vizGroupModal.addEventListener('click', (event) => {
                if (event.target && event.target.id === 'viz-group-modal') {
                    closeVizGroup();
                }
            });
        }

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
        const formElements = [
            'song-name',
            'edit-reactivity-mode',
            'edit-media-mode',
            'edit-visualization-mode',
            'edit-visualization-group',
            'edit-lyric-rules-mode',
            'edit-lyric-min-confidence',
            'edit-lyric-cooldown-ms',
            'edit-lyric-rules-json',
        ];

        formElements.forEach((id) => {
            const element = document.getElementById(id);
            if (element) {
                element.addEventListener('change', () => {
                    this.updatePreviewValues();
                });
                element.addEventListener('input', () => {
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
        document.getElementById('edit-lyric-triggers').checked =
            song.lyric_triggers_enabled !== undefined ? song.lyric_triggers_enabled : true;

        // Color settings
        document.getElementById('edit-primary-color').value = song.color_bias || 'white';
        document.getElementById('edit-secondary-color').value = song.secondary_color_bias || 'blue';
        document.getElementById('edit-random-color-percent').value = song.random_color_percentage || 50;

        // Media settings
        document.getElementById('edit-media-mode').value = song.media_mode || 'visualization';
        document.getElementById('edit-visualization-mode').value = song.visualization_mode || 'psychedelic';
        document.getElementById('edit-video-path').value = song.video_path || '';
        document.getElementById('edit-visualization-group').value = Array.isArray(song.visualization_group)
            ? song.visualization_group.join(', ')
            : '';

        // Per-song lyric overrides
        document.getElementById('edit-lyric-rules-mode').value = song.lyric_trigger_rules_mode || 'append';
        document.getElementById('edit-lyric-min-confidence').value =
            Number.isFinite(song.lyric_trigger_min_confidence) ? song.lyric_trigger_min_confidence : '';
        document.getElementById('edit-lyric-cooldown-ms').value =
            Number.isFinite(song.lyric_trigger_cooldown_ms) ? song.lyric_trigger_cooldown_ms : '';
        document.getElementById('edit-lyric-rules-json').value = Array.isArray(song.lyric_trigger_rules)
            ? JSON.stringify(song.lyric_trigger_rules, null, 2)
            : '';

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
        document.getElementById('edit-lyric-triggers').checked = true;
        document.getElementById('edit-primary-color').value = 'white';
        document.getElementById('edit-secondary-color').value = 'blue';
        document.getElementById('edit-random-color-percent').value = 50;
        document.getElementById('edit-media-mode').value = 'visualization';
        document.getElementById('edit-visualization-mode').value = 'psychedelic';
        document.getElementById('edit-video-path').value = '';
        document.getElementById('edit-visualization-group').value = '';
        document.getElementById('edit-lyric-rules-mode').value = 'append';
        document.getElementById('edit-lyric-min-confidence').value = '';
        document.getElementById('edit-lyric-cooldown-ms').value = '';
        document.getElementById('edit-lyric-rules-json').value = '';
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
        const visualizationGroup = this.parseCommaSeparatedList(document.getElementById('edit-visualization-group').value);
        const randomPercent = document.getElementById('edit-random-color-percent').value;

        // Update preview display
        document.getElementById('preview-colors').textContent = `${primaryColor} / ${secondaryColor}`;
        const groupSuffix = visualizationGroup.length > 0 ? ` [group:${visualizationGroup.length}]` : '';
        document.getElementById('preview-mode').textContent = `${reactivityMode} + ${visualizationMode}${groupSuffix}`;
        document.getElementById('preview-random').textContent = `${randomPercent}%`;
    }

    async saveSongConfig() {
        try {
            const songName = document.getElementById('song-name').value.trim();
            if (!songName) {
                this.logActivity('Please enter a song name', 'error');
                return;
            }

            let lyricRules = [];
            try {
                lyricRules = this.parseLyricRulesJsonFromEditor();
            } catch (error) {
                this.logActivity(`Invalid lyric rules JSON: ${error.message}`, 'error');
                return;
            }

            const visualizationGroup = this.parseCommaSeparatedList(
                document.getElementById('edit-visualization-group').value,
            );
            const lyricMinConfidence = this.parseOptionalNumberInput('edit-lyric-min-confidence', 0, 1);
            const lyricCooldownMs = this.parseOptionalNumberInput('edit-lyric-cooldown-ms', 0);
            const lyricRulesMode = document.getElementById('edit-lyric-rules-mode').value === 'replace'
                ? 'replace'
                : 'append';
            const existingSong = this.songsConfig?.songs?.[songName] || {};

            // Create song config object
            const songConfig = {
                ...existingSong,
                intensity: parseInt(document.getElementById('edit-intensity').value),
                reactivity_mode: document.getElementById('edit-reactivity-mode').value,
                mic_sensitivity: parseFloat(document.getElementById('edit-mic-sensitivity').value),
                lyric_triggers_enabled: document.getElementById('edit-lyric-triggers').checked,
                color_bias: document.getElementById('edit-primary-color').value,
                secondary_color_bias: document.getElementById('edit-secondary-color').value,
                random_color_percentage: parseInt(document.getElementById('edit-random-color-percent').value),
                media_mode: document.getElementById('edit-media-mode').value,
                visualization_mode: document.getElementById('edit-visualization-mode').value,
                video_path: document.getElementById('edit-video-path').value.trim(),
                notes: document.getElementById('edit-notes').value.trim(),
                artist: document.getElementById('song-artist').value.trim(),
            };

            if (visualizationGroup.length > 0) {
                songConfig.visualization_group = visualizationGroup;
            } else {
                delete songConfig.visualization_group;
            }
            if (lyricMinConfidence !== null) {
                songConfig.lyric_trigger_min_confidence = lyricMinConfidence;
            } else {
                delete songConfig.lyric_trigger_min_confidence;
            }
            if (lyricCooldownMs !== null) {
                songConfig.lyric_trigger_cooldown_ms = Math.round(lyricCooldownMs);
            } else {
                delete songConfig.lyric_trigger_cooldown_ms;
            }
            if (lyricRules.length > 0) {
                songConfig.lyric_trigger_rules = lyricRules;
                songConfig.lyric_trigger_rules_mode = lyricRulesMode;
            } else {
                delete songConfig.lyric_trigger_rules;
                delete songConfig.lyric_trigger_rules_mode;
            }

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
        const songName = document.getElementById('song-name').value.trim() || 'preview_song';
        const visualizationGroup = this.parseCommaSeparatedList(document.getElementById('edit-visualization-group').value);
        // Apply current editor settings temporarily for testing
        const testConfig = {
            name: songName,
            reactivity_mode: document.getElementById('edit-reactivity-mode').value,
            color_bias: document.getElementById('edit-primary-color').value,
            secondary_color_bias: document.getElementById('edit-secondary-color').value,
            visualization_mode: document.getElementById('edit-visualization-mode').value,
            media_mode: document.getElementById('edit-media-mode').value,
            visualization_group: visualizationGroup,
        };

        // Apply reactivity mode
        if (this.webAudioAnalyzer) {
            this.webAudioAnalyzer.setReactivityMode(testConfig.reactivity_mode);
        }

        // Apply colors
        this.setColorFromBias(testConfig.color_bias);

        // Start visualization if configured
        const resolvedVisualization = this.resolveSongVisualizationMode(songName, testConfig).mode;
        if (testConfig.media_mode === 'visualization' && !this.visualizationActive) {
            this.setVisualizationMode(resolvedVisualization);
            this.openVisualizationWindow();
        } else if (testConfig.media_mode === 'visualization') {
            this.setVisualizationMode(resolvedVisualization);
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
