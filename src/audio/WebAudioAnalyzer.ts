// Browser-compatible WebAudioAnalyzer for renderer process
// Note: essentia.js import removed for browser compatibility

interface FrequencyBands {
    bass: number;
    mid: number;
    treble: number;
}

interface MusicCharacteristics {
    tempo: number;
    energy: number;
    frequencies: FrequencyBands;
}

interface PerformanceStats {
    latency: number;
    cpuUsage: number;
    memoryUsage: number;
}

class WebAudioAnalyzer {
    private audioContext: AudioContext | null = null;
    private mediaStream: MediaStream | null = null;
    private sourceNode: MediaStreamAudioSourceNode | null = null;
    private analyserNode: AnalyserNode | null = null;
    private processingInterval: NodeJS.Timeout | null = null;

    // Audio analysis properties
    private sampleRate: number;
    private chunkSize: number;
    private channels: number;
    private inputDevice: string | number | null;
    private reactivityMode: 'easy' | 'medium' | 'very_reactive' | 'rave' | 'raw' | 'video';
    private inputDeviceId: string | null = null;

    // Analysis data
    private frequencyBands: FrequencyBands = { bass: 0, mid: 0, treble: 0 };
    private currentLevel: number = 0;
    private currentTempo: number = 120;
    private currentEnergy: number = 0;

    // Frequency analysis
    private fftSize: number = 1024;
    private frequencyData: Uint8Array;
    private timeData: Uint8Array;
    private bassRange: [number, number] = [40, 220];
    private midRange: [number, number] = [220, 2000];
    private trebleRange: [number, number] = [2000, 9000];

    // Beat detection
    private beatDetected: boolean = false;
    private beatHistory: number[] = [];
    private beatHistorySize: number = 43; // ~1 second at 43Hz update rate
    private beatThreshold: number = 1.5; // Energy must be 1.5x average to be a beat
    private beatCooldown: number = 0;
    private beatMinInterval: number = 200; // Minimum 200ms between beats
    private lastBeatTime: number = 0;
    private beatSensitivity = 1.0;
    private bandSensitivity: FrequencyBands = { bass: 1, mid: 1, treble: 1 };

    // Performance tracking
    private processingTime: number = 0;
    private frameCount: number = 0;

    // Advanced analysis placeholder (essentia.js removed for browser compatibility)
    private essentia: unknown = null;

    constructor(
        sampleRate: number = 44100,
        chunkSize: number = 128,
        channels: number = 2,
        inputDevice: string | number | null = null,
        reactivityMode: 'easy' | 'medium' | 'very_reactive' | 'rave' | 'raw' | 'video' = 'medium',
        _ultraLowLatency: boolean = false,
    ) {
        this.sampleRate = sampleRate;
        this.chunkSize = chunkSize;
        this.channels = channels;
        this.inputDevice = inputDevice;
        this.reactivityMode = reactivityMode;

        this.frequencyData = new Uint8Array(this.fftSize / 2);
        this.timeData = new Uint8Array(this.fftSize);

        console.log('WebAudioAnalyzer: Initializing with Web Audio API');
    }

    public async initialize(): Promise<void> {
        try {
            console.log('WebAudioAnalyzer: Initializing browser-based audio analysis...');

            // Browser-based audio analysis (essentia.js removed for compatibility)
            this.essentia = null;

            console.log('WebAudioAnalyzer: Requesting microphone access...');

            // Request microphone access
            const audioConstraints: MediaTrackConstraints = {
                echoCancellation: false,
                noiseSuppression: false,
                autoGainControl: false,
                sampleRate: this.sampleRate,
                channelCount: this.channels,
            };
            if (this.inputDeviceId && this.inputDeviceId !== 'default') {
                audioConstraints.deviceId = { exact: this.inputDeviceId };
            }
            const constraints: MediaStreamConstraints = {
                audio: audioConstraints,
                video: false,
            };

            this.mediaStream = await navigator.mediaDevices.getUserMedia(constraints);

            // Create audio context
            const audioContextCtor =
                window.AudioContext ||
                (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
            if (!audioContextCtor) {
                throw new Error('Web Audio API is not available in this browser');
            }

            this.audioContext = new audioContextCtor({
                sampleRate: this.sampleRate,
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

            // Start processing audio data
            this.startProcessing();
        } catch (error: unknown) {
            const message = error instanceof Error ? error.message : String(error);
            console.error('WebAudioAnalyzer: Failed to initialize:', message);
            throw new Error(`Failed to initialize Web Audio API: ${message}`);
        }
    }

    private startProcessing(): void {
        console.log('WebAudioAnalyzer: Starting real-time audio processing');

        // Process audio data every ~21ms for 48fps
        this.processingInterval = setInterval(() => {
            this.processAudioFrame();
        }, 21);
    }

    private processAudioFrame(): void {
        if (!this.analyserNode) return;

        const startTime = performance.now();

        // Get frequency domain data
        this.analyserNode.getByteFrequencyData(this.frequencyData as unknown as Uint8Array<ArrayBuffer>);

        // Get time domain data for RMS calculation
        this.analyserNode.getByteTimeDomainData(this.timeData as unknown as Uint8Array<ArrayBuffer>);

        // Calculate RMS level
        this.calculateRMSLevel();

        // Calculate frequency bands
        this.calculateFrequencyBands();

        // Calculate energy
        this.calculateEnergy();

        // Detect beats
        this.detectBeat();

        // Update performance metrics
        this.processingTime = performance.now() - startTime;
        this.frameCount++;
    }

    private calculateRMSLevel(): void {
        let sum = 0;
        for (let i = 0; i < this.timeData.length; i++) {
            const sample = (this.timeData[i] - 128) / 128; // Convert to [-1, 1] range
            sum += sample * sample;
        }
        this.currentLevel = Math.sqrt(sum / this.timeData.length);
    }

    private calculateFrequencyBands(): void {
        const nyquist = this.audioContext!.sampleRate / 2;
        const binWidth = nyquist / (this.frequencyData.length - 1);

        // Calculate frequency bin ranges
        const bassStart = Math.floor(this.bassRange[0] / binWidth);
        const bassEnd = Math.floor(this.bassRange[1] / binWidth);
        const midStart = bassEnd;
        const midEnd = Math.floor(this.midRange[1] / binWidth);
        const trebleStart = midEnd;
        const trebleEnd = Math.floor(this.trebleRange[1] / binWidth);

        // Calculate average magnitude for each band
        let midSum = 0,
            trebleSum = 0;
        let bassPeakSum = 0;
        let bassPeakCount = 0;
        let bassAverageSum = 0;
        const previousBass = this.frequencyBands.bass;
        const safeBassRange = Math.max(1, bassEnd - bassStart);

        // Bass frequencies - capture sustained bass guitar plus stronger hits
        for (let i = bassStart; i < bassEnd && i < this.frequencyData.length; i++) {
            const magnitude = this.frequencyData[i];
            bassAverageSum += magnitude;
            if (magnitude > 35) {
                bassPeakSum += Math.pow(magnitude / 255, 1.8) * 255;
                bassPeakCount++;
            }
        }
        const averageBass = bassAverageSum / safeBassRange / 255;
        const emphasizedBass = bassPeakCount > 0 ? bassPeakSum / bassPeakCount / 255 : averageBass;
        const boostedBass = Math.min(1, (averageBass * 0.6 + emphasizedBass * 0.4) * 1.1);
        const adjustedBass = Math.min(1, boostedBass * this.bandSensitivity.bass);
        this.frequencyBands.bass = adjustedBass * 0.45 + previousBass * 0.55;

        // Mid frequencies — average + peak blend with smoothing
        const previousMid = this.frequencyBands.mid;
        let midPeakSum = 0;
        let midPeakCount = 0;
        for (let i = midStart; i < midEnd && i < this.frequencyData.length; i++) {
            const magnitude = this.frequencyData[i];
            if (magnitude > 12) {
                midSum += magnitude;
            }
            if (magnitude > 35) {
                midPeakSum += Math.pow(magnitude / 255, 1.2) * 255;
                midPeakCount++;
            }
        }
        const safeMidRange = Math.max(1, midEnd - midStart);
        const avgMid = midSum / safeMidRange / 255;
        const peakMid = midPeakCount > 0 ? midPeakSum / midPeakCount / 255 : avgMid;
        const rawMid = Math.min(1, (avgMid * 0.55 + peakMid * 0.45) * 1.3);
        const adjustedMid = Math.min(1, rawMid * this.bandSensitivity.mid);
        this.frequencyBands.mid = previousMid * 0.45 + adjustedMid * 0.55;

        // Treble frequencies
        for (let i = trebleStart; i < trebleEnd && i < this.frequencyData.length; i++) {
            trebleSum += this.frequencyData[i];
        }
        const safeTrebleRange = Math.max(1, trebleEnd - trebleStart);
        const rawTreble = trebleSum / safeTrebleRange / 255;
        this.frequencyBands.treble = Math.min(1, rawTreble * this.bandSensitivity.treble);
    }

    private calculateEnergy(): void {
        let totalEnergy = 0;
        for (let i = 0; i < this.frequencyData.length; i++) {
            totalEnergy += this.frequencyData[i] / 255;
        }
        this.currentEnergy = totalEnergy / this.frequencyData.length;
    }

    private detectBeat(): void {
        const currentTime = Date.now();

        // Weight bass frequencies more heavily for beat detection
        const bassEnergy = this.frequencyBands.bass * 2.0;
        const midEnergy = this.frequencyBands.mid * 0.5;
        const instantEnergy = bassEnergy + midEnergy;

        // Add to history
        this.beatHistory.push(instantEnergy);
        if (this.beatHistory.length > this.beatHistorySize) {
            this.beatHistory.shift();
        }

        // Calculate average energy over history
        const avgEnergy = this.beatHistory.reduce((sum, e) => sum + e, 0) / this.beatHistory.length;

        // Adjust threshold based on reactivity mode
        let threshold = this.beatThreshold;
        switch (this.reactivityMode) {
            case 'easy':
                threshold = 1.8; // Less sensitive
                break;
            case 'medium':
                threshold = 1.5;
                break;
            case 'very_reactive':
                threshold = 1.2; // More sensitive
                break;
        }

        const sensitivityScale = Math.max(0.1, this.beatSensitivity || 1.0);
        const effectiveThreshold = threshold / sensitivityScale;

        // Detect beat if instant energy exceeds threshold and cooldown has passed
        const timeSinceLastBeat = currentTime - this.lastBeatTime;
        if (instantEnergy > avgEnergy * effectiveThreshold && timeSinceLastBeat > this.beatMinInterval) {
            this.beatDetected = true;
            this.lastBeatTime = currentTime;
        } else {
            this.beatDetected = false;
        }
    }

    public getMusicCharacteristics(): MusicCharacteristics {
        return {
            tempo: this.currentTempo,
            energy: this.currentEnergy,
            frequencies: { ...this.frequencyBands },
        };
    }

    public getPerformanceStats(): PerformanceStats {
        return {
            latency: this.processingTime,
            cpuUsage: Math.min(100, (this.processingTime / 21) * 100), // Percentage of processing time vs interval
            memoryUsage:
                ((performance as Performance & { memory?: { usedJSHeapSize?: number } }).memory?.usedJSHeapSize ?? 0) /
                1048576, // MB
        };
    }

    public getAudioLevel(): number {
        return this.currentLevel;
    }

    public getBeatDetected(): boolean {
        return this.beatDetected;
    }

    public setReactivityMode(mode: 'easy' | 'medium' | 'very_reactive' | 'rave' | 'raw' | 'video'): void {
        this.reactivityMode = mode;

        // Adjust analyser sensitivity based on mode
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

    public setBeatSensitivity(value: number): void {
        if (!Number.isFinite(value)) {
            return;
        }
        this.beatSensitivity = Math.max(0.1, Math.min(5.0, value));
    }

    public setBandSensitivity(values: Partial<FrequencyBands>): void {
        if (!values) {
            return;
        }
        const clamp = (value: number) => Math.max(0.25, Math.min(3.0, Number(value) || 1.0));
        this.bandSensitivity = {
            bass: clamp(values.bass ?? this.bandSensitivity.bass),
            mid: clamp(values.mid ?? this.bandSensitivity.mid),
            treble: clamp(values.treble ?? this.bandSensitivity.treble),
        };
    }

    public setFrequencyRanges(ranges: {
        bassLowHz?: number;
        bassHighHz?: number;
        midHighHz?: number;
        trebleHighHz?: number;
    }): void {
        if (!ranges) {
            return;
        }
        const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
        const bassLow = clamp(Number(ranges.bassLowHz) || 40, 20, 400);
        const bassHigh = clamp(Number(ranges.bassHighHz) || 220, bassLow + 10, 800);
        const midHigh = clamp(Number(ranges.midHighHz) || 2000, bassHigh + 50, 5000);
        const trebleHigh = clamp(Number(ranges.trebleHighHz) || 9000, midHigh + 200, 16000);

        this.bassRange = [bassLow, bassHigh];
        this.midRange = [bassHigh, midHigh];
        this.trebleRange = [midHigh, trebleHigh];
    }

    public setInputDevice(deviceId: string): void {
        this.inputDeviceId = deviceId || 'default';
    }

    public async cleanup(): Promise<void> {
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
            this.mediaStream.getTracks().forEach((track) => track.stop());
            this.mediaStream = null;
        }

        console.log('WebAudioAnalyzer: Cleanup complete');
    }

    // Get raw frequency data for visualization
    public getFrequencyData(): Uint8Array {
        if (this.analyserNode) {
            this.analyserNode.getByteFrequencyData(this.frequencyData as unknown as Uint8Array<ArrayBuffer>);
        }
        return new Uint8Array(this.frequencyData);
    }

    // Get raw time domain data for waveform visualization
    public getTimeData(): Uint8Array {
        if (this.analyserNode) {
            this.analyserNode.getByteTimeDomainData(this.timeData as unknown as Uint8Array<ArrayBuffer>);
        }
        return new Uint8Array(this.timeData);
    }

    public getSampleRate(): number {
        return this.audioContext ? this.audioContext.sampleRate : this.sampleRate;
    }
}

// Make WebAudioAnalyzer globally available for browser context
if (typeof window !== 'undefined') {
    (window as Window & { WebAudioAnalyzer?: typeof WebAudioAnalyzer }).WebAudioAnalyzer = WebAudioAnalyzer;
}
