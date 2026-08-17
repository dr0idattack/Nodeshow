import { describe, expect, it } from 'vitest';
import { BeatDetector } from '../../renderer/BeatDetector.js';

// Helper: build a synthetic frequency-domain frame (Uint8Array), matching the
// real renderer's fftSize/2 = 512 bin layout. Only bins [2, 200) participate
// in the flux calculation, so filling the whole array with a single value is
// sufficient for these characterization tests.
function frame(value: number, length = 512): Uint8Array {
    return new Uint8Array(length).fill(value);
}

describe('BeatDetector', () => {
    it('reports no beat for a flat/silent spectrum', () => {
        const detector = new BeatDetector();
        let lastResult;
        for (let i = 0; i < 20; i++) {
            lastResult = detector.detect(frame(0), 1000 + i * 21, 0);
        }
        expect(lastResult.isBeat).toBe(false);
        expect(lastResult.strength).toBe(0);
    });

    it('suppresses detection during the warmup window (< 10 history frames)', () => {
        const detector = new BeatDetector();
        // First call: history goes from 0 -> 1 entries, well under the
        // warmup threshold of 10, even though the frame itself is a huge
        // spike relative to the zeroed-out previousMagnitudes buffer.
        const result = detector.detect(frame(250), 1000, 0);
        expect(result.isBeat).toBe(false);
        expect(result.strength).toBe(0);
    });

    it('detects a sharp step increase in magnitude after a quiet run', () => {
        const detector = new BeatDetector();
        let t = 1000;
        // Warm up with a quiet, essentially flat run (>= 10 frames).
        for (let i = 0; i < 15; i++) {
            detector.detect(frame(20), t, 0);
            t += 21;
        }
        // Sharp onset.
        const result = detector.detect(frame(230), t, 0);
        expect(result.isBeat).toBe(true);
        expect(result.strength).toBeGreaterThan(0);
    });

    it('suppresses a second onset inside minInterval and allows one after it', () => {
        // NOTE: BeatDetector.detect() only READS lastBeatTime to compute the
        // timing gate - it never advances it itself. That mirrors the real
        // integration in WebAudioAnalyzer.detectBeat(), which commits
        // lastBeatTime exactly once, after combining the flux verdict with
        // its own bass-energy fallback, so a bass-only beat also resets the
        // gate. Standalone tests must simulate that same caller-commit
        // contract by writing detector.lastBeatTime after each beat.
        const detector = new BeatDetector();
        let t = 1000;
        // Warm up quiet.
        for (let i = 0; i < 15; i++) {
            detector.detect(frame(20), t, 0);
            t += 21;
        }

        // Spike 1 - should register as a beat.
        const spike1 = detector.detect(frame(220), t, 0);
        expect(spike1.isBeat).toBe(true);
        const beat1Time = t;
        detector.lastBeatTime = beat1Time;

        // Dip back down so the next spike again produces positive flux.
        t += 20;
        detector.detect(frame(20), t, 0);

        // Spike 2, only 50ms after spike 1 (< default 100ms minInterval
        // when tempo is unknown/0) - must be suppressed by the timing gate
        // even though the raw flux would otherwise clear the threshold.
        t = beat1Time + 50;
        const spike2 = detector.detect(frame(220), t, 0);
        expect(spike2.isBeat).toBe(false);

        // Dip again.
        t += 20;
        detector.detect(frame(20), t, 0);

        // Spike 3, 150ms after spike 1 (> 100ms minInterval) - should be
        // allowed through.
        t = beat1Time + 150;
        const spike3 = detector.detect(frame(220), t, 0);
        expect(spike3.isBeat).toBe(true);
    });

    it('raises effective sensitivity (lowers the threshold) as beatSensitivity increases', () => {
        const low = new BeatDetector({ beatSensitivity: 1.0 });
        const high = new BeatDetector({ beatSensitivity: 3.0 });

        // Feed identical, mildly varying frames to both so spectralFlux
        // history (and thus median/MAD) match, but leave some variance so
        // MAD > 0 and the sensitivity multiplier actually matters.
        const values = [10, 15, 12, 40, 11, 13, 60, 12, 14, 11, 50, 13];
        let t = 1000;
        let lowResult, highResult;
        for (const v of values) {
            lowResult = low.detect(frame(v), t, 0);
            highResult = high.detect(frame(v), t, 0);
            t += 21;
        }

        expect(highResult.threshold).toBeLessThan(lowResult.threshold);
    });
});
