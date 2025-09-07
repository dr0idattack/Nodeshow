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
exports.AudioAnalyzer = void 0;
const naudiodon = __importStar(require("naudiodon"));
const essentia_js_1 = require("essentia.js");
const deque_1 = require("@blakeembrey/deque");
class AudioAnalyzer {
    sampleRate;
    chunkSize;
    channels;
    inputDevice;
    reactivityMode;
    audioData;
    energyHistory;
    currentLevel = 0.0;
    lastBeatTime = 0.0;
    beatDetection;
    reactivitySettings;
    // Frequency analysis
    fftSize = 1024;
    frequencyBands = { bass: 0, mid: 0, treble: 0 };
    bassRange = [20, 250];
    midRange = [250, 4000];
    trebleRange = [4000, 20000];
    // Tempo analysis
    tempoHistory;
    currentTempo = 0;
    tempoConfidence = 0;
    lastTempoAnalysis = 0;
    tempoAnalysisInterval = 10.0; // seconds
    // Performance optimization
    frameCount = 0;
    processingTime = 0;
    maxProcessingTime = 0;
    essentia;
    stream; // naudiodon stream
    isRecording = false;
    isUltraLowLatency = false;
    constructor(sampleRate = 44100, chunkSize = 128, channels = 2, inputDevice = null, reactivityMode = 'medium', ultraLowLatency = false) {
        this.sampleRate = sampleRate;
        this.chunkSize = ultraLowLatency ? 32 : chunkSize;
        this.channels = channels;
        this.inputDevice = inputDevice;
        this.reactivityMode = reactivityMode;
        this.isUltraLowLatency = ultraLowLatency;
        this.audioData = new deque_1.Deque();
        this.energyHistory = new deque_1.Deque();
        this.tempoHistory = new deque_1.Deque();
        this.initializeBeatDetection();
        this.setReactivityMode(reactivityMode);
        this.essentia = new essentia_js_1.Essentia(essentia_js_1.EssentiaWASM);
        this.startRecording();
    }
    listAudioDevices() {
        console.log('Available audio input devices:');
        const devices = naudiodon.getDevices();
        devices.forEach((device) => {
            if (device.maxInputChannels > 0) {
                console.log(`  ${device.id}: ${device.name} (${device.hostAPIName})`);
            }
        });
    }
    findDeviceByName(deviceName) {
        if (!deviceName || deviceName === 'default') {
            return null;
        }
        const devices = naudiodon.getDevices();
        const deviceNameLower = deviceName.toLowerCase();
        // Exact match
        for (const device of devices) {
            if (device.maxInputChannels > 0 && device.name.toLowerCase() === deviceNameLower) {
                return device.id;
            }
        }
        // Partial match
        for (const device of devices) {
            if (device.maxInputChannels > 0 && device.name.toLowerCase().includes(deviceNameLower)) {
                return device.id;
            }
        }
        return null;
    }
    startRecording() {
        this.listAudioDevices();
        let deviceId = -1;
        if (typeof this.inputDevice === 'string') {
            deviceId = this.findDeviceByName(this.inputDevice) ?? -1;
        }
        else if (typeof this.inputDevice === 'number') {
            deviceId = this.inputDevice;
        }
        // Ultra-low latency configuration
        const maxQueueSize = this.isUltraLowLatency ? this.chunkSize : this.chunkSize * 4;
        try {
            this.stream = new naudiodon.AudioIO({
                inOptions: {
                    deviceId: deviceId,
                    channelCount: this.channels,
                    sampleFormat: naudiodon.SampleFormatFloat32,
                    sampleRate: this.sampleRate,
                    maxQueue: maxQueueSize,
                    // Ultra-low latency optimizations
                    ...(this.isUltraLowLatency && {
                        framesPerBuffer: 32, // Minimal buffer size
                        highWaterMark: 32,
                        lowWaterMark: 16
                    })
                },
            });
            this.stream.on('data', (buffer) => {
                const startTime = performance.now();
                const chunk = new Float32Array(buffer.buffer, buffer.byteOffset, buffer.length / Float32Array.BYTES_PER_ELEMENT);
                // Minimize memory allocations in ultra-low latency mode
                if (this.isUltraLowLatency) {
                    // Process immediately without storing in deque
                    const timestamp = Date.now() / 1000;
                    const rms = Math.sqrt(chunk.reduce((sum, val) => sum + val * val, 0) / chunk.length);
                    const energy = chunk.reduce((sum, val) => sum + Math.abs(val), 0) / chunk.length;
                    this.processAudioUltraLowLatency({ timestamp, chunk, rms, energy });
                }
                else {
                    this.audioData.push({ timestamp: Date.now() / 1000, chunk, rms: 0, energy: 0 });
                    this.processAudio();
                }
                // Monitor processing time for ultra-low latency mode
                if (this.isUltraLowLatency) {
                    const processingTime = performance.now() - startTime;
                    if (processingTime > 0.5) {
                        console.warn(`Audio processing: ${processingTime.toFixed(2)}ms (target: <0.5ms)`);
                    }
                }
            });
            this.stream.start();
            this.isRecording = true;
            const mode = this.isUltraLowLatency ? 'ULTRA-LOW LATENCY' : 'STANDARD';
            console.log(`🎵 Audio recording started in ${mode} mode with device: ${deviceId}`);
            console.log(`   Sample rate: ${this.sampleRate}Hz, Chunk size: ${this.chunkSize}, Channels: ${this.channels}`);
        }
        catch (e) {
            console.error(`Failed to start audio recording: ${e}`);
            // Try fallback to standard latency mode
            if (this.isUltraLowLatency) {
                console.log('Attempting fallback to standard latency mode...');
                this.isUltraLowLatency = false;
                this.chunkSize = 128;
                this.startRecording();
            }
        }
    }
    processAudio() {
        const startTime = performance.now();
        if (this.audioData.size === 0) {
            return;
        }
        const latestAudio = this.audioData.get(-1);
        if (!latestAudio)
            return;
        const chunk = latestAudio.chunk;
        // Calculate RMS and energy
        const rms = Math.sqrt(chunk.reduce((sum, val) => sum + val * val, 0) / chunk.length);
        const energy = chunk.reduce((sum, val) => sum + Math.abs(val), 0) / chunk.length;
        this.currentLevel = Math.min(1.0, rms * 15);
        // Store enhanced audio data
        const enhancedData = {
            timestamp: latestAudio.timestamp,
            chunk: chunk,
            rms: rms,
            energy: energy
        };
        // Update energy history for beat detection
        this.energyHistory.push(energy);
        if (this.energyHistory.size > 50) {
            this.energyHistory.shift();
        }
        // Perform frequency analysis
        this.analyzeFrequencyBands(chunk);
        // Advanced beat detection
        this.detectBeatAdvanced(enhancedData);
        // Tempo analysis (every 10 seconds)
        const currentTime = Date.now() / 1000;
        if (currentTime - this.lastTempoAnalysis > this.tempoAnalysisInterval) {
            this.analyzeTempoLibrosa();
            this.lastTempoAnalysis = currentTime;
        }
        // Update performance metrics
        this.frameCount++;
        const processingTime = performance.now() - startTime;
        this.processingTime = processingTime;
        this.maxProcessingTime = Math.max(this.maxProcessingTime, processingTime);
        // Warn if processing is too slow for ultra-low latency
        if (this.isUltraLowLatency && processingTime > 0.5) {
            console.warn(`Audio processing taking ${processingTime.toFixed(2)}ms (target: <0.5ms)`);
        }
    }
    getAudioLevel() {
        return this.currentLevel;
    }
    processAudioUltraLowLatency(audioData) {
        // Ultra-optimized processing for <0.5ms target
        const { chunk, energy, rms, timestamp } = audioData;
        this.currentLevel = Math.min(1.0, rms * 15);
        // Simplified frequency analysis for ultra-low latency
        const chunkLength = chunk.length;
        const third = Math.floor(chunkLength / 3);
        let bassSum = 0, midSum = 0, trebleSum = 0;
        // Unrolled loop for performance
        for (let i = 0; i < third; i++) {
            bassSum += Math.abs(chunk[i]);
        }
        for (let i = third; i < 2 * third; i++) {
            midSum += Math.abs(chunk[i]);
        }
        for (let i = 2 * third; i < chunkLength; i++) {
            trebleSum += Math.abs(chunk[i]);
        }
        const maxEnergy = Math.max(bassSum, midSum, trebleSum, 0.001);
        this.frequencyBands = {
            bass: Math.min(1.0, (bassSum / third / maxEnergy) * 2.0 * third),
            mid: Math.min(1.0, (midSum / third / maxEnergy) * 1.5 * third),
            treble: Math.min(1.0, (trebleSum / (chunkLength - 2 * third) / maxEnergy) * 1.0 * (chunkLength - 2 * third))
        };
        // Fast beat detection
        if (timestamp - this.lastBeatTime > this.reactivitySettings.minBeatInterval) {
            const threshold = Math.max(this.reactivitySettings.energyThreshold, this.beatDetection.adaptiveThreshold);
            if (energy > threshold && energy > this.beatDetection.lastBeatEnergy * 1.2) {
                this.lastBeatTime = timestamp;
                this.beatDetection.lastBeatEnergy = energy;
                this.beatDetection.consecutiveBeats++;
            }
        }
        // Update energy history (keep only last 20 for ultra-low latency)
        this.energyHistory.push(energy);
        if (this.energyHistory.size > 20) {
            this.energyHistory.shift();
        }
        // Update adaptive threshold less frequently to save processing time
        if (this.frameCount % 10 === 0 && this.energyHistory.size > 5) {
            const energyArray = Array.from(this.energyHistory);
            const avgEnergy = energyArray.reduce((sum, val) => sum + val, 0) / energyArray.length;
            this.beatDetection.adaptiveThreshold = avgEnergy * this.reactivitySettings.spikeRatio;
        }
        this.frameCount++;
    }
    initializeBeatDetection() {
        this.beatDetection = {
            energyHistory: [],
            beatTimes: [],
            currentThreshold: 0.1,
            adaptiveThreshold: 0.1,
            lastBeatEnergy: 0,
            consecutiveBeats: 0
        };
    }
    setReactivityMode(mode) {
        const settings = {
            easy: {
                minBeatInterval: 0.300,
                energyThreshold: 0.15,
                adaptiveRate: 0.02,
                spikeRatio: 1.8
            },
            medium: {
                minBeatInterval: 0.250,
                energyThreshold: 0.10,
                adaptiveRate: 0.03,
                spikeRatio: 1.6
            },
            very_reactive: {
                minBeatInterval: 0.200,
                energyThreshold: 0.05,
                adaptiveRate: 0.04,
                spikeRatio: 1.4
            }
        };
        this.reactivitySettings = settings[mode];
    }
    detectBeatAdvanced(audioData) {
        const currentTime = audioData.timestamp;
        const energy = audioData.energy;
        // Check minimum beat interval
        if (currentTime - this.lastBeatTime < this.reactivitySettings.minBeatInterval) {
            return false;
        }
        // Update adaptive threshold
        const energyArray = Array.from(this.energyHistory);
        if (energyArray.length > 10) {
            const avgEnergy = energyArray.reduce((sum, val) => sum + val, 0) / energyArray.length;
            this.beatDetection.adaptiveThreshold = avgEnergy * this.reactivitySettings.spikeRatio;
        }
        // Primary beat detection: energy spike
        const threshold = Math.max(this.reactivitySettings.energyThreshold, this.beatDetection.adaptiveThreshold);
        if (energy > threshold && energy > this.beatDetection.lastBeatEnergy * 1.2) {
            this.lastBeatTime = currentTime;
            this.beatDetection.lastBeatEnergy = energy;
            this.beatDetection.beatTimes.push(currentTime);
            // Keep only recent beat times (last 10 seconds)
            this.beatDetection.beatTimes = this.beatDetection.beatTimes.filter(time => currentTime - time <= 10.0);
            this.beatDetection.consecutiveBeats++;
            return true;
        }
        // Reset consecutive beats counter if no beat for a while
        if (currentTime - this.lastBeatTime > 2.0) {
            this.beatDetection.consecutiveBeats = 0;
        }
        return false;
    }
    analyzeFrequencyBands(chunk) {
        try {
            // Use a simple approach for frequency band analysis
            // In a production system, you'd use proper FFT with Essentia.js
            const chunkArray = Array.from(chunk);
            // Calculate frequency bands using a simple energy-based approach
            // This is a simplified version - real implementation would use FFT
            const totalEnergy = chunkArray.reduce((sum, val) => sum + Math.abs(val), 0);
            // Simplified frequency band estimation
            // Low frequencies tend to have more energy in the first part of the chunk
            const lowPart = chunkArray.slice(0, Math.floor(chunkArray.length / 3));
            const midPart = chunkArray.slice(Math.floor(chunkArray.length / 3), Math.floor(2 * chunkArray.length / 3));
            const highPart = chunkArray.slice(Math.floor(2 * chunkArray.length / 3));
            const bassEnergy = lowPart.reduce((sum, val) => sum + Math.abs(val), 0) / lowPart.length;
            const midEnergy = midPart.reduce((sum, val) => sum + Math.abs(val), 0) / midPart.length;
            const trebleEnergy = highPart.reduce((sum, val) => sum + Math.abs(val), 0) / highPart.length;
            // Normalize to 0-1 range
            const maxEnergy = Math.max(bassEnergy, midEnergy, trebleEnergy, 0.001);
            this.frequencyBands = {
                bass: Math.min(1.0, (bassEnergy / maxEnergy) * 2.0),
                mid: Math.min(1.0, (midEnergy / maxEnergy) * 1.5),
                treble: Math.min(1.0, (trebleEnergy / maxEnergy) * 1.0)
            };
        }
        catch (error) {
            console.warn('Frequency analysis error:', error);
            // Fallback values
            this.frequencyBands = { bass: 0.5, mid: 0.5, treble: 0.5 };
        }
    }
    analyzeTempoLibrosa() {
        try {
            if (this.beatDetection.beatTimes.length < 4) {
                return; // Need at least 4 beats for tempo analysis
            }
            // Calculate intervals between beats
            const intervals = [];
            for (let i = 1; i < this.beatDetection.beatTimes.length; i++) {
                intervals.push(this.beatDetection.beatTimes[i] - this.beatDetection.beatTimes[i - 1]);
            }
            // Filter out outliers (too fast or too slow)
            const validIntervals = intervals.filter(interval => interval >= 0.3 && interval <= 2.0);
            if (validIntervals.length === 0) {
                return;
            }
            // Calculate average interval
            const avgInterval = validIntervals.reduce((sum, val) => sum + val, 0) / validIntervals.length;
            // Convert to BPM
            const estimatedTempo = 60.0 / avgInterval;
            // Store tempo with confidence based on consistency
            const variance = validIntervals.reduce((sum, val) => sum + Math.pow(val - avgInterval, 2), 0) / validIntervals.length;
            const confidence = Math.max(0, 1.0 - variance * 10);
            if (confidence > 0.3) {
                this.tempoHistory.push(estimatedTempo);
                if (this.tempoHistory.size > 10) {
                    this.tempoHistory.popLeft();
                }
                // Update current tempo with moving average
                const tempoArray = Array.from(this.tempoHistory);
                this.currentTempo = tempoArray.reduce((sum, val) => sum + val, 0) / tempoArray.length;
                this.tempoConfidence = confidence;
            }
        }
        catch (error) {
            console.warn('Tempo analysis error:', error);
        }
    }
    getMusicCharacteristics() {
        const currentTime = Date.now() / 1000;
        const recentBeats = this.beatDetection.beatTimes.filter(time => currentTime - time <= 5.0).length;
        // Calculate energy trend (last 2 seconds vs previous 2 seconds)
        const energyArray = Array.from(this.energyHistory);
        let energy_trend = 0;
        if (energyArray.length > 20) {
            const recentEnergy = energyArray.slice(-10).reduce((sum, val) => sum + val, 0) / 10;
            const pastEnergy = energyArray.slice(-20, -10).reduce((sum, val) => sum + val, 0) / 10;
            energy_trend = (recentEnergy - pastEnergy) / Math.max(pastEnergy, 0.001);
        }
        const currentLevel = this.getAudioLevel();
        const isActive = currentLevel > 0.05 || recentBeats > 0;
        const isQuiet = currentLevel < 0.1 && recentBeats === 0;
        const isFastTempo = this.currentTempo > 140;
        const isBuilding = energy_trend > 0.2;
        // Calculate beat strength based on recent beat detection
        const beatStrength = Math.min(1.0, this.beatDetection.consecutiveBeats / 4.0);
        // Song intensity based on multiple factors
        const songIntensity = Math.min(1.0, (currentLevel * 0.4 +
            (this.frequencyBands.bass + this.frequencyBands.mid + this.frequencyBands.treble) / 3 * 0.3 +
            Math.min(1.0, recentBeats / 10.0) * 0.3));
        return {
            tempo: Math.round(this.currentTempo),
            energy_trend: Number(energy_trend.toFixed(3)),
            song_intensity: Number(songIntensity.toFixed(3)),
            current_level: Number(currentLevel.toFixed(3)),
            is_active: isActive,
            beat_detected: currentTime - this.lastBeatTime < 0.1,
            frequency_bands: {
                bass: Number(this.frequencyBands.bass.toFixed(3)),
                mid: Number(this.frequencyBands.mid.toFixed(3)),
                treble: Number(this.frequencyBands.treble.toFixed(3))
            },
            is_fast_tempo: isFastTempo,
            is_building: isBuilding,
            is_quiet: isQuiet,
            reactivity_mode: this.reactivityMode,
            confidence: Number(this.tempoConfidence.toFixed(3)),
            beat_strength: Number(beatStrength.toFixed(3))
        };
    }
    getPerformanceStats() {
        return {
            frameCount: this.frameCount,
            avgProcessingTime: `${this.processingTime.toFixed(2)}ms`,
            maxProcessingTime: `${this.maxProcessingTime.toFixed(2)}ms`,
            audioDataSize: this.audioData.size,
            energyHistorySize: this.energyHistory.size,
            recentBeats: this.beatDetection.beatTimes.filter(time => Date.now() / 1000 - time <= 5.0).length,
            currentTempo: `${this.currentTempo.toFixed(1)} BPM`,
            tempoConfidence: `${(this.tempoConfidence * 100).toFixed(1)}%`,
            reactivityMode: this.reactivityMode,
            isUltraLowLatency: this.isUltraLowLatency
        };
    }
    setReactivityModeRuntime(mode) {
        this.reactivityMode = mode;
        this.setReactivityMode(mode);
        console.log(`Reactivity mode changed to: ${mode}`);
    }
    stop() {
        if (this.isRecording && this.stream) {
            this.stream.quit();
            this.isRecording = false;
            console.log('Audio recording stopped.');
        }
    }
}
exports.AudioAnalyzer = AudioAnalyzer;
//# sourceMappingURL=AudioAnalyzer.js.map