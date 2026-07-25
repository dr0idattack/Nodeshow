import type { AudioEvent } from '../audio/AudioEventDetector';
import type { ColorRGB } from '../engine/ColorManager';
import { getColorFromName } from '../engine/ColorManager';
import type { EventResponse, LightGroupName, MovingHeadMode } from '../engine/EventEffectManager';

export type LyricKeywordRuleConfig = {
    id: string;
    label: string;
    keywords: string[];
    targets: LightGroupName[];
    mode: 'replace' | 'overlay';
    intensity: number;
    durationMs: number;
    cooldownMs: number;
    priority: number;
    color: string;
    altColor?: string;
    rateMs?: number;
    movingHeadMode?: MovingHeadMode;
};

export type LyricKeywordConfig = {
    enabled: boolean;
    minConfidence: number;
    cooldownMs: number;
    rules: LyricKeywordRuleConfig[];
};

const DEFAULT_COOLDOWN_MS = 1500;
const DEFAULT_MIN_CONFIDENCE = 0.6;
const VALID_TARGETS = new Set<LightGroupName>(['wash', 'par', 'movingHead', 'accent']);

function parseHexColor(input: string): ColorRGB | null {
    const raw = input.trim();
    if (!raw) {
        return null;
    }

    const hex = raw.startsWith('#') ? raw.slice(1) : raw;
    if (!/^[0-9a-fA-F]{3}$|^[0-9a-fA-F]{6}$/.test(hex)) {
        return null;
    }

    if (hex.length === 3) {
        const r = parseInt(hex[0] + hex[0], 16);
        const g = parseInt(hex[1] + hex[1], 16);
        const b = parseInt(hex[2] + hex[2], 16);
        return { r: r / 255, g: g / 255, b: b / 255 };
    }

    const r = parseInt(hex.slice(0, 2), 16);
    const g = parseInt(hex.slice(2, 4), 16);
    const b = parseInt(hex.slice(4, 6), 16);
    return { r: r / 255, g: g / 255, b: b / 255 };
}

function resolveColor(input: string | undefined, fallback: ColorRGB): ColorRGB {
    if (!input) {
        return fallback;
    }

    const parsedHex = parseHexColor(input);
    if (parsedHex) {
        return parsedHex;
    }

    return getColorFromName(input);
}

function normalizeKeywords(keywords: string[]): string[] {
    return keywords.map((keyword) => keyword.trim().toLowerCase()).filter((keyword) => keyword.length > 0);
}

function compileKeywordRegex(keyword: string): RegExp {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${escaped}\\b`, 'i');
}

function matchKeyword(text: string, keyword: string, regex: RegExp | null): boolean {
    if (!keyword) {
        return false;
    }

    if (keyword.includes(' ')) {
        return text.includes(keyword);
    }

    return regex ? regex.test(text) : false;
}

export class LyricKeywordService {
    private config: LyricKeywordConfig = {
        enabled: false,
        minConfidence: DEFAULT_MIN_CONFIDENCE,
        cooldownMs: DEFAULT_COOLDOWN_MS,
        rules: [],
    };
    private lastTriggerByRule: Record<string, number> = {};
    private keywordRegexCache: Map<string, RegExp> = new Map();

    constructor(config?: Partial<LyricKeywordConfig>) {
        if (config) {
            this.updateConfig(config);
        }
    }

    updateConfig(config: Partial<LyricKeywordConfig>): void {
        const rules = Array.isArray(config.rules)
            ? config.rules.filter((rule) => rule && typeof rule === 'object')
            : [];
        this.config = {
            enabled: config.enabled ?? this.config.enabled ?? false,
            minConfidence:
                typeof config.minConfidence === 'number' && Number.isFinite(config.minConfidence)
                    ? config.minConfidence
                    : (this.config.minConfidence ?? DEFAULT_MIN_CONFIDENCE),
            cooldownMs:
                typeof config.cooldownMs === 'number' && Number.isFinite(config.cooldownMs)
                    ? config.cooldownMs
                    : (this.config.cooldownMs ?? DEFAULT_COOLDOWN_MS),
            rules: rules.map((rule) => ({
                ...rule,
                keywords: normalizeKeywords(rule.keywords || []),
            })),
        };

        this.keywordRegexCache = new Map();
        for (const rule of this.config.rules) {
            for (const keyword of rule.keywords) {
                if (!keyword.includes(' ') && !this.keywordRegexCache.has(keyword)) {
                    this.keywordRegexCache.set(keyword, compileKeywordRegex(keyword));
                }
            }
        }
    }

    processTranscript(text: string, confidence: number = 1, timestamp: number = Date.now()): AudioEvent[] {
        if (!this.config.enabled || !text || this.config.rules.length === 0) {
            return [];
        }

        if (confidence < this.config.minConfidence) {
            return [];
        }

        const normalizedText = text.toLowerCase();
        const segments = normalizedText
            .split(/[,.;:!?]/)
            .map((segment) => segment.trim())
            .filter(Boolean);
        const targetSegment = segments.length > 0 ? segments[segments.length - 1] : normalizedText;
        const words = targetSegment.split(/\s+/).filter(Boolean);
        const lastWord = words.length > 0 ? words[words.length - 1] : '';
        const tailWindow = words.slice(-6).join(' ');
        const events: AudioEvent[] = [];

        for (const rule of this.config.rules) {
            if (!rule || rule.keywords.length === 0) {
                continue;
            }

            const matched = rule.keywords.some((keyword) => {
                if (keyword.includes(' ')) {
                    return matchKeyword(tailWindow, keyword, null);
                }
                return (
                    lastWord.length > 0 && matchKeyword(lastWord, keyword, this.keywordRegexCache.get(keyword) ?? null)
                );
            });
            if (!matched) {
                continue;
            }

            const lastTrigger = this.lastTriggerByRule[rule.id] ?? 0;
            const cooldownMs =
                typeof rule.cooldownMs === 'number' && Number.isFinite(rule.cooldownMs)
                    ? rule.cooldownMs
                    : this.config.cooldownMs;

            if (cooldownMs > 0 && timestamp - lastTrigger < cooldownMs) {
                continue;
            }

            this.lastTriggerByRule[rule.id] = timestamp;

            const primaryColor = resolveColor(rule.color, { r: 1, g: 1, b: 1 });
            const altColor = rule.altColor ? resolveColor(rule.altColor, primaryColor) : undefined;
            const intensity = Number.isFinite(rule.intensity) ? rule.intensity : 1;
            const durationMs = Number.isFinite(rule.durationMs) ? rule.durationMs : 1500;
            const priority = Number.isFinite(rule.priority) ? rule.priority : 80;
            const mode = rule.mode === 'overlay' ? 'overlay' : 'replace';
            const rateMs = Number.isFinite(rule.rateMs) ? rule.rateMs : undefined;

            const targets = rule.targets.filter((target) => VALID_TARGETS.has(target));
            const responses: EventResponse[] = targets.map((target) => ({
                applyTo: target,
                mode,
                intensity,
                durationMs,
                cooldownMs: 0,
                priority,
                color: primaryColor,
                altColor,
                rateMs,
                movingHeadMode: target === 'movingHead' ? rule.movingHeadMode : undefined,
            }));

            if (responses.length === 0) {
                continue;
            }

            events.push({
                type: 'lyric_keyword',
                confidence,
                timestamp,
                metadata: {
                    ruleId: rule.id,
                    ruleLabel: rule.label,
                    responses,
                },
            });
        }

        return events;
    }
}
