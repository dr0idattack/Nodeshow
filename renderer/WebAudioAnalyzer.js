// Web Audio API-based audio analyzer for renderer process
console.log('WebAudioAnalyzer.js script loaded successfully');
window.debugAudio = { loaded: true, timestamp: Date.now() };

// In the browser, BeatDetector.js is loaded via its own <script> tag before
// this file (see index.html) and lands in the shared classic-script scope,
// so the bare `BeatDetector` identifier below just resolves to it. Under
// Node/Vitest there is no shared script scope between files, so pull it in
// via require() instead.
const BeatDetectorClass = (typeof module !== 'undefined' && module.exports)
    ? require('./BeatDetector.js').BeatDetector
    : BeatDetector;

class WebAudioAnalyzer {
    constructor() {
        this.audioContext = null;
        this.mediaStream = null;
        this.sourceNode = null;
        this.analyserNode = null;
        // Second, unsmoothed analyser dedicated to spectral-flux beat
        // detection. `analyserNode` above keeps smoothingTimeConstant tuned
        // per reactivity mode (0.3-0.9) for lighting envelopes; flux onset
        // detection needs raw, unsmoothed frames so beat timing doesn't
        // drift with the current lighting mode. See BeatDetector.js.
        this.fluxAnalyserNode = null;
        this.processingInterval = null;

        // Analysis properties
        this.fftSize = 1024;
        this.frequencyData = new Uint8Array(this.fftSize / 2);
        this.fluxFrequencyData = new Uint8Array(this.fftSize / 2);
        this.timeData = new Uint8Array(this.fftSize);

        // Frequency band results
        this.frequencyBands = { bass: 0, mid: 0, treble: 0 };
        this.currentLevel = 0;
        this.currentTempo = 0;
        this.currentEnergy = 0;
        this.lastTempoUpdateMs = 0;

        // Beat detection - spectral flux onset detection is delegated to
        // BeatDetector (renderer/BeatDetector.js). WebAudioAnalyzer owns
        // the bass-energy fallback and tempo estimation on top of it.
        this.beatDetector = new BeatDetectorClass({ beatSensitivity: 1.0 });
        this.beatHistory = [];
        this.energyHistory = [];
        this.confidenceLevel = 0;
        this.beatDetected = false;
        this.beatStrength = 0;
        this.bandSensitivity = { bass: 1.0, mid: 1.0, treble: 1.0 };
        
        // Musical frequency ranges (Hz) - tuned for bass guitar fundamentals + harmonics
        this.bassRange = [40, 220];      // Bass guitar (41-196Hz) + low harmonics
        this.midRange = [220, 2000];     // Vocals and body of guitars
        this.trebleRange = [2000, 9000]; // Presence/attack for guitars, snare, cymbals
        
        // Performance tracking
        this.processingTime = 0;
        this.frameCount = 0;
        this.inputDeviceId = 'default';
        
        console.log('WebAudioAnalyzer: Initialized for renderer process');
    }
    
    async initialize() {
        try {
            console.log('WebAudioAnalyzer: Requesting microphone access...');
            window.debugAudio.initializeStarted = Date.now();
            
            // Request microphone access
            const audioConstraints = {
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false,
                sampleRate: 44100,
                channelCount: 2
            };
            if (this.inputDeviceId && this.inputDeviceId !== 'default') {
                audioConstraints.deviceId = { exact: this.inputDeviceId };
            }
            const constraints = {
                audio: audioConstraints,
                video: false
            };
            
            this.mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
            
            // Create audio context
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)({
                sampleRate: 44100
            });
            
            // Create source node from media stream
            this.sourceNode = this.audioContext.createMediaStreamSource(this.mediaStream);
            
            // Create analyser node (smoothed - drives frequency bands / energy / lighting)
            this.analyserNode = this.audioContext.createAnalyser();
            this.analyserNode.fftSize = this.fftSize;
            this.analyserNode.smoothingTimeConstant = 0.8;

            // Create a second analyser node dedicated to beat detection.
            // smoothingTimeConstant = 0 means getByteFrequencyData() returns
            // the raw per-frame magnitude with no exponential smoothing, so
            // spectral-flux onset timing is independent of the lighting
            // reactivity mode (see setReactivityMode()).
            this.fluxAnalyserNode = this.audioContext.createAnalyser();
            this.fluxAnalyserNode.fftSize = this.fftSize;
            this.fluxAnalyserNode.smoothingTimeConstant = 0;

            // Connect nodes
            this.sourceNode.connect(this.analyserNode);
            this.sourceNode.connect(this.fluxAnalyserNode);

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
        
        // Get frequency domain data (smoothed - bands/energy/lighting)
        this.analyserNode.getByteFrequencyData(this.frequencyData);

        // Get unsmoothed frequency domain data for beat detection
        if (this.fluxAnalyserNode) {
            this.fluxAnalyserNode.getByteFrequencyData(this.fluxFrequencyData);
        }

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
        let bassAverageSum = 0;
        
        const previousBass = this.frequencyBands.bass;

        // Bass frequencies - include sustained notes and stronger peaks
        for (let i = bassStart; i < bassEnd && i < this.frequencyData.length; i++) {
            const magnitude = this.frequencyData[i];
            bassAverageSum += magnitude;
            if (magnitude > 35) { // Allow quieter bass guitar content to register
                bassSum += Math.pow(magnitude / 255, 1.8) * 255; // Softer curve for sustained bass
                bassCount++;
            }
        }
        const averageBass = bassEnd > bassStart ? (bassAverageSum / (bassEnd - bassStart) / 255) : 0;
        const peakBass = bassCount > 0 ? (bassSum / bassCount / 255) : 0;
        const boostedBass = Math.min(1, (averageBass * 0.6 + peakBass * 0.4) * 1.1);
        const adjustedBass = Math.min(1, boostedBass * this.bandSensitivity.bass);

        // Lighter smoothing for more responsive bass guitar tracking
        this.frequencyBands.bass = this.frequencyBands.bass * 0.55 + adjustedBass * 0.45;

        // Mid frequencies — use full average with mild noise floor + sub-band emphasis
        const previousMid = this.frequencyBands.mid;
        let midPeakSum = 0;
        let midPeakCount = 0;
        for (let i = midStart; i < midEnd && i < this.frequencyData.length; i++) {
            const magnitude = this.frequencyData[i];
            if (magnitude > 15) { // Low noise floor — mids are naturally quieter than bass
                midSum += magnitude;
                midCount++;
            }
            if (magnitude > 40) { // Track peaks separately for presence detection
                midPeakSum += Math.pow(magnitude / 255, 1.2) * 255;
                midPeakCount++;
            }
        }
        const safeMidBins = Math.max(1, midEnd - midStart);
        const avgMid = midSum / safeMidBins / 255;
        const peakMid = midPeakCount > 0 ? (midPeakSum / midPeakCount / 255) : avgMid;
        // Blend average (captures body) with peaks (captures vocals/guitars cutting through)
        const rawMid = Math.min(1, (avgMid * 0.55 + peakMid * 0.45) * 1.3);
        const adjustedMid = Math.min(1, rawMid * this.bandSensitivity.mid);
        this.frequencyBands.mid = previousMid * 0.5 + adjustedMid * 0.5;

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
        const adjustedTreble = Math.min(1, rawTreble * this.bandSensitivity.treble);
        this.frequencyBands.treble = previousTreble * 0.65 + adjustedTreble * 0.35; // More responsive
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

        // Spectral-flux onset verdict, delegated to BeatDetector.
        const fluxResult = this.beatDetector.detect(this.fluxFrequencyData, currentTime, this.currentTempo);

        // Mirror BeatDetector's own warmup gate: until it has enough flux
        // history to compute a real adaptive threshold, skip the bass-energy
        // fallback and its energyHistory bookkeeping entirely (not just the
        // flux verdict), exactly like the original inline implementation did.
        if (this.beatDetector.spectralFluxHistory.length < 10) {
            this.beatDetected = false;
            this.beatStrength = 0;
            return;
        }

        let isBeat = fluxResult.isBeat;
        let strength = fluxResult.strength;
        const minInterval = fluxResult.minInterval;
        const timeSinceLastBeat = currentTime - this.beatDetector.lastBeatTime;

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
            this.beatDetector.lastBeatTime = currentTime;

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
        // Only the band analyser's smoothing changes with reactivity mode.
        // fluxAnalyserNode stays at smoothingTimeConstant = 0 always, so
        // beat detection timing never depends on the lighting preference.
        if (this.analyserNode) {
            switch (mode) {
                case 'easy':
                    this.analyserNode.smoothingTimeConstant = 0.9;
                    break;
                case 'medium':
                case 'video':
                    this.analyserNode.smoothingTimeConstant = 0.8;
                    break;
                case 'very_reactive':
                case 'rave':
                    this.analyserNode.smoothingTimeConstant = 0.3;
                    break;
                case 'raw':
                    this.analyserNode.smoothingTimeConstant = 0.6;
                    break;
            }
        }
        console.log(`WebAudioAnalyzer: Reactivity mode set to ${mode}`);
    }

    setBeatSensitivity(value) {
        if (!Number.isFinite(value)) {
            return;
        }
        this.beatDetector.setBeatSensitivity(Math.max(0.1, Math.min(5.0, value)));
    }

    setBandSensitivity(values) {
        if (!values) {
            return;
        }
        const clamp = (value) => Math.max(0.25, Math.min(3.0, Number(value) || 1.0));
        this.bandSensitivity = {
            bass: clamp(values.bass ?? this.bandSensitivity.bass),
            mid: clamp(values.mid ?? this.bandSensitivity.mid),
            treble: clamp(values.treble ?? this.bandSensitivity.treble),
        };
    }

    setFrequencyRanges(ranges) {
        if (!ranges) {
            return;
        }
        const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
        const bassLow = clamp(Number(ranges.bassLowHz) || 40, 20, 400);
        const bassHigh = clamp(Number(ranges.bassHighHz) || 220, bassLow + 10, 800);
        const midHigh = clamp(Number(ranges.midHighHz) || 2000, bassHigh + 50, 5000);
        const trebleHigh = clamp(Number(ranges.trebleHighHz) || 9000, midHigh + 200, 16000);

        this.bassRange = [bassLow, bassHigh];
        this.midRange = [bassHigh, midHigh];
        this.trebleRange = [midHigh, trebleHigh];
    }

    setInputDevice(deviceId) {
        this.inputDeviceId = deviceId || 'default';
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

        if (this.fluxAnalyserNode) {
            this.fluxAnalyserNode.disconnect();
            this.fluxAnalyserNode = null;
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

// CommonJS export shim so this file can also be imported from Node/Vitest
// specs without a bundler. Browser loading via a classic <script> tag is
// unaffected - `module` is undefined there.
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { WebAudioAnalyzer };
}
