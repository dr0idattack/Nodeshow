import { app, BrowserWindow, ipcMain, screen } from 'electron';
import * as path from 'path';
import * as fs from 'fs';
import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import * as readline from 'readline';
import * as os from 'os';
import { AudioEventDetector, type AudioEventType, type EventThresholds } from './audio/AudioEventDetector';
import { AudioService } from './services/AudioService';
import { LightShowService } from './services/LightShowService';
import { LyricKeywordService, type LyricKeywordConfig } from './services/LyricKeywordService';
import { VideoPlayerService } from './services/VideoPlayerService';
import { exportConfigToFile, getConfigValue, initializeDatabase, setConfigValue } from './db';

let audioService: AudioService | null = null;
let lightShowService: LightShowService | null = null;
let videoPlayerService: VideoPlayerService | null = null;
let audioEventDetector: AudioEventDetector | null = null;
let lyricKeywordService: LyricKeywordService | null = null;
let lyricRuntimeConfig: LyricSettingsConfig | null = null;
let activeSongLyricConfig: SongLyricConfigOverride | null = null;
let lyricProcess: ChildProcessWithoutNullStreams | null = null;
let lyricProcessReader: readline.Interface | null = null;
let lyricLastTranscript = '';
let lyricLastEmitTime = 0;
let lyricRecentWords: string[] = [];
const lyricRecentWindowSize = 8;
const lastUiEventLogTimes: Record<string, number> = {};
let lyricProcessConfigKey: string | null = null;
let lyricLastLoggedSnippet = '';
let lyricWhisperBuffer = '';
let lyricActiveProvider: 'macos_speech' | 'whisper_cpp' | null = null;
let lyricFallbackAttempted = false;
let dbInitError: string | null = null;

function summarizeTranscript(text: string, maxWords: number = 6): string {
    const words = text.split(/\s+/).filter((word) => word.length > 0);
    if (words.length <= maxWords) {
        return text;
    }
    return words.slice(-maxWords).join(' ');
}

function extractTranscriptSnippet(current: string, maxWords: number = 4): string {
    return summarizeTranscript(current, maxWords);
}

function updateLyricRecentWords(text: string): string {
    const words = text.split(/\s+/).filter((word) => word.length > 0);
    if (words.length === 0) {
        return lyricRecentWords.join(' ');
    }
    lyricRecentWords = lyricRecentWords.concat(words).slice(-lyricRecentWindowSize);
    return lyricRecentWords.join(' ');
}

function stripAnsi(input: string): string {
    return input.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '');
}

function extractWhisperText(line: string): string {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('###')) {
        return '';
    }
    if (trimmed === '[Start speaking]') {
        return '';
    }
    if (trimmed.startsWith('[') && trimmed.includes(']')) {
        const bracketIndex = trimmed.indexOf(']');
        const after = trimmed.slice(bracketIndex + 1).trim();
        return after;
    }
    return trimmed;
}

function handleLyricTranscript(text: string, confidence: number, isFinal: boolean): void {
    const now = Date.now();
    if (!text) {
        return;
    }
    if (confidence <= 0) {
        confidence = 1;
    }
    if (text === lyricLastTranscript && now - lyricLastEmitTime < 250) {
        return;
    }

    const matchText = updateLyricRecentWords(text);
    if (!matchText) {
        return;
    }
    const displayText = extractTranscriptSnippet(matchText);

    lyricLastTranscript = text;
    lyricLastEmitTime = now;

    if (!lyricKeywordService) {
        return;
    }
    const events = lyricKeywordService.processTranscript(matchText, confidence, now);
    if (events.length > 0) {
        lightShowService?.updateAudioEvents(events);
        const lastLogged = lastUiEventLogTimes.lyrics ?? 0;
        if (now - lastLogged > audioEventLogCooldownMs && displayText !== lyricLastLoggedSnippet) {
            console.log(`Lyric trigger: "${displayText}"`);
            if (mainWindow) {
                mainWindow.webContents.send('activity-log', {
                    message: `Lyric trigger: "${displayText}"`,
                    type: 'info',
                });
            }
            lastUiEventLogTimes.lyrics = now;
            lyricLastLoggedSnippet = displayText;
        }
    }
    const lastTranscriptLog = lastUiEventLogTimes.lyricsTranscript ?? 0;
    if (now - lastTranscriptLog > 2000 && displayText !== lyricLastLoggedSnippet) {
        console.log(`Heard lyric: "${displayText}"`);
        if (mainWindow) {
            mainWindow.webContents.send('activity-log', {
                message: `Heard lyric: "${displayText}"`,
                type: 'info',
            });
        }
        lastUiEventLogTimes.lyricsTranscript = now;
        lyricLastLoggedSnippet = displayText;
    }
    if (mainWindow) {
        mainWindow.webContents.send('lyrics-transcript', {
            text: matchText,
            confidence,
            isFinal,
        });
    }
}

type JsonConfig = Record<string, unknown>;
let visualizationWindow: BrowserWindow | null = null;
let mainWindow: BrowserWindow | null = null;
const envAudioIntelligenceSetting = process.env.NODE_SHOW_AUDIO_INTELLIGENCE;
const audioEventLogCooldownMs = 1500;
const lastAudioEventLogTimes: Record<string, number> = {};

function getSettingsConfig(appPath: string): JsonConfig | null {
    const settingsPath = path.join(appPath, 'config', 'settings.json');
    return getConfigValue('settings', settingsPath) as JsonConfig | null;
}

function getSongsConfig(appPath: string): JsonConfig | null {
    const songsPath = path.join(appPath, 'config', 'songs.json');
    return getConfigValue('songs', songsPath) as JsonConfig | null;
}

function getSongFingerprintsConfig(appPath: string): JsonConfig | null {
    const fingerprintsPath = path.join(appPath, 'config', 'song_fingerprints.json');
    return getConfigValue('song_fingerprints', fingerprintsPath) as JsonConfig | null;
}

function getDmxEngineConfig(appPath: string): JsonConfig | null {
    const dmxEnginePath = path.join(appPath, 'config', 'dmx_engine.json');
    return getConfigValue('dmx_engine', dmxEnginePath) as JsonConfig | null;
}

type AudioIntelligenceConfig = {
    enabled?: boolean;
    modelPath?: string;
    thresholds?: Partial<EventThresholds>;
    enabledEvents?: AudioEventType[];
    inferenceIntervalMs?: number;
};

type LyricSettingsConfig = Partial<LyricKeywordConfig> & {
    provider?: string;
    language?: string;
    modelPath?: string;
};

type SongLyricConfigOverride = {
    enabled?: boolean;
    minConfidence?: number;
    cooldownMs?: number;
    rules?: LyricKeywordConfig['rules'];
    rulesMode?: 'append' | 'replace';
};

const audioIntelligenceEventTypes: AudioEventType[] = [
    'siren',
    'vocal_start',
    'vocal_end',
    'bass_drop',
    'build_up',
    'applause',
    'impact',
    'silence',
    'genre_change',
];

function loadAudioIntelligenceConfig(appPath: string): AudioIntelligenceConfig | null {
    try {
        const settings = getSettingsConfig(appPath);
        if (!settings) {
            return null;
        }
        const aiConfig = (settings as Record<string, unknown>).audio_intelligence;
        if (!aiConfig || typeof aiConfig !== 'object') {
            return null;
        }
        const aiConfigRecord = aiConfig as Record<string, unknown>;

        const parsed: AudioIntelligenceConfig = {};

        if (typeof aiConfigRecord.enabled === 'boolean') {
            parsed.enabled = aiConfigRecord.enabled;
        }

        if (typeof aiConfigRecord.model_path === 'string' && aiConfigRecord.model_path.trim().length > 0) {
            const rawPath = aiConfigRecord.model_path.trim();
            parsed.modelPath = path.isAbsolute(rawPath) ? rawPath : path.resolve(appPath, rawPath);
        }

        if (
            typeof aiConfigRecord.inference_interval_ms === 'number' &&
            Number.isFinite(aiConfigRecord.inference_interval_ms)
        ) {
            parsed.inferenceIntervalMs = Math.max(100, aiConfigRecord.inference_interval_ms);
        }

        if (Array.isArray(aiConfigRecord.enabled_events)) {
            const allowed = new Set(audioIntelligenceEventTypes);
            parsed.enabledEvents = aiConfigRecord.enabled_events.filter(
                (event: unknown): event is AudioEventType =>
                    typeof event === 'string' && allowed.has(event as AudioEventType),
            );
        }

        if (aiConfigRecord.thresholds && typeof aiConfigRecord.thresholds === 'object') {
            const thresholds: Partial<EventThresholds> = {};
            const {
                siren_confidence,
                vocal_confidence,
                applause_confidence,
                impact_confidence,
                bass_drop_multiplier,
                build_up_duration,
                silence_threshold,
                silence_duration,
            } = aiConfigRecord.thresholds as Record<string, unknown>;

            if (typeof siren_confidence === 'number' && Number.isFinite(siren_confidence)) {
                thresholds.sirenConfidence = siren_confidence;
            }
            if (typeof vocal_confidence === 'number' && Number.isFinite(vocal_confidence)) {
                thresholds.vocalConfidence = vocal_confidence;
            }
            if (typeof applause_confidence === 'number' && Number.isFinite(applause_confidence)) {
                thresholds.applauseConfidence = applause_confidence;
            }
            if (typeof impact_confidence === 'number' && Number.isFinite(impact_confidence)) {
                thresholds.impactConfidence = impact_confidence;
            }
            if (typeof bass_drop_multiplier === 'number' && Number.isFinite(bass_drop_multiplier)) {
                thresholds.bassDropMultiplier = bass_drop_multiplier;
            }
            if (typeof build_up_duration === 'number' && Number.isFinite(build_up_duration)) {
                thresholds.buildUpDuration = build_up_duration;
            }
            if (typeof silence_threshold === 'number' && Number.isFinite(silence_threshold)) {
                thresholds.silenceThreshold = silence_threshold;
            }
            if (typeof silence_duration === 'number' && Number.isFinite(silence_duration)) {
                thresholds.silenceDuration = silence_duration;
            }

            if (Object.keys(thresholds).length > 0) {
                parsed.thresholds = thresholds;
            }
        }

        return parsed;
    } catch (error) {
        console.error('Main: Failed to load audio intelligence config:', error);
        return null;
    }
}

function parseNumber(value: unknown, fallback: number): number {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }
    return fallback;
}

function parseLyricKeywordRules(rawRules: unknown, idPrefix: string = ''): LyricKeywordConfig['rules'] {
    if (!Array.isArray(rawRules)) {
        return [];
    }

    const allowedTargets = new Set(['wash', 'par', 'movingHead', 'accent']);
    return rawRules
        .filter((rule: unknown): rule is Record<string, unknown> => !!rule && typeof rule === 'object')
        .map((rule, index) => {
            const fallbackId = `${idPrefix}rule_${index + 1}`;
            const idRaw = typeof rule.id === 'string' ? rule.id : fallbackId;
            const id = `${idPrefix}${idRaw.replace(/\s+/g, '_')}`;
            const label = typeof rule.label === 'string' ? rule.label : `Rule ${index + 1}`;
            const keywords = Array.isArray(rule.keywords)
                ? rule.keywords.filter((keyword: unknown): keyword is string => typeof keyword === 'string')
                : [];
            const targets = Array.isArray(rule.targets)
                ? rule.targets.filter(
                      (target: unknown): target is LyricKeywordConfig['rules'][number]['targets'][number] =>
                          typeof target === 'string' && allowedTargets.has(target),
                  )
                : [];
            const mode = rule.mode === 'overlay' ? 'overlay' : 'replace';
            const intensity = parseNumber(rule.intensity, 1);
            const durationMs = parseNumber(rule.duration_ms, parseNumber(rule.durationMs, 1500));
            const cooldownMs = parseNumber(rule.cooldown_ms, parseNumber(rule.cooldownMs, 1500));
            const priority = parseNumber(rule.priority, 80);
            const color = typeof rule.color === 'string' ? rule.color : '#ffffff';
            const altColor =
                typeof rule.alt_color === 'string'
                    ? rule.alt_color
                    : typeof rule.altColor === 'string'
                      ? rule.altColor
                      : undefined;
            const rateMs = parseNumber(rule.rate_ms, parseNumber(rule.rateMs, NaN));
            const movingHeadMode =
                rule.moving_head_mode === 'spotlight' || rule.moving_head_mode === 'siren'
                    ? rule.moving_head_mode
                    : rule.movingHeadMode === 'spotlight' || rule.movingHeadMode === 'siren'
                      ? rule.movingHeadMode
                      : undefined;

            return {
                id,
                label,
                keywords,
                targets,
                mode,
                intensity,
                durationMs,
                cooldownMs,
                priority,
                color,
                altColor,
                rateMs: Number.isFinite(rateMs) ? rateMs : undefined,
                movingHeadMode,
            };
        });
}

function buildBaseLyricKeywordConfig(config: LyricSettingsConfig | null): Partial<LyricKeywordConfig> {
    if (!config) {
        return {};
    }

    const result: Partial<LyricKeywordConfig> = {};
    if (typeof config.enabled === 'boolean') {
        result.enabled = config.enabled;
    }
    if (typeof config.minConfidence === 'number' && Number.isFinite(config.minConfidence)) {
        result.minConfidence = config.minConfidence;
    }
    if (typeof config.cooldownMs === 'number' && Number.isFinite(config.cooldownMs)) {
        result.cooldownMs = config.cooldownMs;
    }
    if (Array.isArray(config.rules)) {
        result.rules = config.rules;
    }
    return result;
}

function getSongLyricOverride(songConfig: unknown): SongLyricConfigOverride | null {
    if (!songConfig || typeof songConfig !== 'object') {
        return null;
    }

    const raw = songConfig as Record<string, unknown>;
    const override: SongLyricConfigOverride = {};

    if (typeof raw.lyric_triggers_enabled === 'boolean') {
        override.enabled = raw.lyric_triggers_enabled;
    }
    if (typeof raw.lyric_trigger_min_confidence === 'number' && Number.isFinite(raw.lyric_trigger_min_confidence)) {
        override.minConfidence = raw.lyric_trigger_min_confidence;
    } else if (typeof raw.lyricTriggerMinConfidence === 'number' && Number.isFinite(raw.lyricTriggerMinConfidence)) {
        override.minConfidence = raw.lyricTriggerMinConfidence;
    }

    if (typeof raw.lyric_trigger_cooldown_ms === 'number' && Number.isFinite(raw.lyric_trigger_cooldown_ms)) {
        override.cooldownMs = raw.lyric_trigger_cooldown_ms;
    } else if (typeof raw.lyricTriggerCooldownMs === 'number' && Number.isFinite(raw.lyricTriggerCooldownMs)) {
        override.cooldownMs = raw.lyricTriggerCooldownMs;
    }

    const songName = typeof raw.name === 'string' && raw.name.trim().length > 0 ? raw.name.trim() : 'song';
    const slug = songName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '');
    const idPrefix = slug.length > 0 ? `song_${slug}_` : 'song_';
    const parsedRules = parseLyricKeywordRules(raw.lyric_trigger_rules ?? raw.lyricTriggerRules, idPrefix);
    if (parsedRules.length > 0) {
        override.rules = parsedRules;
        if (typeof override.enabled !== 'boolean') {
            override.enabled = true;
        }
    }

    const rulesModeRaw = raw.lyric_trigger_rules_mode ?? raw.lyricTriggerRulesMode;
    if (rulesModeRaw === 'replace') {
        override.rulesMode = 'replace';
    } else if (rulesModeRaw === 'append') {
        override.rulesMode = 'append';
    }

    return Object.keys(override).length > 0 ? override : null;
}

function buildEffectiveLyricKeywordConfig(): Partial<LyricKeywordConfig> {
    const base = buildBaseLyricKeywordConfig(lyricRuntimeConfig);
    if (!activeSongLyricConfig) {
        return base;
    }

    const merged: Partial<LyricKeywordConfig> = { ...base };
    if (typeof activeSongLyricConfig.enabled === 'boolean') {
        merged.enabled = activeSongLyricConfig.enabled;
    }
    if (typeof activeSongLyricConfig.minConfidence === 'number') {
        merged.minConfidence = activeSongLyricConfig.minConfidence;
    }
    if (typeof activeSongLyricConfig.cooldownMs === 'number') {
        merged.cooldownMs = activeSongLyricConfig.cooldownMs;
    }
    if (Array.isArray(activeSongLyricConfig.rules)) {
        const baseRules = Array.isArray(base.rules) ? base.rules : [];
        merged.rules =
            activeSongLyricConfig.rulesMode === 'replace'
                ? activeSongLyricConfig.rules
                : baseRules.concat(activeSongLyricConfig.rules);
    }

    return merged;
}

function refreshLyricKeywordService(): void {
    updateLyricKeywordService(buildEffectiveLyricKeywordConfig());
}

function loadLyricKeywordConfig(appPath: string): LyricSettingsConfig | null {
    try {
        const settings = getSettingsConfig(appPath);
        if (!settings) {
            return null;
        }
        const rawConfig = (settings as Record<string, unknown>).lyrics_intelligence;
        if (!rawConfig || typeof rawConfig !== 'object') {
            return null;
        }
        const rawConfigRecord = rawConfig as Record<string, unknown>;

        const config: LyricSettingsConfig = {};

        if (typeof rawConfigRecord.enabled === 'boolean') {
            config.enabled = rawConfigRecord.enabled;
        }
        if (typeof rawConfigRecord.provider === 'string') {
            config.provider = rawConfigRecord.provider;
        }
        if (typeof rawConfigRecord.language === 'string') {
            config.language = rawConfigRecord.language;
        }
        if (typeof rawConfigRecord.model_path === 'string') {
            config.modelPath = rawConfigRecord.model_path;
        }
        if (typeof rawConfigRecord.min_confidence === 'number') {
            config.minConfidence = rawConfigRecord.min_confidence;
        }
        if (typeof rawConfigRecord.cooldown_ms === 'number') {
            config.cooldownMs = rawConfigRecord.cooldown_ms;
        }

        if (Array.isArray(rawConfigRecord.rules)) {
            config.rules = parseLyricKeywordRules(rawConfigRecord.rules);
        }

        return config;
    } catch (error) {
        console.error('Main: Failed to load lyric keyword config:', error);
        return null;
    }
}

function updateLyricKeywordService(config: Partial<LyricKeywordConfig> | null): void {
    if (!config) {
        return;
    }

    if (!lyricKeywordService) {
        lyricKeywordService = new LyricKeywordService(config);
        return;
    }

    lyricKeywordService.updateConfig(config);
}

function stopLyricProcess(): void {
    if (lyricProcessReader) {
        lyricProcessReader.close();
        lyricProcessReader = null;
    }
    if (lyricProcess) {
        console.warn(
            `Main: Stopping ${lyricActiveProvider ?? 'lyric'} listener (pid=${lyricProcess.pid ?? 'unknown'})`,
        );
        lyricProcess.kill();
        lyricProcess = null;
    }
    lyricRecentWords = [];
    lyricLastTranscript = '';
    lyricLastLoggedSnippet = '';
    lyricWhisperBuffer = '';
    lyricActiveProvider = null;
    lyricProcessConfigKey = null;
}

function startMacosSpeechProcess(config: LyricSettingsConfig): boolean {
    if (process.platform !== 'darwin') {
        console.warn('Main: macos_speech provider is only supported on macOS.');
        return false;
    }

    const binaryPath = path.join(app.getAppPath(), 'tools', 'macos-speech', 'macos-speech-listener');
    if (!fs.existsSync(binaryPath)) {
        console.warn(`Main: macos-speech listener not found at ${binaryPath}`);
        return false;
    }

    const locale = config.language && config.language.trim().length > 0 ? config.language.trim() : 'en-US';
    const configKey = `macos_speech:${locale}`;
    if (lyricProcess && lyricProcessConfigKey === configKey) {
        return true;
    }

    stopLyricProcess();

    console.log(`Main: Starting macos-speech listener (locale=${locale})`);
    lyricProcess = spawn(binaryPath, ['--locale', locale], {
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    lyricActiveProvider = 'macos_speech';
    lyricProcessConfigKey = configKey;

    if (mainWindow) {
        mainWindow.webContents.send('activity-log', {
            message: `Lyric STT started (macOS, ${locale})`,
            type: 'info',
        });
    }

    lyricProcessReader = readline.createInterface({ input: lyricProcess.stdout });
    lyricProcessReader.on('line', (line) => {
        let text = line.trim();
        let confidence = 1;
        let isFinal = false;

        if (!text) {
            return;
        }

        if (text.startsWith('{')) {
            try {
                const parsed = JSON.parse(text) as { text?: string; confidence?: number; isFinal?: boolean };
                if (typeof parsed.text === 'string') {
                    text = parsed.text.trim();
                }
                if (typeof parsed.confidence === 'number') {
                    confidence = parsed.confidence;
                }
                if (typeof parsed.isFinal === 'boolean') {
                    isFinal = parsed.isFinal;
                }
            } catch {
                // Keep raw text if JSON parse fails
            }
        }

        handleLyricTranscript(text, confidence, isFinal);
    });

    lyricProcess.stderr.on('data', (chunk) => {
        const message = chunk.toString().trim();
        if (message.length > 0) {
            const logType = classifyLyricStderr(message);
            const prefix = logType === 'warning' ? 'macos-speech' : 'macos-speech';
            if (logType === 'warning') {
                console.warn(`${prefix}: ${message}`);
            } else {
                console.log(`${prefix}: ${message}`);
            }
            if (mainWindow) {
                mainWindow.webContents.send('activity-log', {
                    message: `Lyric STT: ${message}`,
                    type: logType,
                });
            }
        }
    });

    lyricProcess.on('error', (error) => {
        console.error('Main: Failed to spawn macos-speech listener:', error);
        if (mainWindow) {
            mainWindow.webContents.send('activity-log', {
                message: `Lyric STT spawn failed: ${error.message}`,
                type: 'warning',
            });
        }
    });

    lyricProcess.on('exit', (code, signal) => {
        console.warn(`Main: macos-speech listener exited (code=${code ?? 'unknown'} signal=${signal ?? 'none'})`);
        if (mainWindow) {
            mainWindow.webContents.send('activity-log', {
                message: `Lyric STT stopped (code=${code ?? 'unknown'} signal=${signal ?? 'none'})`,
                type: 'warning',
            });
        }
        stopLyricProcess();
    });

    return true;
}

function startWhisperCppProcess(config: LyricSettingsConfig): boolean {
    const modelPath = config.modelPath?.trim();
    if (!modelPath) {
        console.warn('Main: whisper.cpp requires a model path (lyrics_intelligence.model_path).');
        return false;
    }

    const resolvedModelPath = path.isAbsolute(modelPath) ? modelPath : path.join(app.getAppPath(), modelPath);
    if (!fs.existsSync(resolvedModelPath)) {
        console.warn(`Main: whisper.cpp model not found at ${resolvedModelPath}`);
        return false;
    }

    const binaryPath = path.join(app.getAppPath(), 'tools', 'whisper.cpp', 'build', 'bin', 'whisper-stream');
    if (!fs.existsSync(binaryPath)) {
        console.warn(`Main: whisper.cpp listener not found at ${binaryPath}`);
        return false;
    }

    const language = config.language && config.language.trim().length > 0 ? config.language.trim() : 'en';
    const configKey = `whisper_cpp:${language}:${resolvedModelPath}`;
    if (lyricProcess && lyricProcessConfigKey === configKey) {
        return true;
    }

    stopLyricProcess();

    const cpuCount = os.cpus()?.length ?? 4;
    const threadCount = Math.min(8, Math.max(2, cpuCount - 1));
    const args = [
        '--model',
        resolvedModelPath,
        '--language',
        language,
        '--threads',
        String(threadCount),
        '--step',
        '500',
        '--length',
        '5000',
        '--keep',
        '200',
    ];

    console.log(`Main: Starting whisper.cpp listener (model=${resolvedModelPath}, lang=${language})`);
    lyricProcess = spawn(binaryPath, args, {
        stdio: ['ignore', 'pipe', 'pipe'],
    });
    lyricActiveProvider = 'whisper_cpp';
    lyricProcessConfigKey = configKey;

    if (mainWindow) {
        mainWindow.webContents.send('activity-log', {
            message: `Lyric STT started (whisper.cpp, ${language})`,
            type: 'info',
        });
    }

    lyricProcess.stdout.on('data', (chunk) => {
        const output = stripAnsi(chunk.toString()).replace(/\r/g, '\n');
        lyricWhisperBuffer += output;
        if (lyricWhisperBuffer.length > 8000) {
            lyricWhisperBuffer = lyricWhisperBuffer.slice(-8000);
        }
        const lines = lyricWhisperBuffer.split('\n');
        lyricWhisperBuffer = lines.pop() ?? '';
        for (const line of lines) {
            const text = extractWhisperText(line);
            if (!text) {
                continue;
            }
            handleLyricTranscript(text, 1, true);
        }
    });

    lyricProcess.stderr.on('data', (chunk) => {
        const message = chunk.toString().trim();
        if (message.length > 0) {
            const logType = classifyLyricStderr(message);
            if (logType === 'warning') {
                console.warn(`whisper.cpp: ${message}`);
            } else {
                console.log(`whisper.cpp: ${message}`);
            }
            if (mainWindow) {
                mainWindow.webContents.send('activity-log', {
                    message: `Lyric STT: ${message}`,
                    type: logType,
                });
            }
        }
    });

    lyricProcess.on('error', (error) => {
        console.error('Main: Failed to spawn whisper.cpp listener:', error);
        if (mainWindow) {
            mainWindow.webContents.send('activity-log', {
                message: `Lyric STT spawn failed: ${error.message}`,
                type: 'warning',
            });
        }
    });

    lyricProcess.on('exit', (code, signal) => {
        console.warn(`Main: whisper.cpp listener exited (code=${code ?? 'unknown'} signal=${signal ?? 'none'})`);
        if (mainWindow) {
            mainWindow.webContents.send('activity-log', {
                message: `Lyric STT stopped (code=${code ?? 'unknown'} signal=${signal ?? 'none'})`,
                type: 'warning',
            });
        }
        stopLyricProcess();
        if (!lyricFallbackAttempted) {
            lyricFallbackAttempted = true;
            console.warn('Main: whisper.cpp stopped; falling back to macOS speech.');
            startMacosSpeechProcess(config);
        }
    });

    return true;
}

function classifyLyricStderr(message: string): 'info' | 'warning' {
    const lowered = message.toLowerCase();
    if (
        lowered.includes('error') ||
        lowered.includes('failed') ||
        lowered.includes('denied') ||
        lowered.includes('not authorized') ||
        lowered.includes('permission') ||
        lowered.includes('missing') ||
        lowered.includes('cannot') ||
        lowered.includes("can't") ||
        lowered.includes('could not')
    ) {
        return 'warning';
    }

    if (lowered.includes('authorization status')) {
        const match = lowered.match(/authorization status:\s*(\d+)/);
        if (match && match[1]) {
            const status = Number(match[1]);
            if (Number.isFinite(status) && status !== 3) {
                return 'warning';
            }
        }
    }

    return 'info';
}

function startLyricProcess(config: LyricSettingsConfig | null): void {
    if (!config) {
        return;
    }
    lyricFallbackAttempted = false;
    if (config.enabled === false) {
        if (lyricProcess) {
            console.warn('Main: Lyric STT disabled by config; stopping listener.');
        }
        stopLyricProcess();
        return;
    }
    if (config.provider && config.provider !== 'whisper_cpp' && config.provider !== 'macos_speech') {
        console.warn(`Main: Lyric STT provider "${config.provider}" is not supported; using macOS speech.`);
    }
    const provider =
        config.provider === 'whisper_cpp' || config.provider === 'macos_speech' ? config.provider : 'macos_speech';

    if (provider === 'whisper_cpp') {
        if (startWhisperCppProcess(config)) {
            return;
        }
        if (!lyricFallbackAttempted) {
            lyricFallbackAttempted = true;
            console.warn('Main: whisper.cpp unavailable; falling back to macOS speech.');
        }
        startMacosSpeechProcess(config);
        return;
    }

    startMacosSpeechProcess(config);
}

function resolveAudioIntelligenceEnabled(config: AudioIntelligenceConfig | null): boolean {
    if (envAudioIntelligenceSetting === '1') {
        return true;
    }
    if (envAudioIntelligenceSetting === '0') {
        return false;
    }
    return config?.enabled ?? false;
}

function createWindow() {
    const preloadPath = path.join(__dirname, 'preload.js');

    mainWindow = new BrowserWindow({
        width: 1500,
        height: 1000,
        minWidth: 1300,
        minHeight: 800,
        title: 'NodeShow - Professional Light Show Control',
        titleBarStyle: 'default',
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: preloadPath,
            webSecurity: false,
            allowRunningInsecureContent: true,
            experimentalFeatures: true,
        },
        show: false,
    });

    mainWindow.loadFile('index.html').catch((error) => {
        console.error('Main: Failed to load index.html:', error);
    });

    mainWindow.once('ready-to-show', async () => {
        mainWindow.show();
        if (!app.isPackaged && process.env.NODE_SHOW_DEVTOOLS === '1') {
            mainWindow.webContents.openDevTools();
        }

        audioService = new AudioService(mainWindow);
        lightShowService = new LightShowService();
        lightShowService.start();
        videoPlayerService = new VideoPlayerService();

        const aiConfig = loadAudioIntelligenceConfig(app.getAppPath());
        const aiEnabled = resolveAudioIntelligenceEnabled(aiConfig);
        if (aiEnabled) {
            const modelPath = process.env.NODE_SHOW_YAMNET_MODEL_URL || aiConfig?.modelPath;
            if (!modelPath) {
                console.error(
                    'Main: Audio intelligence enabled but no model path configured (NODE_SHOW_YAMNET_MODEL_URL or settings.json audio_intelligence.model_path).',
                );
            } else {
                audioEventDetector = new AudioEventDetector({
                    modelPath,
                    thresholds: aiConfig?.thresholds,
                    enabledEvents: aiConfig?.enabledEvents,
                    inferenceIntervalMs: aiConfig?.inferenceIntervalMs,
                });
                try {
                    await audioEventDetector.initialize();
                } catch (error) {
                    console.error('Main: Failed to initialize audio event detector:', error);
                    audioEventDetector = null;
                }
            }
        }

        const lyricConfig = loadLyricKeywordConfig(app.getAppPath());
        if (lyricConfig) {
            lyricRuntimeConfig = lyricConfig;
            lyricKeywordService = new LyricKeywordService(buildEffectiveLyricKeywordConfig());
            startLyricProcess(lyricConfig);
        }

        if (dbInitError && mainWindow) {
            mainWindow.webContents.send('activity-log', {
                message: `SQLite unavailable: ${dbInitError}. Run "npm run db:rebuild" to rebuild native modules.`,
                type: 'warning',
            });
        }
    });

    mainWindow.on('close', () => {
        if (audioService) {
            audioService.cleanup();
            audioService = null;
        }

        if (lightShowService) {
            lightShowService.stop();
            lightShowService = null;
        }

        if (videoPlayerService) {
            videoPlayerService.stop();
            videoPlayerService = null;
        }

        if (audioEventDetector) {
            audioEventDetector.dispose();
            audioEventDetector = null;
        }

        if (lyricKeywordService) {
            lyricKeywordService = null;
        }
        lyricRuntimeConfig = null;
        stopLyricProcess();

        if (visualizationWindow) {
            visualizationWindow.destroy();
            visualizationWindow = null;
        }
    });

    // Handle window closed
    mainWindow.on('closed', () => {
        // Dereference the window object
        mainWindow = null;

        // Quit the application
        app.quit();
    });
}

// This method will be called when Electron has finished initialization
app.whenReady().then(async () => {
    // Intercept console.log to filter out DMX buffer messages
    const originalWrite = process.stdout.write;
    process.stdout.write = ((...args: unknown[]) => {
        const message = args[0];
        if (typeof message === 'string' && message.startsWith('<Buffer')) {
            return true; // Suppress the message
        }
        return originalWrite.apply(process.stdout, args as Parameters<typeof originalWrite>);
    }) as typeof process.stdout.write;

    try {
        initializeDatabase(app.getAppPath());
        const dmxEngineConfig = getDmxEngineConfig(app.getAppPath());
        if (dmxEngineConfig) {
            const dmxEnginePath = path.join(app.getAppPath(), 'config', 'dmx_engine.json');
            exportConfigToFile(dmxEnginePath, dmxEngineConfig);
        }
    } catch (error) {
        dbInitError = error instanceof Error ? error.message : String(error);
        console.error('Main: Failed to initialize database:', error);
    }

    createWindow();
});

app.on('window-all-closed', () => {
    // Cleanup AudioService
    if (audioService) {
        audioService.cleanup();
        audioService = null;
    }

    // Stop LightShowService
    if (lightShowService) {
        lightShowService.stop();
        lightShowService = null;
    }

    // Stop VideoPlayerService
    if (videoPlayerService) {
        videoPlayerService.stop();
        videoPlayerService = null;
    }

    if (audioEventDetector) {
        audioEventDetector.dispose();
        audioEventDetector = null;
    }

    // Always quit the application when all windows are closed
    app.quit();
});

app.on('before-quit', () => {
    if (videoPlayerService) {
        videoPlayerService.stop();
    }
});

app.on('activate', () => {
    // On macOS re-create window when dock icon is clicked
    if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
    }
});

function createVisualizationWindow() {
    const displays = screen.getAllDisplays();
    const primaryDisplay = screen.getPrimaryDisplay();
    let targetDisplay = displays.find((display) => display.id !== primaryDisplay.id);

    if (!targetDisplay) {
        targetDisplay = primaryDisplay;
    }

    const { x, y, width, height } = targetDisplay.bounds;

    visualizationWindow = new BrowserWindow({
        x: x,
        y: y,
        width: width,
        height: height,
        fullscreen: true,
        frame: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        webPreferences: {
            nodeIntegration: false,
            contextIsolation: true,
            preload: path.join(__dirname, 'preload.js'),
            webSecurity: false,
            allowRunningInsecureContent: true,
            experimentalFeatures: true,
        },
    });

    visualizationWindow.loadFile('visualization.html').catch((error) => {
        console.error('Main: Failed to load visualization.html:', error);
    });

    visualizationWindow.on('closed', () => {
        visualizationWindow = null;
    });

    return visualizationWindow;
}

app.on('web-contents-created', (event, contents) => {
    contents.session.setPermissionRequestHandler((webContents, permission, callback) => {
        callback(permission === 'media');
    });
});

// Handle IPC communications for backend integration
ipcMain.handle('get-audio-data', async () => {
    // This will be implemented to get real-time audio data
    return { level: 0, bands: { bass: 0, mid: 0, treble: 0 } };
});

ipcMain.on('audio-data-from-renderer', (event, audioData) => {
    let visualizationSnapshot = null;
    // Apply conservative audio gain boost (2x amplification)
    const gainBoost = 2;

    // Reduced debug logging - audio data received

    if (lightShowService && audioData) {
        const musicData = {
            tempo: audioData.tempo || 120,
            energy: Math.min(1, (audioData.energy || audioData.current_level || 0) * gainBoost),
            frequencies: {
                bass: Math.min(1, (audioData.frequencies?.bass || audioData.bass || 0) * gainBoost),
                mid: Math.min(1, (audioData.frequencies?.mid || audioData.mid || 0) * gainBoost),
                treble: Math.min(1, (audioData.frequencies?.treble || audioData.treble || 0) * gainBoost),
            },
            beat_detected: audioData.beat_detected || audioData.beat || false,
            confidence: audioData.confidence || 0,
            current_level: audioData.current_level || audioData.level || 0,
        };

        lightShowService.updateAudioData(musicData);
        visualizationSnapshot = lightShowService.getVisualizationSnapshot();

        if (audioEventDetector && audioData?.time_data) {
            const timeData = audioData.time_data as ArrayLike<number>;
            const samples = AudioEventDetector.decodeTimeData(timeData);
            const sampleRate = audioData.sample_rate ?? 44100;
            audioEventDetector
                .processFrame({
                    samples,
                    sampleRate,
                    timestamp: Date.now(),
                    energy: musicData.energy,
                    frequencies: musicData.frequencies,
                })
                .then((events) => {
                    if (events.length > 0 && lightShowService) {
                        lightShowService.updateAudioEvents(events);
                        const now = Date.now();
                        for (const detectedEvent of events) {
                            const lastLogged = lastAudioEventLogTimes[detectedEvent.type] ?? 0;
                            if (now - lastLogged < audioEventLogCooldownMs) {
                                continue;
                            }
                            lastAudioEventLogTimes[detectedEvent.type] = now;
                            if (mainWindow) {
                                const label = detectedEvent.type.replace(/_/g, ' ');
                                mainWindow.webContents.send('activity-log', {
                                    message: `AI trigger: ${label}`,
                                    type: 'info',
                                });
                            }
                            console.log(
                                `[AI EVENT] type=${detectedEvent.type} confidence=${detectedEvent.confidence.toFixed(2)}`,
                            );
                        }
                    }
                })
                .catch((error) => {
                    console.error('Main: Audio event detection failed:', error);
                });
        }
    }

    if (visualizationWindow && audioData) {
        const frequencyData = audioData.frequencies || {};
        const audioPayload = {
            level: Math.min(1, (audioData.current_level ?? audioData.level ?? 0) * gainBoost),
            bass: Math.min(1, (frequencyData.bass ?? audioData.bass ?? 0) * gainBoost),
            mid: Math.min(1, (frequencyData.mid ?? audioData.mid ?? 0) * gainBoost),
            treble: Math.min(1, (frequencyData.treble ?? audioData.treble ?? 0) * gainBoost),
            beat: audioData.beat_detected ?? audioData.beat ?? false,
            tempo: audioData.tempo ?? 120,
            energy: Math.min(1, (audioData.energy ?? audioData.current_level ?? 0) * gainBoost),
            confidence: audioData.confidence ?? 0,
        };

        if (!visualizationWindow.isDestroyed()) {
            visualizationWindow.webContents.send('audio-data-update', {
                audio: audioPayload,
                visualization: visualizationSnapshot,
            });
        }
    }
});

ipcMain.handle('set-lighting-effect', async (_event, _effectName) => {
    return { success: true };
});

ipcMain.handle('set-reactivity-mode', async (_event, _mode) => {
    return { success: true };
});

ipcMain.handle('create-visualization-window', async () => {
    try {
        if (!visualizationWindow) {
            createVisualizationWindow();
            return { success: true, message: 'Visualization window created' };
        } else {
            return { success: false, message: 'Visualization window already exists' };
        }
    } catch (error) {
        console.error('Failed to create visualization window:', error);
        return { success: false, message: error.message };
    }
});

ipcMain.handle('close-visualization-window', async () => {
    try {
        if (visualizationWindow) {
            visualizationWindow.close();
            visualizationWindow = null;
            return { success: true, message: 'Visualization window closed' };
        } else {
            return { success: false, message: 'No visualization window to close' };
        }
    } catch (error) {
        console.error('Failed to close visualization window:', error);
        return { success: false, message: error.message };
    }
});

ipcMain.handle('toggle-visualization-window', async () => {
    try {
        if (visualizationWindow) {
            visualizationWindow.close();
            visualizationWindow = null;
            return { success: true, message: 'Visualization window closed' };
        } else {
            createVisualizationWindow();
            return { success: true, message: 'Visualization window created' };
        }
    } catch (error) {
        console.error('Failed to toggle visualization window:', error);
        return { success: false, message: error.message };
    }
});

ipcMain.handle('set-visualization-mode', async (event, mode) => {
    try {
        if (visualizationWindow) {
            visualizationWindow.webContents.send('set-visualization-mode', mode);
            return { success: true, message: `Visualization mode set to ${mode}` };
        } else {
            return { success: false, message: 'No visualization window available' };
        }
    } catch (error) {
        console.error('Failed to set visualization mode:', error);
        return { success: false, message: error.message };
    }
});

ipcMain.handle('audio-service-get-diagnostics', async () => {
    return audioService?.getDiagnostics();
});

ipcMain.handle('get-songs-config', async () => {
    return getSongsConfig(app.getAppPath());
});

ipcMain.handle('get-song-fingerprints', async () => {
    return getSongFingerprintsConfig(app.getAppPath());
});

ipcMain.handle('save-songs-config', async (event, songsConfig) => {
    const songsPath = path.join(app.getAppPath(), 'config', 'songs.json');
    setConfigValue('songs', songsConfig);
    exportConfigToFile(songsPath, songsConfig);
    return { success: true };
});

ipcMain.handle('light-show-start', async () => {
    lightShowService?.start();
    return { success: true };
});

ipcMain.handle('light-show-stop', async () => {
    lightShowService?.stop();
    return { success: true };
});

ipcMain.handle('light-show-set-effect', async (event, effectName) => {
    lightShowService?.setEffect(effectName);
    return { success: true };
});

ipcMain.handle('light-show-set-song-config', async (event, songConfig) => {
    lightShowService?.updateSongConfig(songConfig);
    activeSongLyricConfig = getSongLyricOverride(songConfig);
    refreshLyricKeywordService();
    return { success: true };
});

ipcMain.handle('light-show-set-silence-settings', async (event, threshold: number, durationSeconds: number) => {
    lightShowService?.setSilenceSettings(threshold, durationSeconds);
    return { success: true };
});

ipcMain.handle('light-show-reload-lights-config', async (event, configPath?: string) => {
    lightShowService?.reloadLightsConfig(configPath);
    return { success: true };
});

ipcMain.handle('light-show-set-video-color', async (event, color: { r: number; g: number; b: number } | null) => {
    lightShowService?.setVideoSampleColor(color);
    return { success: true };
});

ipcMain.handle(
    'light-show-set-video-settings',
    async (event, settings: { brightness?: number; smoothing?: number } | null) => {
        if (settings && typeof settings.brightness === 'number') {
            lightShowService?.setVideoModeBrightness(settings.brightness);
        }
        if (settings && typeof settings.smoothing === 'number') {
            lightShowService?.setVideoModeSmoothing(settings.smoothing);
        }
        return { success: true };
    },
);

ipcMain.handle('moving-head-set-pattern', async (event, pattern) => {
    lightShowService?.setMovingHeadPattern(pattern);
    return { success: true };
});

ipcMain.handle('moving-head-set-speed', async (event, speed) => {
    lightShowService?.setMovingHeadSpeed(speed);
    return { success: true };
});

ipcMain.handle('moving-head-get-pattern', async () => {
    return lightShowService?.getMovingHeadPattern() || 'sweep';
});

ipcMain.handle('moving-head-get-speed', async () => {
    return lightShowService?.getMovingHeadSpeed() || 1.0;
});

ipcMain.handle('moving-head-set-dimmer', async (event, level) => {
    lightShowService?.setMovingHeadDimmer(level);
    return { success: true };
});

ipcMain.handle('moving-head-get-dimmer', async () => {
    return lightShowService?.getMovingHeadDimmer() || 0.2;
});

ipcMain.handle('video-play', async (event, videoPath, fullscreenDisplay) => {
    return videoPlayerService?.playVideo(videoPath, fullscreenDisplay);
});

ipcMain.handle('video-stop', async () => {
    videoPlayerService?.stop();
    return { success: true };
});

ipcMain.handle('get-settings-config', async () => {
    return getSettingsConfig(app.getAppPath());
});

ipcMain.handle('get-lights-config', async (event, configPath?: string) => {
    const resolvedPath =
        configPath && typeof configPath === 'string'
            ? path.isAbsolute(configPath)
                ? configPath
                : path.join(app.getAppPath(), configPath)
            : path.join(app.getAppPath(), 'config', 'lights.json');
    if (fs.existsSync(resolvedPath)) {
        const data = fs.readFileSync(resolvedPath, 'utf8');
        return JSON.parse(data);
    }
    return { lights: {} };
});

ipcMain.handle('save-lights-config', async (event, configPath: string | undefined, lightsConfig: unknown) => {
    const resolvedPath =
        configPath && typeof configPath === 'string'
            ? path.isAbsolute(configPath)
                ? configPath
                : path.join(app.getAppPath(), configPath)
            : path.join(app.getAppPath(), 'config', 'lights.json');
    const configDir = path.dirname(resolvedPath);
    if (!fs.existsSync(configDir)) {
        fs.mkdirSync(configDir, { recursive: true });
    }
    fs.writeFileSync(resolvedPath, JSON.stringify(lightsConfig, null, 2));
    return { success: true, path: resolvedPath };
});

ipcMain.handle('save-settings-config', async (event, settingsConfig) => {
    const settingsPath = path.join(app.getAppPath(), 'config', 'settings.json');
    setConfigValue('settings', settingsConfig);
    exportConfigToFile(settingsPath, settingsConfig);
    return { success: true };
});

ipcMain.handle('lyrics-update-config', async (event, config: LyricSettingsConfig) => {
    lyricRuntimeConfig = { ...(lyricRuntimeConfig ?? {}), ...(config ?? {}) };
    console.log('Main: Lyric config update:', lyricRuntimeConfig);
    refreshLyricKeywordService();
    startLyricProcess(lyricRuntimeConfig);
    return { success: true };
});

ipcMain.on('lyrics-transcript', (event, payload: { text?: string; confidence?: number } | string) => {
    const text = typeof payload === 'string' ? payload : payload?.text;
    if (!text || !lyricKeywordService) {
        return;
    }

    const confidence = typeof payload === 'string' ? 1 : (payload?.confidence ?? 1);
    const events = lyricKeywordService.processTranscript(text, confidence);
    if (events.length > 0) {
        lightShowService?.updateAudioEvents(events);
    }
});

ipcMain.handle('get-app-path', async () => {
    return app.getAppPath();
});
