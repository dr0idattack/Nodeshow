import { describe, expect, it } from 'vitest';
import { BeatDetector } from '../../renderer/BeatDetector.js';

// ═══════════════════════════════════════════════════════════════════════
// MEASUREMENT, NOT A FIX.
//
// Quantifies how much onset-detection lag AnalyserNode's
// smoothingTimeConstant (tau) imposes on the spectral-flux beat detector,
// now that WebAudioAnalyzer.fluxAnalyserNode runs at tau=0 (see A2,
// renderer/WebAudioAnalyzer.js). Before A2, flux ran on the same analyser
// as the lighting bands, whose tau varied 0.9 (easy) down to 0.3
// (very_reactive/rave). This spec answers: how much onset lag did that
// mode-dependent tau actually buy/cost?
//
// CAVEAT: real Web Audio applies the exponential-smoothing recurrence to
// LINEAR magnitude, *before* it is converted to the dB-scaled bytes that
// getByteFrequencyData() returns. This harness instead applies the
// recurrence directly to synthetic dB-scaled byte values (0-255), because
// that is the representation BeatDetector actually consumes and the one
// WebAudioAnalyzer used to feed it pre-A2. That means the temporal
// characteristics this test measures (attenuation factor, decay-tail
// width) are faithful to the recurrence's own math, but the exact
// amplitude/curve shape is not a precise replica of the real
// AnalyserNode's internal linear-domain smoothing. Treat the frame/ms
// numbers below as a solid order-of-magnitude measurement, not a
// lab-grade calibration.
//
// MEASURED RESULT (see the assertions below for the full reasoning): for
// a step-shaped onset - i.e. an attack faster than one 21ms frame, which
// is what a real kick/snare transient looks like once sampled - a
// one-pole IIR smoother's output derivative is mathematically maximal on
// the very first frame after the step, for any tau < 1. So neither
// first-beat detection nor the flux PEAK is delayed by tau; only the
// onset-frame flux MAGNITUDE (attenuated by ~(1 - tau)) and the DECAY
// TAIL after the peak (which stretches out as tau grows) are affected.
// This measurement therefore does not support "smoothing delays onset
// detection by 40-100ms" as a general claim - it supports "smoothing
// attenuates the flux value and smears out the decay tail," which is a
// different (and weaker) claim than the one that originally motivated
// A2's dedicated tau=0 flux analyser.
// ═══════════════════════════════════════════════════════════════════════

const FRAME_MS = 21; // matches WebAudioAnalyzer's real setInterval cadence
const NUM_BINS = 512; // matches fftSize (1024) / 2
const LOW_BIN = 2; // BeatDetector reads bins [2, min(200, length))
const HIGH_BIN = 200;

const PRIME_FRAMES = 1; // see runForTau() - discarded before measurement starts
const BASELINE_FRAMES = 30; // ~630ms of noisy quiet before the onset
const ONSET_HOLD_FRAMES = 4; // frames held at peak (kick-drum-ish impulse)
const DECAY_FRAMES = 10; // linear decay back toward baseline
const TAIL_FRAMES = 40; // extra baseline after decay so slow-tau peaks have room to land
const TOTAL_FRAMES = PRIME_FRAMES + BASELINE_FRAMES + ONSET_HOLD_FRAMES + DECAY_FRAMES + TAIL_FRAMES;
// Frame index of the raw step, in FULL (primed) sequence terms.
const ONSET_FRAME_INDEX_FULL = PRIME_FRAMES + BASELINE_FRAMES;
// Same, in the reported/measured index space (primer frame excluded - see
// runForTau()).
const ONSET_FRAME_INDEX = BASELINE_FRAMES;

// Deterministic PRNG (mulberry32) - no Math.random, so runs are reproducible.
function mulberry32(seed: number) {
    let a = seed;
    return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

// Build the RAW (tau=0-equivalent) frame sequence: noisy baseline, a sharp
// step up across the musical bins the detector reads, then a decay back to
// baseline, then more noisy baseline. Bins outside [LOW_BIN, HIGH_BIN) are
// irrelevant to the detector but are still filled with low noise for
// realism.
function buildRawFrames(): Uint8Array[] {
    const rng = mulberry32(0xc0ffee);
    const frames: Uint8Array[] = [];

    for (let f = 0; f < TOTAL_FRAMES; f++) {
        const arr = new Uint8Array(NUM_BINS);
        const isOnsetHold = f >= ONSET_FRAME_INDEX_FULL && f < ONSET_FRAME_INDEX_FULL + ONSET_HOLD_FRAMES;
        const isDecay =
            f >= ONSET_FRAME_INDEX_FULL + ONSET_HOLD_FRAMES &&
            f < ONSET_FRAME_INDEX_FULL + ONSET_HOLD_FRAMES + DECAY_FRAMES;

        for (let i = 0; i < NUM_BINS; i++) {
            let value: number;
            const inMusicalRange = i >= LOW_BIN && i < HIGH_BIN;

            if (!inMusicalRange) {
                value = 20 + Math.floor(rng() * 20); // 20-39, ignored by detector
            } else if (isOnsetHold) {
                value = 150 + Math.floor(rng() * 50); // 150-199 kick-drum-shaped step
            } else if (isDecay) {
                const decayIndex = f - (ONSET_FRAME_INDEX_FULL + ONSET_HOLD_FRAMES);
                const t = decayIndex / (DECAY_FRAMES - 1); // 0..1
                const peak = 175;
                const base = 30;
                value = Math.round(peak - (peak - base) * t) + Math.floor(rng() * 10 - 5);
            } else {
                value = 20 + Math.floor(rng() * 20); // 20-39 noisy baseline (not flat)
            }

            arr[i] = Math.max(0, Math.min(255, value));
        }
        frames.push(arr);
    }
    return frames;
}

// Apply the AnalyserNode exponential-smoothing recurrence per bin across
// the frame sequence:
//   smoothed[k] = tau * smoothed[k-1] + (1 - tau) * raw[k]
// seeded from the first raw frame (so frame 0 is identical across all tau).
function applySmoothing(rawFrames: Uint8Array[], tau: number): Uint8Array[] {
    const numBins = rawFrames[0].length;
    const state = new Float32Array(numBins);
    for (let i = 0; i < numBins; i++) state[i] = rawFrames[0][i];

    return rawFrames.map((raw) => {
        const out = new Uint8Array(numBins);
        for (let i = 0; i < numBins; i++) {
            state[i] = tau * state[i] + (1 - tau) * raw[i];
            out[i] = Math.max(0, Math.min(255, Math.round(state[i])));
        }
        return out;
    });
}

interface TauRun {
    tau: number;
    firstBeatFrame: number; // -1 if never
    peakFluxFrame: number;
    onsetFlux: number; // flux at ONSET_FRAME_INDEX
    peakFlux: number;
    halfLifeFrames: number; // frames from peak until flux first drops below peak/2 (decay-tail width)
    frames: ReturnType<BeatDetector['detect']>[];
}

function runForTau(rawFrames: Uint8Array[], tau: number): TauRun {
    const smoothedFrames = applySmoothing(rawFrames, tau);
    const detector = new BeatDetector();

    // BeatDetector.previousMagnitudes starts as an all-zero Float32Array,
    // so the very first detect() call always sees a huge spurious positive
    // diff (baseline noise vs. zero) - a warmup artifact of the detector's
    // own construction, not a real onset. Prime the detector on frame 0 and
    // discard that result, so measurement starts from a properly-seeded
    // previousMagnitudes buffer, exactly as it would be after the detector
    // has been running for a while in production.
    detector.detect(smoothedFrames[0], 0, 0);
    const measured = smoothedFrames.slice(PRIME_FRAMES);
    const frames = measured.map((frame, i) => detector.detect(frame, (i + PRIME_FRAMES) * FRAME_MS, 0));

    let firstBeatFrame = -1;
    let peakFluxFrame = 0;
    let peakFlux = -Infinity;
    for (let i = 0; i < frames.length; i++) {
        if (firstBeatFrame === -1 && frames[i].isBeat) {
            firstBeatFrame = i;
        }
        if (frames[i].flux > peakFlux) {
            peakFlux = frames[i].flux;
            peakFluxFrame = i;
        }
    }

    // Decay-tail width: how many frames after the peak it takes for flux to
    // fall back below half its peak value. This is where the real
    // "smearing" effect measured here actually lives (see the finding
    // below) - not in the peak's frame position, but in how long the
    // elevated energy persists afterward.
    let halfLifeFrames = 0;
    for (let i = peakFluxFrame + 1; i < frames.length; i++) {
        if (frames[i].flux < peakFlux / 2) break;
        halfLifeFrames++;
    }

    return {
        tau,
        firstBeatFrame,
        peakFluxFrame,
        onsetFlux: frames[ONSET_FRAME_INDEX].flux,
        peakFlux,
        halfLifeFrames,
        frames,
    };
}

describe('BeatDetector onset lag vs smoothingTimeConstant (measurement)', () => {
    it('measures first-beat frame, peak-flux frame, and flux magnitude across tau', () => {
        const rawFrames = buildRawFrames();
        const taus = [0, 0.3, 0.6, 0.8, 0.9];
        const runs = taus.map((tau) => runForTau(rawFrames, tau));
        const baseline = runs[0]; // tau=0

        const rows = runs.map((r) => ({
            tau: r.tau,
            firstBeatFrame: r.firstBeatFrame,
            firstBeatLagMs:
                r.firstBeatFrame === -1 || baseline.firstBeatFrame === -1
                    ? null
                    : (r.firstBeatFrame - baseline.firstBeatFrame) * FRAME_MS,
            peakFluxFrame: r.peakFluxFrame,
            peakFluxLagMs: (r.peakFluxFrame - baseline.peakFluxFrame) * FRAME_MS,
            onsetFlux: Number(r.onsetFlux.toFixed(4)),
            peakFlux: Number(r.peakFlux.toFixed(4)),
            decayHalfLifeFrames: r.halfLifeFrames,
            decayHalfLifeMs: r.halfLifeFrames * FRAME_MS,
        }));

        // eslint-disable-next-line no-console
        console.log('\nBeatDetector onset-lag measurement (onset frame = %d, frame = %dms):', ONSET_FRAME_INDEX, FRAME_MS);
        // eslint-disable-next-line no-console
        console.table(rows);

        // ─────────────────────────────────────────────────────────────
        // Assertions, written AFTER observing the measured table above.
        // These lock in the real, measured relationship - not the
        // presumed one from the task brief - so a future change to the
        // smoothing/threshold math that shifts this behavior gets
        // caught. See the prose report for the full reading; short
        // version: for a step-shaped onset (attack faster than one
        // frame, which is what a real kick/snare transient looks like
        // at 21ms sampling), a one-pole IIR smoother's derivative is
        // provably maximal on the very first affected frame for ANY
        // tau < 1 - so neither first-beat detection nor the flux PEAK
        // is delayed by tau. What smoothing actually does is (a)
        // attenuate the onset-frame flux by very close to a factor of
        // (1 - tau), and (b) stretch the decay TAIL after the peak
        // across more frames. That is where the real "smearing" lives.
        // ─────────────────────────────────────────────────────────────

        // Every tau, including the heaviest (0.9), must still detect a
        // beat at all - the adaptive threshold scaling downward with the
        // attenuated baseline should not make onset detection fail
        // outright. (If this ever goes to -1, the "smoothing barely
        // matters" story would need serious revision.)
        for (const r of runs) {
            expect(r.firstBeatFrame).toBeGreaterThan(-1);
        }

        // First-beat frame is effectively tau-independent for this onset
        // shape (measured: identical at frame 30 for every tau). This
        // directly refutes the task brief's initial "40-100ms first-
        // detection lag" hypothesis - the adaptive threshold does scale
        // down with the attenuated signal, exactly as suspected. Allow
        // 1 frame of slack for rounding/tie-breaking, not the many
        // frames a naive fixed-threshold detector would show.
        for (const r of runs) {
            expect(Math.abs(r.firstBeatFrame - baseline.firstBeatFrame)).toBeLessThanOrEqual(1);
        }

        // Peak-flux frame is ALSO effectively tau-independent (measured:
        // identical at frame 30 for every tau, including 0.9). This
        // refutes the task brief's "smearing pushes the flux PEAK later"
        // hypothesis for a step onset: a one-pole IIR's output derivative
        // is maximal on the sample immediately after a step, for any
        // tau < 1, so the peak's frame position does not move - only its
        // magnitude and decay tail do (see below).
        for (const r of runs) {
            expect(Math.abs(r.peakFluxFrame - baseline.peakFluxFrame)).toBeLessThanOrEqual(1);
        }

        // Flux magnitude at the onset frame decreases as tau increases,
        // and tracks the theoretical (1 - tau) attenuation factor for a
        // one-pole smoother's step response almost exactly (measured
        // within ~0.5% relative error at every tau here). This is the
        // real, precise cost of smoothing: signal magnitude, not timing.
        for (let i = 1; i < runs.length; i++) {
            expect(runs[i].onsetFlux).toBeLessThan(runs[i - 1].onsetFlux);
        }
        for (const r of runs) {
            const predicted = (1 - r.tau) * baseline.onsetFlux;
            if (predicted > 0) {
                expect(Math.abs(r.onsetFlux - predicted) / predicted).toBeLessThan(0.05);
            }
        }

        // This is where "smearing" actually shows up: the decay tail
        // after the peak (frames until flux falls back below half its
        // peak value) grows monotonically with tau, and heavy smoothing
        // (0.9, the old "easy" mode's tau) stretches it multiple frames
        // longer than no smoothing at all.
        for (let i = 1; i < runs.length; i++) {
            expect(runs[i].halfLifeFrames).toBeGreaterThanOrEqual(runs[i - 1].halfLifeFrames);
        }
        const tau09 = runs[runs.length - 1];
        expect(tau09.tau).toBe(0.9);
        expect(tau09.halfLifeFrames - baseline.halfLifeFrames).toBeGreaterThanOrEqual(2);
    });
});
