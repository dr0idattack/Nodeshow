import { ColorEngine } from './ColorEngine';
interface MusicInfo {
    current_level?: number;
    beat_detected?: boolean;
}
interface LightState {
    r: number;
    g: number;
    b: number;
    intensity: number;
}
export declare class LightShowEngine {
    private colorEngine;
    private lightGroups;
    private currentEffect;
    private effectStartTime;
    private effectDuration;
    private currentStates;
    private targetStates;
    private effects;
    constructor(colorEngine: ColorEngine);
    setupLightGroups(lightsConfig: any): void;
    private chooseEffectForMusic;
    generateLightFrame(musicInfo: MusicInfo, lightsConfig: any): {
        [lightId: string]: LightState;
    };
    private effectDarkness;
    private effectStaticScene;
}
export {};
//# sourceMappingURL=LightShowEngine.d.ts.map