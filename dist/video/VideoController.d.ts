export declare class VideoController {
    private videoProcess;
    private currentVideo;
    playVideo(videoPath: string, fullscreenDisplay?: number): boolean;
    private getDisplayPosition;
    private isValidVideoFileFast;
    private stopAsync;
    stop(): void;
    isPlaying(): boolean;
    getCurrentVideo(): string | null;
    cleanup(): void;
}
//# sourceMappingURL=VideoController.d.ts.map