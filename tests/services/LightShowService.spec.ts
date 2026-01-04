import { describe, expect, it, vi } from 'vitest';

vi.mock('../../src/dmx/DMXController', () => ({
    DMXController: class {
        public lightsConfig = { lights: {} };

        getLightsConfig() {
            return this.lightsConfig;
        }
        allLightsOff() {}
        disconnectHardware() {}
    },
}));

vi.mock('../../src/dmx/DMXEngine', () => ({
    DMXEngine: class {
        private stagedChannels: { [channel: number]: number } = {};

        stageChannels(_lightId: string, channels: { [channel: number]: number }) {
            this.stagedChannels = { ...channels };
        }
        commitFrame() {
            return {
                appliedChannels: { ...this.stagedChannels },
                preventedRapidOn: 0,
                preventedRapidOff: 0,
                stepClamps: 0,
                stepClampDetails: [],
            };
        }
        reset() {
            this.stagedChannels = {};
        }
    },
}));

vi.mock('../../src/engine/ColorEngine', () => ({
    ColorEngine: class {},
}));

vi.mock('../../src/engine/LightShowEngine', () => ({
    LightShowEngine: class {},
}));

import { LightShowService } from '../../src/services/LightShowService';

describe('LightShowService helpers', () => {
    it('returns a default palette when no song config is provided', () => {
        const service = new LightShowService();
        const palette = (service as any).resolveSongPalette();
        expect(palette.primaryName).toBe('red');
        expect(palette.secondaryName).toBe('blue');
    });

    it('avoids identical primary/secondary colors', () => {
        const service = new LightShowService();
        (service as any).currentSongConfig = { color_bias: 'blue', secondary_color_bias: 'blue' };
        const palette = (service as any).resolveSongPalette();
        expect(palette.primaryName).toBe('blue');
        expect(palette.secondaryName).toBe('white');

        (service as any).currentSongConfig = { color_bias: 'white', secondary_color_bias: 'white' };
        const paletteWhite = (service as any).resolveSongPalette();
        expect(paletteWhite.primaryName).toBe('white');
        expect(paletteWhite.secondaryName).toBe('blue');
    });

    it('normalizes reactivity modes safely', () => {
        const service = new LightShowService();
        expect((service as any).normalizeReactivityMode('easy')).toBe('easy');
        expect((service as any).normalizeReactivityMode('rave')).toBe('rave');
        expect((service as any).normalizeReactivityMode('unknown')).toBe('medium');
        expect((service as any).normalizeReactivityMode(null)).toBe('medium');
    });

    it('computes beat intervals from tempo', () => {
        const service = new LightShowService();
        expect((service as any).getBeatIntervalMs(0)).toBe(500);
        expect((service as any).getBeatIntervalMs(120)).toBeCloseTo(500, 1);
    });

    it('raises and decays beat envelopes without dropping below 1', () => {
        const service = new LightShowService();
        (service as any).beatEnvelopeValue = 1;
        (service as any).beatEnvelopeLastUpdate = 0;

        const boosted = (service as any).computeBeatEnvelope(1000, 120, true, 0.8);
        expect(boosted).toBeGreaterThanOrEqual(1);

        const decayed = (service as any).computeBeatEnvelope(1200, 120, false, 0.8);
        expect(decayed).toBeGreaterThanOrEqual(1);
        expect(decayed).toBeLessThanOrEqual(boosted);
    });

    it('clamps values and converts HSL to RGB in range', () => {
        const service = new LightShowService();
        expect((service as any).clamp01(-1)).toBe(0);
        expect((service as any).clamp01(2)).toBe(1);
        expect((service as any).clamp01(Number.NaN)).toBe(0);

        const red = (service as any).hslToRgb(0, 100, 50);
        expect(red.r).toBeCloseTo(1, 3);
        expect(red.g).toBeCloseTo(0, 3);
        expect(red.b).toBeCloseTo(0, 3);
    });

    it('returns fallback colors for invalid weighted mixes', () => {
        const service = new LightShowService();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const fallback = { r: 0.1, g: 0.2, b: 0.3 };

        const result = (service as any).weightedColorMix(
            [{ color: { r: Number.NaN, g: 0.2, b: 0.3 }, weight: 1 }],
            fallback,
        );

        expect(result).toEqual(fallback);
        expect(errorSpy).toHaveBeenCalled();
        errorSpy.mockRestore();
    });

    it('assigns left/right sides per fixture type by address', () => {
        const service = new LightShowService();
        const lightsConfig = {
            lights: {
                wash1: { type: 'Wash', address: 1 },
                wash2: { type: 'Wash', address: 2 },
                par1: { type: 'Par', address: 10 },
            },
        };

        (service as any).recomputeLightSides(lightsConfig);
        expect((service as any).getLightSide('wash1')).toBe('left');
        expect((service as any).getLightSide('wash2')).toBe('right');
        expect((service as any).getLightSide('par1')).toBe('left');
    });

    it('computes cycle color targets based on blend values', () => {
        const service = new LightShowService();
        const palette = {
            primaryName: 'red',
            secondaryName: 'blue',
            primary: { r: 1, g: 0, b: 0 },
            secondary: { r: 0, g: 0, b: 1 },
        };

        const primaryColor = (service as any).computeCycleColorTarget({
            palette,
            blendValue: 0,
            cycleIndex: 0,
            randomColor: null,
            randomStrength: 0,
            group: 'wash',
            lightId: 'wash1',
        });
        expect(primaryColor).toEqual(palette.primary);

        const secondaryColor = (service as any).computeCycleColorTarget({
            palette,
            blendValue: 0,
            cycleIndex: 1,
            randomColor: null,
            randomStrength: 0,
            group: 'wash',
            lightId: 'wash1',
        });
        expect(secondaryColor.b).toBeGreaterThan(primaryColor.b);
    });

    it('limits smoothing steps for dimmer channels', () => {
        const service = new LightShowService();
        (service as any).songConfigChangeTime = 0;
        (service as any).previousChannelValues = { 1: 0 };
        (service as any).channelContext = { 1: { lightId: 'wash1', component: 'dimmer', isWash: true } };

        const smoothed = (service as any).smoothValue(1, 255, 1, Date.now());
        expect(smoothed).toBe(100); // Fast dimmer for beat response (max step = 100)
    });

    it('updates beat pulse strength and alternating phase', () => {
        const service = new LightShowService();
        const initialPulse = (service as any).updateBeatPulse(true, 120, 0.05);
        const decayedPulse = (service as any).updateBeatPulse(false, 120, 0.2);
        expect(initialPulse).toBeGreaterThan(0);
        expect(decayedPulse).toBeLessThanOrEqual(initialPulse);

        (service as any).alternatingPhase = 0;
        (service as any).advanceAlternatingPhase(120, 0.1);
        expect((service as any).alternatingPhase).toBeGreaterThan(0);
    });

    it('computes smoothing ramps based on song config changes', () => {
        const service = new LightShowService();
        const now = Date.now();
        (service as any).songConfigChangeTime = now;
        const ramp = (service as any).getChannelSmoothingRamp(now + 300);
        expect(ramp).toBeGreaterThan(0);
        expect(ramp).toBeLessThanOrEqual(1);

        (service as any).songConfigChangeTime = now + 1000;
        expect((service as any).getChannelSmoothingRamp(now)).toBe(0.2);

        (service as any).songConfigChangeTime = now - 5000;
        expect((service as any).getChannelSmoothingRamp(now)).toBe(1);
    });

    it('computes accent weights when accent state is active', () => {
        const service = new LightShowService();
        (service as any).accentActive = true;
        (service as any).accentColor = { r: 1, g: 0, b: 0 };
        (service as any).accentStrength = 0.6;
        (service as any).smoothedAccentMix = 0.1;
        (service as any).tempoChangeTimestamp = Date.now() - 500;
        const profile = (service as any).getReactivityProfile('medium');
        const weight = (service as any).computeAccentWeight(Date.now(), 120, 1.2, profile);
        expect(weight).toBeGreaterThan(0);
    });

    it('creates random beat colors when enabled', () => {
        const service = new LightShowService();
        (service as any).currentSongConfig = { random_color_percentage: 100 };
        (service as any).previousTempo = 120;
        (service as any).beatRandomExpiry = 0;

        const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
        const color = (service as any).resolveBeatRandomColor('wash1', Date.now(), {
            isWash: true,
            isEasyMode: false,
            lightShouldBeOn: true,
        });
        expect(color).not.toBeNull();
        randomSpy.mockRestore();
    });

    it('handles beat random overrides when disabled or off', () => {
        const service = new LightShowService();
        (service as any).currentSongConfig = { random_color_percentage: 0 };
        (service as any).beatRandomExpiry = 0;

        const offColor = (service as any).resolveBeatRandomColor('wash1', Date.now(), {
            isWash: true,
            isEasyMode: false,
            lightShouldBeOn: false,
        });
        expect(offColor).toBeNull();

        const disabledColor = (service as any).resolveBeatRandomColor('wash1', Date.now(), {
            isWash: true,
            isEasyMode: false,
            lightShouldBeOn: true,
        });
        expect(disabledColor).toBeNull();
    });

    it('limits minimum intensities by light group', () => {
        const service = new LightShowService();
        const profile = (service as any).getReactivityProfile('medium');
        // Low minimums allow dynamic range - lights can go nearly off
        expect(
            (service as any).computeMinimumIntensity({ isWash: true, isPar: false, isMovingHead: false }, 0.2, profile, 'medium'),
        ).toBeLessThan(0.15);
        expect(
            (service as any).computeMinimumIntensity({ isWash: false, isPar: true, isMovingHead: false }, 0.2, profile, 'medium'),
        ).toBeLessThan(0.10);
    });

    it('tracks palette equality and color transitions', () => {
        const service = new LightShowService();
        const paletteA = {
            primaryName: 'red',
            secondaryName: 'blue',
            primary: { r: 1, g: 0, b: 0 },
            secondary: { r: 0, g: 0, b: 1 },
        };
        const paletteB = {
            primaryName: 'red',
            secondaryName: 'blue',
            primary: { r: 1, g: 0, b: 0 },
            secondary: { r: 0, g: 0, b: 1 },
        };
        expect((service as any).palettesEqual(paletteA, paletteB)).toBe(true);
        paletteB.secondaryName = 'white';
        expect((service as any).palettesEqual(paletteA, paletteB)).toBe(false);
    });

    it('smooths colors when targets change', () => {
        const service = new LightShowService();
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        const now = Date.now();

        const first = (service as any).resolveSmoothedColor('wash1', { r: 0.1, g: 0.1, b: 0.1 }, now, 'wash');
        const next = (service as any).resolveSmoothedColor('wash1', { r: 1, g: 0, b: 0 }, now + 100, 'wash');
        const state = (service as any).lightColorState['wash1'];

        expect(state.target).toEqual({ r: 1, g: 0, b: 0 });
        expect(next.r).toBeGreaterThanOrEqual(first.r);
        logSpy.mockRestore();
    });

    it('produces visualization snapshots during updates', () => {
        vi.useFakeTimers();
        const service = new LightShowService();
        (service as any).dmxController.lightsConfig = {
            lights: {
                wash1: {
                    name: 'Wash 1',
                    type: 'Wash',
                    channels: { red: 1, green: 2, blue: 3, dimmer: 4 },
                },
                par1: {
                    name: 'Par 1',
                    type: 'Par',
                    channels: { red: 5, green: 6, blue: 7, dimmer: 8 },
                },
            },
        };

        service.updateAudioData({
            tempo: 120,
            energy: 0.6,
            frequencies: { bass: 0.5, mid: 0.4, treble: 0.3 },
            beat_detected: true,
        });

        service.start();
        vi.advanceTimersByTime(60);

        const snapshot = service.getVisualizationSnapshot();
        expect(snapshot).not.toBeNull();

        service.stop();
        vi.useRealTimers();
    });

    it('updates song config and toggles palette transitions', () => {
        const service = new LightShowService();
        (service as any).dmxController.lightsConfig = {
            lights: {
                wash1: { name: 'Wash 1', type: 'Wash' },
            },
        };
        (service as any).debugLightState = {
            wash1: { color: { r: 0.2, g: 0.2, b: 0.2 }, intensity: 0.4 },
        };

        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        service.updateSongConfig({ color_bias: 'red', secondary_color_bias: 'green', reactivity_mode: 'easy' });

        expect((service as any).paletteTransitionActive).toBe(true);
        expect((service as any).currentReactivityMode).toBe('easy');

        service.updateSongConfig({ color_bias: 'red', secondary_color_bias: 'green', reactivity_mode: 'easy' });
        expect((service as any).paletteTransitionActive).toBe(true);

        logSpy.mockRestore();
    });

    it('clamps moving head controls', () => {
        const service = new LightShowService();
        service.setMovingHeadSpeed(10);
        service.setMovingHeadDimmer(2);
        service.setMovingHeadPattern('circle');

        expect(service.getMovingHeadSpeed()).toBe(5);
        expect(service.getMovingHeadDimmer()).toBe(1);
        expect(service.getMovingHeadPattern()).toBe('circle');
    });

    it('uses random colors in cycle targets when enabled', () => {
        const service = new LightShowService();
        const palette = {
            primaryName: 'red',
            secondaryName: 'blue',
            primary: { r: 1, g: 0, b: 0 },
            secondary: { r: 0, g: 0, b: 1 },
        };

        const randomColor = { r: 0, g: 1, b: 0 };
        const color = (service as any).computeCycleColorTarget({
            palette,
            blendValue: 0.4,
            cycleIndex: 2,
            randomColor,
            randomStrength: 1,
            group: 'par',
            lightId: 'par1',
        });

        expect(color.g).toBeGreaterThan(0);
    });

    it('derives pattern sequences and timing helpers per mode', () => {
        const service = new LightShowService();
        const easyWash = (service as any).getPatternSequence('easy', 'wash');
        const ravePar = (service as any).getPatternSequence('rave', 'par');
        expect(easyWash).toContain('primary');
        expect(ravePar).toContain('accent');

        expect((service as any).getMovingHeadIntensityBoost('easy')).toBeLessThan(
            (service as any).getMovingHeadIntensityBoost('rave'),
        );
        expect((service as any).getMovingHeadSpeedMultiplier('medium')).toBeGreaterThan(1);

        const ramp = (service as any).getIntensityRampSettings('very_reactive');
        expect(ramp.up).toBeGreaterThan(0);
        expect((service as any).getBeatsPerChange('medium')).toBeGreaterThan(0);
    });

    it('advances group patterns across pattern types', () => {
        const service = new LightShowService();
        const palette = {
            primaryName: 'red',
            secondaryName: 'blue',
            primary: { r: 1, g: 0, b: 0 },
            secondary: { r: 0, g: 0, b: 1 },
        };

        const makeState = (pattern: string) => ({
            cycleIndex: -1,
            activePattern: 'off' as const,
            isOn: false,
            targetColor: { r: 0, g: 0, b: 0 },
            beatsSinceChange: 0,
            lastChangeTime: 0,
            minOnHoldUntil: 0,
            offUntilTime: 0,
            offUntilBeat: 0,
            nextEligibleChangeTime: 0,
            sequence: [pattern as any],
        });

        const now = Date.now();
        const patterns = ['primary', 'secondary', 'accent', 'random', 'off'];
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);

        for (const pattern of patterns) {
            const state = makeState(pattern);
            (service as any).advanceGroupPattern('wash', state, now, palette, 500, 1, 'medium');
            if (pattern === 'off') {
                expect(state.isOn).toBe(false);
            } else {
                expect(state.isOn).toBe(true);
            }
        }

        logSpy.mockRestore();
    });

    it('compares sequences for equality', () => {
        const service = new LightShowService();
        expect((service as any).sequenceEquals(['primary'], ['primary'])).toBe(true);
        expect((service as any).sequenceEquals(['primary'], ['secondary'])).toBe(false);
        expect((service as any).sequenceEquals(['primary', 'secondary'], ['primary'])).toBe(false);
    });

    it('injects random hues when random color percentage is maxed', () => {
        const service = new LightShowService();
        const palette = {
            primaryName: 'red',
            secondaryName: 'blue',
            primary: { r: 1, g: 0, b: 0 },
            secondary: { r: 0, g: 0, b: 1 },
        };
        const baseColor = palette.primary;
        const lightId = 'wash1';
        const now = 16000;
        const randomFactor = 100;

        const result = (service as any).varyColorPerLight(baseColor, palette, lightId, 'center', randomFactor, now);

        const lightSeed = (service as any).hashLightId(lightId);
        const timeSeed = Math.floor(now / 8000);
        const seed = lightSeed + timeSeed;
        const variationStrength = (randomFactor / 100) * 0.4;
        const hueShift = ((service as any).seededRandom(seed) - 0.5) * variationStrength;
        const paletteBlend = (service as any).clamp01(0.5 + hueShift);
        const blendColor = (service as any).mixColors(palette.primary, palette.secondary, paletteBlend);
        const mixAmount = variationStrength * 0.6;
        const paletteVaried = (service as any).mixColors(baseColor, blendColor, mixAmount);
        const randomHue = (service as any).seededRandom(seed + 3) * 360;
        const randomSat = 55 + (service as any).seededRandom(seed + 4) * 40;
        const randomLight = 40 + (service as any).seededRandom(seed + 5) * 25;
        const randomColor = (service as any).hslToRgb(randomHue, randomSat, randomLight);
        const randomMix = (service as any).clamp01(0.35 + 1 * 0.45);
        const expected = (service as any).mixColors(paletteVaried, randomColor, randomMix);

        expect(result.r).toBeCloseTo(expected.r, 6);
        expect(result.g).toBeCloseTo(expected.g, 6);
        expect(result.b).toBeCloseTo(expected.b, 6);
        expect(result).not.toEqual(paletteVaried);
    });
});

describe('LightShowService moving head state', () => {
    it('initializes moving head states for each fixture', () => {
        const service = new LightShowService();
        const now = Date.now();
        (service as any).nextSyncToggleTime = now + 100000;

        (service as any).getMovingHeadState('moving1', 'medium', false, now);
        (service as any).getMovingHeadState('moving2', 'medium', false, now);
        const states = (service as any).movingHeadStates;

        expect(states['moving1']).toBeDefined();
        expect(states['moving2']).toBeDefined();
        expect(states['moving1'].phase).toBe(0);
        expect(states['moving2'].phase).toBe(4);
    });

    it('uses different position sequences for each head in independent mode', () => {
        const service = new LightShowService();

        const now = Date.now();
        (service as any).movingHeadSyncMode = false;
        (service as any).nextSyncToggleTime = now + 100000;

        const state1 = (service as any).getMovingHeadState('moving1', 'medium', false, now);
        const state2 = (service as any).getMovingHeadState('moving2', 'medium', false, now);

        expect(state1.tilt).not.toBe(state2.tilt);
    });

    it('uses same position sequence for all heads in sync mode', () => {
        const service = new LightShowService();
        const now = Date.now();
        (service as any).movingHeadSyncMode = true;
        (service as any).nextSyncToggleTime = now + 100000;

        (service as any).getMovingHeadState('moving1', 'medium', false, now);
        (service as any).getMovingHeadState('moving2', 'medium', false, now);
        const states = (service as any).movingHeadStates;
        states['moving1'].phase = 0;
        states['moving2'].phase = 0;
        states['moving1'].lastMoveTime = now - 2000;
        states['moving2'].lastMoveTime = now - 2000;
        const later = now + 2000;
        const state1 = (service as any).getMovingHeadState('moving1', 'medium', true, later);
        const state2 = (service as any).getMovingHeadState('moving2', 'medium', true, later);

        // In sync mode, both should have the same position
        expect(state1.pan).toBe(state2.pan);
        expect(state1.tilt).toBe(state2.tilt);
    });

    it('advances position index when enough time has passed', () => {
        const service = new LightShowService();
        const now = Date.now();
        (service as any).movingHeadSyncMode = false;
        (service as any).nextSyncToggleTime = now + 100000;
        (service as any).getMovingHeadState('moving1', 'medium', false, now);
        const states = (service as any).movingHeadStates;
        states['moving1'].lastMoveTime = now - 2000; // 2 seconds ago

        // Call with enough time elapsed (more than MIN_MOVE_INTERVAL_MS of 1000ms)
        (service as any).getMovingHeadState('moving1', 'medium', true, now);

        // Position should have advanced
        expect(states['moving1'].phase).toBe(1);
    });

    it('toggles sync mode deterministically based on timestamp', () => {
        const service = new LightShowService();

        // Set up initial state
        (service as any).movingHeadSyncMode = true;
        const now = Date.now();
        (service as any).nextSyncToggleTime = now - 100; // Toggle time has passed

        (service as any).getMovingHeadState('moving1', 'medium', false, now);

        // Should have toggled
        expect((service as any).movingHeadSyncMode).toBe(false);

        // Next toggle time should be set in the future
        expect((service as any).nextSyncToggleTime).toBeGreaterThan(now);
    });

    it('does not toggle sync mode before scheduled time', () => {
        const service = new LightShowService();

        (service as any).movingHeadSyncMode = true;
        const now = Date.now();
        (service as any).nextSyncToggleTime = now + 10000; // Toggle time is 10s in future

        (service as any).getMovingHeadState('moving1', 'medium', false, now);

        // Should NOT have toggled
        expect((service as any).movingHeadSyncMode).toBe(true);
    });

    it('does not advance position when interval is too short', () => {
        const service = new LightShowService();
        const now = Date.now();
        (service as any).movingHeadSyncMode = false;
        (service as any).nextSyncToggleTime = now + 100000;
        (service as any).getMovingHeadState('moving1', 'rave', false, now);
        const states = (service as any).movingHeadStates;
        states['moving1'].phase = 0;
        states['moving1'].lastMoveTime = now - 500; // 500ms ago

        (service as any).getMovingHeadState('moving1', 'rave', true, now);
        expect(states['moving1'].phase).toBe(0);
    });
});
