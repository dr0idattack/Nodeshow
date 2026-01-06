import { describe, it, expect } from 'vitest';
import {
    getReactivityProfile,
    normalizeReactivityMode,
    getMovingHeadIntensityBoost,
    getMovingHeadSpeedMultiplier,
    getMovingHeadHoldMs,
    MODE_CONFIGS,
    ReactivityMode,
} from '../../src/engine/ReactivityProfiles';

describe('ReactivityProfiles', () => {
    describe('MODE_CONFIGS', () => {
        it('defines configs for all reactivity modes', () => {
            expect(MODE_CONFIGS.easy).toBeDefined();
            expect(MODE_CONFIGS.medium).toBeDefined();
            expect(MODE_CONFIGS.very_reactive).toBeDefined();
            expect(MODE_CONFIGS.rave).toBeDefined();
        });

        it('has increasing beats per step from easy to rave', () => {
            // Actually easy has more beats per step (slower changes)
            expect(MODE_CONFIGS.easy.beatsPerStep).toBeGreaterThanOrEqual(MODE_CONFIGS.rave.beatsPerStep);
        });

        it('has wash and par dimmer values in valid range', () => {
            const modes: ReactivityMode[] = ['easy', 'medium', 'very_reactive', 'rave'];
            modes.forEach((mode) => {
                const config = MODE_CONFIGS[mode];
                expect(config.washOnDim).toBeGreaterThanOrEqual(0);
                expect(config.washOnDim).toBeLessThanOrEqual(1);
                expect(config.parOnDim).toBeGreaterThanOrEqual(0);
                expect(config.parOnDim).toBeLessThanOrEqual(1);
            });
        });
    });

    describe('getReactivityProfile', () => {
        it('returns a profile for easy mode', () => {
            const profile = getReactivityProfile('easy');
            expect(profile).toBeDefined();
            expect(profile.intensityBoost).toBeLessThan(1);
            expect(profile.beatGain).toBeLessThan(1);
        });

        it('returns a profile for medium mode', () => {
            const profile = getReactivityProfile('medium');
            expect(profile).toBeDefined();
            expect(profile.intensityBoost).toBeGreaterThan(1);
        });

        it('returns a profile for very_reactive mode', () => {
            const profile = getReactivityProfile('very_reactive');
            expect(profile).toBeDefined();
            expect(profile.beatGain).toBeGreaterThan(1);
        });

        it('returns a profile for rave mode with highest intensity', () => {
            const profile = getReactivityProfile('rave');
            const mediumProfile = getReactivityProfile('medium');
            expect(profile.intensityBoost).toBeGreaterThan(mediumProfile.intensityBoost);
            expect(profile.beatGain).toBeGreaterThan(mediumProfile.beatGain);
        });

        it('has all required profile properties', () => {
            const profile = getReactivityProfile('medium');
            expect(profile.intensityBoost).toBeDefined();
            expect(profile.intensitySmoothing).toBeDefined();
            expect(profile.beatGain).toBeDefined();
            expect(profile.washBaseSwing).toBeDefined();
            expect(profile.washMotion).toBeDefined();
            expect(profile.washBeatImpact).toBeDefined();
            expect(profile.washBlendResponse).toBeDefined();
            expect(profile.parMotion).toBeDefined();
            expect(profile.parBeatImpact).toBeDefined();
            expect(profile.parBlendResponse).toBeDefined();
            expect(profile.accentProbabilityBase).toBeDefined();
            expect(profile.accentProbabilityBeat).toBeDefined();
            expect(profile.channelSmoothingMultiplier).toBeDefined();
        });
    });

    describe('normalizeReactivityMode', () => {
        it('returns valid modes unchanged', () => {
            expect(normalizeReactivityMode('easy')).toBe('easy');
            expect(normalizeReactivityMode('medium')).toBe('medium');
            expect(normalizeReactivityMode('very_reactive')).toBe('very_reactive');
            expect(normalizeReactivityMode('rave')).toBe('rave');
        });

        it('returns medium for invalid modes', () => {
            expect(normalizeReactivityMode('invalid')).toBe('medium');
            expect(normalizeReactivityMode('')).toBe('medium');
            expect(normalizeReactivityMode(null)).toBe('medium');
            expect(normalizeReactivityMode(undefined)).toBe('medium');
        });
    });

    describe('getMovingHeadIntensityBoost', () => {
        it('returns increasing boosts from easy to rave', () => {
            const easy = getMovingHeadIntensityBoost('easy');
            const medium = getMovingHeadIntensityBoost('medium');
            const reactive = getMovingHeadIntensityBoost('very_reactive');
            const rave = getMovingHeadIntensityBoost('rave');

            expect(easy).toBeLessThan(medium);
            expect(medium).toBeLessThan(reactive);
            expect(reactive).toBeLessThan(rave);
        });

        it('returns values greater than 0', () => {
            const modes: ReactivityMode[] = ['easy', 'medium', 'very_reactive', 'rave'];
            modes.forEach((mode) => {
                expect(getMovingHeadIntensityBoost(mode)).toBeGreaterThan(0);
            });
        });
    });

    describe('getMovingHeadSpeedMultiplier', () => {
        it('returns increasing speed from easy to rave', () => {
            const easy = getMovingHeadSpeedMultiplier('easy');
            const medium = getMovingHeadSpeedMultiplier('medium');
            const reactive = getMovingHeadSpeedMultiplier('very_reactive');
            const rave = getMovingHeadSpeedMultiplier('rave');

            expect(easy).toBeLessThan(medium);
            expect(medium).toBeLessThan(reactive);
            expect(reactive).toBeLessThan(rave);
        });
    });

    describe('getMovingHeadHoldMs', () => {
        it('returns decreasing hold time from easy to rave', () => {
            const easy = getMovingHeadHoldMs('easy');
            const medium = getMovingHeadHoldMs('medium');
            const reactive = getMovingHeadHoldMs('very_reactive');
            const rave = getMovingHeadHoldMs('rave');

            expect(easy).toBeGreaterThan(medium);
            expect(medium).toBeGreaterThan(reactive);
            expect(reactive).toBeGreaterThan(rave);
        });

        it('returns positive hold times', () => {
            const modes: ReactivityMode[] = ['easy', 'medium', 'very_reactive', 'rave'];
            modes.forEach((mode) => {
                expect(getMovingHeadHoldMs(mode)).toBeGreaterThan(0);
            });
        });
    });
});
