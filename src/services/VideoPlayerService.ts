import type { ChildProcess } from 'child_process';
import { spawn } from 'child_process';
import * as fs from 'fs';
import { screen } from 'electron';

export class VideoPlayerService {
    private videoProcess: ChildProcess | null = null;
    private currentVideo: string | null = null;

    private terminateProcess(processRef: ChildProcess): void {
        const pid = processRef.pid;
        if (!pid) {
            return;
        }

        if (process.platform !== 'win32') {
            try {
                process.kill(-pid, 'SIGTERM');
            } catch {
                // Ignore process-group failures and fall back to direct kill below.
            }
        }

        try {
            process.kill(pid, 'SIGTERM');
        } catch {
            // Ignore if already exited.
        }

        setTimeout(() => {
            try {
                if (process.platform !== 'win32') {
                    process.kill(-pid, 'SIGKILL');
                }
            } catch {
                // Ignore process-group failures.
            }
            try {
                process.kill(pid, 'SIGKILL');
            } catch {
                // Ignore if already exited.
            }
        }, 300);
    }

    public playVideo(videoPath: string, fullscreenDisplay: number = 2): boolean {
        if (!videoPath || !fs.existsSync(videoPath)) {
            console.error(`VIDEO: File not found: ${videoPath}`);
            return false;
        }

        this.stop();

        try {
            // For secondary display, we need to set the DISPLAY environment variable or use different approach
            const displays = screen.getAllDisplays();
            const primaryDisplay = screen.getPrimaryDisplay();
            const isSecondaryDisplay = fullscreenDisplay > 1 && displays.length > 1;
            const secondaryDisplay = displays.find((display) => display.id !== primaryDisplay.id);

            // Set up environment for secondary display
            const env = { ...process.env };
            let ffplayArgs;

            if (isSecondaryDisplay && secondaryDisplay) {
                // For secondary display, position and go fullscreen
                ffplayArgs = [
                    '-loop',
                    '0',
                    '-left',
                    secondaryDisplay.bounds.x.toString(),
                    '-top',
                    secondaryDisplay.bounds.y.toString(),
                    '-fs',
                    '-noborder',
                    '-alwaysontop',
                    '-an',
                    '-autoexit',
                    '-loglevel',
                    'error',
                    videoPath,
                ];

                // Set SDL environment variable to try to force display
                env.SDL_VIDEO_WINDOW_POS = `${secondaryDisplay.bounds.x},${secondaryDisplay.bounds.y}`;
                console.log(
                    `VIDEO: Attempting fullscreen on secondary screen at ${secondaryDisplay.bounds.x}, ${secondaryDisplay.bounds.y}`,
                );
            } else {
                // Primary display - simple fullscreen
                ffplayArgs = [
                    '-loop',
                    '0',
                    '-fs',
                    '-noborder',
                    '-alwaysontop',
                    '-an',
                    '-autoexit',
                    '-loglevel',
                    'error',
                    videoPath,
                ];
            }

            console.log(`VIDEO: Starting ffplay with args:`, ffplayArgs);

            this.videoProcess = spawn('ffplay', ffplayArgs, {
                detached: false,
                stdio: ['ignore', 'pipe', 'pipe'],
                env: env,
            });

            this.currentVideo = videoPath;

            this.videoProcess.on('error', (err) => {
                console.error(`VIDEO: Failed to start ffplay: ${err.message}`);
                this.videoProcess = null;
            });

            this.videoProcess.on('close', (code) => {
                console.log(`VIDEO: ffplay process exited with code ${code}`);
                this.videoProcess = null;
            });

            this.videoProcess.stderr?.on('data', (data) => {
                console.error(`VIDEO: ffplay stderr: ${data.toString()}`);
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
        try {
            const displays = screen.getAllDisplays();
            console.log(`VIDEO: Available displays: ${displays.length}`);
            displays.forEach((display, index) => {
                console.log(
                    `VIDEO: Display ${index}: ${display.bounds.width}x${display.bounds.height} at (${display.bounds.x}, ${display.bounds.y})`,
                );
            });

            // Find the primary display
            const primaryDisplay = screen.getPrimaryDisplay();
            console.log(
                `VIDEO: Primary display: ${primaryDisplay.bounds.width}x${primaryDisplay.bounds.height} at (${primaryDisplay.bounds.x}, ${primaryDisplay.bounds.y})`,
            );

            if (displayNumber <= 1 || displays.length === 1) {
                // Use primary display
                return [Math.max(1, primaryDisplay.bounds.x), Math.max(1, primaryDisplay.bounds.y)];
            }

            // Find secondary display (not primary)
            const secondaryDisplay = displays.find((display) => display.id !== primaryDisplay.id);
            if (secondaryDisplay) {
                console.log(
                    `VIDEO: Using secondary display: ${secondaryDisplay.bounds.width}x${secondaryDisplay.bounds.height} at (${secondaryDisplay.bounds.x}, ${secondaryDisplay.bounds.y})`,
                );
                return [Math.max(1, secondaryDisplay.bounds.x), Math.max(1, secondaryDisplay.bounds.y)];
            }

            // Fallback to primary if no secondary found
            console.log('VIDEO: No secondary display found, using primary');
            return [Math.max(1, primaryDisplay.bounds.x), Math.max(1, primaryDisplay.bounds.y)];
        } catch (error) {
            console.error('VIDEO: Error getting display info:', error);
            return [1, 1]; // Safe fallback
        }
    }

    public stop(): void {
        const processRef = this.videoProcess;
        this.videoProcess = null;
        this.currentVideo = null;

        if (!processRef) {
            return;
        }

        this.terminateProcess(processRef);
    }
}
