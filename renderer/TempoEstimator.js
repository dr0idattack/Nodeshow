// Beat-interval tempo estimator.
//
// Extracted from WebAudioAnalyzer.updateTempo() as a standalone, testable
// unit. This class owns the beat-timestamp history and the BPM estimation
// math (interval grouping, confidence, smoothing). It knows nothing about
// onset/beat detection itself (spectral flux, bass-energy fallback) - those
// stay in WebAudioAnalyzer / BeatDetector. WebAudioAnalyzer feeds this class
// one beat timestamp per detected beat and mirrors its `tempo` /
// `confidence` output on its own currentTempo / confidenceLevel fields.
class TempoEstimator {
    constructor() {
        this.beatHistory = [];
        this.currentTempo = 0;
        this.confidenceLevel = 0;
        this.lastTempoUpdateMs = 0;
        // The octave-hysteresis anchor: the last cluster BPM we actually
        // committed to (pre-smoothing), used only to decide whether a new
        // candidate counts as an "octave flip" that needs to clear the
        // hysteresis margin. Deliberately NOT the same as currentTempo -
        // currentTempo is exponentially smoothed (0.92/0.08) and drifts
        // gradually toward whatever we last committed to, so during a
        // multi-beat transition it sits at values that are close to
        // neither octave. Comparing the flip test against that drifting
        // value let the hysteresis check silently stop firing partway
        // through a transition, allowing a slow, unbounded creep across
        // the octave boundary instead of a clean, hysteresis-gated switch.
        this.lockedTempo = 0;
    }

    reset() {
        this.beatHistory = [];
        this.currentTempo = 0;
        this.confidenceLevel = 0;
        this.lastTempoUpdateMs = 0;
        this.lockedTempo = 0;
    }

    // timestampSeconds: beat time in seconds (e.g. Date.now() / 1000 at the
    // moment the beat was detected). Maintains a rolling 10s window of beat
    // history and recomputes the tempo estimate.
    //
    // NOTE on `now`: the original inline implementation read Date.now()
    // once to build the beat-history timestamp (currentTime / 1000) and
    // again, separately, inside updateTempo() for the lastTempoUpdateMs /
    // 3-second-silence checks. In production those two reads happen
    // microseconds apart from the same call site and are never observably
    // different. Here `now` is derived directly from the timestampSeconds
    // argument (now = timestampSeconds * 1000) instead of calling Date.now()
    // again internally - functionally identical in production, and it makes
    // the estimator deterministic and testable with synthetic timestamps.
    addBeat(timestampSeconds) {
        this.beatHistory.push(timestampSeconds);
        this.beatHistory = this.beatHistory.filter(time => timestampSeconds - time < 10);
        this._updateTempo(timestampSeconds);
    }

    // Returns the current estimate without adding a beat.
    estimate() {
        return { tempo: this.currentTempo, confidence: this.confidenceLevel };
    }

    // Shared by every early-exit path below: if we haven't managed to
    // update the tempo in over 3s (no beats, or beats too sparse/irregular
    // to form a confident estimate), give up and report "unknown" rather
    // than holding onto a stale reading indefinitely.
    _clearIfSilent(now) {
        if (this.lastTempoUpdateMs && now - this.lastTempoUpdateMs > 3000) {
            this.currentTempo = 0;
            this.lockedTempo = 0;
            this.lastTempoUpdateMs = 0;
        }
    }

    _updateTempo(timestampSeconds) {
        const now = timestampSeconds * 1000;

        // Need more beats for stable tempo detection
        if (this.beatHistory.length < 8) {
            this.confidenceLevel = Math.max(0, this.confidenceLevel * 0.95);
            this._clearIfSilent(now);
            return;
        }

        // Calculate intervals between beats
        const intervals = [];
        for (let i = 1; i < this.beatHistory.length; i++) {
            intervals.push(this.beatHistory[i] - this.beatHistory[i - 1]);
        }

        // Filter reasonable intervals (40-200 BPM range)
        const validIntervals = intervals.filter(interval => interval >= 0.3 && interval <= 1.5);

        if (validIntervals.length < 4) {
            this.confidenceLevel = Math.max(0, this.confidenceLevel * 0.95);
            this._clearIfSilent(now);
            return;
        }

        // --- Candidate generation -------------------------------------
        // For each observed interval, generate tempo candidates at three
        // metrical levels: the interval IS the beat period (base), the
        // interval is TWO beat periods because we missed alternate beats
        // (double - true tempo faster, period = interval / 2), or the
        // interval is HALF a beat period because of a double-trigger
        // (half - true tempo slower, period = interval * 2). Each
        // candidate carries both its hypothesised BPM and the beat period
        // that BPM implies, so intervals contributing to the same winning
        // hypothesis can later be compared on a single, consistent scale
        // (unlike the old bucketing, which mixed raw intervals from three
        // different metrical scales into one bucket before taking a
        // median).
        const candidates = [];
        validIntervals.forEach(interval => {
            const raw = [
                { bpm: 60 / interval, period: interval },
                { bpm: 120 / interval, period: interval / 2 },
                { bpm: 30 / interval, period: interval * 2 },
            ];
            raw.forEach(c => {
                if (c.bpm >= 60 && c.bpm <= 180) {
                    candidates.push(c);
                }
            });
        });

        if (candidates.length === 0) {
            this.confidenceLevel = Math.max(0, this.confidenceLevel * 0.9);
            return;
        }

        // --- Clustering by RELATIVE tolerance ---------------------------
        // Bin in log-BPM space so every bin spans the same relative width
        // (~TEMPO_CLUSTER_TOLERANCE) across the whole 60-180 BPM range,
        // instead of the old fixed 0.05s absolute width (which was ~10%
        // wide at 0.5s but ~16% wide at 0.3s).
        const TEMPO_CLUSTER_TOLERANCE = 0.03; // +/-3%
        const logBinWidth = Math.log(1 + TEMPO_CLUSTER_TOLERANCE);
        const clusters = new Map();
        candidates.forEach(c => {
            const key = Math.round(Math.log(c.bpm) / logBinWidth);
            if (!clusters.has(key)) clusters.set(key, []);
            clusters.get(key).push(c);
        });

        // --- Scoring: support * mild musical prior ----------------------
        // Log-Gaussian prior centred on 120 BPM breaks ties between
        // equally-supported octave hypotheses (the old algorithm's fatal
        // flaw - see the 120 BPM alias bug) with only a mild lean toward
        // musically central tempos. TEMPO_PRIOR_SIGMA is deliberately
        // gentle so a genuinely well-supported 75 BPM (or 160 BPM) tempo
        // still wins outright against its octave alias.
        const TEMPO_PRIOR_SIGMA = 0.9;
        const scoredClusters = [];
        clusters.forEach(items => {
            const bpms = items.map(i => i.bpm).sort((a, b) => a - b);
            const medianBpm = bpms[Math.floor(bpms.length / 2)];
            const prior = Math.exp(-0.5 * Math.pow(Math.log2(medianBpm / 120) / TEMPO_PRIOR_SIGMA, 2));
            scoredClusters.push({ items, medianBpm, score: items.length * prior });
        });

        let bestCluster = scoredClusters.reduce((a, b) => (b.score > a.score ? b : a));

        if (bestCluster.items.length < 3) {
            this.confidenceLevel = Math.max(0, this.confidenceLevel * 0.95);
            return;
        }

        // --- Octave hysteresis ------------------------------------------
        // The anti-flapping mechanism: once a tempo is locked, a candidate
        // that would flip to the octave-double or octave-half of the
        // current lock must clearly outscore whatever support remains for
        // the current octave (by TEMPO_OCTAVE_SWITCH_MARGIN) before we
        // switch. This is what stops a single noisy/ambiguous reading from
        // instantly doubling or halving every pattern rate in the light
        // show.
        const TEMPO_OCTAVE_SWITCH_MARGIN = 1.5;
        if (this.lockedTempo > 0) {
            const withinTolerance = (a, b) => Math.abs(a / b - 1) <= TEMPO_CLUSTER_TOLERANCE;
            const isOctaveFlip = withinTolerance(bestCluster.medianBpm, this.lockedTempo * 2)
                || withinTolerance(bestCluster.medianBpm, this.lockedTempo / 2);
            const isSameOctave = withinTolerance(bestCluster.medianBpm, this.lockedTempo);

            if (isOctaveFlip && !isSameOctave) {
                // There can be more than one cluster within tolerance of
                // the lock (e.g. a stray single-candidate noise cluster
                // right next to the real, well-supported one) - take the
                // best-scoring match, not just the first one encountered,
                // or a low-support noise cluster can masquerade as "the
                // current octave's support" and trivially lose to almost
                // anything, defeating the margin check entirely.
                const currentOctaveMatches = scoredClusters.filter(s => withinTolerance(s.medianBpm, this.lockedTempo));
                const currentOctaveCluster = currentOctaveMatches.length > 0
                    ? currentOctaveMatches.reduce((a, b) => (b.score > a.score ? b : a))
                    : null;
                const currentOctaveScore = currentOctaveCluster ? currentOctaveCluster.score : 0;
                if (bestCluster.score < currentOctaveScore * TEMPO_OCTAVE_SWITCH_MARGIN && currentOctaveCluster) {
                    bestCluster = currentOctaveCluster;
                }
            }
        }

        const newTempo = bestCluster.medianBpm;

        // Calculate confidence based on cluster consistency, measured on
        // the beat-period (seconds) scale so the existing calibration of
        // the consistency/sample-size formula below still applies exactly
        // as before.
        const periods = bestCluster.items.map(i => i.period).sort((a, b) => a - b);
        const medianPeriod = periods[Math.floor(periods.length / 2)];
        const variance = periods.reduce((sum, val) => sum + Math.pow(val - medianPeriod, 2), 0) / periods.length;
        const standardDev = Math.sqrt(variance);
        const consistency = Math.max(0, 1 - standardDev * 10);
        const sampleSize = Math.min(1, bestCluster.items.length / 12);

        this.confidenceLevel = consistency * sampleSize * 0.85 + this.confidenceLevel * 0.15;

        // Update tempo with heavy smoothing only if confident
        if (this.confidenceLevel > 0.4) {
            if (this.currentTempo === 0) {
                this.currentTempo = newTempo;
            } else {
                // Very heavy smoothing to prevent jumping
                this.currentTempo = this.currentTempo * 0.92 + newTempo * 0.08;
            }
            // Commit the hysteresis anchor to the chosen cluster's raw
            // (unsmoothed) BPM - not to the smoothed currentTempo above -
            // so future octave-flip checks compare against a stable
            // reference instead of a value that is still gradually
            // catching up to it.
            this.lockedTempo = newTempo;
            this.lastTempoUpdateMs = now;
        } else {
            this._clearIfSilent(now);
        }
    }
}

// No explicit `window.TempoEstimator = ...` assignment: like BeatDetector,
// this class declaration is loaded via a plain classic <script> tag, so it
// lands in the shared script-scope lexical environment and is already
// visible by name to sibling <script> tags (e.g. WebAudioAnalyzer.js,
// main.js) without needing to be attached to window.

// CommonJS export shim so this file can also be imported from Node/Vitest
// specs without a bundler.
if (typeof module !== 'undefined' && module.exports) {
    module.exports = { TempoEstimator };
}
