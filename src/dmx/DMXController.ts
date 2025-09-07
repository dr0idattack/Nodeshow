
import * as fs from 'fs';
import * as path from 'path';
import DMX from 'dmx';

// Type definitions
interface LightChannel {
    red: number;
    green: number;
    blue: number;
    dimmer?: number;
}

interface Light {
    name: string;
    address: number;
    channels: LightChannel;
    max_intensity?: number;
    type?: string;
}

interface LightsConfig {
    lights: { [id: string]: Light };
}

export class DMXController {
    private simulate: boolean;
    private port: string;
    private dmx: DMX;
    private universe: any;
    private lightsConfig: LightsConfig;

    constructor(simulate: boolean = true, port: string = '/dev/tty.usbserial-*') {
        this.simulate = simulate;
        this.port = port;
        this.dmx = new DMX();
        this.lightsConfig = { lights: {} };

        this.loadLightsConfig();

        if (!this.simulate) {
            this.connectHardware();
        } else {
            this.universe = this.dmx.addUniverse('simulation', 'null');
            console.log('DMX controller in simulation mode.');
        }
    }

    private connectHardware(): void {
        try {
            // This assumes enttec-usb-dmx-pro driver. 
            // Other drivers like 'ftdi-232-r' or 'artnet' can be used.
            this.universe = this.dmx.addUniverse('production', 'enttec-usb-dmx-pro', this.port);
            console.log(`Connected to DMX hardware on port ${this.port}`);
        } catch (e) {
            console.error(`Failed to connect to DMX hardware: ${e}`);
            this.simulate = true;
            this.universe = this.dmx.addUniverse('simulation', 'null');
            console.log('Falling back to simulation mode.');
        }
    }

    public loadLightsConfig(configPath: string = 'config/lights.json'): void {
        try {
            const data = fs.readFileSync(configPath, 'utf-8');
            this.lightsConfig = JSON.parse(data);
        } catch (e) {
            console.error(`Failed to load lights config: ${e}`);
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
        if (!light) return;

        const channels: { [key: string]: number } = {};
        const dimmerValue = intensity ?? Math.max(r, g, b);

        channels[light.channels.red] = r;
        channels[light.channels.green] = g;
        channels[light.channels.blue] = b;
        if (light.channels.dimmer) {
            channels[light.channels.dimmer] = dimmerValue;
        }

        if (this.universe) {
            this.universe.update(channels);
        }
    }

    public setChannel(channel: number, value: number): void {
        if (channel < 1 || channel > 512) return;
        const update: { [key: number]: number } = {};
        update[channel] = value;
        if (this.universe) {
            this.universe.update(update);
        }
    }

    public allLightsOff(): void {
        if (this.universe) {
            this.universe.updateAll(0);
        }
    }

    public disconnectHardware(): void {
        // The dmx library doesn't have a disconnect method.
        // We can stop sending updates, but the universe remains.
        // For a full disconnect, a new DMXController instance should be created.
        this.allLightsOff();
        console.log('All lights turned off.');
    }
}
