
import * as naudiodon from 'naudiodon';
import { Essentia, EssentiaWASM } from 'essentia.js';
import { Deque } from '@blakeembrey/deque';

// Type definitions
interface AudioData {
    timestamp: number;
    chunk: Float32Array;
}

interface MusicCharacteristics {
    tempo: number;
    energy_trend: number;
    song_intensity: number;
    current_level: number;
    is_active: boolean;
    beat_detected: boolean;
    frequency_bands: { [band: string]: number };
    is_fast_tempo: boolean;
    is_building: boolean;
    is_quiet: boolean;
}

export class AudioAnalyzer {
    private sampleRate: number;
    private chunkSize: number;
    private channels: number;
    private inputDevice: string | number | null;

    private audioData: Deque<AudioData>;
    private currentLevel: number = 0.0;
    private beatThreshold: number = 0.05;
    private lastBeatTime: number = 0.0;
    private minBeatInterval: number = 0.30;

    private essentia: any;
    private stream: any; // naudiodon stream
    private isRecording: boolean = false;

    constructor(
        sampleRate: number = 44100,
        chunkSize: number = 128,
        channels: number = 2,
        inputDevice: string | number | null = null
    ) {
        this.sampleRate = sampleRate;
        this.chunkSize = chunkSize;
        this.channels = channels;
        this.inputDevice = inputDevice;

        this.audioData = new Deque<AudioData>();
        this.essentia = new Essentia(EssentiaWASM);

        this.startRecording();
    }

    private listAudioDevices() {
        console.log('Available audio input devices:');
        const devices = naudiodon.getDevices();
        devices.forEach((device: any) => {
            if (device.maxInputChannels > 0) {
                console.log(`  ${device.id}: ${device.name} (${device.hostAPIName})`);
            }
        });
    }

    private findDeviceByName(deviceName: string): number | null {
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

    private startRecording(): void {
        this.listAudioDevices();

        let deviceId: number | undefined = -1;
        if (typeof this.inputDevice === 'string') {
            deviceId = this.findDeviceByName(this.inputDevice) ?? -1;
        } else if (typeof this.inputDevice === 'number') {
            deviceId = this.inputDevice;
        }

        try {
            this.stream = new (naudiodon.AudioIO as any)({
                inOptions: {
                    deviceId: deviceId,
                    channelCount: this.channels,
                    sampleFormat: naudiodon.SampleFormatFloat32,
                    sampleRate: this.sampleRate,
                    maxQueue: this.chunkSize * 4,
                },
            });

            this.stream.on('data', (buffer: Buffer) => {
                const chunk = new Float32Array(buffer.buffer, buffer.byteOffset, buffer.length / Float32Array.BYTES_PER_ELEMENT);
                this.audioData.push({ timestamp: Date.now() / 1000, chunk });
                this.processAudio();
            });

            this.stream.start();
            this.isRecording = true;
            console.log(`? Audio recording started successfully with device: ${deviceId}`);
        } catch (e) {
            console.error(`Failed to start audio recording: ${e}`);
        }
    }

    private processAudio(): void {
        if (this.audioData.size === 0) {
            return;
        }

        const latestAudio = this.audioData.get(-1);
        if (!latestAudio) return;

        const chunk = latestAudio.chunk;
        const rms = Math.sqrt(chunk.reduce((sum: number, val: number) => sum + val * val, 0) / chunk.length);
        this.currentLevel = Math.min(1.0, rms * 15);

        // Placeholder for more complex analysis
        this.detectBeat();
    }

    public getAudioLevel(): number {
        return this.currentLevel;
    }

    public detectBeat(): boolean {
        // Placeholder for beat detection logic using essentia.js
        // This will be implemented in a future step
        return false;
    }

    public getMusicCharacteristics(): MusicCharacteristics {
        // Placeholder
        return {
            tempo: 0,
            energy_trend: 0,
            song_intensity: 0,
            current_level: this.getAudioLevel(),
            is_active: false,
            beat_detected: this.detectBeat(),
            frequency_bands: { bass: 0, mid: 0, treble: 0 },
            is_fast_tempo: false,
            is_building: false,
            is_quiet: true,
        };
    }

    public stop(): void {
        if (this.isRecording && this.stream) {
            this.stream.quit();
            this.isRecording = false;
            console.log('Audio recording stopped.');
        }
    }
}
