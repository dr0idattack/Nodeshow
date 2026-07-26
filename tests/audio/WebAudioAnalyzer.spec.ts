import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// renderer/WebAudioAnalyzer.js is a plain classic-script file written for
// the browser (no bundler, no ES module syntax) - it touches `window` and
// `navigator` at both module-load time and inside initialize(). To load it
// under Vitest's Node environment we stub minimal Fake implementations of
// those globals BEFORE importing the module, and use a dynamic import so
// the stubs are guaranteed to run first (static imports are hoisted ahead
// of all other top-level code, which would run too late here).

class FakeAnalyserNode {
    constructor() {
        this.fftSize = 1024;
        this.smoothingTimeConstant = 0;
    }
    connect() {}
    disconnect() {}
    getByteFrequencyData() {}
    getByteTimeDomainData() {}
}

class FakeSourceNode {
    constructor() {
        this.connectedTo = [];
    }
    connect(node) {
        this.connectedTo.push(node);
    }
    disconnect() {}
}

class FakeAudioContext {
    constructor(options) {
        this.sampleRate = options?.sampleRate ?? 44100;
        this.state = 'running';
        this.createdAnalysers = [];
    }
    createMediaStreamSource() {
        return new FakeSourceNode();
    }
    createAnalyser() {
        const node = new FakeAnalyserNode();
        this.createdAnalysers.push(node);
        return node;
    }
    close() {
        this.state = 'closed';
        return Promise.resolve();
    }
}

function fakeMediaStream() {
    return {
        getTracks: () => [{ stop: () => {} }],
    };
}

async function createInitializedAnalyzer() {
    const { WebAudioAnalyzer } = await import('../../renderer/WebAudioAnalyzer.js');
    const analyzer = new WebAudioAnalyzer();
    // Don't let initialize() kick off the real-time 21ms polling loop -
    // these tests only care about node setup performed inside initialize().
    analyzer.startProcessing = () => {};
    await analyzer.initialize();
    return analyzer;
}

describe('WebAudioAnalyzer - flux analyser node', () => {
    beforeEach(() => {
        vi.stubGlobal('window', { AudioContext: FakeAudioContext, debugAudio: {} });
        vi.stubGlobal('navigator', {
            mediaDevices: {
                getUserMedia: vi.fn().mockResolvedValue(fakeMediaStream()),
            },
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('creates two analyser nodes on initialize, both connected from the source node', async () => {
        const analyzer = await createInitializedAnalyzer();

        expect(analyzer.analyserNode).toBeTruthy();
        expect(analyzer.fluxAnalyserNode).toBeTruthy();
        expect(analyzer.analyserNode).not.toBe(analyzer.fluxAnalyserNode);

        expect(analyzer.sourceNode.connectedTo).toContain(analyzer.analyserNode);
        expect(analyzer.sourceNode.connectedTo).toContain(analyzer.fluxAnalyserNode);
    });

    it('gives the flux analyser an unsmoothed (0) smoothingTimeConstant', async () => {
        const analyzer = await createInitializedAnalyzer();

        expect(analyzer.fluxAnalyserNode.smoothingTimeConstant).toBe(0);
    });

    it('only changes the band analyser smoothing when switching to easy mode, leaving flux at 0', async () => {
        const analyzer = await createInitializedAnalyzer();

        analyzer.setReactivityMode('easy');

        expect(analyzer.analyserNode.smoothingTimeConstant).toBe(0.9);
        expect(analyzer.fluxAnalyserNode.smoothingTimeConstant).toBe(0);
    });

    it('only changes the band analyser smoothing when switching to rave mode, leaving flux at 0', async () => {
        const analyzer = await createInitializedAnalyzer();

        analyzer.setReactivityMode('rave');

        expect(analyzer.analyserNode.smoothingTimeConstant).toBe(0.3);
        expect(analyzer.fluxAnalyserNode.smoothingTimeConstant).toBe(0);
    });
});

describe('WebAudioAnalyzer - detectBeat warmup gate (bass-fallback parity)', () => {
    beforeEach(() => {
        vi.stubGlobal('window', { AudioContext: FakeAudioContext, debugAudio: {} });
        vi.stubGlobal('navigator', {
            mediaDevices: {
                getUserMedia: vi.fn().mockResolvedValue(fakeMediaStream()),
            },
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('does not let the bass-energy fallback fire before the flux history warmup completes (< 10 frames)', async () => {
        const analyzer = await createInitializedAnalyzer();

        // Keep flux flat/quiet across every frame so the flux path itself
        // never reports a beat - this isolates the bass-fallback path.
        analyzer.fluxFrequencyData.fill(0);

        // Original detectBeat() returns immediately while
        // spectralFluxHistory.length < 10, before ever reaching the
        // bass-energy fallback check or its energyHistory bookkeeping. A
        // loud bass spike inside that first 9-frame warmup window must
        // therefore never produce a beat.
        for (let i = 0; i < 6; i++) {
            analyzer.frequencyBands.bass = 0.1;
            analyzer.detectBeat();
        }
        // A sharp bass spike, well within the < 10 frame warmup window.
        analyzer.frequencyBands.bass = 0.9;
        analyzer.detectBeat();

        expect(analyzer.beatDetected).toBe(false);
    });
});
