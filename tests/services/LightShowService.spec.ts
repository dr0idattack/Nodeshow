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

import { LightShowService } from '../../src/services/LightShowService';
import { getReactivityProfile } from '../../src/engine/ReactivityProfiles';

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

    it('limits smoothing steps for pan/tilt channels', () => {
        const service = new LightShowService();
        (service as any).songConfigChangeTime = 0;
        (service as any).previousChannelValues = { 2: 0, 3: 0 };
        (service as any).channelContext = {
            2: { lightId: 'moving1', component: 'pan', isWash: false },
            3: { lightId: 'moving1', component: 'tilt', isWash: false },
        };

        const smoothedPan = (service as any).smoothValue(2, 255, 1, Date.now());
        const smoothedTilt = (service as any).smoothValue(3, 255, 1, Date.now());

        expect(smoothedPan).toBe(80);
        expect(smoothedTilt).toBe(80);
    });

    it('limits smoothing steps for RGB channels', () => {
        const service = new LightShowService();
        (service as any).songConfigChangeTime = 0;
        (service as any).previousChannelValues = { 4: 0 };
        (service as any).channelContext = { 4: { lightId: 'wash1', component: 'red', isWash: true } };

        const smoothed = (service as any).smoothValue(4, 255, 1, Date.now());
        expect(smoothed).toBe(60);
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
        const profile = getReactivityProfile('medium');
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
        const profile = getReactivityProfile('medium');
        // Low minimums allow dynamic range - lights can go nearly off
        expect(
            (service as any).computeMinimumIntensity({ isWash: true, isPar: false, isMovingHead: false }, 0.2, profile, 'medium'),
        ).toBeLessThan(0.15);
        expect(
            (service as any).computeMinimumIntensity({ isWash: false, isPar: true, isMovingHead: false }, 0.2, profile, 'medium'),
        ).toBeLessThan(0.10);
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

    it('tracks color state for par groups separately', () => {
        const service = new LightShowService();
        const now = Date.now();

        const color = (service as any).resolveSmoothedColor('par1', { r: 0.2, g: 0.3, b: 0.4 }, now, 'par');
        expect((service as any).parPrevColors['par1']).toEqual(color);
        expect((service as any).washPrevColors['par1']).toBeUndefined();
    });

    it('seeds color smoothing by fixture type', () => {
        const service = new LightShowService();
        const lightsConfig = {
            lights: {
                wash1: { type: 'Wash', name: 'Wash 1' },
                par1: { type: 'Par', name: 'Par 1' },
                mh1: { type: 'MovingHead', name: 'Mover 1' },
                misc1: { type: 'Other', name: 'Other 1' },
            },
        };
        const previousLightState = {
            wash1: { color: { r: 0.1, g: 0.2, b: 0.3 }, intensity: 0.5 },
            par1: { color: { r: 0.3, g: 0.2, b: 0.1 }, intensity: 0.5 },
            mh1: { color: { r: 0.4, g: 0.5, b: 0.6 }, intensity: 0.5 },
            misc1: { color: { r: 0.6, g: 0.5, b: 0.4 }, intensity: 0.5 },
            missing: { color: { r: 1, g: 1, b: 1 }, intensity: 1 },
            noColor: { color: null, intensity: 1 },
        };

        (service as any).seedColorSmoothingFromState(lightsConfig, previousLightState);

        expect((service as any).washPrevColors.wash1).toEqual({ r: 0.1, g: 0.2, b: 0.3 });
        expect((service as any).parPrevColors.par1).toEqual({ r: 0.3, g: 0.2, b: 0.1 });
        expect((service as any).parPrevColors.mh1).toEqual({ r: 0.4, g: 0.5, b: 0.6 });
        expect((service as any).washPrevColors.misc1).toEqual({ r: 0.6, g: 0.5, b: 0.4 });
        expect((service as any).washPrevColors.missing).toBeUndefined();
        expect((service as any).washPrevColors.noColor).toBeUndefined();
    });

    it('no-ops when seeding without lights config', () => {
        const service = new LightShowService();
        const previousLightState = {
            wash1: { color: { r: 0.1, g: 0.2, b: 0.3 }, intensity: 0.5 },
        };

        (service as any).seedColorSmoothingFromState(null, previousLightState);
        (service as any).seedColorSmoothingFromState({}, previousLightState);
        (service as any).seedColorSmoothingFromState({ lights: null }, previousLightState);

        expect(Object.keys((service as any).washPrevColors)).toHaveLength(0);
        expect(Object.keys((service as any).parPrevColors)).toHaveLength(0);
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
        (service as any).previousChannelValues[4] = 0;
        vi.advanceTimersByTime(60);

        const snapshot = service.getVisualizationSnapshot();
        expect(snapshot).not.toBeNull();

        service.stop();
        vi.useRealTimers();
    });

    it('toggles silence mode based on audio thresholds', () => {
        vi.useFakeTimers();
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        const service = new LightShowService();
        (service as any).dmxController.lightsConfig = {
            lights: {
                wash1: {
                    name: 'Wash 1',
                    type: 'Wash',
                    channels: { red: 1, green: 2, blue: 3, dimmer: 4 },
                },
            },
        };
        (service as any).silenceThreshold = 0.2;
        (service as any).silenceDurationMs = 500;
        (service as any).lastAudioAboveThreshold = 0;

        service.updateAudioData({
            tempo: 120,
            energy: 0.1,
            frequencies: { bass: 0.05, mid: 0.05, treble: 0.05 },
            beat_detected: false,
        });

        service.start();
        vi.advanceTimersByTime(600);

        expect((service as any).isInSilenceMode).toBe(true);

        service.updateAudioData({
            tempo: 120,
            energy: 0.6,
            frequencies: { bass: 0.6, mid: 0.4, treble: 0.3 },
            beat_detected: true,
        });
        vi.advanceTimersByTime(60);

        expect((service as any).isInSilenceMode).toBe(false);

        service.stop();
        logSpy.mockRestore();
        vi.useRealTimers();
    });

    it('logs DMX clamp details when enabled', () => {
        vi.useFakeTimers();
        const originalClamp = process.env.NODE_SHOW_DMX_CLAMP_DEBUG;
        process.env.NODE_SHOW_DMX_CLAMP_DEBUG = '1';

        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const service = new LightShowService();
        (service as any).dmxController.lightsConfig = {
            lights: {
                wash1: {
                    name: 'Wash 1',
                    type: 'Wash',
                    channels: { red: 1, green: 2, blue: 3, dimmer: 4 },
                },
            },
        };

        (service as any).dmxEngine.commitFrame = () => ({
            appliedChannels: {},
            preventedRapidOn: 0,
            preventedRapidOff: 0,
            stepClamps: 1,
            stepClampDetails: [
                { channel: 4, previous: 0, desired: 255, applied: 120 },
            ],
        });

        service.updateAudioData({
            tempo: 120,
            energy: 0.6,
            frequencies: { bass: 0.6, mid: 0.4, treble: 0.3 },
            beat_detected: true,
        });

        service.start();
        vi.advanceTimersByTime(60);

        expect(warnSpy).toHaveBeenCalled();

        service.stop();
        warnSpy.mockRestore();
        process.env.NODE_SHOW_DMX_CLAMP_DEBUG = originalClamp;
        vi.useRealTimers();
    });

    it('advances pattern engine on beat rising edge', () => {
        vi.useFakeTimers();
        const service = new LightShowService();
        (service as any).dmxController.lightsConfig = {
            lights: {
                wash1: {
                    name: 'Wash 1',
                    type: 'Wash',
                    channels: { red: 1, green: 2, blue: 3, dimmer: 4 },
                },
            },
        };

        const patternEngine = (service as any).patternEngine;
        const incrementSpy = vi.spyOn(patternEngine, 'incrementBeatCounter');
        const advanceSpy = vi.spyOn(patternEngine, 'advancePatternOnBeat');
        const updateSpy = vi.spyOn(patternEngine, 'updateGroupPatterns');

        service.updateAudioData({
            tempo: 120,
            energy: 0.6,
            frequencies: { bass: 0.6, mid: 0.4, treble: 0.3 },
            beat_detected: true,
        });

        service.start();
        (service as any).startupWarmupUntil = 0;
        vi.advanceTimersByTime(60);

        expect(incrementSpy).toHaveBeenCalled();
        expect(advanceSpy).toHaveBeenCalled();
        expect(updateSpy).toHaveBeenCalled();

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

    it('skips log output when verbose logging is disabled', () => {
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        const service = new LightShowService();
        (service as any).dmxController.lightsConfig = {
            lights: {
                wash1: { name: 'Wash 1', type: 'Wash' },
            },
        };
        (service as any).debugLightState = {
            wash1: { color: { r: 0.2, g: 0.2, b: 0.2 }, intensity: 0.4 },
        };

        service.updateSongConfig({ color_bias: 'red', secondary_color_bias: 'green', reactivity_mode: 'easy' });

        expect(logSpy).not.toHaveBeenCalled();
        logSpy.mockRestore();
    });

    it('logs song config changes when verbose logging is enabled', () => {
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        const service = new LightShowService();
        (service as any).dmxController.lightsConfig = {
            lights: {
                wash1: { name: 'Wash 1', type: 'Wash' },
            },
        };
        (service as any).debugLightState = {
            wash1: { color: { r: 0.2, g: 0.2, b: 0.2 }, intensity: 0.4 },
        };
        (service as any).verboseLogging = true;

        service.updateSongConfig({ color_bias: 'red', secondary_color_bias: 'green', reactivity_mode: 'easy' });

        expect(logSpy).toHaveBeenCalledWith(
            expect.stringContaining('LightShowService: applied song config reactivity=easy'),
        );
        logSpy.mockRestore();
    });

    it('logs DMX channel debug output when enabled', () => {
        vi.useFakeTimers();
        const originalDebug = process.env.NODE_SHOW_DMX_CHANNEL_DEBUG;
        process.env.NODE_SHOW_DMX_CHANNEL_DEBUG = '1';

        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        const service = new LightShowService();
        const dmxEngine = (service as any).dmxEngine;
        vi.spyOn(dmxEngine, 'commitFrame').mockImplementation(() => ({
            appliedChannels: { abc: 10, '1': 100 },
        }));
        (service as any).dmxController.lightsConfig = {
            lights: {
                par1: {
                    name: 'Par 1',
                    type: 'Par',
                    channels: { red: 1, green: 2, blue: 3, dimmer: 4 },
                },
                mover1: {
                    name: 'Mover 1',
                    type: 'MovingHead',
                    channels: { pan: 11, tilt: 12, dimmer: 13 },
                },
            },
        };
        (service as any).debugFrameCount = 19;

        service.start();
        vi.advanceTimersByTime(60);

        expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('[DMX CH]'));

        service.stop();
        logSpy.mockRestore();
        process.env.NODE_SHOW_DMX_CHANNEL_DEBUG = originalDebug;
        vi.useRealTimers();
    });

    it('passes audio events to the event effect manager', () => {
        const service = new LightShowService();
        const manager = (service as any).eventEffectManager;
        const processSpy = vi.spyOn(manager, 'processEvents');
        const events = [{ type: 'impact', confidence: 0.9 }];

        service.updateAudioEvents(events as any);

        expect(processSpy).toHaveBeenCalledWith(events);
    });

    it('accepts legacy effect setter without throwing', () => {
        const service = new LightShowService();

        expect(() => service.setEffect('legacy')).not.toThrow();
    });

    it('logs peak diagnostic output when enabled', () => {
        vi.useFakeTimers();
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        const service = new LightShowService();
        (service as any).verboseLogging = true;
        (service as any).dmxController.lightsConfig = {
            lights: {
                wash1: {
                    name: 'Wash 1',
                    type: 'Wash',
                    channels: { red: 1, green: 2, blue: 3, dimmer: 4 },
                },
            },
        };
        (service as any).debugFrameCount = 59;

        service.updateAudioData({
            tempo: 120,
            energy: 0.9,
            frequencies: { bass: 0.2, mid: 0.2, treble: 0.9 },
            beat_detected: true,
        });

        service.start();
        vi.advanceTimersByTime(60);

        expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('PEAK'));

        service.stop();
        logSpy.mockRestore();
        vi.useRealTimers();
    });

    it('skips repeated DMX clamp logs within the cooldown', () => {
        vi.useFakeTimers();
        const originalClamp = process.env.NODE_SHOW_DMX_CLAMP_DEBUG;
        process.env.NODE_SHOW_DMX_CLAMP_DEBUG = '1';

        const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const service = new LightShowService();
        (service as any).dmxController.lightsConfig = {
            lights: {
                wash1: {
                    name: 'Wash 1',
                    type: 'Wash',
                    channels: { red: 1, green: 2, blue: 3, dimmer: 4 },
                },
            },
        };

        const now = new Date('2026-01-06T02:10:00.000Z');
        vi.setSystemTime(now);
        (service as any).channelClampLog[5] = now.getTime();

        const dmxEngine = (service as any).dmxEngine;
        vi.spyOn(dmxEngine, 'commitFrame').mockImplementation(() => ({
            appliedChannels: { '1': 100 },
            stepClampDetails: [
                { channel: 5, previous: 10, desired: 200, applied: 30 },
            ],
        }));

        service.start();
        vi.advanceTimersByTime(60);

        expect(warnSpy).not.toHaveBeenCalled();

        service.stop();
        warnSpy.mockRestore();
        process.env.NODE_SHOW_DMX_CLAMP_DEBUG = originalClamp;
        vi.useRealTimers();
    });

    it('sets fixture mode channels to zero when configured', () => {
        vi.useFakeTimers();
        const service = new LightShowService();
        (service as any).dmxController.lightsConfig = {
            lights: {
                par1: {
                    name: 'Par 1',
                    type: 'Par',
                    channels: { red: 1, green: 2, blue: 3, dimmer: 4, strobe: 5, mode: 6, mode_speed: 7 },
                },
            },
        };

        const dmxEngine = (service as any).dmxEngine;
        const stageSpy = vi.spyOn(dmxEngine, 'stageChannels');

        service.updateAudioData({
            tempo: 120,
            energy: 0.4,
            frequencies: { bass: 0.2, mid: 0.2, treble: 0.2 },
            beat_detected: false,
        });

        service.start();
        vi.advanceTimersByTime(60);

        const stageCall = stageSpy.mock.calls.find((call) => call[0] === 'light-show-frame');
        expect(stageCall).toBeDefined();
        const stagedChannels = stageCall?.[1] as Record<number, number>;
        expect(stagedChannels[5]).toBe(0);
        expect(stagedChannels[6]).toBe(0);
        expect(stagedChannels[7]).toBe(0);

        service.stop();
        vi.useRealTimers();
    });

    it('logs accent channel diagnostics and respects dimmer caps', () => {
        vi.useFakeTimers();
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        const service = new LightShowService();
        (service as any).verboseLogging = true;
        (service as any).debugFrameCount = 39;
        (service as any).dmxController.lightsConfig = {
            lights: {
                accent1: {
                    name: 'Accent 1',
                    type: 'Accent',
                    dimmer_cap: 10,
                    channels: { red: 1, green: 2, blue: 3, dimmer: 4 },
                },
            },
        };

        const dmxEngine = (service as any).dmxEngine;
        const stageSpy = vi.spyOn(dmxEngine, 'stageChannels');

        service.updateAudioData({
            tempo: 120,
            energy: 0.9,
            frequencies: { bass: 0.6, mid: 0.6, treble: 0.6 },
            beat_detected: false,
        });

        service.start();
        vi.advanceTimersByTime(60);

        expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('ACCENT'));

        const stageCall = stageSpy.mock.calls.find((call) => call[0] === 'light-show-frame');
        expect(stageCall).toBeDefined();

        service.stop();
        logSpy.mockRestore();
        vi.useRealTimers();
    });

    it('emits color debug logs when enabled', () => {
        vi.useFakeTimers();
        const originalDebug = process.env.NODE_SHOW_LIGHT_DEBUG;
        process.env.NODE_SHOW_LIGHT_DEBUG = '1';

        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        const service = new LightShowService();
        (service as any).debugFrameCount = 59;
        (service as any).dmxController.lightsConfig = {
            lights: {
                par1: {
                    name: 'Par 1',
                    type: 'Par',
                    max_intensity: 50,
                    channels: { red: 1, green: 2, blue: 3, dimmer: 4 },
                },
            },
        };

        service.updateAudioData({
            tempo: 120,
            energy: 0.5,
            frequencies: { bass: 0.3, mid: 0.3, treble: 0.3 },
            beat_detected: false,
        });

        service.start();
        vi.advanceTimersByTime(60);

        expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('LightDebug'));

        service.stop();
        logSpy.mockRestore();
        process.env.NODE_SHOW_LIGHT_DEBUG = originalDebug;
        vi.useRealTimers();
    });

    it('holds par output steady during configured hold window', () => {
        vi.useFakeTimers();
        const service = new LightShowService();
        const now = new Date('2026-01-06T02:12:00.000Z');
        vi.setSystemTime(now);
        (service as any).dmxController.lightsConfig = {
            lights: {
                par1: {
                    name: 'Par 1',
                    type: 'Par',
                    steady_hold_ms: 2000,
                    channels: { red: 1, green: 2, blue: 3, dimmer: 4 },
                },
            },
        };
        (service as any).debugLightState = {
            par1: { color: { r: 0, g: 0, b: 0 }, intensity: 0 },
        };
        (service as any).parHoldState = {
            par1: { until: now.getTime() - 1, intensity: 0.1, color: { r: 0, g: 0, b: 0 } },
        };

        service.updateAudioData({
            tempo: 120,
            energy: 0.7,
            frequencies: { bass: 0.7, mid: 0.4, treble: 0.4 },
            beat_detected: false,
        });

        service.start();
        vi.advanceTimersByTime(60);

        expect((service as any).parHoldState.par1).toBeDefined();

        vi.advanceTimersByTime(60);

        service.stop();
        vi.useRealTimers();
    });

    it('applies event effects for active lights', () => {
        vi.useFakeTimers();
        const service = new LightShowService();
        (service as any).dmxController.lightsConfig = {
            lights: {
                wash1: {
                    name: 'Wash 1',
                    type: 'Wash',
                    channels: { red: 1, green: 2, blue: 3, dimmer: 4 },
                },
            },
        };

        const eventEffectManager = (service as any).eventEffectManager;
        const effect = { type: 'impact', strength: 0.5 };
        vi.spyOn(eventEffectManager, 'getActiveEffect').mockReturnValue(effect);
        const applySpy = vi
            .spyOn(eventEffectManager, 'applyEffect')
            .mockReturnValue({ color: { r: 1, g: 0, b: 0 }, intensity: 0.8 });

        service.updateAudioData({
            tempo: 120,
            energy: 0.6,
            frequencies: { bass: 0.6, mid: 0.4, treble: 0.4 },
            beat_detected: false,
        });

        service.start();
        vi.advanceTimersByTime(60);

        expect(applySpy).toHaveBeenCalled();

        service.stop();
        vi.useRealTimers();
    });

    it('mixes accent colors for all light groups when active', () => {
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
                moving1: {
                    name: 'Moving 1',
                    type: 'MovingHead',
                    channels: { red: 9, green: 10, blue: 11, dimmer: 12, pan: 13, tilt: 14 },
                },
                accent1: {
                    name: 'Accent 1',
                    type: 'Accent',
                    channels: { red: 15, green: 16, blue: 17, dimmer: 18 },
                },
            },
        };

        const patternEngine = (service as any).patternEngine;
        vi.spyOn(patternEngine, 'getGroupPatternState').mockImplementation(() => ({
            cycleIndex: 0,
            activePattern: 'primary',
            isOn: true,
            targetColor: { r: 0.2, g: 0.4, b: 0.6 },
            beatsSinceChange: 0,
            lastChangeTime: 0,
            minOnHoldUntil: 0,
            offUntilTime: 0,
            offUntilBeat: 0,
            nextEligibleChangeTime: 0,
            sequence: ['primary'],
        }));

        (service as any).accentActive = true;
        (service as any).accentColor = { r: 1, g: 0, b: 0 };
        (service as any).accentStrength = 1;
        (service as any).tempoChangeTimestamp = Date.now();
        (service as any).smoothedAccentMix = 0.6;

        service.updateAudioData({
            tempo: 120,
            energy: 0.6,
            frequencies: { bass: 0.4, mid: 0.3, treble: 0.3 },
            beat_detected: true,
        });

        const dmxEngine = (service as any).dmxEngine;
        const stageSpy = vi.spyOn(dmxEngine, 'stageChannels');

        service.start();
        vi.advanceTimersByTime(60);

        expect(stageSpy.mock.calls.some((call) => call[0] === 'light-show-frame')).toBe(true);

        service.stop();
        vi.useRealTimers();
    });

    it('skips lights when no pattern state is available', () => {
        vi.useFakeTimers();
        const service = new LightShowService();
        (service as any).dmxController.lightsConfig = {
            lights: {
                wash1: {
                    name: 'Wash 1',
                    type: 'Wash',
                    channels: { red: 1, green: 2, blue: 3, dimmer: 4 },
                },
            },
        };

        const patternEngine = (service as any).patternEngine;
        vi.spyOn(patternEngine, 'getGroupPatternState').mockReturnValue(undefined);
        vi.spyOn(patternEngine, 'resetGroupPatterns').mockImplementation(() => undefined);

        service.updateAudioData({
            tempo: 120,
            energy: 0.6,
            frequencies: { bass: 0.4, mid: 0.3, treble: 0.3 },
            beat_detected: false,
        });

        service.start();
        vi.advanceTimersByTime(60);

        service.stop();
        vi.useRealTimers();
    });

    it('uses default blend when primary and secondary colors match', () => {
        vi.useFakeTimers();
        const service = new LightShowService();
        (service as any).dmxController.lightsConfig = {
            lights: {
                par1: {
                    name: 'Par 1',
                    type: 'Par',
                    channels: { red: 1, green: 2, blue: 3, dimmer: 4 },
                },
            },
        };
        (service as any).currentSongConfig = { random_color_percentage: 50 };

        const palette = {
            primary: { r: 0.1, g: 0.2, b: 0.3 },
            secondary: { r: 0.1, g: 0.2, b: 0.3 },
            primaryName: 'primary',
            secondaryName: 'secondary',
        };
        (service as any).resolveSongPalette = () => palette;

        const patternEngine = (service as any).patternEngine;
        vi.spyOn(patternEngine, 'getGroupPatternState').mockReturnValue({
            cycleIndex: 0,
            activePattern: 'primary',
            isOn: true,
            targetColor: { r: 0.1, g: 0.2, b: 0.3 },
            beatsSinceChange: 0,
            lastChangeTime: 0,
            minOnHoldUntil: 0,
            offUntilTime: 0,
            offUntilBeat: 0,
            nextEligibleChangeTime: 0,
            sequence: ['primary'],
        });

        service.updateAudioData({
            tempo: 120,
            energy: 0.5,
            frequencies: { bass: 0.3, mid: 0.3, treble: 0.3 },
            beat_detected: false,
        });

        service.start();
        vi.advanceTimersByTime(60);

        service.stop();
        vi.useRealTimers();
    });

    it('clears palette transitions and skips missing light entries', () => {
        vi.useFakeTimers();
        const service = new LightShowService();
        const now = new Date('2026-01-06T02:13:00.000Z');
        vi.setSystemTime(now);

        (service as any).paletteTransitionActive = true;
        (service as any).paletteTransitionStartTime = now.getTime() - 2000;
        (service as any).paletteTransitionDurationMs = 1000;
        (service as any).previousPalette = { primary: { r: 1, g: 0, b: 0 } };

        (service as any).dmxController.lightsConfig = {
            lights: {
                missing: undefined,
            },
        };

        service.updateAudioData({
            tempo: 120,
            energy: 0.5,
            frequencies: { bass: 0.3, mid: 0.3, treble: 0.3 },
            beat_detected: false,
        });

        service.start();
        vi.advanceTimersByTime(60);

        expect((service as any).paletteTransitionActive).toBe(false);
        expect((service as any).previousPalette).toBeNull();

        service.stop();
        vi.useRealTimers();
    });

    it('clears beat random overrides when random colors are disabled', () => {
        vi.useFakeTimers();
        const service = new LightShowService();
        (service as any).dmxController.lightsConfig = {
            lights: {
                par1: {
                    name: 'Par 1',
                    type: 'Par',
                    channels: { red: 1, green: 2, blue: 3, dimmer: 4 },
                },
            },
        };

        (service as any).beatRandomOverrides = { par1: { r: 1, g: 0, b: 0 } };
        (service as any).currentSongConfig = { reactivity_mode: 'very_reactive', random_color_percentage: 0 };

        service.updateAudioData({
            tempo: 120,
            energy: 0.5,
            frequencies: { bass: 0.3, mid: 0.3, treble: 0.3 },
            beat_detected: false,
        });

        service.start();
        vi.advanceTimersByTime(60);

        expect((service as any).beatRandomOverrides).toEqual({});

        (service as any).currentSongConfig = { reactivity_mode: 'rave', random_color_percentage: 0 };
        vi.advanceTimersByTime(60);

        service.stop();
        vi.useRealTimers();
    });

    it('defaults missing frequencies and reports missing lights config', () => {
        vi.useFakeTimers();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
        const service = new LightShowService();
        const dmxController = (service as any).dmxController;
        vi.spyOn(dmxController, 'getLightsConfig').mockReturnValue(null);

        service.updateAudioData({
            tempo: 120,
            energy: 0.5,
            beat_detected: false,
        } as any);

        service.start();
        vi.advanceTimersByTime(60);

        expect(errorSpy).toHaveBeenCalledWith('LightShow: No lights configuration available');

        service.stop();
        errorSpy.mockRestore();
        vi.useRealTimers();
    });

    it('returns early when start is called twice', () => {
        vi.useFakeTimers();
        const service = new LightShowService();
        (service as any).dmxController.lightsConfig = { lights: {} };

        service.start();
        const intervalId = (service as any).intervalId;
        service.start();

        expect((service as any).intervalId).toBe(intervalId);

        service.stop();
        vi.useRealTimers();
    });

    it('computes and stores par blend values', () => {
        const service = new LightShowService();
        const profile = getReactivityProfile('medium');
        (service as any).lastBeatTime = 1000;

        const blend = (service as any).computeParBlend(
            'par1',
            0,
            2000,
            120,
            { bass: 0.6, mid: 0.2, treble: 0.2 },
            0.3,
            profile,
        );

        expect(blend).toBeGreaterThanOrEqual(0);
        expect(blend).toBeLessThanOrEqual(1);
        expect((service as any).parColorBlend.par1).toBeDefined();
    });

    it('clears accent state when accent duration elapses', () => {
        const service = new LightShowService();
        const profile = getReactivityProfile('medium');
        const now = 20_000;
        (service as any).accentActive = true;
        (service as any).accentColor = { r: 1, g: 0, b: 0 };
        (service as any).accentStrength = 1;
        (service as any).tempoChangeTimestamp = now - 10_000;

        const weight = (service as any).computeAccentWeight(now, 120, 1.2, profile);

        expect(weight).toBe(0);
        expect((service as any).accentActive).toBe(false);
        expect((service as any).accentColor).toBeNull();
    });

    it('computes and stores wash blend values', () => {
        const service = new LightShowService();
        const profile = getReactivityProfile('medium');
        (service as any).lastBeatTime = 1000;

        const blend = (service as any).computeWashBlend('wash1', 0, 2000, 120, 0.2, profile);

        expect(blend).toBeGreaterThanOrEqual(0);
        expect(blend).toBeLessThanOrEqual(1);
        expect((service as any).washColorBlend.wash1).toBeDefined();
    });

    it('returns no beat random color when random colors are disabled', () => {
        const service = new LightShowService();
        (service as any).currentSongConfig = { random_color_percentage: 0 };

        const color = (service as any).resolveBeatRandomColor('par1', 0, {
            isWash: false,
            isEasyMode: false,
            lightShouldBeOn: true,
        });

        expect(color).toBeNull();
        expect((service as any).beatRandomOverrides.par1).toBeNull();
    });

    it('returns no beat random color when probability check fails', () => {
        const service = new LightShowService();
        (service as any).currentSongConfig = { random_color_percentage: 10 };
        const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.9);

        const color = (service as any).resolveBeatRandomColor('par1', 0, {
            isWash: false,
            isEasyMode: false,
            lightShouldBeOn: true,
        });

        expect(color).toBeNull();
        expect((service as any).beatRandomOverrides.par1).toBeNull();

        randomSpy.mockRestore();
    });

    it('handles tempo dynamics edge cases', () => {
        const service = new LightShowService();
        (service as any).previousTempo = 100;

        (service as any).handleTempoDynamics(0, 0, {
            primary: { r: 1, g: 0, b: 0 },
            secondary: { r: 0, g: 1, b: 0 },
            primaryName: 'p',
            secondaryName: 's',
        });
        expect((service as any).previousTempo).toBe(100);

        (service as any).previousTempo = 0;
        (service as any).handleTempoDynamics(0, 120, {
            primary: { r: 1, g: 0, b: 0 },
            secondary: { r: 0, g: 1, b: 0 },
            primaryName: 'p',
            secondaryName: 's',
        });
        expect((service as any).previousTempo).toBe(120);
    });

    it('resets beat random overrides and expiry', () => {
        const service = new LightShowService();
        (service as any).beatRandomOverrides = { par1: { r: 1, g: 0, b: 0 } };
        (service as any).beatRandomExpiry = 0;

        (service as any).resetBeatRandomOverrides(1000, 120);

        expect((service as any).beatRandomOverrides).toEqual({});
        expect((service as any).beatRandomExpiry).toBeGreaterThan(1000);
    });

    it('computes alternating factor from phase and spacing', () => {
        const service = new LightShowService();
        (service as any).alternatingPhase = 0.25;

        const factor = (service as any).computeAlternatingFactor(1, 0.5);

        expect(factor).toBeGreaterThanOrEqual(0);
        expect(factor).toBeLessThanOrEqual(1);
    });

    it('smooths colors toward a target', () => {
        const service = new LightShowService();
        const store: Record<string, { r: number; g: number; b: number }> = {
            light1: { r: 0, g: 0, b: 0 },
        };

        const result = (service as any).smoothColor(store, 'light1', { r: 1, g: 0.5, b: 0.25 }, 0.5);

        expect(result.r).toBeCloseTo(0.5, 5);
        expect(result.g).toBeCloseTo(0.25, 5);
        expect(result.b).toBeCloseTo(0.125, 5);
        expect(store.light1).toEqual(result);
    });

    it('returns constant side pulse', () => {
        const service = new LightShowService();
        const pulse = (service as any).computeSidePulse('left', 'wash', 0.2, 0.4);

        expect(pulse).toBe(1);
    });

    it('blends palette transitions in cycle color targets', () => {
        const service = new LightShowService();
        const now = Date.now();
        (service as any).paletteTransitionActive = true;
        (service as any).paletteTransitionStartTime = now - 500;
        (service as any).paletteTransitionDurationMs = 1000;
        (service as any).previousPalette = {
            primary: { r: 1, g: 0, b: 0 },
            secondary: { r: 0, g: 1, b: 0 },
        };

        const color = (service as any).computeCycleColorTarget({
            palette: {
                primary: { r: 0, g: 0, b: 1 },
                secondary: { r: 0.5, g: 0.5, b: 0.5 },
                primaryName: 'primary',
                secondaryName: 'secondary',
            },
            blendValue: 0.4,
            cycleIndex: 0,
            randomColor: null,
            randomStrength: 0,
            group: 'wash',
            lightId: 'wash1',
        });

        expect(color.r).toBeGreaterThanOrEqual(0);
        expect(color.r).toBeLessThanOrEqual(1);
        expect(color.g).toBeGreaterThanOrEqual(0);
        expect(color.g).toBeLessThanOrEqual(1);
        expect(color.b).toBeGreaterThanOrEqual(0);
        expect(color.b).toBeLessThanOrEqual(1);
    });

    it('clears light sides when there are no fixtures', () => {
        const service = new LightShowService();
        (service as any).lightSides = { light1: 'left' };

        (service as any).ensureLightSides({ lights: {} });

        expect((service as any).lightSides).toEqual({});
    });

    it('clamps silence settings and logs configuration', () => {
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
        const service = new LightShowService();

        service.setSilenceSettings(0, 0);
        expect((service as any).silenceThreshold).toBe(0.01);
        expect((service as any).silenceDurationMs).toBe(1000);

        service.setSilenceSettings(1, 20);
        expect((service as any).silenceThreshold).toBe(0.5);
        expect((service as any).silenceDurationMs).toBe(10000);

        expect(logSpy).toHaveBeenCalled();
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

    it('writes moving head control channels when configured', () => {
        vi.useFakeTimers();
        const service = new LightShowService();
        (service as any).verboseLogging = true;
        (service as any).dmxController.lightsConfig = {
            lights: {
                moving1: {
                    name: 'Moving 1',
                    type: 'MovingHead',
                    pan_invert: true,
                    tilt_invert: true,
                    channels: { pan: 1, tilt: 2, dimmer: 3, strobe: 4, programs: 5, speed: 6 },
                },
            },
        };
        (service as any).startupWarmupUntil = 0;
        (service as any).debugFrameCount = 19;

        const movingHeadController = (service as any).movingHeadController;
        vi.spyOn(movingHeadController, 'getState').mockReturnValue({ pan: 10, tilt: 20, dimmer: 1 });

        const dmxEngine = (service as any).dmxEngine;
        const stageSpy = vi.spyOn(dmxEngine, 'stageChannels');
        const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);

        service.updateAudioData({
            tempo: 120,
            energy: 0.6,
            frequencies: { bass: 0.3, mid: 0.3, treble: 0.3 },
            beat_detected: false,
        });

        service.start();
        vi.advanceTimersByTime(60);

        const stageCall = stageSpy.mock.calls.find((call) => call[0] === 'light-show-frame');
        expect(stageCall).toBeDefined();
        const stagedChannels = stageCall?.[1] as Record<number, number>;
        expect(stagedChannels[1]).toBe(117);
        expect(stagedChannels[2]).toBe(107);
        expect(stagedChannels[4]).toBe(0);
        expect(stagedChannels[5]).toBe(0);
        expect(stagedChannels[6]).toBe(0);
        expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('[MH DMX]'));

        service.stop();
        logSpy.mockRestore();
        vi.useRealTimers();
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

    
});
