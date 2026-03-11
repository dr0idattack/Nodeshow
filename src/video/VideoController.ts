import * as path from 'path';
import * as fs from 'fs';
import type { ChildProcess } from 'child_process';
import { spawn } from 'child_process';
import { getRenderer, VISUALIZATION_MODES } from './visualizations';
import type { VisualizationContext as RendererVisualizationContext } from './visualizations';

interface VisualizationMode {
    id: string;
    name: string;
    description: string;
    enabled: boolean;
}

interface VisualizationState {
    mode: string;
    isActive: boolean;
    canvas: HTMLCanvasElement | null;
    context: CanvasRenderingContext2D | null;
    animationFrame: number | null;
    particles: Particle[];
    time: number;
    lastFrame: number;
    randomLastMode: string | null;
}

interface Particle {
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    color: string;
    life: number;
    maxLife: number;
    type: 'emitter' | 'spark' | 'trail' | 'explosion' | 'gravity' | 'bubble';
    trail: Array<{ x: number; y: number; alpha: number }>;
    age: number;
    mass: number;
    charge: number;
}

interface AudioData {
    level: number;
    bass: number;
    mid: number;
    treble: number;
    beat: boolean;
    tempo: number;
    energy: number;
}

export class VideoController {
    private videoProcess: ChildProcess | null = null;
    private currentVideo: string | null = null;

    // Visualization system
    private visualizationState: VisualizationState;
    private availableModes: VisualizationMode[];
    private currentAudioData: AudioData;

    constructor() {
        this.initializeVisualizationSystem();
    }

    private initializeVisualizationSystem(): void {
        // Initialize available visualization modes (8 PyZazz modes)
        const rendererModes: VisualizationMode[] = VISUALIZATION_MODES.filter((id) => id !== 'random').map((id) => {
            const renderer = getRenderer(id);
            if (!renderer) {
                throw new Error(`Missing visualization renderer for mode: ${id}`);
            }

            return {
                id,
                name: renderer.name,
                description: renderer.description,
                enabled: true,
            };
        });
        this.availableModes = [
            ...rendererModes,
            { id: 'random', name: 'Random', description: 'Auto-cycle through all modes', enabled: true },
        ];

        // Initialize visualization state
        this.visualizationState = {
            mode: 'psychedelic',
            isActive: false,
            canvas: null,
            context: null,
            animationFrame: null,
            particles: [],
            time: 0,
            lastFrame: 0,
            randomLastMode: null,
        };

        // Initialize audio data
        this.currentAudioData = {
            level: 0,
            bass: 0,
            mid: 0,
            treble: 0,
            beat: false,
            tempo: 120,
            energy: 0,
        };
    }

    public playVideo(videoPath: string, fullscreenDisplay: number = 2): boolean {
        if (!videoPath || !fs.existsSync(videoPath)) {
            console.error(`VIDEO: File not found: ${videoPath}`);
            return false;
        }

        if (!this.isValidVideoFileFast(videoPath)) {
            console.error(`VIDEO: Invalid video file format: ${videoPath}`);
            return false;
        }

        this.stopAsync();

        try {
            const [xPos, yPos] = this.getDisplayPosition(fullscreenDisplay);

            const ffplayArgs = [
                '-loop',
                '0',
                '-fs',
                '-left',
                xPos.toString(),
                '-top',
                yPos.toString(),
                '-noborder',
                '-alwaysontop',
                '-an',
                '-loglevel',
                'quiet',
                '-probesize',
                '32',
                '-analyzeduration',
                '0',
                '-fflags',
                '+fastseek+genpts+igndts',
                '-flags',
                '+low_delay',
                '-threads',
                '1',
                '-sync',
                'ext',
                '-framedrop',
                '-infbuf',
                '-vf',
                'scale=flags=fast_bilinear',
                '-sws_flags',
                'fast_bilinear',
                '-lowres',
                '0',
                videoPath,
            ];

            this.videoProcess = spawn('ffplay', ffplayArgs, {
                detached: true,
                stdio: 'ignore',
            });

            this.currentVideo = videoPath;

            this.videoProcess.on('error', (err) => {
                console.error(`VIDEO: Failed to start ffplay: ${err.message}`);
                this.videoProcess = null;
            });

            this.videoProcess.on('close', (code) => {
                if (code !== 0) {
                    console.error(`VIDEO: ffplay process exited with code ${code}`);
                }
                this.videoProcess = null;
            });

            return true;
        } catch (e: unknown) {
            const message = e instanceof Error ? e.message : String(e);
            console.error(`VIDEO: Failed to start ffplay: ${message}`);
            this.videoProcess = null;
            return false;
        }
    }

    private getDisplayPosition(displayNumber: number): [number, number] {
        if (displayNumber <= 1) {
            return [0, 0];
        }
        // This is a placeholder. A more robust solution would use a library to get screen info.
        return [1512, 0];
    }

    private isValidVideoFileFast(videoPath: string): boolean {
        const validExtensions = ['.mp4', '.mov', '.avi', '.mkv', '.m4v', '.wmv', '.flv', '.webm', '.mpg', '.mpeg'];
        const ext = path.extname(videoPath).toLowerCase();
        return validExtensions.includes(ext);
    }

    private stopAsync(): void {
        if (this.videoProcess) {
            try {
                // Use the detached option and kill the process group
                if (this.videoProcess.pid) {
                    process.kill(-this.videoProcess.pid, 'SIGKILL');
                }
            } catch {
                // Ignore errors
            }
            this.videoProcess = null;
        }
    }

    public stop(): void {
        if (this.videoProcess) {
            this.videoProcess.kill('SIGTERM');
            setTimeout(() => {
                if (this.videoProcess) {
                    this.videoProcess.kill('SIGKILL');
                }
            }, 3000);
            this.videoProcess = null;
            this.currentVideo = null;
        }
    }

    public isPlaying(): boolean {
        return this.videoProcess !== null && !this.videoProcess.killed;
    }

    public getCurrentVideo(): string | null {
        return this.currentVideo;
    }

    public cleanup(): void {
        this.stop();
        this.stopVisualization();
    }

    // Visualization System Methods

    public getAvailableModes(): VisualizationMode[] {
        return this.availableModes;
    }

    public getCurrentMode(): string {
        return this.visualizationState.mode;
    }

    public setVisualizationMode(mode: string): boolean {
        const availableMode = this.availableModes.find((m) => m.id === mode);
        if (!availableMode || !availableMode.enabled) {
            console.error(`Visualization mode not available: ${mode}`);
            return false;
        }

        this.visualizationState.mode = mode;
        this.resetVisualizationState();
        return true;
    }

    public startVisualization(canvas: HTMLCanvasElement): boolean {
        if (!canvas) {
            console.error('Canvas element required for visualization');
            return false;
        }

        const context = canvas.getContext('2d');
        if (!context) {
            console.error('Could not get 2D context from canvas');
            return false;
        }

        this.visualizationState.canvas = canvas;
        this.visualizationState.context = context;
        this.visualizationState.isActive = true;
        this.visualizationState.time = 0;
        this.visualizationState.lastFrame = Date.now();

        this.resetVisualizationState();
        this.animate();

        return true;
    }

    public stopVisualization(): void {
        if (this.visualizationState.animationFrame) {
            cancelAnimationFrame(this.visualizationState.animationFrame);
        }

        this.visualizationState.isActive = false;
        this.visualizationState.animationFrame = null;
        this.visualizationState.canvas = null;
        this.visualizationState.context = null;
    }

    public updateAudioData(audioData: Partial<AudioData>): void {
        this.currentAudioData = { ...this.currentAudioData, ...audioData };
    }

    private resetVisualizationState(): void {
        this.visualizationState.particles = [];
        this.visualizationState.time = 0;
        this.visualizationState.randomLastMode = null;
        this.initializeRendererState(this.visualizationState.mode);
    }

    private createRendererContext(
        ctx: CanvasRenderingContext2D,
        width: number,
        height: number,
        deltaTime: number,
    ): RendererVisualizationContext {
        return {
            ctx,
            width,
            height,
            deltaTime,
            time: this.visualizationState.time,
            audioData: this.currentAudioData,
            particles: this.visualizationState.particles,
        };
    }

    private initializeRendererState(mode: string): void {
        if (mode === 'random') return;
        if (!this.visualizationState.canvas || !this.visualizationState.context) return;

        const renderer = getRenderer(mode);
        if (!renderer?.initialize) return;

        const { width, height } = this.visualizationState.canvas;
        renderer.initialize(this.createRendererContext(this.visualizationState.context, width, height, 0));
    }

    private renderWithRenderer(
        mode: string,
        ctx: CanvasRenderingContext2D,
        width: number,
        height: number,
        deltaTime: number,
    ): boolean {
        const renderer = getRenderer(mode);
        if (!renderer) return false;

        renderer.render(this.createRendererContext(ctx, width, height, deltaTime));
        return true;
    }

    private animate(): void {
        if (!this.visualizationState.isActive || !this.visualizationState.context || !this.visualizationState.canvas) {
            return;
        }

        const now = Date.now();
        const deltaTime = (now - this.visualizationState.lastFrame) / 16.67; // Normalize to 60fps
        this.visualizationState.lastFrame = now;
        this.visualizationState.time += deltaTime * 0.02;

        const ctx = this.visualizationState.context;
        const { width, height } = this.visualizationState.canvas;
        ctx.clearRect(0, 0, width, height);

        if (this.visualizationState.mode === 'random') {
            this.renderRandom(ctx, width, height, deltaTime);
        } else if (!this.renderWithRenderer(this.visualizationState.mode, ctx, width, height, deltaTime)) {
            this.renderWithRenderer('psychedelic', ctx, width, height, deltaTime);
        }

        this.visualizationState.animationFrame = requestAnimationFrame(() => this.animate());
    }

    private renderRandom(ctx: CanvasRenderingContext2D, width: number, height: number, deltaTime: number): void {
        // Auto-cycle through all modes
        const modeList = ['psychedelic', 'particles', 'spiral', 'waveform', 'hyperspace', 'bubbles', 'wild'];
        const cycleDuration = 10000; // 10 seconds per mode
        const currentModeIndex = Math.floor((this.visualizationState.time * 100) / cycleDuration) % modeList.length;
        const currentMode = modeList[currentModeIndex];
        const isModeTransition = this.visualizationState.randomLastMode !== currentMode;

        if (isModeTransition) {
            this.visualizationState.particles = [];

            // Reset mode-specific persistent state so the cycled mode renders its intended effect immediately.
            this.initializeRendererState(currentMode);

            ctx.fillStyle = 'rgba(0, 0, 0, 1)';
            ctx.fillRect(0, 0, width, height);
            this.visualizationState.randomLastMode = currentMode;
        }

        // Switch to the current mode temporarily
        const originalMode = this.visualizationState.mode;
        this.visualizationState.mode = currentMode;

        // Render the selected mode
        this.renderWithRenderer(currentMode, ctx, width, height, deltaTime);

        // Add mode transition indicator
        const timeInMode = ((this.visualizationState.time * 100) % cycleDuration) / cycleDuration;
        const transitionProgress = Math.min(1, timeInMode * 10); // Fade in over first 10%

        if (transitionProgress < 1) {
            ctx.fillStyle = `rgba(0, 0, 0, ${1 - transitionProgress})`;
            ctx.fillRect(0, 0, width, height);
        }

        // Mode name overlay
        if (timeInMode < 0.2) {
            // Show mode name for first 20% of duration
            ctx.fillStyle = `rgba(255, 255, 255, ${Math.sin(timeInMode * Math.PI * 5) * 0.8 + 0.2})`;
            ctx.font = 'bold 48px Arial';
            ctx.textAlign = 'center';
            ctx.fillText(currentMode.toUpperCase(), width / 2, height / 2);
        }

        // Restore original mode
        this.visualizationState.mode = originalMode;
    }

    public isVisualizationActive(): boolean {
        return this.visualizationState.isActive;
    }
}
