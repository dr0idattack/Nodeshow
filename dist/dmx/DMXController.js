"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DMXController = void 0;
const fs = __importStar(require("fs"));
const dmx_1 = __importDefault(require("dmx"));
class DMXController {
    simulate;
    port;
    dmx;
    universe;
    lightsConfig;
    constructor(simulate = true, port = '/dev/tty.usbserial-*') {
        this.simulate = simulate;
        this.port = port;
        this.dmx = new dmx_1.default();
        this.lightsConfig = { lights: {} };
        this.loadLightsConfig();
        if (!this.simulate) {
            this.connectHardware();
        }
        else {
            this.universe = this.dmx.addUniverse('simulation', 'null');
            console.log('DMX controller in simulation mode.');
        }
    }
    connectHardware() {
        try {
            // This assumes enttec-usb-dmx-pro driver. 
            // Other drivers like 'ftdi-232-r' or 'artnet' can be used.
            this.universe = this.dmx.addUniverse('production', 'enttec-usb-dmx-pro', this.port);
            console.log(`Connected to DMX hardware on port ${this.port}`);
        }
        catch (e) {
            console.error(`Failed to connect to DMX hardware: ${e}`);
            this.simulate = true;
            this.universe = this.dmx.addUniverse('simulation', 'null');
            console.log('Falling back to simulation mode.');
        }
    }
    loadLightsConfig(configPath = 'config/lights.json') {
        try {
            const data = fs.readFileSync(configPath, 'utf-8');
            this.lightsConfig = JSON.parse(data);
        }
        catch (e) {
            console.error(`Failed to load lights config: ${e}`);
            this.createDefaultLightsConfig(configPath);
        }
    }
    createDefaultLightsConfig(configPath) {
        const defaultConfig = {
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
        }
        catch (e) {
            console.error(`Failed to create default lights config: ${e}`);
        }
    }
    updateLights(colors, intensity) {
        if (!this.lightsConfig.lights)
            return;
        const { r, g, b } = colors;
        for (const lightId in this.lightsConfig.lights) {
            this.setLightRgb(lightId, r, g, b, intensity);
        }
    }
    setLightRgb(lightId, r, g, b, intensity) {
        const light = this.lightsConfig.lights[lightId];
        if (!light)
            return;
        const channels = {};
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
    setChannel(channel, value) {
        if (channel < 1 || channel > 512)
            return;
        const update = {};
        update[channel] = value;
        if (this.universe) {
            this.universe.update(update);
        }
    }
    allLightsOff() {
        if (this.universe) {
            this.universe.updateAll(0);
        }
    }
    disconnectHardware() {
        // The dmx library doesn't have a disconnect method.
        // We can stop sending updates, but the universe remains.
        // For a full disconnect, a new DMXController instance should be created.
        this.allLightsOff();
        console.log('All lights turned off.');
    }
}
exports.DMXController = DMXController;
//# sourceMappingURL=DMXController.js.map