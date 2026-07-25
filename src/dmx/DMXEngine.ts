import * as fs from 'fs';
import * as path from 'path';

export interface DMXUniverseWriter {
    updateAllChannels(channels: { [channel: number]: number }): void;
}

interface DMXEngineConfig {
    minOnMs: number;
    minOffMs: number;
    maxStepPerFrame: number;
    frameIntervalMs: number;
    verbose: boolean;
}

interface ChannelState {
    value: number;
    lastChangeTime: number;
    lastNonZeroTime: number;
    lastZeroTime: number;
    lastUpdateTime: number;
}

interface ChannelProposal {
    value: number;
    sources: Set<string>;
}

interface StepClampDetail {
    channel: number;
    previous: number;
    desired: number;
    applied: number;
}

interface TransitionResult {
    value: number;
    preventedRapidOn: boolean;
    preventedRapidOff: boolean;
    stepClamped: boolean;
    clampedFrom?: number;
}

interface CommitResult {
    appliedChannels: { [channel: number]: number };
    preventedRapidOn: number;
    preventedRapidOff: number;
    stepClamps: number;
    stepClampDetails: StepClampDetail[];
}

const DEFAULT_CONFIG: DMXEngineConfig = {
    // CRITICAL FIX: Disable ON/OFF gating to allow smooth audio-reactive fading
    // Previous values (minOnMs=1200, minOffMs=900) caused rapid flash when crossing zero
    minOnMs: 0, // Allow instant on for smooth fades
    minOffMs: 0, // Allow instant off for smooth fades
    maxStepPerFrame: 48,
    frameIntervalMs: 50,
    verbose: Boolean(process.env.NODE_SHOW_DMX_ENGINE_VERBOSE === '1'),
};

interface DMXEngineOptions {
    configPath?: string;
    overrides?: Partial<DMXEngineConfig>;
}

export class DMXEngine {
    private readonly dmxController: DMXUniverseWriter;
    private readonly config: DMXEngineConfig;
    private readonly channelState: Map<number, ChannelState> = new Map();
    private stagedChannels: Map<number, ChannelProposal> = new Map();
    private immediateChannels: Set<number> = new Set();
    private lastCommitTime = 0;
    private lastCommitResult: CommitResult | null = null;
    private readonly suppressionTotals = {
        preventedRapidOn: 0,
        preventedRapidOff: 0,
        stepClamps: 0,
    };

    constructor(dmxController: DMXUniverseWriter, options: DMXEngineOptions = {}) {
        this.dmxController = dmxController;
        const resolvedPath = path.resolve(options.configPath ?? 'config/dmx_engine.json');
        const fileConfig = this.loadConfig(resolvedPath);
        this.config = {
            ...fileConfig,
            ...options.overrides,
            verbose: options.overrides?.verbose ?? fileConfig.verbose,
        };

        if (this.config.verbose) {
            console.log('DMXEngine: verbose logging enabled', {
                minOnMs: this.config.minOnMs,
                minOffMs: this.config.minOffMs,
                maxStepPerFrame: this.config.maxStepPerFrame,
                frameIntervalMs: this.config.frameIntervalMs,
            });
        }
    }

    public stageChannels(lightId: string, channels: { [channel: number]: number }, immediate?: Set<number>): void {
        for (const key of Object.keys(channels)) {
            const channel = Number(key);
            if (!Number.isInteger(channel) || channel < 1 || channel > 512) {
                continue;
            }
            const clampedValue = this.clampDMXValue(channels[channel]);
            const existing = this.stagedChannels.get(channel);
            if (existing) {
                existing.value = clampedValue;
                existing.sources.add(lightId);
            } else {
                this.stagedChannels.set(channel, {
                    value: clampedValue,
                    sources: new Set([lightId]),
                });
            }
        }

        if (immediate) {
            for (const channel of immediate) {
                this.immediateChannels.add(channel);
            }
        }
    }

    public commitFrame(now: number = Date.now()): CommitResult | null {
        if (this.stagedChannels.size === 0 && this.lastCommitResult) {
            return this.lastCommitResult;
        }

        const applied: { [channel: number]: number } = {};
        let preventedRapidOn = 0;
        let preventedRapidOff = 0;
        let stepClamps = 0;
        const stepClampDetails: StepClampDetail[] = [];

        const mergedChannels = new Set<number>();
        for (const channel of this.stagedChannels.keys()) {
            mergedChannels.add(channel);
        }

        for (const channel of this.channelState.keys()) {
            mergedChannels.add(channel);
        }

        for (const channel of mergedChannels) {
            const proposal = this.stagedChannels.get(channel);
            const desiredValue = proposal ? proposal.value : (this.channelState.get(channel)?.value ?? 0);
            const state = this.channelState.get(channel) ?? this.createInitialState(now);
            const previousValue = state.value;
            const isImmediate = this.immediateChannels.has(channel);

            const nextValue = this.evaluateTransition(state, desiredValue, now, isImmediate);

            if (nextValue.preventedRapidOn) {
                preventedRapidOn++;
            }
            if (nextValue.preventedRapidOff) {
                preventedRapidOff++;
            }
            if (nextValue.stepClamped) {
                stepClamps++;
                stepClampDetails.push({
                    channel,
                    previous: previousValue,
                    desired: nextValue.clampedFrom ?? desiredValue,
                    applied: nextValue.value,
                });
            }

            this.updateChannelState(channel, state, nextValue.value, now);
            if (this.config.verbose) {
                const becameActive = previousValue === 0 && nextValue.value > 0;
                const becameInactive = previousValue > 0 && nextValue.value === 0;
                const bigStep = Math.abs(nextValue.value - previousValue) >= this.config.maxStepPerFrame * 2;

                if (becameActive || becameInactive || bigStep) {
                    console.log(
                        `DMXEngine: channel ${channel} transition ${previousValue} -> ${nextValue.value}`,
                        becameActive ? '[ON]' : becameInactive ? '[OFF]' : `[Δ=${nextValue.value - previousValue}]`,
                    );
                }
            }
            const timeSinceLastUpdate = now - state.lastUpdateTime;
            if (nextValue.value !== previousValue || timeSinceLastUpdate > 1000) {
                if (nextValue.value > 0 || state.value > 0 || proposal) {
                    applied[channel] = nextValue.value;
                    state.lastUpdateTime = now;
                }
            }
        }

        if (Object.keys(applied).length > 0) {
            this.dmxController.updateAllChannels(applied);
        }

        const result: CommitResult = {
            appliedChannels: applied,
            preventedRapidOn,
            preventedRapidOff,
            stepClamps,
            stepClampDetails,
        };

        this.lastCommitTime = now;
        this.lastCommitResult = result;
        this.suppressionTotals.preventedRapidOn += preventedRapidOn;
        this.suppressionTotals.preventedRapidOff += preventedRapidOff;
        this.suppressionTotals.stepClamps += stepClamps;
        this.stagedChannels.clear();
        this.immediateChannels.clear();

        if (this.config.verbose && (preventedRapidOn > 0 || preventedRapidOff > 0 || stepClamps > 0)) {
            const summary = [] as string[];
            if (preventedRapidOn) summary.push(`blocked-on=${preventedRapidOn}`);
            if (preventedRapidOff) summary.push(`blocked-off=${preventedRapidOff}`);
            if (stepClamps) summary.push(`clamped=${stepClamps}`);
            console.log(`DMXEngine: frame protection ${summary.join(' ')}`);
        }

        return result;
    }

    public getLastCommitResult(): CommitResult | null {
        return this.lastCommitResult;
    }

    public getSuppressionTotals(): { preventedRapidOn: number; preventedRapidOff: number; stepClamps: number } {
        return { ...this.suppressionTotals };
    }

    public reset(): void {
        this.channelState.clear();
        this.stagedChannels.clear();
        this.lastCommitResult = null;
        this.lastCommitTime = 0;
        this.suppressionTotals.preventedRapidOn = 0;
        this.suppressionTotals.preventedRapidOff = 0;
        this.suppressionTotals.stepClamps = 0;
    }

    private loadConfig(configPath: string): DMXEngineConfig {
        try {
            if (fs.existsSync(configPath)) {
                const raw = fs.readFileSync(configPath, 'utf-8');
                const parsed = JSON.parse(raw) as Partial<DMXEngineConfig>;
                return {
                    ...DEFAULT_CONFIG,
                    ...parsed,
                    verbose: parsed.verbose ?? DEFAULT_CONFIG.verbose,
                };
            }
        } catch (error) {
            console.error(`DMXEngine: failed to load config from ${configPath}:`, error);
        }
        return { ...DEFAULT_CONFIG };
    }

    private evaluateTransition(
        state: ChannelState,
        desired: number,
        now: number,
        immediate: boolean,
    ): TransitionResult {
        const clampedDesired = this.clampDMXValue(desired);
        const isCurrentlyOn = state.value > 0;
        const wantsOn = clampedDesired > 0;

        if (!isCurrentlyOn && wantsOn) {
            const timeSinceOff = now - state.lastZeroTime;
            if (timeSinceOff < this.config.minOffMs) {
                return {
                    value: 0,
                    preventedRapidOn: true,
                    preventedRapidOff: false,
                    stepClamped: false,
                    clampedFrom: clampedDesired,
                };
            }
        }

        if (isCurrentlyOn && !wantsOn) {
            const timeSinceOn = now - state.lastNonZeroTime;
            if (timeSinceOn < this.config.minOnMs) {
                return {
                    value: state.value,
                    preventedRapidOn: false,
                    preventedRapidOff: true,
                    stepClamped: false,
                    clampedFrom: clampedDesired,
                };
            }
        }

        if (wantsOn) {
            if (immediate) {
                return {
                    value: clampedDesired,
                    preventedRapidOn: false,
                    preventedRapidOff: false,
                    stepClamped: false,
                    clampedFrom: clampedDesired,
                };
            }
            return this.applyStepClamp(state.value, clampedDesired);
        }

        return {
            value: clampedDesired,
            preventedRapidOn: false,
            preventedRapidOff: false,
            stepClamped: false,
            clampedFrom: clampedDesired,
        };
    }

    private applyStepClamp(current: number, desired: number): TransitionResult {
        const delta = desired - current;
        if (Math.abs(delta) > this.config.maxStepPerFrame) {
            const clamped = current + Math.sign(delta) * this.config.maxStepPerFrame;
            return {
                value: this.clampDMXValue(clamped),
                preventedRapidOn: false,
                preventedRapidOff: false,
                stepClamped: true,
                clampedFrom: desired,
            };
        }

        return {
            value: desired,
            preventedRapidOn: false,
            preventedRapidOff: false,
            stepClamped: false,
            clampedFrom: desired,
        };
    }

    private updateChannelState(channel: number, state: ChannelState, value: number, now: number): void {
        const previousValue = state.value;
        if (value !== previousValue) {
            state.value = value;
            state.lastChangeTime = now;
            if (value > 0) {
                state.lastNonZeroTime = now;
            } else {
                state.lastZeroTime = now;
            }
            this.channelState.set(channel, state);
        } else if (!this.channelState.has(channel)) {
            this.channelState.set(channel, state);
        }
    }

    private createInitialState(now: number): ChannelState {
        return {
            value: 0,
            lastChangeTime: now,
            lastNonZeroTime: now - this.config.minOnMs,
            lastZeroTime: now - this.config.minOffMs,
            lastUpdateTime: 0,
        };
    }

    private clampDMXValue(value: number): number {
        if (!Number.isFinite(value)) {
            return 0;
        }
        if (value < 0) return 0;
        if (value > 255) return 255;
        return Math.round(value);
    }
}
