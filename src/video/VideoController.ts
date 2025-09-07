
import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';
import { spawn, ChildProcess } from 'child_process';

export class VideoController {
    private videoProcess: ChildProcess | null = null;
    private currentVideo: string | null = null;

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
                '-loop', '0',
                '-fs',
                '-left', xPos.toString(),
                '-top', yPos.toString(),
                '-noborder',
                '-alwaysontop',
                '-an',
                '-loglevel', 'quiet',
                '-probesize', '32',
                '-analyzeduration', '0',
                '-fflags', '+fastseek+genpts+igndts',
                '-flags', '+low_delay',
                '-threads', '1',
                '-sync', 'ext',
                '-framedrop',
                '-infbuf',
                '-vf', 'scale=flags=fast_bilinear',
                '-sws_flags', 'fast_bilinear',
                '-lowres', '0',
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
        } catch (e: any) {
            console.error(`VIDEO: Failed to start ffplay: ${e.message}`);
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
            } catch (e) {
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
    }
}
