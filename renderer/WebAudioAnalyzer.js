// Web Audio API-based audio analyzer for renderer process
console.log('WebAudioAnalyzer.js script loaded successfully');
window.debugAudio = { loaded: true, timestamp: Date.now() };

class WebAudioAnalyzer {
    constructor() {
        this.audioContext = null;
        this.mediaStream = null;
        this.sourceNode = null;
        this.analyserNode = null;
        this.processingInterval = null;
        
        // Analysis properties
        this.fftSize = 1024;
        this.frequencyData = new Uint8Array(this.fftSize / 2);
        this.timeData = new Uint8Array(this.fftSize);

        // Frequency band results
        this.frequencyBands = { bass: 0, mid: 0, treble: 0 };
        this.currentLevel = 0;
        this.currentTempo = 0;
        this.currentEnergy = 0;
        this.lastTempoUpdateMs = 0;

        // Beat detection - spectral flux method
        this.lastBeatTime = 0;
        this.beatHistory = [];
        this.energyHistory = [];
        this.spectralFluxHistory = [];
        this.previousMagnitudes = new Float32Array(this.fftSize / 2);
        this.confidenceLevel = 0;
        this.beatDetected = false;
        this.beatStrength = 0;
        this.beatSensitivity = 1.0;
        
        // Musical frequency ranges (Hz) - proper instrument separation
        this.bassRange = [40, 150];      // Bass guitar, kick drums, sub-bass (20-150Hz)
        this.midRange = [300, 1000];     // Vocals (300-1000Hz for human voice fundamentals)
        this.trebleRange = [1500, 8000]; // Guitars, snare drums, hi-hats, cymbals (1.5kHz-8kHz)
        
        // Performance tracking
        this.processingTime = 0;
        this.frameCount = 0;
        
        console.log('WebAudioAnalyzer: Initialized for renderer process');
    }
    
    async initialize() {
        try {
            console.log('WebAudioAnalyzer: Requesting microphone access...');
            window.debugAudio.initializeStarted = Date.now();
            
            // Request microphone access
            const constraints = {
                audio: {
                    echoCancellation: false,
                    noiseSuppression: false,
                    autoGainControl: false,
                    sampleRate: 44100,
                    channelCount: 2
                },
                video: false
            };
            
            this.mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
            
            // Create audio context
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)({
                sampleRate: 44100
            });
            
            // Create source node from media stream
            this.sourceNode = this.audioContext.createMediaStreamSource(this.mediaStream);
            
            // Create analyser node
            this.analyserNode = this.audioContext.createAnalyser();
            this.analyserNode.fftSize = this.fftSize;
            this.analyserNode.smoothingTimeConstant = 0.8;
            
            // Connect nodes
            this.sourceNode.connect(this.analyserNode);
            
            console.log('WebAudioAnalyzer: Audio context created successfully');
            console.log(`WebAudioAnalyzer: Sample rate: ${this.audioContext.sampleRate}Hz`);
            
            // Start processing
            this.startProcessing();
            
            return true;
            
        } catch (error) {
            console.error('WebAudioAnalyzer: Failed to initialize:', error.message);
            throw new Error(`Failed to initialize Web Audio API: ${error.message}`);
        }
    }
    
    startProcessing() {
        console.log('WebAudioAnalyzer: Starting real-time audio processing');
        
        // Process audio data every ~21ms for ~48fps
        this.processingInterval = setInterval(() => {
            this.processAudioFrame();
        }, 21);
    }
    
    processAudioFrame() {
        if (!this.analyserNode) return;
        
        const startTime = performance.now();
        
        // Get frequency domain data
        this.analyserNode.getByteFrequencyData(this.frequencyData);
        
        // Get time domain data for RMS calculation
        this.analyserNode.getByteTimeDomainData(this.timeData);
        
        // Calculate RMS level
        this.calculateRMSLevel();

        // Calculate frequency bands
        this.calculateFrequencyBands();

        // Calculate energy (includes beat detection)
        this.calculateEnergy();

        // Update performance metrics
        this.processingTime = performance.now() - startTime;
        this.frameCount++;
    }
    
    calculateRMSLevel() {
        let sum = 0;
        for (let i = 0; i < this.timeData.length; i++) {
            const sample = (this.timeData[i] - 128) / 128; // Convert to [-1, 1] range
            sum += sample * sample;
        }
        const rawLevel = Math.sqrt(sum / this.timeData.length);
        // Heavy smoothing: 80% previous + 20% new
        this.currentLevel = this.currentLevel * 0.8 + rawLevel * 0.2;
    }
    
    calculateFrequencyBands() {
        const nyquist = this.audioContext.sampleRate / 2;
        const binWidth = nyquist / (this.frequencyData.length - 1);
        
        // Calculate frequency bin ranges
        const bassStart = Math.floor(this.bassRange[0] / binWidth);
        const bassEnd = Math.floor(this.bassRange[1] / binWidth);
        const midStart = bassEnd;
        const midEnd = Math.floor(this.midRange[1] / binWidth);
        const trebleStart = midEnd;
        const trebleEnd = Math.floor(this.trebleRange[1] / binWidth);
        
        // Debug: Log the actual frequency ranges being analyzed (commented out - too noisy)
        // console.log(`FFT Debug: Sample rate: ${this.audioContext.sampleRate}Hz, Nyquist: ${nyquist}Hz, Bin width: ${binWidth.toFixed(2)}Hz`);
        // console.log(`Bass bins: ${bassStart}-${bassEnd} (${(bassStart * binWidth).toFixed(0)}-${(bassEnd * binWidth).toFixed(0)}Hz)`);
        // console.log(`Mid bins: ${midStart}-${midEnd} (${(midStart * binWidth).toFixed(0)}-${(midEnd * binWidth).toFixed(0)}Hz)`);
        // console.log(`Treble bins: ${trebleStart}-${trebleEnd} (${(trebleStart * binWidth).toFixed(0)}-${(trebleEnd * binWidth).toFixed(0)}Hz)`);
        
        // Calculate weighted magnitude for each band with noise reduction
        let bassSum = 0, midSum = 0, trebleSum = 0;
        let bassCount = 0, midCount = 0, trebleCount = 0;
        
        const previousBass = this.frequencyBands.bass;

        // Bass frequencies - lower the gate so strong kicks and sustained bass notes register
        for (let i = bassStart; i < bassEnd && i < this.frequencyData.length; i++) {
            const magnitude = this.frequencyData[i];
            if (magnitude > 55) { // Allow slightly quieter but still intentional bass content
                bassSum += Math.pow(magnitude / 255, 2.2) * 255; // Keep emphasis on peaks without flattening
                bassCount++;
            }
        }
        const boostedBass = bassCount > 0 ? Math.min(1, (bassSum / bassCount / 255) * 0.85) : previousBass * 0.9;

        // Lighter smoothing for more responsive beat detection: 65% previous + 35% new
        this.frequencyBands.bass = this.frequencyBands.bass * 0.65 + boostedBass * 0.35;

        // Mid frequencies - much higher threshold for clear vocals/instruments
        const previousMid = this.frequencyBands.mid;
        for (let i = midStart; i < midEnd && i < this.frequencyData.length; i++) {
            const magnitude = this.frequencyData[i];
            if (magnitude > 50) { // Much higher threshold for mid frequencies
                midSum += magnitude;
                midCount++;
            }
        }
        const rawMid = midCount > 0 ? (midSum / midCount / 255) * 0.6 : 0;
        this.frequencyBands.mid = previousMid * 0.65 + rawMid * 0.35; // More responsive

        // Treble frequencies - responsive to guitars, snare drums, hi-hats, cymbals
        const previousTreble = this.frequencyBands.treble;
        for (let i = trebleStart; i < trebleEnd && i < this.frequencyData.length; i++) {
            const magnitude = this.frequencyData[i];
            if (magnitude > 12) { // Lower threshold for guitar/snare/hi-hat transients
                trebleSum += Math.pow(magnitude / 255, 0.8) * 255; // Gentler curve, more responsive
                trebleCount++;
            }
        }
        const rawTreble = trebleCount > 0 ? (trebleSum / trebleCount / 255) * 1.5 : 0;
        this.frequencyBands.treble = previousTreble * 0.65 + rawTreble * 0.35; // More responsive
    }
    
    calculateEnergy() {
        let totalEnergy = 0;
        for (let i = 0; i < this.frequencyData.length; i++) {
            totalEnergy += this.frequencyData[i] / 255;
        }
        const rawEnergy = totalEnergy / this.frequencyData.length;
        // Lighter smoothing for more responsive energy tracking: 65% previous + 35% new
        this.currentEnergy = this.currentEnergy * 0.65 + rawEnergy * 0.35;

        // Perform beat detection after energy calculation
        this.detectBeat();
    }

    detectBeat() {
        const currentTime = Date.now();

        // SPECTRAL FLUX METHOD - industry standard for onset detection
        // Calculate spectral flux (sum of positive differences in magnitude spectrum)
        let spectralFlux = 0;
        const lowBin = 2; // Skip DC and very low frequencies
        const highBin = Math.min(200, this.frequencyData.length); // Focus on musical range

        for (let i = lowBin; i < highBin; i++) {
            const currentMag = this.frequencyData[i] / 255.0;
            const previousMag = this.previousMagnitudes[i];

            // Only count increases in energy (positive flux)
            const diff = currentMag - previousMag;
            if (diff > 0) {
                spectralFlux += diff;
            }

            // Store for next frame
            this.previousMagnitudes[i] = currentMag;
        }

        // Normalize spectral flux
        spectralFlux = spectralFlux / (highBin - lowBin);

        // Maintain history of spectral flux
        this.spectralFluxHistory.push(spectralFlux);
        if (this.spectralFluxHistory.length > 43) { // ~1 second at 48fps
            this.spectralFluxHistory.shift();
        }

        // Need minimal history to start
        if (this.spectralFluxHistory.length < 10) {
            this.beatDetected = false;
            this.beatStrength = 0;
            return;
        }

        // Calculate adaptive threshold using median + variance
        const sortedFlux = [...this.spectralFluxHistory].sort((a, b) => a - b);
        const median = sortedFlux[Math.floor(sortedFlux.length / 2)];

        // Calculate mean absolute deviation for variance measure
        let madSum = 0;
        for (let i = 0; i < this.spectralFluxHistory.length; i++) {
            madSum += Math.abs(this.spectralFluxHistory[i] - median);
        }
        const mad = madSum / this.spectralFluxHistory.length;

        // Adaptive threshold: median + multiplier * variance
        // Lower multiplier = more sensitive
        const sensitivityScale = Math.max(0.1, this.beatSensitivity || 1.0);
        const sensitivity = 1.5 / sensitivityScale;
        const threshold = median + (sensitivity * mad);

        // Tempo-based timing gate to prevent double-triggering
        let minInterval = 100; // Minimum 100ms between beats (600 BPM max)
        if (this.currentTempo > 0 && this.currentTempo < 200) {
            // At detected tempo, allow beats at quarter-note resolution
            minInterval = Math.max(80, (60000 / this.currentTempo) * 0.25);
        }

        const timeSinceLastBeat = currentTime - this.lastBeatTime;

        // Detect onset when flux exceeds threshold with timing gate
        let isBeat = false;
        let strength = 0;

        if (spectralFlux > threshold && timeSinceLastBeat > minInterval) {
            isBeat = true;
            // Calculate beat strength (how much it exceeds threshold)
            strength = Math.min(1.0, (spectralFlux - threshold) / threshold);
        }

        // Additional low-frequency energy check for kick drums
        // This catches strong kicks that might not show high spectral flux
        const bassEnergy = this.frequencyBands.bass;
        const bassHistory = this.energyHistory.slice(-10);
        if (bassHistory.length >= 5) {
            const avgBass = bassHistory.reduce((sum, e) => sum + e, 0) / bassHistory.length;
            if (bassEnergy > avgBass * 1.8 && timeSinceLastBeat > minInterval * 0.8) {
                if (!isBeat || strength < 0.5) {
                    isBeat = true;
                    strength = Math.max(strength, bassEnergy / (avgBass * 1.8));
                }
            }
        }

        // Store bass energy for future comparisons
        this.energyHistory.push(bassEnergy);
        if (this.energyHistory.length > 20) {
            this.energyHistory.shift();
        }

        if (isBeat) {
            this.beatDetected = true;
            this.beatStrength = strength;
            this.lastBeatTime = currentTime;

            // Track beat timestamps for tempo analysis
            this.beatHistory.push(currentTime / 1000);
            this.beatHistory = this.beatHistory.filter(time => (currentTime / 1000) - time < 10);
            this.updateTempo();
        } else {
            this.beatDetected = false;
            this.beatStrength = Math.max(0, this.beatStrength * 0.8); // Decay
        }
    }

    updateTempo() {
        const now = Date.now();

        // Need more beats for stable tempo detection
        if (this.beatHistory.length < 8) {
            this.confidenceLevel = Math.max(0, this.confidenceLevel * 0.95);
            if (this.lastTempoUpdateMs && now - this.lastTempoUpdateMs > 3000) {
                this.currentTempo = 0;
                this.lastTempoUpdateMs = 0;
            }
            return;
        }

        // Calculate intervals between beats
        const intervals = [];
        for (let i = 1; i < this.beatHistory.length; i++) {
            intervals.push(this.beatHistory[i] - this.beatHistory[i - 1]);
        }

        // Filter reasonable intervals (40-200 BPM range)
        const validIntervals = intervals.filter(interval => interval >= 0.3 && interval <= 1.5);

        if (validIntervals.length < 4) {
            this.confidenceLevel = Math.max(0, this.confidenceLevel * 0.95);
            if (this.lastTempoUpdateMs && now - this.lastTempoUpdateMs > 3000) {
                this.currentTempo = 0;
                this.lastTempoUpdateMs = 0;
            }
            return;
        }

        // Group similar intervals to find the dominant tempo
        // This handles cases where we detect every beat vs every other beat
        const grouped = {};
        validIntervals.forEach(interval => {
            // Round to nearest 0.05 seconds for grouping
            const key = Math.round(interval * 20) / 20;
            if (!grouped[key]) grouped[key] = [];
            grouped[key].push(interval);

            // Also check for half-time (double interval)
            const halfKey = Math.round(interval * 2 * 20) / 20;
            if (halfKey >= 0.3 && halfKey <= 1.5) {
                if (!grouped[halfKey]) grouped[halfKey] = [];
                grouped[halfKey].push(interval * 2);
            }

            // Also check for double-time (half interval)
            const doubleKey = Math.round(interval * 0.5 * 20) / 20;
            if (doubleKey >= 0.3 && doubleKey <= 1.5) {
                if (!grouped[doubleKey]) grouped[doubleKey] = [];
                grouped[doubleKey].push(interval * 0.5);
            }
        });

        // Find the most common interval group
        let bestGroup = null;
        let bestCount = 0;
        for (const key in grouped) {
            if (grouped[key].length > bestCount) {
                bestCount = grouped[key].length;
                bestGroup = grouped[key];
            }
        }

        if (!bestGroup || bestGroup.length < 3) {
            this.confidenceLevel = Math.max(0, this.confidenceLevel * 0.95);
            return;
        }

        // Calculate median interval from best group (more robust than average)
        const sortedGroup = bestGroup.sort((a, b) => a - b);
        const medianInterval = sortedGroup[Math.floor(sortedGroup.length / 2)];
        const newTempo = 60 / medianInterval;

        // Only accept tempos in reasonable range (60-180 BPM)
        if (newTempo < 60 || newTempo > 180) {
            this.confidenceLevel = Math.max(0, this.confidenceLevel * 0.9);
            return;
        }

        // Calculate confidence based on group consistency
        const variance = bestGroup.reduce((sum, val) => sum + Math.pow(val - medianInterval, 2), 0) / bestGroup.length;
        const standardDev = Math.sqrt(variance);
        const consistency = Math.max(0, 1 - standardDev * 10);
        const sampleSize = Math.min(1, bestGroup.length / 12);

        this.confidenceLevel = consistency * sampleSize * 0.85 + this.confidenceLevel * 0.15;

        // Update tempo with heavy smoothing only if confident
        if (this.confidenceLevel > 0.4) {
            if (this.currentTempo === 0) {
                this.currentTempo = newTempo;
            } else {
                // Very heavy smoothing to prevent jumping
                this.currentTempo = this.currentTempo * 0.92 + newTempo * 0.08;
            }
            this.lastTempoUpdateMs = now;
        } else if (this.lastTempoUpdateMs && now - this.lastTempoUpdateMs > 3000) {
            this.currentTempo = 0;
            this.lastTempoUpdateMs = 0;
        }
    }

    getMusicCharacteristics() {
        return {
            tempo: Math.round(this.currentTempo),
            energy: this.currentEnergy,
            frequencies: { ...this.frequencyBands },
            beat_detected: this.beatDetected,
            confidence: this.confidenceLevel,
            current_level: this.currentLevel
        };
    }
    
    getPerformanceStats() {
        return {
            latency: this.processingTime,
            cpuUsage: Math.min(100, (this.processingTime / 21) * 100),
            memoryUsage: (performance.memory?.usedJSHeapSize || 0) / 1048576
        };
    }
    
    getAudioLevel() {
        return this.currentLevel;
    }

    getBeatDetected() {
        return this.beatDetected;
    }

    setReactivityMode(mode) {
        this.reactivityMode = mode;
        if (this.analyserNode) {
            switch (mode) {
                case 'easy':
                    this.analyserNode.smoothingTimeConstant = 0.9;
                    break;
                case 'medium':
                    this.analyserNode.smoothingTimeConstant = 0.8;
                    break;
                case 'very_reactive':
                    this.analyserNode.smoothingTimeConstant = 0.3;
                    break;
            }
        }
        console.log(`WebAudioAnalyzer: Reactivity mode set to ${mode}`);
    }

    setBeatSensitivity(value) {
        if (!Number.isFinite(value)) {
            return;
        }
        this.beatSensitivity = Math.max(0.1, Math.min(5.0, value));
    }
    
    async cleanup() {
        console.log('WebAudioAnalyzer: Cleaning up resources...');
        
        // Stop processing
        if (this.processingInterval) {
            clearInterval(this.processingInterval);
            this.processingInterval = null;
        }
        
        // Disconnect audio nodes
        if (this.sourceNode) {
            this.sourceNode.disconnect();
            this.sourceNode = null;
        }
        
        if (this.analyserNode) {
            this.analyserNode.disconnect();
            this.analyserNode = null;
        }
        
        // Close audio context
        if (this.audioContext && this.audioContext.state !== 'closed') {
            await this.audioContext.close();
            this.audioContext = null;
        }
        
        // Stop media stream
        if (this.mediaStream) {
            this.mediaStream.getTracks().forEach(track => track.stop());
            this.mediaStream = null;
        }
        
        console.log('WebAudioAnalyzer: Cleanup complete');
    }
    
    // Get raw frequency data for visualization
    getFrequencyData() {
        if (this.analyserNode) {
            this.analyserNode.getByteFrequencyData(this.frequencyData);
        }
        return new Uint8Array(this.frequencyData);
    }
    
    // Get raw time domain data for waveform visualization
    getTimeData() {
        if (this.analyserNode) {
            this.analyserNode.getByteTimeDomainData(this.timeData);
        }
        return new Uint8Array(this.timeData);
    }

    getSampleRate() {
        return this.audioContext ? this.audioContext.sampleRate : 44100;
    }
}
