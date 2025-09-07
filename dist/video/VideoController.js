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
Object.defineProperty(exports, "__esModule", { value: true });
exports.VideoController = void 0;
const path = __importStar(require("path"));
const fs = __importStar(require("fs"));
const child_process_1 = require("child_process");
class VideoController {
    videoProcess = null;
    currentVideo = null;
    playVideo(videoPath, fullscreenDisplay = 2) {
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
            this.videoProcess = (0, child_process_1.spawn)('ffplay', ffplayArgs, {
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
        }
        catch (e) {
            console.error(`VIDEO: Failed to start ffplay: ${e.message}`);
            this.videoProcess = null;
            return false;
        }
    }
    getDisplayPosition(displayNumber) {
        if (displayNumber <= 1) {
            return [0, 0];
        }
        // This is a placeholder. A more robust solution would use a library to get screen info.
        return [1512, 0];
    }
    isValidVideoFileFast(videoPath) {
        const validExtensions = ['.mp4', '.mov', '.avi', '.mkv', '.m4v', '.wmv', '.flv', '.webm', '.mpg', '.mpeg'];
        const ext = path.extname(videoPath).toLowerCase();
        return validExtensions.includes(ext);
    }
    stopAsync() {
        if (this.videoProcess) {
            try {
                // Use the detached option and kill the process group
                if (this.videoProcess.pid) {
                    process.kill(-this.videoProcess.pid, 'SIGKILL');
                }
            }
            catch (e) {
                // Ignore errors
            }
            this.videoProcess = null;
        }
    }
    stop() {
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
    isPlaying() {
        return this.videoProcess !== null && !this.videoProcess.killed;
    }
    getCurrentVideo() {
        return this.currentVideo;
    }
    cleanup() {
        this.stop();
    }
}
exports.VideoController = VideoController;
//# sourceMappingURL=VideoController.js.map