// Spectral-flux onset (beat) detector.
//
// Extracted from WebAudioAnalyzer.detectBeat() as a standalone, testable
// unit. This class is deliberately narrow: it owns only the spectral-flux
// onset math (flux computation, adaptive threshold, tempo-derived timing
// gate). It knows nothing about bass-energy fallback detection or tempo
// estimation - those stay in WebAudioAnalyzer, which combines this verdict
// with its own bass-energy check.
class BeatDetector {
    constructor(options = {}) {
        this.beatSensitivity = options.beatSensitivity ?? 1.0;
        this.spectralFluxHistory = [];
        this.previousMagnitudes = null;
        this.lastBeatTime = 0;
    }

    setBeatSensitivity(value) {
        if (!Number.isFinite(value)) {
            return;
        }
        this.beatSensitivity = value;
    }

    // frequencyData: Uint8Array (0-255) frequency-domain magnitudes.
    // currentTime: ms timestamp (e.g. Date.now()) for this frame.
    // currentTempo: current BPM estimate, or 0/unknown.
    //
    // Returns { isBeat, strength, flux, threshold, minInterval }.
    // Does NOT mutate lastBeatTime on a detected beat - callers combining
    // this verdict with other signals (e.g. a bass-energy fallback) are
    // responsible for advancing lastBeatTime once the final combined
    // verdict is known, so that the timing gate reflects the true last
    // beat, not just the last flux-only beat.
    detect(frequencyData, currentTime, currentTempo = 0) {
        if (!this.previousMagnitudes || this.previousMagnitudes.length !== frequencyData.length) {
            this.previousMagnitudes = new Float32Array(frequencyData.length);
        }

        // SPECTRAL FLUX METHOD - industry standard for onset detection
        // Calculate spectral flux (sum of positive differences in magnitude spectrum)
        let spectralFlux = 0;
        const lowBin = 2; // Skip DC and very low frequencies
        const highBin = Math.min(200, frequencyData.length); // Focus on musical range

        for (let i = lowBin; i < highBin; i++) {
            const currentMag = frequencyData[i] / 255.0;
            const previousMag = this.previousMagnitudes[i];

            // Only count increases in energy (positive flux)
            const diff = currentMag - previousMag;
            if (diff > 0) {
                spectralFlux += diff;
            }

            // Store for next frame
            this.previousMagnitudes[i] = currentMag;
        }

        // Normalize spectral flux
        spectralFlux = spectralFlux / (highBin - lowBin);

        // Maintain history of spectral flux
        this.spectralFluxHistory.push(spectralFlux);
        if (this.spectralFluxHistory.length > 43) { // ~1 second at 48fps
            this.spectralFluxHistory.shift();
        }

        // Tempo-derived timing gate to prevent double-triggering. Computed
        // up front (independent of warmup) so callers can rely on it even
        // during the warmup window below.
        let minInterval = 100; // Minimum 100ms between beats (600 BPM max)
        if (currentTempo > 0 && currentTempo < 200) {
            // At detected tempo, allow beats at quarter-note resolution
            minInterval = Math.max(80, (60000 / currentTempo) * 0.25);
        }

        // Need minimal history to start
        if (this.spectralFluxHistory.length < 10) {
            return { isBeat: false, strength: 0, flux: spectralFlux, threshold: 0, minInterval };
        }

        // Calculate adaptive threshold using median + variance
        const sortedFlux = [...this.spectralFluxHistory].sort((a, b) => a - b);
        const median = sortedFlux[Math.floor(sortedFlux.length / 2)];

        // Calculate mean absolute deviation for variance measure
        let madSum = 0;
        for (let i = 0; i < this.spectralFluxHistory.length; i++) {
            madSum += Math.abs(this.spectralFluxHistory[i] - median);
        }
        const mad = madSum / this.spectralFluxHistory.length;

        // Adaptive threshold: median + multiplier * variance
        // Lower multiplier = more sensitive
        const sensitivityScale = Math.max(0.1, this.beatSensitivity || 1.0);
        const sensitivity = 1.5 / sensitivityScale;
        const threshold = median + (sensitivity * mad);

        const timeSinceLastBeat = currentTime - this.lastBeatTime;

        // Detect onset when flux exceeds threshold with timing gate
        let isBeat = false;
        let strength = 0;

        if (spectralFlux > threshold && timeSinceLastBeat > minInterval) {
            isBeat = true;
            // Calculate beat strength (how much it exceeds threshold)
            strength = Math.min(1.0, (spectralFlux - threshold) / threshold);
        }

        return { isBeat, strength, flux: spectralFlux, threshold, minInterval };
    }
}

// No explicit `window.BeatDetector = ...` assignment: like WebAudioAnalyzer,
// this class declaration is loaded via a plain classic <script> tag, so it
// lands in the shared script-scope lexical environment and is already
// visible by name to sibling <script> tags (e.g. WebAudioAnalyzer.js,
// main.js) without needing to be attached to window.

// CommonJS export shim so this file can also be imported from Node/Vitest
// specs without a bundler.
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { BeatDetector };
}
