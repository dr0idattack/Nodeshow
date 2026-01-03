import * as fs from 'fs';
import * as path from 'path';
import DMX from 'dmx';
import { SerialDMXDriver } from './SerialDMXDriver';

// Type definitions
interface LightChannel {
    red: number;
    green: number;
    blue: number;
    dimmer?: number;
    pan?: number;
    pan_fine?: number;
    tilt?: number;
    tilt_fine?: number;
    strobe?: number;
    mode?: number;
    mode_speed?: number;
    programs?: number;
    speed?: number;
}

interface Light {
    name: string;
    address: number;
    channels: LightChannel;
    max_intensity?: number;
    dimmer_cap?: number;
    type?: string;
    pan_invert?: boolean;
    tilt_invert?: boolean;
    steady_hold_ms?: number;
}

interface LightsConfig {
    lights: { [id: string]: Light };
}

export class DMXController {
    private simulate: boolean;
    private port: string;
    private dmx: DMX;
    private universe: any;
    private universeName: string = '';
    private serialDMX: SerialDMXDriver | null = null;
    private lightsConfig: LightsConfig;
    private verboseLogging: boolean;
    private writeDebugEnabled: boolean;
    private lastWriteTimestamp = 0;
    private writeSequence = 0;
    private lastChannelSnapshot: Uint8Array = new Uint8Array(513);

    constructor(simulate: boolean = false, port: string = '/dev/tty.usbserial-AG0JNKVJ') {
        this.simulate = simulate;
        this.port = port;
        this.dmx = new DMX();
        this.lightsConfig = { lights: {} };
        this.verboseLogging = Boolean(process.env.NODE_SHOW_DMX_DEBUG === '1' || this.simulate);
        this.writeDebugEnabled = Boolean(process.env.NODE_SHOW_DMX_WRITE_DEBUG === '1');
        this.lastChannelSnapshot.fill(0);

        this.loadLightsConfig();
        // Fire and forget async connection
        this.connectHardware().catch((error) => {
            console.error('DMX: Hardware connection failed:', error);
        });
    }

    private debugLog(...args: any[]): void {
        if (this.verboseLogging) {
            console.log(...args);
        }
    }

    private async connectHardware(): Promise<void> {
        try {
            // Try the dmx library's enttec-open-usb-dmx driver first
            // This handles DMX break timing properly for FTDI-based adapters
            this.debugLog(`DMX: Connecting to ${this.port} via enttec-open-usb-dmx driver`);
            this.universeName = 'production';
            this.universe = this.dmx.addUniverse(this.universeName, 'enttec-open-usb-dmx', this.port);
            this.debugLog(`DMX: Connected to hardware via enttec-open-usb-dmx driver`);
            // Don't use custom SerialDMX driver when using dmx library driver
            this.serialDMX = null;
        } catch (error) {
            console.error(`DMX: enttec-open-usb-dmx connection failed:`, error);
            // Try fallback to custom SerialDMX driver
            try {
                this.debugLog(`DMX: Trying custom SerialDMX driver...`);
                this.serialDMX = new SerialDMXDriver(this.port);
                await this.serialDMX.connect();
                this.debugLog(`DMX: Connected to hardware via custom SerialDMX driver`);
            } catch (serialError) {
                console.error(`DMX: SerialDMX connection also failed:`, serialError);
                // Final fallback to null driver for testing
                this.debugLog(`DMX: Falling back to null driver for debugging`);
                this.universeName = 'production';
                this.universe = this.dmx.addUniverse(this.universeName, 'null');
            }
        }
    }

    public loadLightsConfig(configPath: string = 'config/lights.json'): void {
        try {
            this.debugLog(`DMX: Attempting to load config from: ${configPath}`);
            const data = fs.readFileSync(configPath, 'utf-8');
            this.lightsConfig = JSON.parse(data);
            this.debugLog(
                `DMX: Successfully loaded config with ${Object.keys(this.lightsConfig.lights).length} lights:`,
                Object.keys(this.lightsConfig.lights),
            );
            this.debugLog('DMX: Full lights config:', JSON.stringify(this.lightsConfig, null, 2));
        } catch (e) {
            console.error(`DMX: Failed to load lights config from ${configPath}: ${e}`);
            this.createDefaultLightsConfig(configPath);
        }
    }

    private createDefaultLightsConfig(configPath: string): void {
        const defaultConfig: LightsConfig = {
            lights: {
                light1: {
                    name: 'Main Stage Light 1',
                    address: 1,
                    channels: { red: 1, green: 2, blue: 3, dimmer: 4 },
                },
                light2: {
                    name: 'Main Stage Light 2',
                    address: 5,
                    channels: { red: 5, green: 6, blue: 7, dimmer: 8 },
                },
            },
        };

        try {
            fs.writeFileSync(configPath, JSON.stringify(defaultConfig, null, 2), 'utf-8');
            this.lightsConfig = defaultConfig;
        } catch (e) {
            console.error(`Failed to create default lights config: ${e}`);
        }
    }

    public updateLights(colors: { r: number; g: number; b: number }, intensity?: number): void {
        if (!this.lightsConfig.lights) return;

        const { r, g, b } = colors;
        for (const lightId in this.lightsConfig.lights) {
            this.setLightRgb(lightId, r, g, b, intensity);
        }
    }

    public setLightRgb(lightId: string, r: number, g: number, b: number, intensity?: number): void {
        const light = this.lightsConfig.lights[lightId];
        if (!light) {
            console.log(`DMX: Light ${lightId} not found in configuration`);
            return;
        }

        const channels: { [key: number]: number } = {};
        const dimmerValue = intensity ?? Math.max(r, g, b);

        channels[light.channels.red] = r;
        channels[light.channels.green] = g;
        channels[light.channels.blue] = b;
        if (light.channels.dimmer) {
            channels[light.channels.dimmer] = dimmerValue;
        }

        this.debugLog(
            `DMX: ${lightId} -> CH${light.channels.dimmer}:${dimmerValue} CH${light.channels.red}:${r} CH${light.channels.green}:${g} CH${light.channels.blue}:${b}`,
        );

        if (this.universe && this.universeName) {
            this.debugLog(`DMX: Updating universe with channels:`, channels);
            // Use dmx.update(universe_name, channels) instead of universe.update(channels)
            this.dmx.update(this.universeName, channels);
            this.debugLog(`DMX: Universe update sent via dmx.update() - Universe: ${this.universeName}`);
        } else {
            console.error('DMX: No universe available for update!');
        }
    }

    public setChannel(channel: number, value: number): void {
        if (channel < 1 || channel > 512) return;
        const update: { [key: number]: number } = {};
        update[channel] = value;
        if (this.universe && this.universeName) {
            // Use dmx.update(universe_name, channels) instead of universe.update(channels)
            this.dmx.update(this.universeName, update);
        }
    }

    public allLightsOff(): void {
        if (this.universe && this.universeName) {
            // Set all 512 channels to 0 using dmx.update
            const allOff: { [key: number]: number } = {};
            for (let i = 1; i <= 512; i++) {
                allOff[i] = 0;
            }
            this.dmx.update(this.universeName, allOff);
        }
    }

    public disconnectHardware(): void {
        // The dmx library doesn't have a disconnect method.
        // We can stop sending updates, but the universe remains.
        // For a full disconnect, a new DMXController instance should be created.
        this.allLightsOff();
        if (this.serialDMX) {
            this.serialDMX.disconnect().catch((error) => {
                console.error('DMX: SerialDMX disconnect failed:', error);
            });
        }
        this.debugLog('All lights turned off.');
    }

    public getLightsConfig(): LightsConfig {
        return this.lightsConfig;
    }

    public updateAllChannels(channels: { [key: number]: number }): void {
        if (this.writeDebugEnabled) {
            this.logWriteCadence(channels);
        } else {
            for (const [channelStr, value] of Object.entries(channels)) {
                const channel = Number(channelStr);
                if (channel >= 1 && channel <= 512) {
                    this.lastChannelSnapshot[channel] = Math.max(0, Math.min(255, value));
                }
            }
        }

        // Use dmx library driver if available (preferred), otherwise custom SerialDMX
        if (this.universe && this.universeName) {
            // Using dmx library driver (enttec-open-usb-dmx or null)
            this.dmx.update(this.universeName, channels);
        } else if (this.serialDMX) {
            // Fallback to custom SerialDMX driver
            if (this.serialDMX.isDeviceConnected()) {
                this.serialDMX.setChannels(channels);
            } else {
                console.error('DMX: SerialDMX driver exists but is NOT connected!');
            }
        } else {
            console.error('DMX: No DMX driver available for channel updates!');
        }
    }

    private logWriteCadence(channels: { [key: number]: number }): void {
        const now = Date.now();
        const deltaMs = this.lastWriteTimestamp ? now - this.lastWriteTimestamp : 0;
        this.lastWriteTimestamp = now;
        this.writeSequence += 1;

        let changed = 0;
        let maxDelta = 0;
        let maxChannel = 0;
        let sumDelta = 0;

        for (const [channelStr, value] of Object.entries(channels)) {
            const channel = Number(channelStr);
            if (channel < 1 || channel > 512) {
                continue;
            }
            const clamped = Math.max(0, Math.min(255, value));
            const prev = this.lastChannelSnapshot[channel];
            const delta = Math.abs(clamped - prev);
            if (delta > 0) {
                changed += 1;
                sumDelta += delta;
                if (delta > maxDelta) {
                    maxDelta = delta;
                    maxChannel = channel;
                }
            }
            this.lastChannelSnapshot[channel] = clamped;
        }

        const avgDelta = changed > 0 ? (sumDelta / changed).toFixed(2) : '0.00';
        const timestamp = new Date(now).toISOString();
        console.log(
            `[${timestamp}] DMX WRITE seq=${this.writeSequence} Δt=${deltaMs}ms ` +
                `channels=${Object.keys(channels).length} changed=${changed} avgΔ=${avgDelta} ` +
                `maxΔ=${maxDelta}${maxChannel ? `@ch${maxChannel}` : ''}`,
        );
    }
}
