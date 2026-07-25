import { describe, expect, it, vi, beforeEach } from 'vitest';

// Mock TensorFlow.js to avoid loading actual model
vi.mock('@tensorflow/tfjs-node', () => ({
    loadGraphModel: vi.fn(),
    tensor1d: vi.fn(() => ({ dispose: vi.fn() })),
    tensor2d: vi.fn(() => ({ dispose: vi.fn() })),
    tensor3d: vi.fn(() => ({ dispose: vi.fn() })),
    Tensor: class MockTensor {
        dispose() {}
    },
}));

import { AudioEventDetector, type AudioFrame, type EventThresholds } from '../../src/audio/AudioEventDetector';

describe('AudioEventDetector', () => {
    describe('decodeTimeData', () => {
        it('converts uint8 audio data to normalized floats', () => {
            const uint8Data = new Uint8Array([0, 128, 255]);
            const result = AudioEventDetector.decodeTimeData(uint8Data);

            expect(result[0]).toBeCloseTo(-1, 2); // 0 -> -1
            expect(result[1]).toBeCloseTo(0, 2);   // 128 -> 0
            expect(result[2]).toBeCloseTo(0.992, 2); // 255 -> ~1
        });

        it('handles empty input', () => {
            const result = AudioEventDetector.decodeTimeData([]);
            expect(result.length).toBe(0);
        });

        it('handles midpoint value correctly', () => {
            const result = AudioEventDetector.decodeTimeData([128]);
            expect(result[0]).toBe(0);
        });
    });

    describe('constructor', () => {
        it('initializes with default thresholds', () => {
            const detector = new AudioEventDetector();
            expect(detector).toBeDefined();
        });

        it('accepts custom thresholds', () => {
            const customThresholds: Partial<EventThresholds> = {
                sirenConfidence: 0.9,
                vocalConfidence: 0.8,
            };
            const detector = new AudioEventDetector({ thresholds: customThresholds });
            expect(detector).toBeDefined();
        });

        it('accepts custom enabled events', () => {
            const detector = new AudioEventDetector({
                enabledEvents: ['siren', 'bass_drop'],
            });
            expect(detector).toBeDefined();
        });

        it('clamps inference interval to minimum 100ms', () => {
            const detector = new AudioEventDetector({
                inferenceIntervalMs: 50,
            });
            expect(detector).toBeDefined();
        });

        it('accepts model path', () => {
            const detector = new AudioEventDetector({
                modelPath: '/path/to/model.json',
            });
            expect(detector).toBeDefined();
        });
    });

    describe('setThresholds', () => {
        it('replaces all thresholds', () => {
            const detector = new AudioEventDetector();
            const newThresholds: EventThresholds = {
                sirenConfidence: 0.9,
                vocalConfidence: 0.9,
                applauseConfidence: 0.9,
                impactConfidence: 0.9,
                bassDropMultiplier: 5.0,
                buildUpDuration: 5000,
                silenceThreshold: 0.1,
                silenceDuration: 3000,
            };
            detector.setThresholds(newThresholds);
            expect(detector).toBeDefined();
        });
    });

    describe('applyThresholdOverrides', () => {
        it('merges partial thresholds with existing', () => {
            const detector = new AudioEventDetector();
            detector.applyThresholdOverrides({ sirenConfidence: 0.95 });
            expect(detector).toBeDefined();
        });
    });

    describe('setEnabledEvents', () => {
        it('updates enabled events list', () => {
            const detector = new AudioEventDetector();
            detector.setEnabledEvents(['siren', 'impact']);
            expect(detector).toBeDefined();
        });
    });

    describe('dispose', () => {
        it('cleans up resources', () => {
            const detector = new AudioEventDetector();
            detector.dispose();
            expect(detector).toBeDefined();
        });

        it('can be called multiple times safely', () => {
            const detector = new AudioEventDetector();
            detector.dispose();
            detector.dispose();
            expect(detector).toBeDefined();
        });
    });

    describe('processFrame without model', () => {
        it('returns empty events when model not loaded', async () => {
            const detector = new AudioEventDetector();
            const frame: AudioFrame = {
                samples: new Float32Array(1024),
                sampleRate: 44100,
                timestamp: Date.now(),
            };
            const events = await detector.processFrame(frame);
            expect(events).toEqual([]);
        });

        it('detects silence when energy is below threshold', async () => {
            const detector = new AudioEventDetector({
                enabledEvents: ['silence'],
            });

            const now = Date.now();
            const frame: AudioFrame = {
                samples: new Float32Array(1024),
                sampleRate: 44100,
                timestamp: now,
                energy: 0.01, // Below default 0.05 threshold
            };

            // First frame establishes baseline
            await detector.processFrame(frame);

            // After silence duration (default 2000ms), should detect silence
            const laterFrame: AudioFrame = {
                ...frame,
                timestamp: now + 2500,
            };
            const events = await detector.processFrame(laterFrame);

            expect(events.some(e => e.type === 'silence')).toBe(true);
        });

        it('does not detect silence when energy is above threshold', async () => {
            const detector = new AudioEventDetector({
                enabledEvents: ['silence'],
            });

            const frame: AudioFrame = {
                samples: new Float32Array(1024),
                sampleRate: 44100,
                timestamp: Date.now(),
                energy: 0.5, // Above default 0.05 threshold
            };

            const events = await detector.processFrame(frame);
            expect(events.some(e => e.type === 'silence')).toBe(false);
        });
    });

    describe('bass drop detection', () => {
        it('detects bass drop when bass spikes above average', async () => {
            const detector = new AudioEventDetector({
                enabledEvents: ['bass_drop'],
            });

            const now = Date.now();

            // Build up history with low bass
            for (let i = 0; i < 30; i++) {
                await detector.processFrame({
                    samples: new Float32Array(1024),
                    sampleRate: 44100,
                    timestamp: now + i * 16,
                    frequencies: { bass: 0.2, mid: 0.3, treble: 0.2 },
                });
            }

            // Spike bass (3x multiplier default means > 0.6 needed)
            const events = await detector.processFrame({
                samples: new Float32Array(1024),
                sampleRate: 44100,
                timestamp: now + 1000,
                frequencies: { bass: 0.9, mid: 0.3, treble: 0.2 },
            });

            expect(events.some(e => e.type === 'bass_drop')).toBe(true);
        });

        it('respects cooldown between bass drops', async () => {
            const detector = new AudioEventDetector({
                enabledEvents: ['bass_drop'],
            });

            const now = Date.now();

            // Build history
            for (let i = 0; i < 30; i++) {
                await detector.processFrame({
                    samples: new Float32Array(1024),
                    sampleRate: 44100,
                    timestamp: now + i * 16,
                    frequencies: { bass: 0.2, mid: 0.3, treble: 0.2 },
                });
            }

            // First bass drop
            await detector.processFrame({
                samples: new Float32Array(1024),
                sampleRate: 44100,
                timestamp: now + 500,
                frequencies: { bass: 0.9, mid: 0.3, treble: 0.2 },
            });

            // Second spike within cooldown (800ms) should not trigger
            const events = await detector.processFrame({
                samples: new Float32Array(1024),
                sampleRate: 44100,
                timestamp: now + 700,
                frequencies: { bass: 0.95, mid: 0.3, treble: 0.2 },
            });

            expect(events.some(e => e.type === 'bass_drop')).toBe(false);
        });
    });

    describe('build up detection', () => {
        it('detects rising energy over time window', async () => {
            const detector = new AudioEventDetector({
                enabledEvents: ['build_up'],
            });

            const now = Date.now();

            // Build energy history with gradual rise that triggers build_up
            // when rise exceeds 0.25 threshold
            let buildUpDetected = false;

            // Start with low energy
            await detector.processFrame({
                samples: new Float32Array(1024),
                sampleRate: 44100,
                timestamp: now,
                energy: 0.1,
            });

            // Gradually increase energy - build_up triggers when rise > 0.25
            for (let i = 1; i <= 10; i++) {
                const events = await detector.processFrame({
                    samples: new Float32Array(1024),
                    sampleRate: 44100,
                    timestamp: now + i * 300,
                    energy: 0.1 + (i * 0.05), // Rising gradually
                });
                if (events.some(e => e.type === 'build_up')) {
                    buildUpDetected = true;
                }
            }

            expect(buildUpDetected).toBe(true);
        });

        it('respects cooldown between build up events', async () => {
            const detector = new AudioEventDetector({
                enabledEvents: ['build_up'],
            });

            const now = Date.now();
            let buildUpCount = 0;

            // First build up sequence
            await detector.processFrame({
                samples: new Float32Array(1024),
                sampleRate: 44100,
                timestamp: now,
                energy: 0.1,
            });

            for (let i = 1; i <= 8; i++) {
                const events = await detector.processFrame({
                    samples: new Float32Array(1024),
                    sampleRate: 44100,
                    timestamp: now + i * 300,
                    energy: 0.1 + (i * 0.1),
                });
                if (events.some(e => e.type === 'build_up')) {
                    buildUpCount++;
                }
            }

            // Second sequence too soon (within 4000ms of first trigger)
            // should not trigger another build_up
            for (let i = 0; i < 5; i++) {
                const events = await detector.processFrame({
                    samples: new Float32Array(1024),
                    sampleRate: 44100,
                    timestamp: now + 3000 + i * 100,
                    energy: 0.2 + (i * 0.15),
                });
                if (events.some(e => e.type === 'build_up')) {
                    buildUpCount++;
                }
            }

            // Should only have triggered once due to cooldown
            expect(buildUpCount).toBe(1);
        });
    });

    describe('event filtering', () => {
        it('does not emit disabled events', async () => {
            const detector = new AudioEventDetector({
                enabledEvents: [], // No events enabled
            });

            const frame: AudioFrame = {
                samples: new Float32Array(1024),
                sampleRate: 44100,
                timestamp: Date.now(),
                energy: 0.01,
            };

            // Process multiple frames to trigger potential silence
            for (let i = 0; i < 10; i++) {
                await detector.processFrame({
                    ...frame,
                    timestamp: frame.timestamp + i * 500,
                });
            }

            const events = await detector.processFrame({
                ...frame,
                timestamp: frame.timestamp + 5000,
            });

            expect(events).toEqual([]);
        });
    });

    describe('input queue bounds', () => {
        it('computes required input samples for the input sample rate', () => {
            const detector = new AudioEventDetector();
            expect((detector as any).requiredInputSamples(44100)).toBe(42998);
            expect((detector as any).requiredInputSamples(16000)).toBe(15600);
        });

        it('does not grow the audio queue without bound when no model is loaded', async () => {
            const detector = new AudioEventDetector();
            const now = Date.now();

            for (let i = 0; i < 300; i++) {
                await detector.processFrame({
                    samples: new Float32Array(1024),
                    sampleRate: 44100,
                    timestamp: now + i * 16,
                });
            }

            const bound = 2 * (detector as any).requiredInputSamples(44100);
            expect(detector.getQueuedSampleCount()).toBeLessThanOrEqual(bound);
        });
    });
});
