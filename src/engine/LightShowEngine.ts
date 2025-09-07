
import { ColorEngine } from './ColorEngine';

// Type definitions
interface MusicInfo {
    current_level?: number;
    beat_detected?: boolean;
    // ... other properties
}

interface LightState {
    r: number;
    g: number;
    b: number;
    intensity: number;
}

export class LightShowEngine {
    private colorEngine: ColorEngine;
    private lightGroups: { [group: string]: string[] } = { wash: [], par: [], accent: [] };

    private currentEffect: string = 'darkness';
    private effectStartTime: number = 0;
    private effectDuration: number = 8.0;

    private currentStates: { [lightId: string]: LightState } = {};
    private targetStates: { [lightId: string]: LightState } = {};

    private effects: { [name: string]: (musicInfo: MusicInfo, lightsConfig: any) => { [lightId: string]: LightState } };

    constructor(colorEngine: ColorEngine) {
        this.colorEngine = colorEngine;

        this.effects = {
            darkness: this.effectDarkness.bind(this),
            static_scene: this.effectStaticScene.bind(this),
            // ... other effects
        };
    }

    public setupLightGroups(lightsConfig: any): void {
        const washKeywords = ['wash', 'flood', 'panel', 'strip'];
        const parKeywords = ['par', 'spot', 'beam'];
        this.lightGroups = { wash: [], par: [], accent: [] };

        if (!lightsConfig?.lights) return;

        for (const lightId in lightsConfig.lights) {
            const light = lightsConfig.lights[lightId];
            if (!light) continue;
            
            const name = (light.name || '').toLowerCase();
            if (washKeywords.some(k => name.includes(k))) {
                this.lightGroups.wash.push(lightId);
            } else if (parKeywords.some(k => name.includes(k))) {
                this.lightGroups.par.push(lightId);
            } else {
                this.lightGroups.accent.push(lightId);
            }
        }
    }

    private chooseEffectForMusic(musicInfo: MusicInfo): string {
        const energy = musicInfo.current_level || 0.5;
        if (energy < 0.2) {
            return 'darkness';
        }
        return 'static_scene';
    }

    public generateLightFrame(musicInfo: MusicInfo, lightsConfig: any): { [lightId: string]: LightState } {
        const currentTime = Date.now() / 1000;

        if (this.effectStartTime === 0 || currentTime - this.effectStartTime > this.effectDuration) {
            this.currentEffect = this.chooseEffectForMusic(musicInfo);
            this.effectStartTime = currentTime;
        }

        if (this.lightGroups?.wash?.length === 0 && this.lightGroups?.par?.length === 0) {
            this.setupLightGroups(lightsConfig);
        }

        const effectFunction = this.effects[this.currentEffect] || this.effectDarkness;
        this.targetStates = effectFunction(musicInfo, lightsConfig);

        // Fading logic placeholder
        this.currentStates = { ...this.targetStates };

        return this.currentStates;
    }

    private effectDarkness(musicInfo: MusicInfo, lightsConfig: any): { [lightId: string]: LightState } {
        const states: { [lightId: string]: LightState } = {};
        for (const lightId in lightsConfig.lights) {
            states[lightId] = { r: 0, g: 0, b: 0, intensity: 0 };
        }
        return states;
    }

    private effectStaticScene(musicInfo: MusicInfo, lightsConfig: any): { [lightId: string]: LightState } {
        const states: { [lightId: string]: LightState } = {};
        const color = this.colorEngine.getColorForMusic(musicInfo);
        const intensity = (musicInfo.current_level || 0.5) * 255;

        for (const lightId in lightsConfig.lights) {
            states[lightId] = { ...color, intensity };
        }
        return states;
    }
}
