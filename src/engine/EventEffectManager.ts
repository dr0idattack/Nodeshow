/**
 * EventEffectManager - Manages audio event-driven lighting effects
 *
 * Handles:
 * - Event response definitions (siren, bass drop, vocal, impact, etc.)
 * - Active effect lifecycle (creation, expiration, cleanup)
 * - Effect application with priority system
 * - Cooldown management to prevent rapid re-triggering
 */

import type { AudioEvent, AudioEventType } from '../audio/AudioEventDetector';
import type { ColorRGB } from './ColorManager';
import { mixColors, clamp01 } from './ColorManager';

export type LightGroupName = 'wash' | 'par' | 'movingHead' | 'accent';
export type MovingHeadMode = 'siren' | 'spotlight';

export interface EventEffect {
    event: AudioEventType;
    priority: number;
    until: number;
    applyTo: LightGroupName | 'all';
    mode: 'replace' | 'overlay';
    intensity: number;
    color: ColorRGB;
    altColor?: ColorRGB;
    rateMs?: number;
    movingHeadMode?: MovingHeadMode;
}

export interface EventResponse {
    priority: number;
    durationMs: number;
    cooldownMs: number;
    applyTo: LightGroupName | 'all';
    mode: 'replace' | 'overlay';
    intensity: number;
    color: ColorRGB;
    altColor?: ColorRGB;
    rateMs?: number;
    movingHeadMode?: MovingHeadMode;
}

/**
 * Get the predefined responses for an audio event type.
 */
export function getEventResponses(eventType: AudioEventType): EventResponse[] {
    switch (eventType) {
        case 'siren':
            return [
                {
                    priority: 90,
                    durationMs: 2000,
                    cooldownMs: 0,
                    applyTo: 'par',
                    mode: 'replace',
                    intensity: 1,
                    color: { r: 1, g: 0, b: 0 },
                    altColor: { r: 0, g: 0, b: 1 },
                    rateMs: 200,
                },
                {
                    priority: 85,
                    durationMs: 2000,
                    cooldownMs: 0,
                    applyTo: 'wash',
                    mode: 'overlay',
                    intensity: 0.8,
                    color: { r: 1, g: 0, b: 0 },
                    altColor: { r: 0, g: 0, b: 1 },
                    rateMs: 200,
                },
                {
                    priority: 88,
                    durationMs: 2000,
                    cooldownMs: 0,
                    applyTo: 'movingHead',
                    mode: 'replace',
                    intensity: 1,
                    color: { r: 1, g: 0, b: 0 },
                    altColor: { r: 0, g: 0, b: 1 },
                    rateMs: 200,
                    movingHeadMode: 'siren',
                },
            ];
        case 'bass_drop':
            return [
                {
                    priority: 100,
                    durationMs: 800, // Longer flash (was 450)
                    cooldownMs: 500, // More cooldown to prevent spam
                    applyTo: 'all',
                    mode: 'replace',
                    intensity: 1,
                    color: { r: 1, g: 1, b: 1 }, // Bright white strobe
                },
            ];
        case 'impact':
            return [
                {
                    priority: 95,
                    durationMs: 180,
                    cooldownMs: 150,
                    applyTo: 'all',
                    mode: 'replace',
                    intensity: 1,
                    color: { r: 1, g: 1, b: 1 },
                },
            ];
        case 'applause':
            return [
                {
                    priority: 70,
                    durationMs: 1500,
                    cooldownMs: 500,
                    applyTo: 'wash',
                    mode: 'overlay',
                    intensity: 0.85,
                    color: { r: 0, g: 1, b: 1 },
                    altColor: { r: 1, g: 0, b: 1 },
                    rateMs: 180,
                },
            ];
        case 'vocal_start':
            return [
                {
                    priority: 60,
                    durationMs: 3000,
                    cooldownMs: 1000,
                    applyTo: 'movingHead',
                    mode: 'replace', // Was overlay - now full replace
                    intensity: 1.0,
                    color: { r: 1, g: 0.9, b: 0.8 }, // Warm spotlight for vocals
                },
                {
                    priority: 58,
                    durationMs: 3000,
                    cooldownMs: 1000,
                    applyTo: 'wash',
                    mode: 'replace', // Was overlay
                    intensity: 0.7,
                    color: { r: 0.3, g: 0.2, b: 0.5 }, // Purple/blue mood
                },
            ];
        case 'vocal_end':
            return [
                {
                    priority: 55,
                    durationMs: 2500,
                    cooldownMs: 500,
                    applyTo: 'wash',
                    mode: 'overlay',
                    intensity: 0.3,
                    color: { r: 0.1, g: 0.3, b: 0.6 },
                },
            ];
        case 'build_up':
            return [
                {
                    priority: 75, // Higher priority
                    durationMs: 4000, // Longer build (was 2000)
                    cooldownMs: 2000,
                    applyTo: 'all',
                    mode: 'replace', // Was overlay
                    intensity: 0.9,
                    color: { r: 1, g: 0.4, b: 0 }, // Orange/amber tension
                    altColor: { r: 1, g: 0.2, b: 0.1 }, // Pulse to red
                    rateMs: 300, // Pulsing effect
                },
            ];
        case 'silence':
            return [
                {
                    priority: 65,
                    durationMs: 4000,
                    cooldownMs: 1000,
                    applyTo: 'all',
                    mode: 'replace',
                    intensity: 0.2,
                    color: { r: 0.02, g: 0.08, b: 0.18 },
                },
            ];
        case 'lyric_keyword':
            return [];
        default:
            return [];
    }
}

function resolveCustomResponses(event: AudioEvent): EventResponse[] | null {
    const metadata = event.metadata as { responses?: unknown } | undefined;
    if (!metadata || !Array.isArray(metadata.responses)) {
        return null;
    }

    const responses = metadata.responses.filter((response) => {
        if (!response || typeof response !== 'object') {
            return false;
        }
        const candidate = response as EventResponse;
        return (
            typeof candidate.durationMs === 'number' &&
            typeof candidate.cooldownMs === 'number' &&
            typeof candidate.priority === 'number' &&
            typeof candidate.mode === 'string' &&
            typeof candidate.intensity === 'number' &&
            typeof candidate.color === 'object' &&
            typeof candidate.applyTo === 'string'
        );
    }) as EventResponse[];

    return responses.length > 0 ? responses : null;
}

export class EventEffectManager {
    private activeEffects: EventEffect[] = [];
    private cooldowns: Partial<Record<AudioEventType, number>> = {};

    /**
     * Process incoming audio events and create active effects.
     */
    processEvents(events: AudioEvent[]): void {
        if (events.length === 0) {
            return;
        }

        const now = Date.now();

        for (const event of events) {
            const customResponses = resolveCustomResponses(event);
            const responses = customResponses ?? getEventResponses(event.type);
            if (responses.length === 0) {
                continue;
            }

            // Check cooldown
            const lastTriggered = this.cooldowns[event.type] ?? 0;
            const maxCooldown = responses.reduce((max, r) => Math.max(max, r.cooldownMs), 0);
            if (maxCooldown > 0 && now - lastTriggered < maxCooldown) {
                continue;
            }

            this.cooldowns[event.type] = now;

            // Create or update effects
            for (const response of responses) {
                const until = now + response.durationMs;
                const existing = this.activeEffects.find(
                    (effect) => effect.event === event.type && effect.applyTo === response.applyTo,
                );

                if (existing) {
                    existing.until = Math.max(existing.until, until);
                    existing.priority = response.priority;
                    existing.mode = response.mode;
                    existing.intensity = response.intensity;
                    existing.color = response.color;
                    existing.altColor = response.altColor;
                    existing.rateMs = response.rateMs;
                    existing.movingHeadMode = response.movingHeadMode;
                } else {
                    this.activeEffects.push({
                        event: event.type,
                        until,
                        priority: response.priority,
                        applyTo: response.applyTo,
                        mode: response.mode,
                        intensity: response.intensity,
                        color: response.color,
                        altColor: response.altColor,
                        rateMs: response.rateMs,
                        movingHeadMode: response.movingHeadMode,
                    });
                }
            }
        }
    }

    /**
     * Remove expired effects.
     */
    pruneExpired(now: number = Date.now()): void {
        this.activeEffects = this.activeEffects.filter((effect) => effect.until > now);
    }

    /**
     * Get the highest priority active effect for a light group.
     */
    getActiveEffect(groupName: LightGroupName, now: number = Date.now()): EventEffect | null {
        this.pruneExpired(now);

        const candidates = this.activeEffects.filter(
            (effect) => effect.applyTo === 'all' || effect.applyTo === groupName,
        );

        if (candidates.length === 0) {
            return null;
        }

        candidates.sort((a, b) => b.priority - a.priority);
        return candidates[0];
    }

    /**
     * Get an active effect by event type.
     */
    getActiveEffectByType(eventType: AudioEventType, now: number = Date.now()): EventEffect | null {
        this.pruneExpired(now);

        const candidates = this.activeEffects.filter((effect) => effect.event === eventType);

        if (candidates.length === 0) {
            return null;
        }

        candidates.sort((a, b) => b.priority - a.priority);
        return candidates[0];
    }

    /**
     * Apply an event effect to base color and intensity.
     */
    applyEffect(
        effect: EventEffect,
        now: number,
        baseColor: ColorRGB,
        baseIntensity: number,
    ): { color: ColorRGB; intensity: number } {
        let overrideColor = effect.color;

        // Alternate between color and altColor if configured
        if (effect.altColor && effect.rateMs) {
            const phase = Math.floor(now / effect.rateMs) % 2;
            overrideColor = phase === 0 ? effect.color : effect.altColor;
        }

        if (effect.mode === 'replace') {
            return {
                color: overrideColor,
                intensity: clamp01(effect.intensity),
            };
        }

        // Overlay mode: blend with base
        const mixedColor = mixColors(baseColor, overrideColor, 0.7);
        const overlayBlend = 0.5;
        const blendedIntensity = clamp01(baseIntensity * (1 - overlayBlend) + effect.intensity * overlayBlend);

        return { color: mixedColor, intensity: blendedIntensity };
    }

    /**
     * Check if there are any active effects.
     */
    hasActiveEffects(): boolean {
        return this.activeEffects.length > 0;
    }

    /**
     * Get count of active effects.
     */
    getActiveEffectCount(): number {
        return this.activeEffects.length;
    }

    /**
     * Reset all active effects and cooldowns.
     */
    reset(): void {
        this.activeEffects = [];
        this.cooldowns = {};
    }
}
