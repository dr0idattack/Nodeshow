"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LightShowEngine = void 0;
class LightShowEngine {
    colorEngine;
    lightGroups = { wash: [], par: [], accent: [] };
    currentEffect = 'darkness';
    effectStartTime = 0;
    effectDuration = 8.0;
    currentStates = {};
    targetStates = {};
    effects;
    constructor(colorEngine) {
        this.colorEngine = colorEngine;
        this.effects = {
            darkness: this.effectDarkness.bind(this),
            static_scene: this.effectStaticScene.bind(this),
            // ... other effects
        };
    }
    setupLightGroups(lightsConfig) {
        const washKeywords = ['wash', 'flood', 'panel', 'strip'];
        const parKeywords = ['par', 'spot', 'beam'];
        this.lightGroups = { wash: [], par: [], accent: [] };
        if (!lightsConfig?.lights)
            return;
        for (const lightId in lightsConfig.lights) {
            const light = lightsConfig.lights[lightId];
            if (!light)
                continue;
            const name = (light.name || '').toLowerCase();
            if (washKeywords.some(k => name.includes(k))) {
                this.lightGroups.wash.push(lightId);
            }
            else if (parKeywords.some(k => name.includes(k))) {
                this.lightGroups.par.push(lightId);
            }
            else {
                this.lightGroups.accent.push(lightId);
            }
        }
    }
    chooseEffectForMusic(musicInfo) {
        const energy = musicInfo.current_level || 0.5;
        if (energy < 0.2) {
            return 'darkness';
        }
        return 'static_scene';
    }
    generateLightFrame(musicInfo, lightsConfig) {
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
    effectDarkness(musicInfo, lightsConfig) {
        const states = {};
        for (const lightId in lightsConfig.lights) {
            states[lightId] = { r: 0, g: 0, b: 0, intensity: 0 };
        }
        return states;
    }
    effectStaticScene(musicInfo, lightsConfig) {
        const states = {};
        const color = this.colorEngine.getColorForMusic(musicInfo);
        const intensity = (musicInfo.current_level || 0.5) * 255;
        for (const lightId in lightsConfig.lights) {
            states[lightId] = { ...color, intensity };
        }
        return states;
    }
}
exports.LightShowEngine = LightShowEngine;
//# sourceMappingURL=LightShowEngine.js.map