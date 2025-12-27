import { describe, expect, it, vi } from 'vitest';
import { LightShowEngine } from '../../src/engine/LightShowEngine';

const mockColorEngine = {
    getColorForMusic: () => ({ r: 10, g: 20, b: 30 }),
    getSecondaryColorForMusic: () => ({ r: 40, g: 50, b: 60 }),
};

describe('LightShowEngine', () => {
    it('categorizes lights into groups based on names and types', () => {
        const engine = new LightShowEngine(mockColorEngine as any);
        const lightsConfig = {
            lights: {
                wash1: { name: 'Wash Left', type: 'Wash' },
                par1: { name: 'PAR Front', type: 'Par' },
                accent1: { name: 'Accent', type: 'Accent' },
                mover1: { name: 'Moving Head', type: 'MovingHead' },
            },
        };

        engine.setupLightGroups(lightsConfig);
        const groups = (engine as any).lightGroups;

        expect(groups.wash).toContain('wash1');
        expect(groups.par).toContain('par1');
        expect(groups.accent).toContain('accent1');
        expect(groups.movingHead).toContain('mover1');
        expect(groups.accent).toContain('mover1');
    });

    it('returns darkness frames when the effect is locked', () => {
        const engine = new LightShowEngine(mockColorEngine as any);
        const nowSeconds = Date.now() / 1000;

        (engine as any).currentEffect = 'darkness';
        (engine as any).effectStartTime = nowSeconds;
        (engine as any).effectDuration = 9999;
        (engine as any).lastEffectChangeTime = nowSeconds;

        const lightsConfig = {
            lights: {
                light1: { name: 'Wash 1' },
                light2: { name: 'Par 1' },
            },
        };

        const frame = engine.generateLightFrame(
            { current_level: 0.2, beat_detected: false, frequency_bands: { bass: 0, mid: 0, treble: 0 } },
            lightsConfig,
        );

        expect(frame.light1).toEqual({ r: 0, g: 0, b: 0, intensity: 0 });
        expect(frame.light2).toEqual({ r: 0, g: 0, b: 0, intensity: 0 });
    });

    it('selects effects deterministically based on energy and beats', () => {
        const engine = new LightShowEngine(mockColorEngine as any);
        (engine as any).showStartTime = Date.now() / 1000 - 10;

        const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0);
        const lowEnergy = (engine as any).chooseEffectForMusic({ current_level: 0.01 });
        const highEnergy = (engine as any).chooseEffectForMusic({ current_level: 0.8, beat_detected: true });

        expect(lowEnergy).toBe('gentle_ambient');
        expect(highEnergy).toBe('par_impact');
        randomSpy.mockRestore();
    });

    it('calculates beat durations based on tempo and reactivity', () => {
        const engine = new LightShowEngine(mockColorEngine as any);
        const slow = (engine as any).calculateBeatDuration(80, 'easy');
        const fast = (engine as any).calculateBeatDuration(140, 'very_reactive');
        expect(slow).toBeGreaterThan(fast);
    });

    it('generates static scene intensities for each light group', () => {
        const engine = new LightShowEngine(mockColorEngine as any);
        const lightsConfig = {
            lights: {
                wash1: { name: 'Wash Left' },
                par1: { name: 'Par Right' },
                accent1: { name: 'Accent' },
            },
        };

        engine.setupLightGroups(lightsConfig);
        const states = (engine as any).effectStaticScene(
            {
                current_level: 0.5,
                beat_detected: true,
                frequency_bands: { bass: 0.6, mid: 0.2, treble: 0.3 },
                reactivity_mode: 'medium',
            },
            lightsConfig,
        );

        expect(states.wash1.intensity).toBeGreaterThan(0);
        expect(states.par1.intensity).toBeGreaterThan(0);
        expect(states.accent1.intensity).toBeGreaterThan(0);
    });

    it('applies smooth fading toward target states', () => {
        const engine = new LightShowEngine(mockColorEngine as any);
        const lightsConfig = {
            lights: {
                wash1: { name: 'Wash Left' },
            },
        };

        engine.setupLightGroups(lightsConfig);
        (engine as any).targetStates = {
            wash1: { r: 255, g: 0, b: 0, intensity: 255 },
        };

        (engine as any).applySmoothFading(lightsConfig, 'easy');
        const current = (engine as any).currentStates.wash1;
        expect(current.r).toBeGreaterThan(0);
        expect(current.r).toBeLessThan(255);
    });

    it('runs multiple effect generators without errors', () => {
        const engine = new LightShowEngine(mockColorEngine as any);
        const lightsConfig = {
            lights: {
                wash1: { name: 'Wash Left' },
                par1: { name: 'Par Right' },
                accent1: { name: 'Accent' },
            },
        };

        engine.setupLightGroups(lightsConfig);
        const musicInfo = {
            current_level: 0.6,
            beat_detected: true,
            tempo: 120,
            frequency_bands: { bass: 0.6, mid: 0.3, treble: 0.2 },
            reactivity_mode: 'medium',
        };

        const effects = [
            'effectParImpact',
            'effectWashPulse',
            'effectColorChase',
            'effectFullOn',
            'effectGentleFadeIn',
            'effectSlowColorBuild',
            'effectGentleAmbient',
            'effectSoftPulse',
        ];

        for (const effectName of effects) {
            const result = (engine as any)[effectName](musicInfo, lightsConfig);
            expect(result.wash1).toBeDefined();
            expect(result.par1).toBeDefined();
            expect(result.accent1).toBeDefined();
        }
    });

    it('calculates moving head positions across patterns', () => {
        const engine = new LightShowEngine(mockColorEngine as any);
        const basePattern = { speed: 1, panRange: [0, 255], tiltRange: [100, 155] } as const;
        const patterns = ['sweep', 'circle', 'bounce', 'figure8', 'random', 'strobe_pos', 'center'] as const;

        const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);
        for (const type of patterns) {
            const position = (engine as any).calculateMovingHeadPosition(
                { ...basePattern, type },
                1,
                true,
                0.8,
            );
            expect(position.pan).toBeGreaterThanOrEqual(0);
            expect(position.pan).toBeLessThanOrEqual(255);
            expect(position.tilt).toBeGreaterThanOrEqual(0);
            expect(position.tilt).toBeLessThanOrEqual(255);
        }
        randomSpy.mockRestore();
    });

    it('alternates beat patterns based on beat count', () => {
        const engine = new LightShowEngine(mockColorEngine as any);
        const patternA = (engine as any).getBeatPattern(0);
        const patternB = (engine as any).getBeatPattern(6);
        expect(patternA.parShouldFlash).not.toBe(patternB.parShouldFlash);
    });

    it('applies fade patterns per reactivity mode', () => {
        const engine = new LightShowEngine(mockColorEngine as any);
        const easy = (engine as any).applyFadePattern(2, 'easy');
        const medium = (engine as any).applyFadePattern(2, 'medium');
        const reactive = (engine as any).applyFadePattern(2, 'very_reactive');

        expect(easy.fadeDuration).toBeGreaterThanOrEqual(0);
        expect(medium.fadeDuration).toBeGreaterThanOrEqual(0);
        expect(reactive.fadeDuration).toBeGreaterThanOrEqual(0);
    });
});
