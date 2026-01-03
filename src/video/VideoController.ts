import * as os from 'os';
import * as path from 'path';
import * as fs from 'fs';
import type { ChildProcess } from 'child_process';
import { spawn } from 'child_process';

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
    private colors: string[];
    private primaryColor: string;
    private secondaryColor: string;

    constructor() {
        this.initializeVisualizationSystem();
    }

    private initializeVisualizationSystem(): void {
        // Initialize available visualization modes (8 PyZazz modes)
        this.availableModes = [
            { id: 'psychedelic', name: 'Psychedelic', description: 'Flowing gradients with spirals', enabled: true },
            { id: 'waveform', name: 'Waveform', description: 'Audio waveforms with morphing shapes', enabled: true },
            { id: 'particles', name: 'Particles', description: '100 dynamic particles with physics', enabled: true },
            { id: 'spiral', name: 'Spiral', description: '8 concurrent audio-reactive spirals', enabled: true },
            { id: 'hyperspace', name: 'Hyperspace', description: '3D tunnel with streaking stars', enabled: true },
            { id: 'bubbles', name: 'Bubbles', description: 'Realistic bubble physics with wind', enabled: true },
            { id: 'wild', name: 'Wild', description: '1960s rock-inspired high-energy effects', enabled: true },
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

        // Initialize colors
        this.colors = ['#ff6b35', '#f7931e', '#ffd23f', '#58a6ff', '#bc8cff', '#56d364'];
        this.primaryColor = '#58a6ff';
        this.secondaryColor = '#bc8cff';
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

        // Initialize particles based on mode
        if (this.visualizationState.mode === 'particles') {
            this.initializeParticles();
        } else if (this.visualizationState.mode === 'bubbles') {
            this.initializeBubbles();
        }
    }

    private initializeBubbles(): void {
        if (!this.visualizationState.canvas) return;

        const { width, height } = this.visualizationState.canvas;

        for (let i = 0; i < 25; i++) {
            this.visualizationState.particles.push({
                x: Math.random() * width,
                y: height + Math.random() * 100,
                vx: (Math.random() - 0.5) * 2,
                vy: -Math.random() * 3 - 1,
                size: Math.random() * 30 + 15,
                color: `hsla(${180 + Math.random() * 60}, 70%, 80%, 0.6)`,
                life: 1,
                maxLife: Math.random() * 500 + 200,
                type: 'bubble',
                trail: [],
                age: 0,
                mass: Math.random() * 1.5 + 0.8,
                charge: 0,
            });
        }
    }

    private initializeParticles(): void {
        this.visualizationState.particles = [];

        if (!this.visualizationState.canvas) return;

        const { width, height } = this.visualizationState.canvas;

        // Create different particle types
        const particleTypes = [
            { type: 'emitter', count: 8, color: '#ff6b35', size: 8 },
            { type: 'spark', count: 50, color: '#ffd23f', size: 3 },
            { type: 'trail', count: 30, color: '#58a6ff', size: 5 },
            { type: 'explosion', count: 12, color: '#bc8cff', size: 6 },
            { type: 'gravity', count: 20, color: '#56d364', size: 4 },
        ] as const;

        particleTypes.forEach(({ type, count, color, size }) => {
            for (let i = 0; i < count; i++) {
                this.visualizationState.particles.push({
                    x: Math.random() * width,
                    y: Math.random() * height,
                    vx: (Math.random() - 0.5) * 6,
                    vy: (Math.random() - 0.5) * 6,
                    size: size + Math.random() * 4,
                    color: color,
                    life: 1,
                    maxLife: Math.random() * 300 + 100,
                    type: type,
                    trail: [],
                    age: 0,
                    mass: Math.random() * 2 + 0.5,
                    charge: Math.random() > 0.5 ? 1 : -1,
                });
            }
        });
    }

    private animate(): void {
        if (!this.visualizationState.isActive || !this.visualizationState.context || !this.visualizationState.canvas) {
            return;
        }

        const now = Date.now();
        const deltaTime = (now - this.visualizationState.lastFrame) / 16.67; // Normalize to 60fps
        this.visualizationState.lastFrame = now;
        this.visualizationState.time += deltaTime * 0.02;

        // Clear canvas
        const ctx = this.visualizationState.context;
        const { width, height } = this.visualizationState.canvas;
        ctx.clearRect(0, 0, width, height);

        // Render current visualization mode
        switch (this.visualizationState.mode) {
            case 'psychedelic':
                this.renderPsychedelic(ctx, width, height, deltaTime);
                break;
            case 'particles':
                this.renderParticles(ctx, width, height, deltaTime);
                break;
            case 'spiral':
                this.renderSpiral(ctx, width, height, deltaTime);
                break;
            case 'waveform':
                this.renderWaveform(ctx, width, height, deltaTime);
                break;
            case 'hyperspace':
                this.renderHyperspace(ctx, width, height, deltaTime);
                break;
            case 'bubbles':
                this.renderBubbles(ctx, width, height, deltaTime);
                break;
            case 'wild':
                this.renderWild(ctx, width, height, deltaTime);
                break;
            case 'random':
                this.renderRandom(ctx, width, height, deltaTime);
                break;
            default:
                this.renderPsychedelic(ctx, width, height, deltaTime);
                break;
        }

        this.visualizationState.animationFrame = requestAnimationFrame(() => this.animate());
    }

    private renderPsychedelic(ctx: CanvasRenderingContext2D, width: number, height: number, deltaTime: number): void {
        // Create flowing gradient background
        const gradient = ctx.createRadialGradient(
            width / 2,
            height / 2,
            0,
            width / 2,
            height / 2,
            Math.max(width, height) / 2,
        );

        const hue1 = (this.visualizationState.time * 30 + this.currentAudioData.bass * 180) % 360;
        const hue2 = (hue1 + 120 + this.currentAudioData.mid * 60) % 360;
        const hue3 = (hue2 + 120 + this.currentAudioData.treble * 40) % 360;

        gradient.addColorStop(0, `hsla(${hue1}, 70%, 50%, 0.8)`);
        gradient.addColorStop(0.5, `hsla(${hue2}, 60%, 40%, 0.6)`);
        gradient.addColorStop(1, `hsla(${hue3}, 80%, 30%, 0.4)`);

        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);

        // Draw spirals
        const spiralCount = 12;
        const centerX = width / 2;
        const centerY = height / 2;
        const bassEffect = 1 + this.currentAudioData.bass * 2;

        for (let i = 0; i < spiralCount; i++) {
            const offset = (i / spiralCount) * Math.PI * 2;
            const radius = 150 * bassEffect;
            const spiralTime = this.visualizationState.time + offset;

            ctx.beginPath();
            ctx.strokeStyle = `hsla(${(hue1 + i * 30) % 360}, 80%, 60%, 0.6)`;
            ctx.lineWidth = 3 + this.currentAudioData.level * 5;

            for (let angle = 0; angle < Math.PI * 8; angle += 0.1) {
                const spiralRadius = radius * (angle / (Math.PI * 8)) * (1 + Math.sin(spiralTime) * 0.3);
                const x = centerX + Math.cos(angle + spiralTime) * spiralRadius;
                const y = centerY + Math.sin(angle + spiralTime) * spiralRadius;

                if (angle === 0) {
                    ctx.moveTo(x, y);
                } else {
                    ctx.lineTo(x, y);
                }
            }
            ctx.stroke();
        }

        // Beat flash effect
        if (this.currentAudioData.beat) {
            ctx.fillStyle = `rgba(255, 255, 255, ${0.3 * this.currentAudioData.level})`;
            ctx.fillRect(0, 0, width, height);
        }
    }

    private renderParticles(ctx: CanvasRenderingContext2D, width: number, height: number, deltaTime: number): void {
        // Deep space background with subtle fade
        ctx.fillStyle = 'rgba(5, 0, 20, 0.15)';
        ctx.fillRect(0, 0, width, height);

        // Audio-reactive forces
        const audioIntensity = this.currentAudioData.level * 5;
        const bassForce = this.currentAudioData.bass * 15;
        const midForce = this.currentAudioData.mid * 10;
        const trebleForce = this.currentAudioData.treble * 8;
        const beatPulse = this.currentAudioData.beat ? 3 : 1;

        // Gravity well at center for audio reactivity
        const centerX = width / 2;
        const centerY = height / 2;
        const gravityStrength = audioIntensity * 0.1;

        // Update each particle based on its type
        this.visualizationState.particles.forEach((particle, index) => {
            particle.age += deltaTime;

            // Update trail
            if (particle.trail.length > 0) {
                particle.trail.forEach((point) => (point.alpha *= 0.95));
                particle.trail = particle.trail.filter((point) => point.alpha > 0.01);
            }

            // Add current position to trail
            if (particle.type === 'trail' || particle.type === 'emitter') {
                particle.trail.push({ x: particle.x, y: particle.y, alpha: 1 });
                if (particle.trail.length > 15) particle.trail.shift();
            }

            // Type-specific physics
            switch (particle.type) {
                case 'emitter':
                    this.updateEmitterParticle(particle, width, height, deltaTime, bassForce, centerX, centerY);
                    break;
                case 'spark':
                    this.updateSparkParticle(particle, width, height, deltaTime, trebleForce, beatPulse);
                    break;
                case 'trail':
                    this.updateTrailParticle(particle, width, height, deltaTime, midForce);
                    break;
                case 'explosion':
                    this.updateExplosionParticle(particle, width, height, deltaTime, audioIntensity, beatPulse);
                    break;
                case 'gravity':
                    this.updateGravityParticle(particle, width, height, deltaTime, gravityStrength, centerX, centerY);
                    break;
            }

            // Life cycle management
            particle.life -= deltaTime * 0.003;
            if (particle.life <= 0) {
                this.respawnParticle(particle, width, height);
            }
        });

        // Render particles by type for proper layering
        const particlesByType = this.visualizationState.particles.reduce(
            (acc, particle) => {
                if (!acc[particle.type]) acc[particle.type] = [];
                acc[particle.type].push(particle);
                return acc;
            },
            {} as Record<string, Particle[]>,
        );

        // Render in order: gravity -> trail -> emitter -> explosion -> spark
        ['gravity', 'trail', 'emitter', 'explosion', 'spark'].forEach((type) => {
            if (particlesByType[type]) {
                particlesByType[type].forEach((particle) => {
                    this.renderParticleByType(ctx, particle, beatPulse);
                });
            }
        });

        // Audio-reactive electromagnetic field effect
        if (this.currentAudioData.beat) {
            ctx.strokeStyle = `rgba(255, 255, 255, ${audioIntensity * 0.1})`;
            ctx.lineWidth = 2;

            // Draw connecting lines between charged particles
            for (let i = 0; i < this.visualizationState.particles.length; i++) {
                const p1 = this.visualizationState.particles[i];
                if (p1.type !== 'emitter' && p1.type !== 'explosion') continue;

                for (let j = i + 1; j < this.visualizationState.particles.length; j++) {
                    const p2 = this.visualizationState.particles[j];
                    if (p2.type !== 'emitter' && p2.type !== 'explosion') continue;

                    const dx = p2.x - p1.x;
                    const dy = p2.y - p1.y;
                    const distance = Math.sqrt(dx * dx + dy * dy);

                    if (distance < 200 && p1.charge !== p2.charge) {
                        ctx.beginPath();
                        ctx.moveTo(p1.x, p1.y);
                        ctx.lineTo(p2.x, p2.y);
                        ctx.stroke();
                    }
                }
            }
        }
    }

    private updateEmitterParticle(
        particle: Particle,
        width: number,
        height: number,
        deltaTime: number,
        bassForce: number,
        centerX: number,
        centerY: number,
    ): void {
        // Slow orbital motion around center
        const angle = particle.age * 0.01;
        const radius = 100 + Math.sin(particle.age * 0.005) * 50;
        const targetX = centerX + Math.cos(angle) * radius;
        const targetY = centerY + Math.sin(angle) * radius;

        particle.vx += (targetX - particle.x) * 0.001;
        particle.vy += (targetY - particle.y) * 0.001;

        // Bass-driven jitter
        particle.vx += (Math.random() - 0.5) * bassForce * 0.1;
        particle.vy += (Math.random() - 0.5) * bassForce * 0.1;

        particle.vx *= 0.98; // Damping
        particle.vy *= 0.98;

        particle.x += particle.vx * deltaTime;
        particle.y += particle.vy * deltaTime;
    }

    private updateSparkParticle(
        particle: Particle,
        width: number,
        height: number,
        deltaTime: number,
        trebleForce: number,
        beatPulse: number,
    ): void {
        // Rapid, erratic movement
        particle.vx += (Math.random() - 0.5) * trebleForce * 0.5;
        particle.vy += (Math.random() - 0.5) * trebleForce * 0.5;

        // Beat-driven acceleration bursts
        if (beatPulse > 1) {
            const burstAngle = Math.random() * Math.PI * 2;
            particle.vx += Math.cos(burstAngle) * trebleForce;
            particle.vy += Math.sin(burstAngle) * trebleForce;
        }

        particle.vx *= 0.95; // High damping for sparks
        particle.vy *= 0.95;

        particle.x += particle.vx * deltaTime;
        particle.y += particle.vy * deltaTime;

        // Wrap around edges
        if (particle.x < 0) particle.x = width;
        if (particle.x > width) particle.x = 0;
        if (particle.y < 0) particle.y = height;
        if (particle.y > height) particle.y = 0;
    }

    private updateTrailParticle(
        particle: Particle,
        width: number,
        height: number,
        deltaTime: number,
        midForce: number,
    ): void {
        // Smooth flowing motion
        particle.vx += Math.sin(particle.age * 0.01 + particle.x * 0.001) * midForce * 0.1;
        particle.vy += Math.cos(particle.age * 0.01 + particle.y * 0.001) * midForce * 0.1;

        particle.vx *= 0.99; // Low damping for smooth trails
        particle.vy *= 0.99;

        particle.x += particle.vx * deltaTime;
        particle.y += particle.vy * deltaTime;

        // Soft boundary reflection
        if (particle.x < 0 || particle.x > width) particle.vx *= -0.5;
        if (particle.y < 0 || particle.y > height) particle.vy *= -0.5;

        particle.x = Math.max(0, Math.min(width, particle.x));
        particle.y = Math.max(0, Math.min(height, particle.y));
    }

    private updateExplosionParticle(
        particle: Particle,
        width: number,
        height: number,
        deltaTime: number,
        audioIntensity: number,
        beatPulse: number,
    ): void {
        // Explosive outward motion from creation point
        if (particle.age < 100) {
            const explosionForce = audioIntensity * beatPulse * 2;
            particle.vx += particle.vx * explosionForce * 0.01;
            particle.vy += particle.vy * explosionForce * 0.01;
        }

        particle.x += particle.vx * deltaTime;
        particle.y += particle.vy * deltaTime;

        // Bounce off walls with energy loss
        if (particle.x < 0 || particle.x > width) {
            particle.vx *= -0.6;
            particle.x = Math.max(0, Math.min(width, particle.x));
        }
        if (particle.y < 0 || particle.y > height) {
            particle.vy *= -0.6;
            particle.y = Math.max(0, Math.min(height, particle.y));
        }
    }

    private updateGravityParticle(
        particle: Particle,
        width: number,
        height: number,
        deltaTime: number,
        gravityStrength: number,
        centerX: number,
        centerY: number,
    ): void {
        // Attracted to center with audio-reactive strength
        const dx = centerX - particle.x;
        const dy = centerY - particle.y;
        const distance = Math.sqrt(dx * dx + dy * dy) + 1;

        const force = (gravityStrength * particle.mass) / (distance * distance);
        particle.vx += (dx / distance) * force * deltaTime;
        particle.vy += (dy / distance) * force * deltaTime;

        particle.x += particle.vx * deltaTime;
        particle.y += particle.vy * deltaTime;

        // Orbital mechanics - prevent falling into center
        if (distance < 50) {
            const angle = Math.atan2(dy, dx) + Math.PI / 2;
            particle.vx += Math.cos(angle) * 2;
            particle.vy += Math.sin(angle) * 2;
        }
    }

    private renderParticleByType(ctx: CanvasRenderingContext2D, particle: Particle, beatPulse: number): void {
        const alpha = particle.life * 0.9;
        const size = particle.size * (0.8 + beatPulse * 0.4);

        switch (particle.type) {
            case 'emitter':
                this.renderEmitterParticle(ctx, particle, alpha, size);
                break;
            case 'spark':
                this.renderSparkParticle(ctx, particle, alpha, size);
                break;
            case 'trail':
                this.renderTrailParticle(ctx, particle, alpha, size);
                break;
            case 'explosion':
                this.renderExplosionParticle(ctx, particle, alpha, size);
                break;
            case 'gravity':
                this.renderGravityParticle(ctx, particle, alpha, size);
                break;
        }
    }

    private renderEmitterParticle(
        ctx: CanvasRenderingContext2D,
        particle: Particle,
        alpha: number,
        size: number,
    ): void {
        // Pulsing core with radiating rings
        const gradient = ctx.createRadialGradient(particle.x, particle.y, 0, particle.x, particle.y, size * 2);
        gradient.addColorStop(0, `rgba(255, 107, 53, ${alpha})`);
        gradient.addColorStop(0.5, `rgba(255, 107, 53, ${alpha * 0.5})`);
        gradient.addColorStop(1, `rgba(255, 107, 53, 0)`);

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, size * 2, 0, Math.PI * 2);
        ctx.fill();

        // Draw trail
        if (particle.trail.length > 1) {
            ctx.strokeStyle = `rgba(255, 147, 30, ${alpha * 0.6})`;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(particle.trail[0].x, particle.trail[0].y);
            for (let i = 1; i < particle.trail.length; i++) {
                ctx.lineTo(particle.trail[i].x, particle.trail[i].y);
            }
            ctx.stroke();
        }
    }

    private renderSparkParticle(ctx: CanvasRenderingContext2D, particle: Particle, alpha: number, size: number): void {
        // Bright point with cross pattern
        ctx.fillStyle = `rgba(255, 210, 63, ${alpha})`;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, size, 0, Math.PI * 2);
        ctx.fill();

        // Cross pattern
        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.8})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(particle.x - size * 2, particle.y);
        ctx.lineTo(particle.x + size * 2, particle.y);
        ctx.moveTo(particle.x, particle.y - size * 2);
        ctx.lineTo(particle.x, particle.y + size * 2);
        ctx.stroke();
    }

    private renderTrailParticle(ctx: CanvasRenderingContext2D, particle: Particle, alpha: number, size: number): void {
        // Draw trail first
        if (particle.trail.length > 1) {
            for (let i = 0; i < particle.trail.length - 1; i++) {
                const t1 = particle.trail[i];
                const t2 = particle.trail[i + 1];
                const trailAlpha = t1.alpha * alpha * 0.7;

                ctx.strokeStyle = `rgba(88, 166, 255, ${trailAlpha})`;
                ctx.lineWidth = size * (i / particle.trail.length);
                ctx.beginPath();
                ctx.moveTo(t1.x, t1.y);
                ctx.lineTo(t2.x, t2.y);
                ctx.stroke();
            }
        }

        // Main particle
        ctx.fillStyle = `rgba(88, 166, 255, ${alpha})`;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, size, 0, Math.PI * 2);
        ctx.fill();
    }

    private renderExplosionParticle(
        ctx: CanvasRenderingContext2D,
        particle: Particle,
        alpha: number,
        size: number,
    ): void {
        // Explosive burst effect
        const spikes = 8;
        const innerRadius = size * 0.5;
        const outerRadius = size * 1.5;

        ctx.fillStyle = `rgba(188, 140, 255, ${alpha})`;
        ctx.beginPath();

        for (let i = 0; i < spikes * 2; i++) {
            const angle = (i * Math.PI) / spikes;
            const radius = i % 2 === 0 ? outerRadius : innerRadius;
            const x = particle.x + Math.cos(angle) * radius;
            const y = particle.y + Math.sin(angle) * radius;

            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }
        ctx.closePath();
        ctx.fill();
    }

    private renderGravityParticle(
        ctx: CanvasRenderingContext2D,
        particle: Particle,
        alpha: number,
        size: number,
    ): void {
        // Orbital ring effect
        const gradient = ctx.createRadialGradient(particle.x, particle.y, 0, particle.x, particle.y, size * 1.5);
        gradient.addColorStop(0, `rgba(86, 211, 100, ${alpha * 0.1})`);
        gradient.addColorStop(0.7, `rgba(86, 211, 100, ${alpha})`);
        gradient.addColorStop(1, `rgba(86, 211, 100, 0)`);

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, size * 1.5, 0, Math.PI * 2);
        ctx.fill();

        // Inner core
        ctx.fillStyle = `rgba(86, 211, 100, ${alpha})`;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, size * 0.3, 0, Math.PI * 2);
        ctx.fill();
    }

    private respawnParticle(particle: Particle, width: number, height: number): void {
        particle.life = 1;
        particle.age = 0;
        particle.trail = [];

        switch (particle.type) {
            case 'emitter':
                particle.x = width / 2 + (Math.random() - 0.5) * 200;
                particle.y = height / 2 + (Math.random() - 0.5) * 200;
                particle.vx = (Math.random() - 0.5) * 2;
                particle.vy = (Math.random() - 0.5) * 2;
                break;
            case 'spark':
                particle.x = Math.random() * width;
                particle.y = Math.random() * height;
                particle.vx = (Math.random() - 0.5) * 8;
                particle.vy = (Math.random() - 0.5) * 8;
                break;
            case 'trail':
                particle.x = Math.random() * width;
                particle.y = Math.random() * height;
                particle.vx = (Math.random() - 0.5) * 4;
                particle.vy = (Math.random() - 0.5) * 4;
                break;
            case 'explosion':
                particle.x = width / 2 + (Math.random() - 0.5) * width * 0.5;
                particle.y = height / 2 + (Math.random() - 0.5) * height * 0.5;
                const angle = Math.random() * Math.PI * 2;
                const speed = Math.random() * 10 + 5;
                particle.vx = Math.cos(angle) * speed;
                particle.vy = Math.sin(angle) * speed;
                break;
            case 'gravity':
                const spawnRadius = Math.random() * 300 + 100;
                const spawnAngle = Math.random() * Math.PI * 2;
                particle.x = width / 2 + Math.cos(spawnAngle) * spawnRadius;
                particle.y = height / 2 + Math.sin(spawnAngle) * spawnRadius;
                particle.vx = Math.cos(spawnAngle + Math.PI / 2) * 3;
                particle.vy = Math.sin(spawnAngle + Math.PI / 2) * 3;
                break;
        }
    }

    private renderSpiral(ctx: CanvasRenderingContext2D, width: number, height: number, deltaTime: number): void {
        // Dark background with slight fade
        ctx.fillStyle = 'rgba(0, 0, 20, 0.1)';
        ctx.fillRect(0, 0, width, height);

        const centerX = width / 2;
        const centerY = height / 2;
        const spiralCount = 8;

        for (let i = 0; i < spiralCount; i++) {
            const offset = (i / spiralCount) * Math.PI * 2;
            const rotationSpeed = 0.5 + i * 0.1 + this.currentAudioData.bass;
            const spiralTime = this.visualizationState.time * rotationSpeed + offset;

            // Audio reactive radius
            const baseRadius = Math.min(width, height) * 0.3;
            const audioRadius = baseRadius * (1 + this.currentAudioData.level * 0.5);
            const frequencyEffect = [
                this.currentAudioData.bass,
                this.currentAudioData.mid,
                this.currentAudioData.treble,
            ][i % 3];
            const radius = audioRadius * (1 + frequencyEffect);

            ctx.beginPath();
            ctx.strokeStyle = `hsla(${(i * 45 + this.visualizationState.time * 20) % 360}, 80%, 60%, 0.8)`;
            ctx.lineWidth = 2 + this.currentAudioData.level * 4;

            const points = 200;
            for (let j = 0; j <= points; j++) {
                const progress = j / points;
                const angle = progress * Math.PI * 6 + spiralTime;
                const spiralRadius = radius * progress;

                const x = centerX + Math.cos(angle) * spiralRadius;
                const y = centerY + Math.sin(angle) * spiralRadius;

                if (j === 0) {
                    ctx.moveTo(x, y);
                } else {
                    ctx.lineTo(x, y);
                }
            }
            ctx.stroke();

            // Beat expansion effect
            if (this.currentAudioData.beat) {
                ctx.beginPath();
                ctx.arc(centerX, centerY, radius * 1.5, 0, Math.PI * 2);
                ctx.strokeStyle = `hsla(${(i * 45) % 360}, 100%, 80%, 0.3)`;
                ctx.lineWidth = 8;
                ctx.stroke();
            }
        }
    }

    private renderWaveform(ctx: CanvasRenderingContext2D, width: number, height: number, deltaTime: number): void {
        // Gradient background
        const gradient = ctx.createLinearGradient(0, 0, 0, height);
        gradient.addColorStop(0, 'rgba(10, 10, 40, 1)');
        gradient.addColorStop(1, 'rgba(0, 0, 10, 1)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);

        // Create simulated waveform based on frequency bands
        const centerY = height / 2;
        const points = 100;

        // Bass waveform (bottom)
        ctx.beginPath();
        ctx.strokeStyle = '#ff6b35';
        ctx.lineWidth = 3 + this.currentAudioData.bass * 5;

        for (let i = 0; i <= points; i++) {
            const x = (i / points) * width;
            const progress = (i / points) * Math.PI * 4 + this.visualizationState.time;
            const amplitude = this.currentAudioData.bass * 100;
            const y = centerY + Math.sin(progress) * amplitude + height * 0.25;

            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }
        ctx.stroke();

        // Mid waveform (center)
        ctx.beginPath();
        ctx.strokeStyle = '#f7931e';
        ctx.lineWidth = 2 + this.currentAudioData.mid * 4;

        for (let i = 0; i <= points; i++) {
            const x = (i / points) * width;
            const progress = (i / points) * Math.PI * 6 + this.visualizationState.time * 1.5;
            const amplitude = this.currentAudioData.mid * 80;
            const y = centerY + Math.sin(progress) * amplitude;

            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }
        ctx.stroke();

        // Treble waveform (top)
        ctx.beginPath();
        ctx.strokeStyle = '#ffd23f';
        ctx.lineWidth = 1 + this.currentAudioData.treble * 3;

        for (let i = 0; i <= points; i++) {
            const x = (i / points) * width;
            const progress = (i / points) * Math.PI * 8 + this.visualizationState.time * 2;
            const amplitude = this.currentAudioData.treble * 60;
            const y = centerY + Math.sin(progress) * amplitude - height * 0.25;

            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }
        ctx.stroke();

        // Beat pulse effect
        if (this.currentAudioData.beat) {
            ctx.beginPath();
            ctx.arc(width / 2, height / 2, 50 + this.currentAudioData.level * 100, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(255, 255, 255, ${0.6 * this.currentAudioData.level})`;
            ctx.lineWidth = 5;
            ctx.stroke();
        }
    }

    private renderHyperspace(ctx: CanvasRenderingContext2D, width: number, height: number, deltaTime: number): void {
        // 3D tunnel effect with streaking stars
        ctx.fillStyle = 'rgba(0, 0, 0, 0.1)';
        ctx.fillRect(0, 0, width, height);

        const centerX = width / 2;
        const centerY = height / 2;
        const maxRadius = Math.max(width, height);

        // Draw tunnel walls
        const segments = 32;
        const tunnelDepth = 10;

        for (let depth = 0; depth < tunnelDepth; depth++) {
            const depthRatio = depth / tunnelDepth;
            const radius = maxRadius * (0.1 + depthRatio * 0.4) * (1 + this.currentAudioData.bass * 0.5);
            const z = (this.visualizationState.time * 100 + depth * 50) % 500;
            const scale = 500 / (z + 1);

            ctx.strokeStyle = `hsla(${(240 + this.currentAudioData.energy * 120) % 360}, 70%, ${50 - depth * 3}%, ${0.8 / (depth + 1)})`;
            ctx.lineWidth = 2 * scale;

            ctx.beginPath();
            for (let i = 0; i <= segments; i++) {
                const angle = (i / segments) * Math.PI * 2;
                const x = centerX + Math.cos(angle) * radius * scale;
                const y = centerY + Math.sin(angle) * radius * scale;

                if (i === 0) {
                    ctx.moveTo(x, y);
                } else {
                    ctx.lineTo(x, y);
                }
            }
            ctx.stroke();
        }

        // Add streaking stars
        const starCount = 50;
        for (let i = 0; i < starCount; i++) {
            const angle = (i / starCount) * Math.PI * 2 + this.visualizationState.time * 0.1;
            const distance = 200 + (i % 3) * 100;
            const streak = 10 + this.currentAudioData.level * 20;

            const x1 = centerX + Math.cos(angle) * distance;
            const y1 = centerY + Math.sin(angle) * distance;
            const x2 = centerX + Math.cos(angle) * (distance - streak);
            const y2 = centerY + Math.sin(angle) * (distance - streak);

            ctx.strokeStyle = `hsla(${(200 + i * 7) % 360}, 80%, 70%, 0.8)`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
        }

        // Beat flash
        if (this.currentAudioData.beat) {
            ctx.fillStyle = `rgba(255, 255, 255, ${0.2 * this.currentAudioData.level})`;
            ctx.fillRect(0, 0, width, height);
        }
    }

    private renderBubbles(ctx: CanvasRenderingContext2D, width: number, height: number, deltaTime: number): void {
        // Underwater ambience with gentle blue gradient
        const gradient = ctx.createLinearGradient(0, 0, 0, height);
        gradient.addColorStop(0, 'rgba(0, 30, 60, 0.05)');
        gradient.addColorStop(1, 'rgba(0, 50, 100, 0.1)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);

        // Initialize bubbles if not already done
        if (this.visualizationState.particles.length === 0) {
            this.initializeBubbles();
        }

        // Audio-reactive underwater effects
        const windForce = this.currentAudioData.mid * 8;
        const buoyancy = 1.2 + this.currentAudioData.bass * 1.5;
        const turbulence = this.currentAudioData.treble * 3;
        const currentStrength = this.currentAudioData.level * 2;

        // Update bubble physics
        this.visualizationState.particles.forEach((bubble) => {
            bubble.age += deltaTime;

            // Realistic bubble physics
            const bubbleSize = bubble.size * (1 + Math.sin(bubble.age * 0.05) * 0.1);

            // Buoyancy force (larger bubbles rise faster)
            const buoyancyForce = -0.03 * buoyancy * (bubbleSize / 20);
            bubble.vy += buoyancyForce;

            // Wind/current effects
            const windPhase = bubble.age * 0.02 + bubble.x * 0.01;
            bubble.vx += Math.sin(windPhase) * windForce * 0.1;
            bubble.vx += (Math.random() - 0.5) * currentStrength * 0.5;

            // Turbulence from treble
            bubble.vx += (Math.random() - 0.5) * turbulence * 0.3;
            bubble.vy += (Math.random() - 0.5) * turbulence * 0.2;

            // Water resistance (more for larger bubbles)
            const resistance = 0.98 - bubbleSize / 1000;
            bubble.vx *= resistance;
            bubble.vy *= resistance;

            // Update position
            bubble.x += bubble.vx * deltaTime;
            bubble.y += bubble.vy * deltaTime;

            // Horizontal wrapping
            if (bubble.x < -bubble.size) bubble.x = width + bubble.size;
            if (bubble.x > width + bubble.size) bubble.x = -bubble.size;

            // Reset if bubble reaches surface
            if (bubble.y < -bubble.size) {
                bubble.y = height + Math.random() * 50;
                bubble.x = Math.random() * width;
                bubble.vx = (Math.random() - 0.5) * 2;
                bubble.vy = -Math.random() * 2 - 1;
                bubble.size = Math.random() * 30 + 15;
                bubble.color = `hsla(${180 + Math.random() * 60}, 70%, ${60 + Math.random() * 30}%, 0.6)`;
                bubble.age = 0;
            }

            // Life cycle
            bubble.life -= deltaTime * 0.002;
            if (bubble.life <= 0) {
                bubble.life = 1;
                bubble.y = height + Math.random() * 50;
                bubble.age = 0;
            }
        });

        // Render bubbles with realistic effects
        this.visualizationState.particles.forEach((bubble) => {
            const bubbleAlpha = bubble.life * 0.8;
            const dynamicSize =
                bubble.size * (1 + Math.sin(bubble.age * 0.05) * 0.1) * (1 + this.currentAudioData.level * 0.3);

            // Main bubble body with realistic gradient
            const mainGradient = ctx.createRadialGradient(
                bubble.x - dynamicSize * 0.3,
                bubble.y - dynamicSize * 0.3,
                0,
                bubble.x,
                bubble.y,
                dynamicSize,
            );

            // Extract HSL values for gradient manipulation
            const hslMatch = bubble.color.match(/hsla?\((\d+),\s*(\d+)%,\s*(\d+)%/);
            if (hslMatch) {
                const [, h, s, l] = hslMatch;
                mainGradient.addColorStop(
                    0,
                    `hsla(${h}, ${s}%, ${Math.min(100, parseInt(l) + 20)}%, ${bubbleAlpha * 0.9})`,
                );
                mainGradient.addColorStop(0.4, `hsla(${h}, ${s}%, ${l}%, ${bubbleAlpha * 0.7})`);
                mainGradient.addColorStop(
                    0.8,
                    `hsla(${h}, ${s}%, ${Math.max(0, parseInt(l) - 10)}%, ${bubbleAlpha * 0.4})`,
                );
                mainGradient.addColorStop(
                    1,
                    `hsla(${h}, ${s}%, ${Math.max(0, parseInt(l) - 20)}%, ${bubbleAlpha * 0.1})`,
                );
            }

            ctx.fillStyle = mainGradient;
            ctx.beginPath();
            ctx.arc(bubble.x, bubble.y, dynamicSize, 0, Math.PI * 2);
            ctx.fill();

            // Bubble rim/surface tension effect
            ctx.strokeStyle = `rgba(200, 230, 255, ${bubbleAlpha * 0.6})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(bubble.x, bubble.y, dynamicSize, 0, Math.PI * 2);
            ctx.stroke();

            // Multiple highlight spots for realism
            const highlights = [
                { x: -0.35, y: -0.35, size: 0.25, alpha: 0.8 },
                { x: -0.15, y: -0.45, size: 0.12, alpha: 0.6 },
                { x: 0.25, y: -0.25, size: 0.08, alpha: 0.4 },
            ];

            highlights.forEach((highlight, index) => {
                const highlightIntensity =
                    0.4 + this.currentAudioData.treble * 0.6 + Math.sin(bubble.age * 0.1 + index) * 0.2;
                ctx.fillStyle = `rgba(255, 255, 255, ${bubbleAlpha * highlight.alpha * highlightIntensity})`;
                ctx.beginPath();
                ctx.arc(
                    bubble.x + highlight.x * dynamicSize,
                    bubble.y + highlight.y * dynamicSize,
                    highlight.size * dynamicSize,
                    0,
                    Math.PI * 2,
                );
                ctx.fill();
            });

            // Caustic light effects on beat
            if (this.currentAudioData.beat) {
                const causticGradient = ctx.createRadialGradient(
                    bubble.x,
                    bubble.y,
                    0,
                    bubble.x,
                    bubble.y,
                    dynamicSize * 2,
                );
                causticGradient.addColorStop(0, `rgba(100, 200, 255, ${this.currentAudioData.level * 0.2})`);
                causticGradient.addColorStop(0.5, `rgba(150, 220, 255, ${this.currentAudioData.level * 0.1})`);
                causticGradient.addColorStop(1, 'rgba(150, 220, 255, 0)');

                ctx.fillStyle = causticGradient;
                ctx.beginPath();
                ctx.arc(bubble.x, bubble.y, dynamicSize * 2, 0, Math.PI * 2);
                ctx.fill();
            }
        });

        // Underwater particle effects
        if (this.currentAudioData.level > 0.3) {
            const particleCount = Math.floor(this.currentAudioData.level * 20);
            for (let i = 0; i < particleCount; i++) {
                const px = Math.random() * width;
                const py = Math.random() * height;
                const pSize = Math.random() * 3 + 1;
                const pAlpha = this.currentAudioData.level * 0.5;

                ctx.fillStyle = `rgba(150, 200, 255, ${pAlpha})`;
                ctx.beginPath();
                ctx.arc(px, py, pSize, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }

    private renderWild(ctx: CanvasRenderingContext2D, width: number, height: number, deltaTime: number): void {
        // 1960s rock-inspired high-energy effects
        ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
        ctx.fillRect(0, 0, width, height);

        const centerX = width / 2;
        const centerY = height / 2;

        // Strobing background colors
        const strobeIntensity = this.currentAudioData.beat ? 0.8 : 0.2;
        const hue = (this.visualizationState.time * 50) % 360;
        ctx.fillStyle = `hsla(${hue}, 100%, 50%, ${strobeIntensity * this.currentAudioData.level * 0.3})`;
        ctx.fillRect(0, 0, width, height);

        // Crazy geometric shapes
        const shapeCount = 8;
        for (let i = 0; i < shapeCount; i++) {
            const offset = (i / shapeCount) * Math.PI * 2;
            const rotationSpeed = 2 + i * 0.5 + this.currentAudioData.energy * 3;
            const rotation = this.visualizationState.time * rotationSpeed + offset;

            const shapeSize = 50 + i * 20 + this.currentAudioData.level * 100;
            const distance = 100 + Math.sin(this.visualizationState.time + i) * 50;

            const x = centerX + Math.cos(rotation) * distance;
            const y = centerY + Math.sin(rotation) * distance;

            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(rotation);

            // Wild colors
            const wildHue = (hue + i * 45 + this.visualizationState.time * 100) % 360;
            ctx.strokeStyle = `hsla(${wildHue}, 100%, 60%, 0.8)`;
            ctx.fillStyle = `hsla(${wildHue + 180}, 90%, 50%, 0.3)`;
            ctx.lineWidth = 3 + this.currentAudioData.bass * 5;

            // Draw wild shape (star-like)
            ctx.beginPath();
            const points = 6;
            for (let j = 0; j < points; j++) {
                const angle = (j / points) * Math.PI * 2;
                const radius = j % 2 === 0 ? shapeSize : shapeSize * 0.4;
                const px = Math.cos(angle) * radius;
                const py = Math.sin(angle) * radius;

                if (j === 0) {
                    ctx.moveTo(px, py);
                } else {
                    ctx.lineTo(px, py);
                }
            }
            ctx.closePath();
            ctx.fill();
            ctx.stroke();

            ctx.restore();
        }

        // Lightning-like effects
        if (this.currentAudioData.beat || this.currentAudioData.level > 0.6) {
            const lightningCount = 5;
            for (let i = 0; i < lightningCount; i++) {
                ctx.strokeStyle = `rgba(255, 255, 255, ${Math.random() * 0.8 + 0.2})`;
                ctx.lineWidth = Math.random() * 4 + 1;

                ctx.beginPath();
                let x = Math.random() * width;
                let y = Math.random() * height;
                ctx.moveTo(x, y);

                const segments = 8;
                for (let j = 0; j < segments; j++) {
                    x += (Math.random() - 0.5) * 100;
                    y += (Math.random() - 0.5) * 100;
                    x = Math.max(0, Math.min(width, x));
                    y = Math.max(0, Math.min(height, y));
                    ctx.lineTo(x, y);
                }
                ctx.stroke();
            }
        }

        // Frequency bars around the edge
        const barCount = 20;
        for (let i = 0; i < barCount; i++) {
            const side = Math.floor(i / 5); // 0=top, 1=right, 2=bottom, 3=left
            const pos = (i % 5) / 5;
            const intensity = [
                this.currentAudioData.bass,
                this.currentAudioData.mid,
                this.currentAudioData.treble,
                this.currentAudioData.level,
            ][side];
            const barHeight = intensity * 100;

            ctx.fillStyle = `hsla(${(hue + i * 18) % 360}, 90%, 60%, 0.8)`;

            let x, y, w, h;
            switch (side) {
                case 0: // top
                    x = pos * width;
                    y = 0;
                    w = width / 5;
                    h = barHeight;
                    break;
                case 1: // right
                    x = width - barHeight;
                    y = pos * height;
                    w = barHeight;
                    h = height / 5;
                    break;
                case 2: // bottom
                    x = (1 - pos) * width - width / 5;
                    y = height - barHeight;
                    w = width / 5;
                    h = barHeight;
                    break;
                case 3: // left
                    x = 0;
                    y = (1 - pos) * height - height / 5;
                    w = barHeight;
                    h = height / 5;
                    break;
            }
            ctx.fillRect(x!, y!, w!, h!);
        }
    }

    private renderRandom(ctx: CanvasRenderingContext2D, width: number, height: number, deltaTime: number): void {
        // Auto-cycle through all modes
        const modeList = ['psychedelic', 'particles', 'spiral', 'waveform', 'hyperspace', 'bubbles', 'wild'];
        const cycleDuration = 10000; // 10 seconds per mode
        const currentModeIndex = Math.floor((this.visualizationState.time * 100) / cycleDuration) % modeList.length;
        const currentMode = modeList[currentModeIndex];

        // Switch to the current mode temporarily
        const originalMode = this.visualizationState.mode;
        this.visualizationState.mode = currentMode;

        // Render the selected mode
        switch (currentMode) {
            case 'psychedelic':
                this.renderPsychedelic(ctx, width, height, deltaTime);
                break;
            case 'particles':
                this.renderParticles(ctx, width, height, deltaTime);
                break;
            case 'spiral':
                this.renderSpiral(ctx, width, height, deltaTime);
                break;
            case 'waveform':
                this.renderWaveform(ctx, width, height, deltaTime);
                break;
            case 'hyperspace':
                this.renderHyperspace(ctx, width, height, deltaTime);
                break;
            case 'bubbles':
                this.renderBubbles(ctx, width, height, deltaTime);
                break;
            case 'wild':
                this.renderWild(ctx, width, height, deltaTime);
                break;
        }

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
