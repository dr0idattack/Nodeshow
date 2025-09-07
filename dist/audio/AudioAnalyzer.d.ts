interface FrequencyBands {
    bass: number;
    mid: number;
    treble: number;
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
export declare class AudioAnalyzer {
    private sampleRate;
    private chunkSize;
    private channels;
    private inputDevice;
    private reactivityMode;
    private audioData;
    private energyHistory;
    private currentLevel;
    private lastBeatTime;
    private beatDetection;
    private reactivitySettings;
    private fftSize;
    private frequencyBands;
    private bassRange;
    private midRange;
    private trebleRange;
    private tempoHistory;
    private currentTempo;
    private tempoConfidence;
    private lastTempoAnalysis;
    private tempoAnalysisInterval;
    private frameCount;
    private processingTime;
    private maxProcessingTime;
    private essentia;
    private stream;
    private isRecording;
    private isUltraLowLatency;
    constructor(sampleRate?: number, chunkSize?: number, channels?: number, inputDevice?: string | number | null, reactivityMode?: 'easy' | 'medium' | 'very_reactive', ultraLowLatency?: boolean);
    private listAudioDevices;
    private findDeviceByName;
    private startRecording;
    private processAudio;
    getAudioLevel(): number;
    private processAudioUltraLowLatency;
    private initializeBeatDetection;
    private setReactivityMode;
    private detectBeatAdvanced;
    private analyzeFrequencyBands;
    private analyzeTempoLibrosa;
    getMusicCharacteristics(): MusicCharacteristics;
    getPerformanceStats(): {
        [key: string]: any;
    };
    setReactivityModeRuntime(mode: 'easy' | 'medium' | 'very_reactive'): void;
    stop(): void;
}
export {};
//# sourceMappingURL=AudioAnalyzer.d.ts.map