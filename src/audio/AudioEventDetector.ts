import * as tf from '@tensorflow/tfjs-node';

export type AudioEventType =
    | 'siren'
    | 'vocal_start'
    | 'vocal_end'
    | 'bass_drop'
    | 'build_up'
    | 'applause'
    | 'impact'
    | 'silence'
    | 'genre_change'
    | 'lyric_keyword';

export interface AudioEvent {
    type: AudioEventType;
    confidence: number;
    timestamp: number;
    duration?: number;
    metadata?: Record<string, unknown>;
}

export interface EventThresholds {
    sirenConfidence: number;
    vocalConfidence: number;
    applauseConfidence: number;
    impactConfidence: number;
    bassDropMultiplier: number;
    buildUpDuration: number;
    silenceThreshold: number;
    silenceDuration: number;
}

export interface AudioFrame {
    samples: Float32Array;
    sampleRate: number;
    timestamp: number;
    energy?: number;
    frequencies?: {
        bass: number;
        mid: number;
        treble: number;
    };
}

const DEFAULT_THRESHOLDS: EventThresholds = {
    sirenConfidence: 0.7,
    vocalConfidence: 0.6,
    applauseConfidence: 0.65,
    impactConfidence: 0.7,
    bassDropMultiplier: 3.0,
    buildUpDuration: 4000,
    silenceThreshold: 0.05,
    silenceDuration: 2000,
};

const TARGET_SAMPLE_RATE = 16000;
const TARGET_WINDOW_SECONDS = 0.975;
const TARGET_WINDOW_SAMPLES = Math.round(TARGET_SAMPLE_RATE * TARGET_WINDOW_SECONDS);
const INFERENCE_INTERVAL_MS = 500;

/**
 * YAMNet class indices for specific audio events.
 * See: https://github.com/tensorflow/models/blob/master/research/audioset/yamnet/yamnet_class_map.csv
 */
const YAMNET_CLASSES = {
    // Speech/vocals (classes 0-16)
    VOCAL_START: 0,
    VOCAL_END: 16,
    // Applause (class 87: Clapping)
    APPLAUSE: 87,
    // Siren (classes 396-400: Emergency vehicle, Siren, Civil defense siren, etc.)
    SIREN_START: 396,
    SIREN_END: 400,
    // Impact (class 427: Thump, thud)
    IMPACT: 427,
} as const;

export class AudioEventDetector {
    private model: tf.GraphModel | null = null;
    private modelInputShape: number[] | null = null;
    private thresholds: EventThresholds = { ...DEFAULT_THRESHOLDS };
    private modelPath: string | null = null;
    private inferenceIntervalMs = INFERENCE_INTERVAL_MS;
    private enabledEvents: Set<AudioEventType> = new Set<AudioEventType>([
        'siren',
        'vocal_start',
        'vocal_end',
        'bass_drop',
        'build_up',
        'applause',
        'impact',
        'silence',
    ]);
    private audioQueue: Float32Array[] = [];
    private queuedSamples = 0;
    private lastInferenceTime = 0;
    private inferenceInFlight = false;
    private vocalActive = false;
    private lastVocalTime = 0;
    private silenceActive = false;
    private lastNonSilentTime = 0;
    private bassHistory: number[] = [];
    private energyHistory: Array<{ timestamp: number; energy: number }> = [];
    private lastBassDropTime = 0;
    private lastBuildUpTime = 0;

    constructor(config?: {
        modelPath?: string;
        thresholds?: Partial<EventThresholds>;
        enabledEvents?: AudioEventType[];
        inferenceIntervalMs?: number;
    }) {
        if (config?.modelPath) {
            this.modelPath = config.modelPath;
        }
        if (config?.thresholds) {
            this.applyThresholdOverrides(config.thresholds);
        }
        if (config?.enabledEvents) {
            this.setEnabledEvents(config.enabledEvents);
        }
        if (typeof config?.inferenceIntervalMs === 'number' && Number.isFinite(config.inferenceIntervalMs)) {
            this.inferenceIntervalMs = Math.max(100, config.inferenceIntervalMs);
        }
    }

    public static decodeTimeData(timeData: ArrayLike<number>): Float32Array {
        const samples = new Float32Array(timeData.length);
        for (let i = 0; i < timeData.length; i++) {
            samples[i] = (timeData[i] - 128) / 128;
        }
        return samples;
    }

    public async initialize(): Promise<void> {
        if (this.model) {
            return;
        }
        const modelPath = this.modelPath ?? process.env.NODE_SHOW_YAMNET_MODEL_URL;
        if (!modelPath) {
            throw new Error('NODE_SHOW_YAMNET_MODEL_URL is not set.');
        }
        const fileUrl = modelPath.startsWith('file://') ? modelPath : `file://${modelPath}`;
        this.model = await tf.loadGraphModel(fileUrl);
        this.modelInputShape = this.model.inputs[0]?.shape ?? null;
    }

    public setThresholds(config: EventThresholds): void {
        this.thresholds = { ...config };
    }

    public applyThresholdOverrides(overrides: Partial<EventThresholds>): void {
        this.thresholds = { ...this.thresholds, ...overrides };
    }

    public setEnabledEvents(events: AudioEventType[]): void {
        this.enabledEvents = new Set(events);
    }

    public setModelPath(modelPath: string): void {
        this.modelPath = modelPath;
    }

    public async processFrame(frame: AudioFrame): Promise<AudioEvent[]> {
        const events: AudioEvent[] = [];
        const now = frame.timestamp;

        this.enqueueSamples(frame.samples);
        const required = this.requiredInputSamples(frame.sampleRate);
        this.trimQueue(required * 2);

        this.detectCustomEvents(frame, events);

        if (!this.model || this.inferenceInFlight || this.queuedSamples < required || !this.shouldRunInference(now)) {
            return events;
        }

        const windowSamples = this.dequeueWindowSamples(required);
        if (!windowSamples) {
            return events;
        }

        this.inferenceInFlight = true;
        try {
            const resampled = this.resampleToTarget(windowSamples, frame.sampleRate);
            const waveform = this.padOrTrim(resampled, TARGET_WINDOW_SAMPLES);
            const scores = await this.runInference(waveform);
            this.detectYamnetEvents(scores, now, events);
        } finally {
            this.inferenceInFlight = false;
        }

        return events;
    }

    public dispose(): void {
        if (this.model) {
            this.model.dispose();
            this.model = null;
        }
        this.audioQueue = [];
        this.queuedSamples = 0;
        this.inferenceInFlight = false;
        this.vocalActive = false;
        this.silenceActive = false;
        this.bassHistory = [];
        this.energyHistory = [];
    }

    private enqueueSamples(samples: Float32Array): void {
        this.audioQueue.push(samples);
        this.queuedSamples += samples.length;
    }

    /**
     * Number of samples, at the given input sample rate, needed to produce
     * TARGET_WINDOW_SAMPLES worth of audio after resampling to TARGET_SAMPLE_RATE.
     */
    private requiredInputSamples(sampleRate: number): number {
        if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
            return TARGET_WINDOW_SAMPLES;
        }
        return Math.max(1, Math.round(TARGET_WINDOW_SAMPLES * (sampleRate / TARGET_SAMPLE_RATE)));
    }

    /**
     * Drop the oldest queued samples until the queue is at or below maxSamples.
     */
    private trimQueue(maxSamples: number): void {
        while (this.queuedSamples > maxSamples && this.audioQueue.length > 0) {
            const excess = this.queuedSamples - maxSamples;
            const chunk = this.audioQueue[0];
            if (chunk.length <= excess) {
                this.audioQueue.shift();
                this.queuedSamples -= chunk.length;
            } else {
                this.audioQueue[0] = chunk.subarray(excess);
                this.queuedSamples -= excess;
            }
        }
    }

    public getQueuedSampleCount(): number {
        return this.queuedSamples;
    }

    private dequeueWindowSamples(windowSize: number): Float32Array | null {
        if (this.queuedSamples < windowSize) {
            return null;
        }

        const output = new Float32Array(windowSize);
        let offset = 0;
        while (offset < windowSize && this.audioQueue.length > 0) {
            const chunk = this.audioQueue[0];
            const remaining = windowSize - offset;
            if (chunk.length <= remaining) {
                output.set(chunk, offset);
                offset += chunk.length;
                this.audioQueue.shift();
            } else {
                output.set(chunk.subarray(0, remaining), offset);
                this.audioQueue[0] = chunk.subarray(remaining);
                offset += remaining;
            }
        }

        this.queuedSamples -= windowSize;
        return output;
    }

    private shouldRunInference(now: number): boolean {
        if (now - this.lastInferenceTime < this.inferenceIntervalMs) {
            return false;
        }
        this.lastInferenceTime = now;
        return true;
    }

    private async runInference(waveform: Float32Array): Promise<Float32Array> {
        if (!this.model) {
            return new Float32Array();
        }

        const inputTensor = this.createInputTensor(waveform);
        const outputs = await this.model.executeAsync(inputTensor);
        const scoresTensor = this.pickScoresTensor(outputs);
        if (!scoresTensor) {
            inputTensor.dispose();
            this.disposeOutputs(outputs);
            return new Float32Array();
        }

        const scoresData = scoresTensor.dataSync() as Float32Array;
        const classCount = scoresTensor.shape[scoresTensor.shape.length - 1] ?? 521;
        const frameCount = Math.max(1, Math.floor(scoresData.length / classCount));
        const averagedScores = new Float32Array(classCount);

        for (let i = 0; i < scoresData.length; i++) {
            averagedScores[i % classCount] += scoresData[i];
        }
        for (let i = 0; i < classCount; i++) {
            averagedScores[i] /= frameCount;
        }

        inputTensor.dispose();
        this.disposeOutputs(outputs);

        return averagedScores;
    }

    private createInputTensor(waveform: Float32Array): tf.Tensor {
        const shape = this.modelInputShape;
        if (!shape || shape.length === 1) {
            return tf.tensor1d(waveform);
        }
        if (shape.length === 2) {
            return tf.tensor2d(waveform, [1, waveform.length]);
        }
        if (shape.length === 3) {
            return tf.tensor3d(waveform, [1, waveform.length, 1]);
        }
        return tf.tensor1d(waveform);
    }

    private pickScoresTensor(outputs: tf.Tensor | tf.Tensor[] | tf.NamedTensorMap): tf.Tensor | null {
        if (outputs instanceof tf.Tensor) {
            return outputs;
        }
        if (Array.isArray(outputs)) {
            return outputs[0] ?? null;
        }
        const keys = Object.keys(outputs);
        if (keys.length === 0) {
            return null;
        }
        const scoresKey = keys.find((key) => key.toLowerCase().includes('scores')) ?? keys[0];
        return outputs[scoresKey] ?? null;
    }

    private disposeOutputs(outputs: tf.Tensor | tf.Tensor[] | tf.NamedTensorMap): void {
        if (outputs instanceof tf.Tensor) {
            outputs.dispose();
            return;
        }
        if (Array.isArray(outputs)) {
            outputs.forEach((tensor) => tensor.dispose());
            return;
        }
        Object.values(outputs).forEach((tensor) => tensor.dispose());
    }

    private detectYamnetEvents(scores: Float32Array, now: number, events: AudioEvent[]): void {
        if (scores.length === 0) {
            return;
        }

        const sirenConfidence = this.maxRange(scores, YAMNET_CLASSES.SIREN_START, YAMNET_CLASSES.SIREN_END);
        const vocalConfidence = this.maxRange(scores, YAMNET_CLASSES.VOCAL_START, YAMNET_CLASSES.VOCAL_END);
        const applauseConfidence = scores[YAMNET_CLASSES.APPLAUSE] ?? 0;
        const impactConfidence = scores[YAMNET_CLASSES.IMPACT] ?? 0;

        if (this.enabledEvents.has('siren') && sirenConfidence >= this.thresholds.sirenConfidence) {
            events.push({ type: 'siren', confidence: sirenConfidence, timestamp: now });
        }

        if (this.enabledEvents.has('applause') && applauseConfidence >= this.thresholds.applauseConfidence) {
            events.push({ type: 'applause', confidence: applauseConfidence, timestamp: now });
        }

        if (this.enabledEvents.has('impact') && impactConfidence >= this.thresholds.impactConfidence) {
            events.push({ type: 'impact', confidence: impactConfidence, timestamp: now });
        }

        if (this.enabledEvents.has('vocal_start') || this.enabledEvents.has('vocal_end')) {
            this.updateVocalState(vocalConfidence, now, events);
        }
    }

    private detectCustomEvents(frame: AudioFrame, events: AudioEvent[]): void {
        if (typeof frame.energy === 'number') {
            this.detectSilence(frame.energy, frame.timestamp, events);
            this.detectBuildUp(frame.energy, frame.timestamp, events);
        }

        const bass = frame.frequencies?.bass;
        if (typeof bass === 'number') {
            this.detectBassDrop(bass, frame.timestamp, events);
        }
    }

    private updateVocalState(confidence: number, now: number, events: AudioEvent[]): void {
        if (confidence >= this.thresholds.vocalConfidence) {
            if (!this.vocalActive && this.enabledEvents.has('vocal_start')) {
                events.push({ type: 'vocal_start', confidence, timestamp: now });
            }
            this.vocalActive = true;
            this.lastVocalTime = now;
            return;
        }

        if (this.vocalActive && now - this.lastVocalTime > 500 && this.enabledEvents.has('vocal_end')) {
            events.push({ type: 'vocal_end', confidence, timestamp: now });
            this.vocalActive = false;
        }
    }

    private detectSilence(energy: number, now: number, events: AudioEvent[]): void {
        if (!this.enabledEvents.has('silence')) {
            return;
        }

        if (energy > this.thresholds.silenceThreshold) {
            this.lastNonSilentTime = now;
            this.silenceActive = false;
            return;
        }

        if (this.silenceActive) {
            return;
        }

        if (this.lastNonSilentTime === 0) {
            this.lastNonSilentTime = now;
        }

        if (now - this.lastNonSilentTime >= this.thresholds.silenceDuration) {
            this.silenceActive = true;
            events.push({ type: 'silence', confidence: 1, timestamp: now });
        }
    }

    private detectBassDrop(bass: number, now: number, events: AudioEvent[]): void {
        if (!this.enabledEvents.has('bass_drop')) {
            return;
        }

        this.bassHistory.push(bass);
        if (this.bassHistory.length > 60) {
            this.bassHistory.shift();
        }

        const averageBass =
            this.bassHistory.length > 0
                ? this.bassHistory.reduce((sum, value) => sum + value, 0) / this.bassHistory.length
                : 0;

        if (averageBass > 0 && bass > averageBass * this.thresholds.bassDropMultiplier) {
            if (now - this.lastBassDropTime > 800) {
                this.lastBassDropTime = now;
                events.push({ type: 'bass_drop', confidence: Math.min(1, bass), timestamp: now });
            }
        }
    }

    private detectBuildUp(energy: number, now: number, events: AudioEvent[]): void {
        if (!this.enabledEvents.has('build_up')) {
            return;
        }

        this.energyHistory.push({ timestamp: now, energy });
        const cutoff = now - this.thresholds.buildUpDuration;
        while (this.energyHistory.length > 0 && this.energyHistory[0].timestamp < cutoff) {
            this.energyHistory.shift();
        }

        if (this.energyHistory.length < 2) {
            return;
        }

        const startEnergy = this.energyHistory[0].energy;
        const endEnergy = this.energyHistory[this.energyHistory.length - 1].energy;
        const rising = endEnergy - startEnergy > 0.25;
        const enoughTime = now - this.lastBuildUpTime > this.thresholds.buildUpDuration;

        if (rising && enoughTime) {
            this.lastBuildUpTime = now;
            events.push({ type: 'build_up', confidence: Math.min(1, endEnergy), timestamp: now });
        }
    }

    private resampleToTarget(input: Float32Array, inputSampleRate: number): Float32Array {
        if (inputSampleRate === TARGET_SAMPLE_RATE) {
            return input;
        }

        const ratio = inputSampleRate / TARGET_SAMPLE_RATE;
        const outputLength = Math.max(1, Math.round(input.length / ratio));
        const output = new Float32Array(outputLength);

        for (let i = 0; i < outputLength; i++) {
            const sourceIndex = i * ratio;
            const index = Math.floor(sourceIndex);
            const frac = sourceIndex - index;
            const sample0 = input[index] ?? 0;
            const sample1 = input[index + 1] ?? sample0;
            output[i] = sample0 + (sample1 - sample0) * frac;
        }

        return output;
    }

    private padOrTrim(input: Float32Array, targetLength: number): Float32Array {
        if (input.length === targetLength) {
            return input;
        }
        if (input.length > targetLength) {
            return input.subarray(0, targetLength);
        }

        const output = new Float32Array(targetLength);
        output.set(input);
        return output;
    }

    private maxRange(scores: Float32Array, start: number, end: number): number {
        let maxValue = 0;
        const upper = Math.min(end, scores.length - 1);
        for (let i = start; i <= upper; i++) {
            if (scores[i] > maxValue) {
                maxValue = scores[i];
            }
        }
        return maxValue;
    }
}
