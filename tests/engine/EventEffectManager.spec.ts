import { describe, it, expect, beforeEach } from 'vitest';
import {
    EventEffectManager,
    getEventResponses,
    LightGroupName,
} from '../../src/engine/EventEffectManager';
import { AudioEventType } from '../../src/audio/AudioEventDetector';

describe('EventEffectManager', () => {
    let manager: EventEffectManager;

    beforeEach(() => {
        manager = new EventEffectManager();
    });

    describe('getEventResponses', () => {
        it('returns responses for siren event', () => {
            const responses = getEventResponses('siren');
            expect(responses.length).toBeGreaterThan(0);
            expect(responses[0].applyTo).toBe('par');
            expect(responses[0].mode).toBe('replace');
        });

        it('returns responses for bass_drop event', () => {
            const responses = getEventResponses('bass_drop');
            expect(responses.length).toBeGreaterThan(0);
            expect(responses[0].applyTo).toBe('all');
            expect(responses[0].color).toEqual({ r: 1, g: 1, b: 1 }); // White flash
        });

        it('returns responses for impact event', () => {
            const responses = getEventResponses('impact');
            expect(responses.length).toBeGreaterThan(0);
            expect(responses[0].priority).toBe(95);
        });

        it('returns responses for applause event', () => {
            const responses = getEventResponses('applause');
            expect(responses.length).toBeGreaterThan(0);
            expect(responses[0].applyTo).toBe('wash');
            expect(responses[0].mode).toBe('overlay');
        });

        it('returns responses for vocal_start event', () => {
            const responses = getEventResponses('vocal_start');
            expect(responses.length).toBe(2); // Moving head + wash
        });

        it('returns responses for silence event', () => {
            const responses = getEventResponses('silence');
            expect(responses.length).toBeGreaterThan(0);
            expect(responses[0].intensity).toBeLessThan(1); // Dim blue
        });

        it('returns empty array for unknown event', () => {
            const responses = getEventResponses('unknown' as AudioEventType);
            expect(responses).toEqual([]);
        });
    });

    describe('processEvents', () => {
        it('creates active effects from events', () => {
            manager.processEvents([{ type: 'bass_drop', confidence: 0.9 }]);
            expect(manager.hasActiveEffects()).toBe(true);
            expect(manager.getActiveEffectCount()).toBeGreaterThan(0);
        });

        it('does nothing for empty events array', () => {
            manager.processEvents([]);
            expect(manager.hasActiveEffects()).toBe(false);
        });

        it('respects cooldowns', () => {
            manager.processEvents([{ type: 'bass_drop', confidence: 0.9 }]);
            const count1 = manager.getActiveEffectCount();

            // Process same event immediately - should not add new effect due to cooldown
            manager.processEvents([{ type: 'bass_drop', confidence: 0.9 }]);
            const count2 = manager.getActiveEffectCount();

            expect(count2).toBe(count1);
        });
    });

    describe('getActiveEffect', () => {
        it('returns null when no effects are active', () => {
            const effect = manager.getActiveEffect('wash');
            expect(effect).toBeNull();
        });

        it('returns effect for matching group', () => {
            manager.processEvents([{ type: 'applause', confidence: 0.9 }]);
            const effect = manager.getActiveEffect('wash');
            expect(effect).not.toBeNull();
            expect(effect?.event).toBe('applause');
        });

        it('returns effect for "all" group match', () => {
            manager.processEvents([{ type: 'bass_drop', confidence: 0.9 }]);
            const effect = manager.getActiveEffect('par');
            expect(effect).not.toBeNull();
            expect(effect?.applyTo).toBe('all');
        });

        it('returns highest priority effect when multiple are active', () => {
            // Process low priority event first
            manager.processEvents([{ type: 'build_up', confidence: 0.9 }]);

            // bass_drop has priority 100, build_up has 55
            manager.processEvents([{ type: 'bass_drop', confidence: 0.9 }]);

            const effect = manager.getActiveEffect('wash');
            expect(effect?.event).toBe('bass_drop');
        });
    });

    describe('getActiveEffectByType', () => {
        it('returns null when no effect of that type is active', () => {
            const effect = manager.getActiveEffectByType('siren');
            expect(effect).toBeNull();
        });

        it('returns effect for active type', () => {
            manager.processEvents([{ type: 'siren', confidence: 0.9 }]);
            const effect = manager.getActiveEffectByType('siren');
            expect(effect).not.toBeNull();
            expect(effect?.event).toBe('siren');
        });
    });

    describe('pruneExpired', () => {
        it('removes expired effects', () => {
            manager.processEvents([{ type: 'impact', confidence: 0.9 }]);
            expect(manager.hasActiveEffects()).toBe(true);

            // Prune with a time far in the future
            const futureTime = Date.now() + 100000;
            manager.pruneExpired(futureTime);

            expect(manager.hasActiveEffects()).toBe(false);
        });

        it('keeps non-expired effects', () => {
            manager.processEvents([{ type: 'siren', confidence: 0.9 }]);

            // Prune with current time - effects should still be active
            manager.pruneExpired();

            expect(manager.hasActiveEffects()).toBe(true);
        });
    });

    describe('applyEffect', () => {
        it('applies replace mode effect', () => {
            manager.processEvents([{ type: 'bass_drop', confidence: 0.9 }]);
            const effect = manager.getActiveEffect('wash')!;

            const baseColor = { r: 1, g: 0, b: 0 };
            const baseIntensity = 0.5;
            const now = Date.now();

            const result = manager.applyEffect(effect, now, baseColor, baseIntensity);

            // bass_drop is white flash with replace mode
            expect(result.color).toEqual({ r: 1, g: 1, b: 1 });
            expect(result.intensity).toBe(1);
        });

        it('applies overlay mode effect', () => {
            manager.processEvents([{ type: 'build_up', confidence: 0.9 }]);
            const effect = manager.getActiveEffect('wash')!;

            const baseColor = { r: 1, g: 0, b: 0 };
            const baseIntensity = 0.5;
            const now = Date.now();

            const result = manager.applyEffect(effect, now, baseColor, baseIntensity);

            // Overlay should blend with base
            expect(result.intensity).toBeLessThan(1);
            expect(result.intensity).toBeGreaterThan(0.5);
        });

        it('alternates colors when altColor is set', () => {
            manager.processEvents([{ type: 'siren', confidence: 0.9 }]);
            const effect = manager.getActiveEffect('par')!;

            const baseColor = { r: 0, g: 1, b: 0 };
            const baseIntensity = 0.5;

            // Check that colors alternate based on time
            const result1 = manager.applyEffect(effect, 0, baseColor, baseIntensity);
            const result2 = manager.applyEffect(effect, effect.rateMs!, baseColor, baseIntensity);

            // Colors should be different at different phases
            const sameColor =
                result1.color.r === result2.color.r &&
                result1.color.g === result2.color.g &&
                result1.color.b === result2.color.b;
            expect(sameColor).toBe(false);
        });
    });

    describe('reset', () => {
        it('clears all active effects', () => {
            manager.processEvents([{ type: 'bass_drop', confidence: 0.9 }]);
            manager.processEvents([{ type: 'siren', confidence: 0.9 }]);
            expect(manager.hasActiveEffects()).toBe(true);

            manager.reset();

            expect(manager.hasActiveEffects()).toBe(false);
            expect(manager.getActiveEffectCount()).toBe(0);
        });

        it('clears cooldowns allowing immediate re-trigger', () => {
            manager.processEvents([{ type: 'bass_drop', confidence: 0.9 }]);
            manager.reset();

            // After reset, should be able to trigger again
            manager.processEvents([{ type: 'bass_drop', confidence: 0.9 }]);
            expect(manager.hasActiveEffects()).toBe(true);
        });
    });
});
