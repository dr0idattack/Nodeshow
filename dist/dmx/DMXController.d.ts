export declare class DMXController {
    private simulate;
    private port;
    private dmx;
    private universe;
    private lightsConfig;
    constructor(simulate?: boolean, port?: string);
    private connectHardware;
    loadLightsConfig(configPath?: string): void;
    private createDefaultLightsConfig;
    updateLights(colors: {
        r: number;
        g: number;
        b: number;
    }, intensity?: number): void;
    setLightRgb(lightId: string, r: number, g: number, b: number, intensity?: number): void;
    setChannel(channel: number, value: number): void;
    allLightsOff(): void;
    disconnectHardware(): void;
}
//# sourceMappingURL=DMXController.d.ts.map