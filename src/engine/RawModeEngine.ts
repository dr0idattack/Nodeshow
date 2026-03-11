import type { ColorRGB } from './ColorManager';
import { clamp01, hslToRgb } from './ColorManager';

/**
 * RawModeEngine: handles all raw-mode frequency-to-color/intensity mapping.
 * Fixture-to-frequency assignments rotate every 45 seconds for variety.
 */
export class RawModeEngine {
    private rawModeRotation = 0; // 0, 1, or 2 — which frequency band each fixture monitors
    private rawModeLastRotationTime = 0;
    private readonly rawModeRotationIntervalMs = 45000; // Rotate every 45 seconds

    private rawPulseByLight: { [lightId: string]: number } = {};
    private rawParFlashCooldownByLight: { [lightId: string]: number } = {};
    private rawParOffUntilByLight: { [lightId: string]: number } = {};

    /**
     * Get which frequency band a fixture should monitor based on current rotation.
     * Base mapping (rotation 0): wash=bass, par=treble, movingHead=mid
     * Rotation 1: wash=mid, par=bass, movingHead=treble
     * Rotation 2: wash=treble, par=mid, movingHead=bass
     */
    private getRawModeFrequencyForFixture(
        fixtureType: 'wash' | 'par' | 'movingHead',
        frequencies: { bass: number; mid: number; treble: number },
    ): { primary: number; secondary: number; hueBase: number } {
        const freqArray = [frequencies.bass, frequencies.mid, frequencies.treble];
        const hueBaseArray = [0, 120, 220]; // Red, Green, Blue base hues

        let fixtureIndex: number;
        switch (fixtureType) {
            case 'wash':
                fixtureIndex = 0;
                break;
            case 'par':
                fixtureIndex = 2;
                break;
            case 'movingHead':
                fixtureIndex = 1;
                break;
        }

        const mappedIndex = (fixtureIndex + this.rawModeRotation) % 3;
        const secondaryIndex = (mappedIndex + 1) % 3;

        return {
            primary: freqArray[mappedIndex],
            secondary: freqArray[secondaryIndex],
            hueBase: hueBaseArray[mappedIndex],
        };
    }

    /**
     * Compute color based on frequency balance for the given fixture type.
     */
    public getColor(
        frequencies: { bass: number; mid: number; treble: number },
        fixtureType: 'wash' | 'par' | 'movingHead',
    ): ColorRGB {
        const { primary, secondary, hueBase } = this.getRawModeFrequencyForFixture(fixtureType, frequencies);
        const total = frequencies.bass + frequencies.mid + frequencies.treble + 0.001;

        // Hue based on assigned frequency band + variation from secondary
        let hue = hueBase + primary * 60 - secondary * 30;

        // Strong dominance — shift hue more dramatically
        const dominance = primary / (primary + secondary + 0.001);
        if (dominance > 0.6) {
            hue += (dominance - 0.5) * 40;
        }

        // Fixture offset for visual variety between fixture types
        if (fixtureType === 'par') {
            hue += 30;
        } else if (fixtureType === 'movingHead') {
            hue += 60;
        }

        hue = ((hue % 360) + 360) % 360;

        // Rich colors: HIGH saturation + LOW lightness = deep, saturated colors (not neon)
        const saturation = 68 + total * 18; // 68-86% saturation
        const dominanceDepth = dominance > 0.55 ? (dominance - 0.55) * 12 : 0;
        const lightness = Math.max(8, 12 + primary * 8 - dominanceDepth); // 8-20% lightness

        return hslToRgb(hue, Math.min(92, saturation), Math.min(26, lightness));
    }

    /**
     * Compute intensity for a fixture based on its assigned frequency.
     */
    public getIntensity(
        frequencies: { bass: number; mid: number; treble: number },
        fixtureType: 'wash' | 'par' | 'movingHead',
        minIntensity: number = 0.15,
    ): number {
        const { primary, secondary } = this.getRawModeFrequencyForFixture(fixtureType, frequencies);

        // Primary frequency drives intensity, secondary adds some influence
        const baseIntensity = primary * 0.7 + secondary * 0.2 + 0.1;

        return clamp01(Math.max(minIntensity, baseIntensity));
    }

    /**
     * Advance the frequency-mapping rotation every 45 seconds.
     * Call once per frame from the main loop.
     */
    public updateRotation(now: number): void {
        if (now - this.rawModeLastRotationTime > this.rawModeRotationIntervalMs) {
            this.rawModeRotation = (this.rawModeRotation + 1) % 3;
            this.rawModeLastRotationTime = now;
            console.log(
                `[RAW MODE] Rotation changed to ${this.rawModeRotation} - fixtures now monitoring different frequencies`,
            );
        }
    }

    /**
     * Advance the per-light beat pulse envelope.
     * Returns the current pulse value (0–1) for the light.
     */
    public updatePulse(lightId: string, beatRisingEdge: boolean, tempo: number, deltaSeconds: number): number {
        const current = this.rawPulseByLight[lightId] ?? 0;
        let next: number;

        if (beatRisingEdge) {
            next = 1;
        } else {
            const beatInterval = 60 / Math.max(tempo, 30);
            const decaySeconds = Math.max(0.25, beatInterval * 0.7);
            next = current * Math.exp(-deltaSeconds / decaySeconds);
        }

        this.rawPulseByLight[lightId] = next;
        return next;
    }

    /**
     * Whether enough time has passed since the last flash for this light.
     */
    public canFlash(lightId: string, now: number, cooldownMs: number): boolean {
        const lastFlash = this.rawParFlashCooldownByLight[lightId] ?? 0;
        return now - lastFlash > cooldownMs;
    }

    /**
     * Record that this light just flashed (starts cooldown).
     */
    public markFlash(lightId: string, now: number): void {
        this.rawParFlashCooldownByLight[lightId] = now;
    }

    /**
     * Force a PAR light off until the given timestamp.
     */
    public forceOffUntil(lightId: string, until: number): void {
        this.rawParOffUntilByLight[lightId] = until;
    }

    /**
     * Whether a PAR light is currently in a forced-off period.
     */
    public isForceOff(lightId: string, now: number): boolean {
        return now < (this.rawParOffUntilByLight[lightId] ?? 0);
    }

    public reset(): void {
        this.rawModeRotation = 0;
        this.rawModeLastRotationTime = 0;
        this.rawPulseByLight = {};
        this.rawParFlashCooldownByLight = {};
        this.rawParOffUntilByLight = {};
    }
}
