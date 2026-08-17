import * as naudiodon from 'naudiodon';
import { Essentia, EssentiaWASM } from 'essentia.js';
import { Deque } from '@blakeembrey/deque';
// Removed mathjs import for now - not being used yet
// import { create, all } from 'mathjs';
// const math = create(all);

// Type definitions
interface AudioData {
    timestamp: number;
    chunk: Float32Array;
    rms: number;
    energy: number;
}

interface FrequencyBands {
    bass: number;
    mid: number;
    treble: number;
}

interface BeatDetectionState {
    energyHistory: number[];
    beatTimes: number[];
    currentThreshold: number;
    adaptiveThreshold: number;
    lastBeatEnergy: number;
    consecutiveBeats: number;
}

interface ReactivitySettings {
    minBeatInterval: number;
    energyThreshold: number;
    adaptiveRate: number;
    spikeRatio: number;
}

interface MusicCharacteristics {
    tempo: number;
    energy_trend: number;
    song_intensity: number;
    current_level: number;
    is_active: boolean;
    beat_detected: boolean;
    frequency_bands: FrequencyBands;
    is_fast_tempo: boolean;
    is_building: boolean;
    is_quiet: boolean;
    reactivity_mode: 'easy' | 'medium' | 'very_reactive';
    confidence: number;
    beat_strength: number;
}

type AudioInputDevice = {
    id: number;
    name: string;
    hostAPIName?: string;
    maxInputChannels: number;
};

type AudioInputStream = {
    on(event: 'data', listener: (buffer: Buffer) => void): void;
    start(): void;
    quit(): void;
};

type EssentiaAnalyzer = {
    FFT(input: number[]): unknown;
    Magnitude(input: unknown): number[];
};

export class AudioAnalyzer {
    private sampleRate: number;
    private chunkSize: number;
    private channels: number;
    private inputDevice: string | number | null;
    private reactivityMode: 'easy' | 'medium' | 'very_reactive';

    private audioData: Deque<AudioData>;
    private energyHistory: Deque<number>;
    private currentLevel: number = 0.0;
    private lastBeatTime: number = 0.0;
    private beatDetection: BeatDetectionState;
    private reactivitySettings: ReactivitySettings;

    // Frequency analysis
    private fftSize: number = 1024;
    private frequencyBands: FrequencyBands = { bass: 0, mid: 0, treble: 0 };
    private bassRange: [number, number] = [20, 250];
    private midRange: [number, number] = [250, 4000];
    private trebleRange: [number, number] = [4000, 20000];

    // Tempo analysis
    private tempoHistory: Deque<number>;
    private currentTempo: number = 120; // Default to 120 BPM instead of 0
    private tempoConfidence: number = 0;
    private lastTempoAnalysis: number = 0;
    private tempoAnalysisInterval: number = 0.5; // Analyze every 0.5 seconds for fast updates

    // Performance optimization
    private frameCount: number = 0;
    private processingTime: number = 0;
    private maxProcessingTime: number = 0;

    private essentia: EssentiaAnalyzer;
    private stream: AudioInputStream | null = null; // naudiodon stream
    private isRecording: boolean = false;
    private isUltraLowLatency: boolean = false;

    constructor(
        sampleRate: number = 44100,
        chunkSize: number = 128,
        channels: number = 2,
        inputDevice: string | number | null = null,
        reactivityMode: 'easy' | 'medium' | 'very_reactive' = 'medium',
        ultraLowLatency: boolean = false,
    ) {
        this.sampleRate = sampleRate;
        this.chunkSize = ultraLowLatency ? 32 : chunkSize;
        this.channels = channels;
        this.inputDevice = inputDevice;
        this.reactivityMode = reactivityMode;
        this.isUltraLowLatency = ultraLowLatency;

        this.audioData = new Deque<AudioData>();
        this.energyHistory = new Deque<number>();
        this.tempoHistory = new Deque<number>();

        this.initializeBeatDetection();
        this.setReactivityMode(reactivityMode);

        this.essentia = new Essentia(EssentiaWASM);

        this.startRecording();
    }

    private listAudioDevices() {
        try {
            console.log('Available audio input devices:');
            const devices = naudiodon.getDevices() as AudioInputDevice[];
            devices.forEach((device) => {
                if (device.maxInputChannels > 0) {
                    console.log(`  ${device.id}: ${device.name} (${device.hostAPIName})`);
                }
            });
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            console.error('AudioAnalyzer: Failed to list audio devices:', message);
            throw new Error(`Failed to access audio devices: ${message}`);
        }
    }

    private findDeviceByName(deviceName: string): number | null {
        if (!deviceName || deviceName === 'default') {
            return null;
        }

        try {
            const devices = naudiodon.getDevices() as AudioInputDevice[];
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
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            console.error('AudioAnalyzer: Failed to find device by name:', message);
            throw new Error(`Failed to find audio device "${deviceName}": ${message}`);
        }
    }

    private startRecording(): void {
        console.log('AudioAnalyzer: Starting real audio recording');

        // Enable real audio recording
        this.listAudioDevices();

        // Device selection for real audio
        let deviceId: number | undefined = -1;
        if (typeof this.inputDevice === 'string') {
            deviceId = this.findDeviceByName(this.inputDevice) ?? -1;
        } else if (typeof this.inputDevice === 'number') {
            deviceId = this.inputDevice;
        }

        // Ultra-low latency configuration
        const maxQueueSize = this.isUltraLowLatency ? this.chunkSize : this.chunkSize * 4;

        try {
            console.log('AudioAnalyzer: Creating AudioIO object...');
            const AudioIOCtor = naudiodon.AudioIO as unknown as new (options: {
                inOptions: Record<string, unknown>;
            }) => AudioInputStream;
            this.stream = new AudioIOCtor({
                inOptions: {
                    deviceId,
                    channelCount: this.channels,
                    sampleFormat: naudiodon.SampleFormatFloat32,
                    sampleRate: this.sampleRate,
                    maxQueue: maxQueueSize,
                    // Ultra-low latency optimizations
                    ...(this.isUltraLowLatency && {
                        framesPerBuffer: 32, // Minimal buffer size
                        highWaterMark: 32,
                        lowWaterMark: 16,
                    }),
                },
            });
            console.log('AudioAnalyzer: AudioIO object created successfully.');

            this.stream.on('data', (buffer: Buffer) => {
                const startTime = performance.now();
                const chunk = new Float32Array(
                    buffer.buffer,
                    buffer.byteOffset,
                    buffer.length / Float32Array.BYTES_PER_ELEMENT,
                );

                // Minimize memory allocations in ultra-low latency mode
                if (this.isUltraLowLatency) {
                    // Process immediately without storing in deque
                    const timestamp = Date.now() / 1000;
                    const rms = Math.sqrt(
                        chunk.reduce((sum: number, val: number) => sum + val * val, 0) / chunk.length,
                    );
                    const energy = chunk.reduce((sum: number, val: number) => sum + Math.abs(val), 0) / chunk.length;

                    this.processAudioUltraLowLatency({ timestamp, chunk, rms, energy });
                } else {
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
            console.log(`🎵 Audio recording started in ${mode} mode with default device`);
            console.log(
                `   Sample rate: ${this.sampleRate}Hz, Chunk size: ${this.chunkSize}, Channels: ${this.channels}`,
            );
        } catch (e) {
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

    private processAudio(): void {
        const startTime = performance.now();

        if (this.audioData.size === 0) {
            return;
        }

        const latestAudio = this.audioData.peek(this.audioData.size - 1);
        if (!latestAudio) return;

        const chunk = latestAudio.chunk;

        // Calculate RMS and energy
        const rms = Math.sqrt(chunk.reduce((sum: number, val: number) => sum + val * val, 0) / chunk.length);
        const energy = chunk.reduce((sum: number, val: number) => sum + Math.abs(val), 0) / chunk.length;

        this.currentLevel = Math.min(1.0, rms * 15);

        // Store enhanced audio data
        const enhancedData: AudioData = {
            timestamp: latestAudio.timestamp,
            chunk: chunk,
            rms: rms,
            energy: energy,
        };

        // Update energy history for beat detection
        this.energyHistory.push(energy);
        if (this.energyHistory.size > 50) {
            this.energyHistory.popLeft();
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

    public getAudioLevel(): number {
        return this.currentLevel;
    }

    private startSimulationMode(): void {
        console.log('AudioAnalyzer: Starting simulation mode with realistic audio data and beat detection');

        let lastBeatTime = 0;
        const targetBPM = 128;
        const beatInterval = 60 / targetBPM; // ~0.47 seconds between beats

        // Generate simulated audio data at regular intervals
        setInterval(() => {
            const time = Date.now() / 1000;

            // Create realistic music simulation with beats
            const beatPhase = (time % beatInterval) / beatInterval;
            const isBeatTime = beatPhase < 0.1; // Beat lasts 10% of the interval

            // Simulate realistic audio levels with beat emphasis
            const beatBoost = isBeatTime ? 1.8 : 1.0;
            this.currentLevel = (0.4 + Math.sin(time * 2.1) * 0.3) * beatBoost;

            // Simulate frequency bands with beat emphasis on bass
            this.frequencyBands = {
                bass: Math.max(0, (0.5 + Math.sin(time * 2.1) * 0.4) * (isBeatTime ? 1.6 : 1.0)),
                mid: Math.max(0, 0.4 + Math.sin(time * 1.7) * 0.35),
                treble: Math.max(0, 0.3 + Math.sin(time * 3.2) * 0.3),
            };

            // Simulate beat detection
            if (isBeatTime && time - lastBeatTime > beatInterval * 0.8) {
                this.lastBeatTime = time;
                this.beatDetection.beatTimes.push(time);

                // Keep only recent beat times (last 10 seconds)
                this.beatDetection.beatTimes = this.beatDetection.beatTimes.filter(
                    (beatTime) => time - beatTime <= 10.0,
                );

                lastBeatTime = time;
            }

            this.currentTempo = targetBPM;
            this.tempoConfidence = 0.85; // High confidence for simulated beats
        }, 50); // 20 FPS update rate
    }

    private processAudioUltraLowLatency(audioData: AudioData): void {
        // Ultra-optimized processing for <0.5ms target
        const { chunk, energy, rms, timestamp } = audioData;

        this.currentLevel = Math.min(1.0, rms * 15);

        // Simplified frequency analysis for ultra-low latency
        const chunkLength = chunk.length;
        const third = Math.floor(chunkLength / 3);

        let bassSum = 0,
            midSum = 0,
            trebleSum = 0;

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
            treble: Math.min(
                1.0,
                (trebleSum / (chunkLength - 2 * third) / maxEnergy) * 1.0 * (chunkLength - 2 * third),
            ),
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
            this.energyHistory.popLeft();
        }

        // Update adaptive threshold less frequently to save processing time
        if (this.frameCount % 10 === 0 && this.energyHistory.size > 5) {
            const energyArray = Array.from(this.energyHistory);
            const avgEnergy = energyArray.reduce((sum, val) => sum + val, 0) / energyArray.length;
            this.beatDetection.adaptiveThreshold = avgEnergy * this.reactivitySettings.spikeRatio;
        }

        this.frameCount++;
    }

    private initializeBeatDetection(): void {
        this.beatDetection = {
            energyHistory: [],
            beatTimes: [],
            currentThreshold: 0.1,
            adaptiveThreshold: 0.1,
            lastBeatEnergy: 0,
            consecutiveBeats: 0,
        };
    }

    private setReactivityMode(mode: 'easy' | 'medium' | 'very_reactive'): void {
        const settings: { [key: string]: ReactivitySettings } = {
            easy: {
                minBeatInterval: 0.38, // Longer intervals for cleaner detection
                energyThreshold: 0.18,
                adaptiveRate: 0.02,
                spikeRatio: 2.1, // Higher ratio = require bigger spike
            },
            medium: {
                minBeatInterval: 0.3,
                energyThreshold: 0.14,
                adaptiveRate: 0.03,
                spikeRatio: 1.9,
            },
            very_reactive: {
                minBeatInterval: 0.24,
                energyThreshold: 0.1,
                adaptiveRate: 0.04,
                spikeRatio: 1.7,
            },
        };

        this.reactivitySettings = settings[mode];
    }

    private detectBeatAdvanced(audioData: AudioData): boolean {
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

        if (energy > threshold && energy > this.beatDetection.lastBeatEnergy * 1.35) {
            // Require clear 35% jump over last beat to avoid false triggers
            this.lastBeatTime = currentTime;
            this.beatDetection.lastBeatEnergy = energy;
            this.beatDetection.beatTimes.push(currentTime);

            // Keep only recent beat times (last 10 seconds)
            this.beatDetection.beatTimes = this.beatDetection.beatTimes.filter((time) => currentTime - time <= 10.0);

            this.beatDetection.consecutiveBeats++;
            return true;
        }

        // Reset consecutive beats counter if no beat for a while
        if (currentTime - this.lastBeatTime > 2.0) {
            this.beatDetection.consecutiveBeats = 0;
        }

        return false;
    }

    private analyzeFrequencyBands(chunk: Float32Array): void {
        try {
            // Perform proper FFT-based frequency analysis using Essentia.js
            const fftSize = Math.min(this.fftSize, chunk.length);

            // Pad or trim chunk to FFT size
            let audioVector = Array.from(chunk);
            if (audioVector.length < fftSize) {
                // Zero-pad if chunk is smaller
                audioVector = audioVector.concat(new Array(fftSize - audioVector.length).fill(0));
            } else if (audioVector.length > fftSize) {
                // Trim if chunk is larger
                audioVector = audioVector.slice(0, fftSize);
            }

            // Apply windowing to reduce spectral leakage
            const windowedVector = this.applyHammingWindow(audioVector);

            // Compute FFT using Essentia.js
            const fft = this.essentia.FFT(windowedVector);

            // Compute magnitude spectrum
            const magnitudeSpectrum = this.essentia.Magnitude(fft);

            // Calculate frequency bin resolution
            const frequencyResolution = this.sampleRate / fftSize;
            // Map frequency ranges to bin indices
            const bassStartBin = Math.floor(this.bassRange[0] / frequencyResolution);
            const bassEndBin = Math.floor(this.bassRange[1] / frequencyResolution);
            const midStartBin = bassEndBin;
            const midEndBin = Math.floor(this.midRange[1] / frequencyResolution);
            const trebleStartBin = midEndBin;
            const trebleEndBin = Math.min(
                Math.floor(this.trebleRange[1] / frequencyResolution),
                magnitudeSpectrum.length - 1,
            );

            // Calculate energy in each frequency band
            let bassEnergy = 0;
            let midEnergy = 0;
            let trebleEnergy = 0;

            // Bass: 20-250 Hz
            for (let i = bassStartBin; i <= bassEndBin && i < magnitudeSpectrum.length; i++) {
                bassEnergy += magnitudeSpectrum[i] * magnitudeSpectrum[i];
            }
            bassEnergy = Math.sqrt(bassEnergy / (bassEndBin - bassStartBin + 1));

            // Mid: 250-4000 Hz
            for (let i = midStartBin; i <= midEndBin && i < magnitudeSpectrum.length; i++) {
                midEnergy += magnitudeSpectrum[i] * magnitudeSpectrum[i];
            }
            midEnergy = Math.sqrt(midEnergy / (midEndBin - midStartBin + 1));

            // Treble: 4000-20000 Hz
            for (let i = trebleStartBin; i <= trebleEndBin && i < magnitudeSpectrum.length; i++) {
                trebleEnergy += magnitudeSpectrum[i] * magnitudeSpectrum[i];
            }
            trebleEnergy = Math.sqrt(trebleEnergy / (trebleEndBin - trebleStartBin + 1));

            // Normalize and apply logarithmic scaling for perceptual accuracy
            const maxEnergy = Math.max(bassEnergy, midEnergy, trebleEnergy, 0.0001);
            const logScale = (energy: number) => Math.log10(1 + energy * 9) / Math.log10(10);

            this.frequencyBands = {
                bass: Math.min(1.0, logScale(bassEnergy / maxEnergy) * 1.8),
                mid: Math.min(1.0, logScale(midEnergy / maxEnergy) * 1.2),
                treble: Math.min(1.0, logScale(trebleEnergy / maxEnergy) * 1.0),
            };
        } catch (error) {
            console.warn('FFT-based frequency analysis failed, using fallback:', error);
            // Fallback to energy-based approximation if FFT fails
            this.analyzeFrequencyBandsFallback(chunk);
        }
    }

    private applyHammingWindow(audioVector: number[]): number[] {
        const windowedVector = new Array(audioVector.length);
        const N = audioVector.length;

        for (let i = 0; i < N; i++) {
            const windowValue = 0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (N - 1));
            windowedVector[i] = audioVector[i] * windowValue;
        }

        return windowedVector;
    }

    private analyzeFrequencyBandsFallback(chunk: Float32Array): void {
        // Fallback method using time-domain energy approximation
        // This is better than the previous incorrect implementation
        const chunkArray = Array.from(chunk);

        // Apply simple high-pass and low-pass filtering approximations
        let bassSum = 0,
            midSum = 0,
            trebleSum = 0;

        // Simple frequency band approximation using sample differences
        for (let i = 1; i < chunkArray.length; i++) {
            const diff = Math.abs(chunkArray[i] - chunkArray[i - 1]);
            const energy = chunkArray[i] * chunkArray[i];

            // Lower differences suggest lower frequencies (bass)
            if (diff < 0.05) {
                bassSum += energy;
            }
            // Medium differences suggest mid frequencies
            else if (diff < 0.2) {
                midSum += energy;
            }
            // Higher differences suggest high frequencies (treble)
            else {
                trebleSum += energy;
            }
        }

        const totalEnergy = bassSum + midSum + trebleSum + 0.0001;

        this.frequencyBands = {
            bass: Math.min(1.0, Math.sqrt(bassSum / totalEnergy) * 2.0),
            mid: Math.min(1.0, Math.sqrt(midSum / totalEnergy) * 1.8),
            treble: Math.min(1.0, Math.sqrt(trebleSum / totalEnergy) * 1.5),
        };
    }

    private analyzeTempoLibrosa(): void {
        try {
            // Only need 2 beats minimum for fast detection
            if (this.beatDetection.beatTimes.length < 2) {
                // Keep tempo at default if no beats
                if (this.tempoHistory.size === 0) {
                    this.currentTempo = 120;
                }
                return;
            }

            // Use only last 4 beats for very responsive updates
            const recentBeats = this.beatDetection.beatTimes.slice(-4);
            const intervals: number[] = [];
            for (let i = 1; i < recentBeats.length; i++) {
                intervals.push(recentBeats[i] - recentBeats[i - 1]);
            }

            // Filter out extreme outliers (valid BPM range: 40-240)
            const validIntervals = intervals.filter(
                (interval) => interval >= 0.25 && interval <= 1.5, // 40-240 BPM range
            );

            if (validIntervals.length === 0) {
                return;
            }

            // Calculate average interval
            const avgInterval = validIntervals.reduce((sum, val) => sum + val, 0) / validIntervals.length;

            // Convert to BPM
            let estimatedTempo = 60.0 / avgInterval;

            // Auto-correct for double-time or half-time detection
            if (estimatedTempo < 70) {
                estimatedTempo *= 2;
            } else if (estimatedTempo > 180) {
                estimatedTempo /= 2;
            }

            // Clamp to reasonable BPM range
            estimatedTempo = Math.max(60, Math.min(180, estimatedTempo));

            // Very minimal smoothing - only keep last 2 values
            this.tempoHistory.push(estimatedTempo);
            if (this.tempoHistory.size > 2) {
                this.tempoHistory.popLeft();
            }

            // Update current tempo with minimal averaging for responsiveness
            const tempoArray = Array.from(this.tempoHistory);
            this.currentTempo = Math.round(tempoArray.reduce((sum, val) => sum + val, 0) / tempoArray.length);
        } catch (error) {
            console.warn('Tempo analysis error:', error);
            if (this.currentTempo === 0 || isNaN(this.currentTempo)) {
                this.currentTempo = 120;
            }
        }
    }

    public getMusicCharacteristics(): MusicCharacteristics {
        const currentTime = Date.now() / 1000;
        const recentBeats = this.beatDetection.beatTimes.filter((time) => currentTime - time <= 5.0).length;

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
        const songIntensity = Math.min(
            1.0,
            currentLevel * 0.4 +
                ((this.frequencyBands.bass + this.frequencyBands.mid + this.frequencyBands.treble) / 3) * 0.3 +
                Math.min(1.0, recentBeats / 10.0) * 0.3,
        );

        return {
            tempo: Math.round(this.currentTempo),
            energy_trend: Number(energy_trend.toFixed(3)),
            song_intensity: Number(songIntensity.toFixed(3)),
            current_level: Number(currentLevel.toFixed(3)),
            is_active: isActive,
            beat_detected: currentTime - this.lastBeatTime < 0.08, // Tighter window (80ms) for cleaner beat detection
            frequency_bands: {
                bass: Number(this.frequencyBands.bass.toFixed(3)),
                mid: Number(this.frequencyBands.mid.toFixed(3)),
                treble: Number(this.frequencyBands.treble.toFixed(3)),
            },
            is_fast_tempo: isFastTempo,
            is_building: isBuilding,
            is_quiet: isQuiet,
            reactivity_mode: this.reactivityMode,
            confidence: Number(this.tempoConfidence.toFixed(3)),
            beat_strength: Number(beatStrength.toFixed(3)),
        };
    }

    public getPerformanceStats(): Record<string, unknown> {
        return {
            frameCount: this.frameCount,
            avgProcessingTime: `${this.processingTime.toFixed(2)}ms`,
            maxProcessingTime: `${this.maxProcessingTime.toFixed(2)}ms`,
            audioDataSize: this.audioData.size,
            energyHistorySize: this.energyHistory.size,
            recentBeats: this.beatDetection.beatTimes.filter((time) => Date.now() / 1000 - time <= 5.0).length,
            currentTempo: `${this.currentTempo.toFixed(1)} BPM`,
            tempoConfidence: `${(this.tempoConfidence * 100).toFixed(1)}%`,
            reactivityMode: this.reactivityMode,
            isUltraLowLatency: this.isUltraLowLatency,
        };
    }

    public setReactivityModeRuntime(mode: 'easy' | 'medium' | 'very_reactive'): void {
        this.reactivityMode = mode;
        this.setReactivityMode(mode);
        console.log(`Reactivity mode changed to: ${mode}`);
    }

    public stop(): void {
        if (this.isRecording && this.stream) {
            this.stream.quit();
            this.isRecording = false;
            console.log('Audio recording stopped.');
        }
    }
}
