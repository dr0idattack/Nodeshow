class VisualizationController {
    constructor() {
        this.visualizationState = {
            mode: 'psychedelic',
            isActive: false,
            canvas: null,
            context: null,
            animationFrame: null,
            particles: [],
            time: 0,
            lastFrame: 0,
            palette: null,
        };

        this.currentAudioData = {
            level: 0,
            bass: 0,
            mid: 0,
            treble: 0,
            beat: false,
            tempo: 120,
            energy: 0,
        };

        this.colorState = {
            currentHue: Math.random() * 360,
            targetHue: Math.random() * 360,
            currentSaturation: 80,
            targetSaturation: 90,
            currentLightness: 58,
            targetLightness: 60,
            lastShift: Date.now(),
        };
        this.lastBeatState = false;

        this.availableModes = [
            { id: 'psychedelic', name: 'Psychedelic', description: 'Flowing gradients with spirals', enabled: true },
            { id: 'particles', name: 'Particles', description: '100 dynamic particles with physics', enabled: true },
            { id: 'spiral', name: 'Spiral', description: '8 concurrent audio-reactive spirals', enabled: true },
            { id: 'waveform', name: 'Waveform', description: 'Audio waveforms with morphing shapes', enabled: true },
            { id: 'hyperspace', name: 'Hyperspace', description: '3D tunnel with streaking stars', enabled: true },
            { id: 'bubbles', name: 'Bubbles', description: 'Realistic bubble physics with wind', enabled: true },
            { id: 'wild', name: 'Wild', description: '1960s rock-inspired high-energy effects', enabled: true },
            { id: 'fractal', name: 'Fractal', description: 'Mandelbrot fractal zoom', enabled: true },
            { id: 'laser', name: 'Laser Grid', description: 'Laser grid patterns', enabled: true },
            { id: 'plasma', name: 'Plasma', description: 'Plasma wave effects', enabled: true },
            { id: 'tunnel', name: 'Tunnel', description: '3D tunnel effect', enabled: true },
            { id: 'kaleidoscope', name: 'Kaleidoscope', description: 'Kaleidoscope patterns', enabled: true },
            { id: 'shapes', name: 'Geometric', description: 'Geometric shapes', enabled: true },
            { id: 'fire', name: 'Fire', description: 'Fire effect', enabled: true },
            { id: 'aurora', name: 'Aurora', description: 'Aurora borealis', enabled: true },
            { id: 'matrix', name: 'Matrix', description: 'Matrix rain effect', enabled: true },
            { id: 'oscilloscope', name: 'Oscilloscope', description: 'Oscilloscope display', enabled: true },
            { id: 'bars', name: 'Frequency Bars', description: 'Frequency bar chart', enabled: true },
            { id: 'ripples', name: 'Ripples', description: 'Water ripple effects', enabled: true },
            { id: 'chromatic', name: 'Chromatic', description: 'Chromatic aberration', enabled: true },
            { id: 'glitch', name: 'Glitch', description: 'Digital glitch effects', enabled: true },
            { id: 'vortex', name: 'Vortex', description: 'Vortex spiral', enabled: true },
            { id: 'lava', name: 'Lava Lamp', description: 'Lava lamp effect', enabled: true },
            { id: 'random', name: 'Random', description: 'Auto-cycle through all modes', enabled: true },
        ];
    }

    updateColorState(deltaTime) {
        const blend = 1 - Math.pow(0.92, deltaTime);
        this.colorState.currentHue = this.lerpHue(this.colorState.currentHue, this.colorState.targetHue, blend);
        this.colorState.currentSaturation = this.lerp(
            this.colorState.currentSaturation,
            this.colorState.targetSaturation,
            blend,
        );
        this.colorState.currentLightness = this.lerp(
            this.colorState.currentLightness,
            this.colorState.targetLightness,
            blend,
        );
    }

    shiftColorPalette() {
        const randomShift = 60 + Math.random() * 180;
        const energyBoost = this.currentAudioData.energy ? this.currentAudioData.energy * 40 : 0;
        const trebleBias = this.currentAudioData.treble ? this.currentAudioData.treble * 20 : 10;

        this.colorState.targetHue = (this.colorState.currentHue + randomShift) % 360;
        this.colorState.targetSaturation = 78 + Math.random() * 18;
        this.colorState.targetLightness = 48 + Math.random() * 12 + energyBoost * 0.2 + trebleBias * 0.1;
        this.colorState.lastShift = Date.now();
    }

    lerp(start, end, amount) {
        return start + (end - start) * amount;
    }

    lerpHue(start, end, amount) {
        let difference = ((end - start + 540) % 360) - 180;
        return (start + difference * amount + 360) % 360;
    }

    hslaString(color, alpha = 1) {
        return `hsla(${color.h.toFixed(1)}, ${color.s.toFixed(0)}%, ${color.l.toFixed(0)}%, ${alpha})`;
    }

    getPalette() {
        const baseHue = this.colorState.currentHue;
        const saturation = this.colorState.currentSaturation;
        const lightness = this.colorState.currentLightness;

        const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

        return {
            base: { h: baseHue, s: clamp(saturation, 65, 100), l: clamp(lightness, 30, 70) },
            highlight: {
                h: (baseHue + 35) % 360,
                s: clamp(saturation + 8, 70, 100),
                l: clamp(lightness + 18, 45, 80),
            },
            ember: {
                h: (baseHue + 60) % 360,
                s: clamp(saturation + 12, 75, 100),
                l: clamp(lightness + 25, 55, 85),
            },
            shadow: {
                h: baseHue,
                s: clamp(saturation - 10, 50, 90),
                l: clamp(lightness - 25, 10, 40),
            },
            cool: {
                h: (baseHue + 200) % 360,
                s: clamp(90, 70, 100),
                l: clamp(55, 40, 75),
            },
            electric: {
                h: (baseHue + 295) % 360,
                s: clamp(95, 75, 100),
                l: clamp(60, 45, 80),
            },
        };
    }

    shiftColor(color, adjustments = {}) {
        const nextHue = (color.h + (adjustments.h || 0) + 360) % 360;
        const nextSat = Math.max(0, Math.min(100, color.s + (adjustments.s || 0)));
        const nextLight = Math.max(0, Math.min(100, color.l + (adjustments.l || 0)));
        return { h: nextHue, s: nextSat, l: nextLight };
    }

    getAvailableModes() {
        return this.availableModes;
    }

    getCurrentMode() {
        return this.visualizationState.mode;
    }

    setVisualizationMode(mode) {
        const availableMode = this.availableModes.find((m) => m.id === mode);
        if (!availableMode || !availableMode.enabled) {
            console.error(`Visualization mode not available: ${mode}`);
            return false;
        }

        this.visualizationState.mode = mode;
        this.resetVisualizationState();
        return true;
    }

    startVisualization(canvas) {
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

    stopVisualization() {
        if (this.visualizationState.animationFrame) {
            cancelAnimationFrame(this.visualizationState.animationFrame);
        }

        this.visualizationState.isActive = false;
        this.visualizationState.animationFrame = null;
        this.visualizationState.canvas = null;
        this.visualizationState.context = null;
    }

    updateAudioData(audioData) {
        const previousBeat = this.currentAudioData.beat;
        this.currentAudioData = { ...this.currentAudioData, ...audioData };
        const beatTriggered = this.currentAudioData.beat && !previousBeat;
        if (beatTriggered || Date.now() - this.colorState.lastShift > 3000) {
            this.shiftColorPalette();
        }
        this.lastBeatState = this.currentAudioData.beat;
    }

    resetVisualizationState() {
        this.visualizationState.particles = [];
        this.visualizationState.time = 0;

        if (this.visualizationState.mode === 'particles') {
            this.initializeParticles();
        } else if (this.visualizationState.mode === 'bubbles') {
            this.initializeBubbles();
        }
    }

    initializeBubbles() {
        if (!this.visualizationState.canvas) return;

        const { width, height } = this.visualizationState.canvas;
        const palette = this.visualizationState.palette || this.getPalette();

        for (let i = 0; i < 25; i++) {
            this.visualizationState.particles.push({
                x: Math.random() * width,
                y: height + Math.random() * 100,
                vx: (Math.random() - 0.5) * 2,
                vy: -Math.random() * 3 - 1,
                size: Math.random() * 30 + 15,
                color: this.hslaString(this.shiftColor(palette.cool, { h: Math.random() * 40 - 20, l: 10 }), 0.55),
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

    initializeParticles() {
        this.visualizationState.particles = [];

        if (!this.visualizationState.canvas) return;

        const { width, height } = this.visualizationState.canvas;
        const palette = this.visualizationState.palette || this.getPalette();

        const particleTypes = [
            { type: 'emitter', count: 8, color: this.hslaString(palette.ember, 1), size: 8 },
            { type: 'spark', count: 50, color: this.hslaString(palette.highlight, 1), size: 3 },
            { type: 'trail', count: 30, color: this.hslaString(palette.cool, 1), size: 5 },
            { type: 'explosion', count: 12, color: this.hslaString(palette.electric, 1), size: 6 },
            { type: 'gravity', count: 20, color: this.hslaString(palette.base, 1), size: 4 },
        ];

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

    animate() {
        if (!this.visualizationState.isActive || !this.visualizationState.context || !this.visualizationState.canvas) {
            return;
        }

        const now = Date.now();
        const deltaTime = (now - this.visualizationState.lastFrame) / 16.67;
        this.visualizationState.lastFrame = now;
        this.visualizationState.time += deltaTime * 0.02;

        this.updateColorState(deltaTime);
        this.visualizationState.palette = this.getPalette();

        const ctx = this.visualizationState.context;
        const { width, height } = this.visualizationState.canvas;
        ctx.clearRect(0, 0, width, height);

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

    renderPsychedelic(ctx, width, height, deltaTime) {
        const palette = this.visualizationState.palette || this.getPalette();
        const gradient = ctx.createRadialGradient(
            width / 2,
            height / 2,
            0,
            width / 2,
            height / 2,
            Math.max(width, height) / 2,
        );

        const bassHue = this.shiftColor(palette.base, { h: this.currentAudioData.bass * 160 });
        const midHue = this.shiftColor(palette.highlight, { h: 90 + this.currentAudioData.mid * 150 });
        const trebleHue = this.shiftColor(palette.electric, { h: 180 + this.currentAudioData.treble * 90 });

        gradient.addColorStop(0, this.hslaString(bassHue, 0.92));
        gradient.addColorStop(0.5, this.hslaString(midHue, 0.7));
        gradient.addColorStop(
            1,
            this.hslaString(this.shiftColor(palette.shadow, { l: this.currentAudioData.energy * 12 }), 0.55),
        );

        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);

        const spiralCount = 12;
        const centerX = width / 2;
        const centerY = height / 2;
        const bassEffect = 1 + this.currentAudioData.bass * 2;
        const lineColor = this.hslaString(
            this.shiftColor(palette.highlight, { h: this.currentAudioData.mid * 60, l: 10 }),
            0.85,
        );

        for (let i = 0; i < spiralCount; i++) {
            const offset = (i / spiralCount) * Math.PI * 2;
            const radius = 150 * bassEffect;
            const spiralTime = this.visualizationState.time + offset;

            ctx.beginPath();
            ctx.strokeStyle = lineColor;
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

        if (this.currentAudioData.beat) {
            ctx.fillStyle = this.hslaString(
                this.shiftColor(palette.ember, { l: 15 }),
                0.25 + this.currentAudioData.level * 0.3,
            );
            ctx.fillRect(0, 0, width, height);
        }
    }

    renderParticles(ctx, width, height, deltaTime) {
        const palette = this.visualizationState.palette || this.getPalette();
        ctx.fillStyle = this.hslaString(this.shiftColor(palette.shadow, { l: -10 }), 0.22);
        ctx.fillRect(0, 0, width, height);

        const audioIntensity = this.currentAudioData.level * 5;
        const bassForce = this.currentAudioData.bass * 15;
        const midForce = this.currentAudioData.mid * 10;
        const trebleForce = this.currentAudioData.treble * 8;
        const beatPulse = this.currentAudioData.beat ? 3 : 1;

        const centerX = width / 2;
        const centerY = height / 2;
        const gravityStrength = audioIntensity * 0.1;

        this.visualizationState.particles.forEach((particle, index) => {
            particle.age += deltaTime;

            if (particle.trail.length > 0) {
                particle.trail.forEach((point) => (point.alpha *= 0.95));
                particle.trail = particle.trail.filter((point) => point.alpha > 0.01);
            }

            if (particle.type === 'trail' || particle.type === 'emitter') {
                particle.trail.push({ x: particle.x, y: particle.y, alpha: 1 });
                if (particle.trail.length > 15) particle.trail.shift();
            }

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

            particle.life -= deltaTime * 0.003;
            if (particle.life <= 0) {
                this.respawnParticle(particle, width, height);
            }
        });

        const particlesByType = this.visualizationState.particles.reduce((acc, particle) => {
            if (!acc[particle.type]) acc[particle.type] = [];
            acc[particle.type].push(particle);
            return acc;
        }, {});

        ['gravity', 'trail', 'emitter', 'explosion', 'spark'].forEach((type) => {
            if (particlesByType[type]) {
                particlesByType[type].forEach((particle) => {
                    this.renderParticleByType(ctx, particle, beatPulse, palette);
                });
            }
        });

        if (this.currentAudioData.beat) {
            ctx.strokeStyle = this.hslaString(this.shiftColor(palette.highlight, { l: 12 }), audioIntensity * 0.09);
            ctx.lineWidth = 2;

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

    updateEmitterParticle(particle, width, height, deltaTime, bassForce, centerX, centerY) {
        const angle = particle.age * 0.01;
        const radius = 100 + Math.sin(particle.age * 0.005) * 50;
        const targetX = centerX + Math.cos(angle) * radius;
        const targetY = centerY + Math.sin(angle) * radius;

        particle.vx += (targetX - particle.x) * 0.001;
        particle.vy += (targetY - particle.y) * 0.001;

        particle.vx += (Math.random() - 0.5) * bassForce * 0.1;
        particle.vy += (Math.random() - 0.5) * bassForce * 0.1;

        particle.vx *= 0.98;
        particle.vy *= 0.98;

        particle.x += particle.vx * deltaTime;
        particle.y += particle.vy * deltaTime;
    }

    updateSparkParticle(particle, width, height, deltaTime, trebleForce, beatPulse) {
        particle.vx += (Math.random() - 0.5) * trebleForce * 0.5;
        particle.vy += (Math.random() - 0.5) * trebleForce * 0.5;

        if (beatPulse > 1) {
            const burstAngle = Math.random() * Math.PI * 2;
            particle.vx += Math.cos(burstAngle) * trebleForce;
            particle.vy += Math.sin(burstAngle) * trebleForce;
        }

        particle.vx *= 0.95;
        particle.vy *= 0.95;

        particle.x += particle.vx * deltaTime;
        particle.y += particle.vy * deltaTime;

        if (particle.x < 0) particle.x = width;
        if (particle.x > width) particle.x = 0;
        if (particle.y < 0) particle.y = height;
        if (particle.y > height) particle.y = 0;
    }

    updateTrailParticle(particle, width, height, deltaTime, midForce) {
        particle.vx += Math.sin(particle.age * 0.01 + particle.x * 0.001) * midForce * 0.1;
        particle.vy += Math.cos(particle.age * 0.01 + particle.y * 0.001) * midForce * 0.1;

        particle.vx *= 0.99;
        particle.vy *= 0.99;

        particle.x += particle.vx * deltaTime;
        particle.y += particle.vy * deltaTime;

        if (particle.x < 0 || particle.x > width) particle.vx *= -0.5;
        if (particle.y < 0 || particle.y > height) particle.vy *= -0.5;

        particle.x = Math.max(0, Math.min(width, particle.x));
        particle.y = Math.max(0, Math.min(height, particle.y));
    }

    updateExplosionParticle(particle, width, height, deltaTime, audioIntensity, beatPulse) {
        if (particle.age < 100) {
            const explosionForce = audioIntensity * beatPulse * 2;
            particle.vx += particle.vx * explosionForce * 0.01;
            particle.vy += particle.vy * explosionForce * 0.01;
        }

        particle.x += particle.vx * deltaTime;
        particle.y += particle.vy * deltaTime;

        if (particle.x < 0 || particle.x > width) {
            particle.vx *= -0.6;
            particle.x = Math.max(0, Math.min(width, particle.x));
        }
        if (particle.y < 0 || particle.y > height) {
            particle.vy *= -0.6;
            particle.y = Math.max(0, Math.min(height, particle.y));
        }
    }

    updateGravityParticle(particle, width, height, deltaTime, gravityStrength, centerX, centerY) {
        const dx = centerX - particle.x;
        const dy = centerY - particle.y;
        const distance = Math.sqrt(dx * dx + dy * dy) + 1;

        const force = (gravityStrength * particle.mass) / (distance * distance);
        particle.vx += (dx / distance) * force * deltaTime;
        particle.vy += (dy / distance) * force * deltaTime;

        particle.x += particle.vx * deltaTime;
        particle.y += particle.vy * deltaTime;

        if (distance < 50) {
            const angle = Math.atan2(dy, dx) + Math.PI / 2;
            particle.vx += Math.cos(angle) * 2;
            particle.vy += Math.sin(angle) * 2;
        }
    }

    renderParticleByType(ctx, particle, beatPulse, palette) {
        const alpha = particle.life * 0.9;
        const size = particle.size * (0.8 + beatPulse * 0.4);

        switch (particle.type) {
            case 'emitter':
                this.renderEmitterParticle(ctx, particle, alpha, size, palette);
                break;
            case 'spark':
                this.renderSparkParticle(ctx, particle, alpha, size, palette);
                break;
            case 'trail':
                this.renderTrailParticle(ctx, particle, alpha, size, palette);
                break;
            case 'explosion':
                this.renderExplosionParticle(ctx, particle, alpha, size, palette);
                break;
            case 'gravity':
                this.renderGravityParticle(ctx, particle, alpha, size, palette);
                break;
        }
    }

    renderEmitterParticle(ctx, particle, alpha, size, palette) {
        const gradient = ctx.createRadialGradient(particle.x, particle.y, 0, particle.x, particle.y, size * 2);
        gradient.addColorStop(0, this.hslaString(this.shiftColor(palette.ember, { l: 6 }), alpha));
        gradient.addColorStop(0.55, this.hslaString(this.shiftColor(palette.highlight, { l: -4 }), alpha * 0.6));
        gradient.addColorStop(1, this.hslaString(palette.ember, 0));

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, size * 2, 0, Math.PI * 2);
        ctx.fill();

        if (particle.trail.length > 1) {
            ctx.strokeStyle = this.hslaString(this.shiftColor(palette.highlight, { l: 10 }), alpha * 0.55);
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(particle.trail[0].x, particle.trail[0].y);
            for (let i = 1; i < particle.trail.length; i++) {
                ctx.lineTo(particle.trail[i].x, particle.trail[i].y);
            }
            ctx.stroke();
        }
    }

    renderSparkParticle(ctx, particle, alpha, size, palette) {
        ctx.fillStyle = this.hslaString(this.shiftColor(palette.highlight, { l: 12 }), alpha);
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, size, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = this.hslaString(this.shiftColor(palette.electric, { l: 8 }), alpha * 0.85);
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(particle.x - size * 2, particle.y);
        ctx.lineTo(particle.x + size * 2, particle.y);
        ctx.moveTo(particle.x, particle.y - size * 2);
        ctx.lineTo(particle.x, particle.y + size * 2);
        ctx.stroke();
    }

    renderTrailParticle(ctx, particle, alpha, size, palette) {
        if (particle.trail.length > 1) {
            for (let i = 0; i < particle.trail.length - 1; i++) {
                const t1 = particle.trail[i];
                const t2 = particle.trail[i + 1];
                const trailAlpha = t1.alpha * alpha * 0.7;

                ctx.strokeStyle = this.hslaString(
                    this.shiftColor(palette.cool, { h: this.currentAudioData.treble * 40 }),
                    trailAlpha,
                );
                ctx.lineWidth = size * (i / particle.trail.length);
                ctx.beginPath();
                ctx.moveTo(t1.x, t1.y);
                ctx.lineTo(t2.x, t2.y);
                ctx.stroke();
            }
        }

        ctx.fillStyle = this.hslaString(this.shiftColor(palette.cool, { l: 6 }), alpha * 0.85);
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, size * 0.6, 0, Math.PI * 2);
        ctx.fill();
    }

    renderExplosionParticle(ctx, particle, alpha, size, palette) {
        const spikes = 8;
        const innerRadius = size * 0.5;
        const outerRadius = size * 1.6;

        ctx.fillStyle = this.hslaString(this.shiftColor(palette.electric, { l: 6 }), alpha);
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

        ctx.strokeStyle = this.hslaString(this.shiftColor(palette.highlight, { l: 18 }), alpha * 0.5);
        ctx.lineWidth = 1.5;
        ctx.stroke();
    }

    renderGravityParticle(ctx, particle, alpha, size, palette) {
        const gradient = ctx.createRadialGradient(particle.x, particle.y, 0, particle.x, particle.y, size * 1.6);
        gradient.addColorStop(0, this.hslaString(this.shiftColor(palette.base, { l: 18 }), alpha * 0.15));
        gradient.addColorStop(0.7, this.hslaString(this.shiftColor(palette.base, { h: -25, l: 6 }), alpha));
        gradient.addColorStop(1, this.hslaString(palette.base, 0));

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, size * 1.6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = this.hslaString(this.shiftColor(palette.base, { l: 12 }), alpha * 0.9);
        ctx.beginPath();
        ctx.arc(particle.x, particle.y, size * 0.4, 0, Math.PI * 2);
        ctx.fill();
    }

    respawnParticle(particle, width, height) {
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

    renderSpiral(ctx, width, height, deltaTime) {
        const palette = this.visualizationState.palette || this.getPalette();
        ctx.fillStyle = this.hslaString(this.shiftColor(palette.shadow, { l: -5 }), 0.18);
        ctx.fillRect(0, 0, width, height);

        const centerX = width / 2;
        const centerY = height / 2;
        const spiralCount = 8;

        for (let i = 0; i < spiralCount; i++) {
            const offset = (i / spiralCount) * Math.PI * 2;
            const rotationSpeed = 0.5 + i * 0.1 + this.currentAudioData.bass;
            const spiralTime = this.visualizationState.time * rotationSpeed + offset;

            const baseRadius = Math.min(width, height) * 0.3;
            const audioRadius = baseRadius * (1 + this.currentAudioData.level * 0.5);
            const frequencyEffect = [
                this.currentAudioData.bass,
                this.currentAudioData.mid,
                this.currentAudioData.treble,
            ][i % 3];
            const radius = audioRadius * (1 + frequencyEffect);

            ctx.beginPath();
            const strokeColor = this.hslaString(
                this.shiftColor(palette.highlight, { h: i * 20 + this.currentAudioData.mid * 40 }),
                0.85,
            );
            ctx.strokeStyle = strokeColor;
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

            if (this.currentAudioData.beat) {
                ctx.beginPath();
                ctx.arc(centerX, centerY, radius * 1.5, 0, Math.PI * 2);
                ctx.strokeStyle = this.hslaString(this.shiftColor(palette.ember, { h: i * 15, l: 12 }), 0.28);
                ctx.lineWidth = 6;
                ctx.stroke();
            }
        }
    }

    renderWaveform(ctx, width, height, deltaTime) {
        const palette = this.visualizationState.palette || this.getPalette();
        const gradient = ctx.createLinearGradient(0, 0, 0, height);
        gradient.addColorStop(0, this.hslaString(this.shiftColor(palette.shadow, { l: 10 }), 0.95));
        gradient.addColorStop(1, this.hslaString(this.shiftColor(palette.shadow, { l: -15 }), 0.85));
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);

        const centerY = height / 2;
        const points = 100;

        ctx.beginPath();
        ctx.strokeStyle = this.hslaString(this.shiftColor(palette.ember, { h: this.currentAudioData.bass * 50 }), 0.95);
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

        ctx.beginPath();
        ctx.strokeStyle = this.hslaString(
            this.shiftColor(palette.highlight, { h: this.currentAudioData.mid * 80 }),
            0.9,
        );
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

        ctx.beginPath();
        ctx.strokeStyle = this.hslaString(
            this.shiftColor(palette.electric, { h: this.currentAudioData.treble * 110 }),
            0.85,
        );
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

        if (this.currentAudioData.beat) {
            ctx.beginPath();
            ctx.arc(width / 2, height / 2, 50 + this.currentAudioData.level * 100, 0, Math.PI * 2);
            ctx.strokeStyle = this.hslaString(
                this.shiftColor(palette.ember, { h: 20, l: 14 }),
                0.35 + this.currentAudioData.level * 0.25,
            );
            ctx.lineWidth = 4;
            ctx.stroke();
        }
    }

    renderHyperspace(ctx, width, height, deltaTime) {
        const palette = this.visualizationState.palette || this.getPalette();
        ctx.fillStyle = this.hslaString(this.shiftColor(palette.shadow, { l: -12 }), 0.18);
        ctx.fillRect(0, 0, width, height);

        const centerX = width / 2;
        const centerY = height / 2;
        const maxRadius = Math.max(width, height);

        const segments = 32;
        const tunnelDepth = 10;

        for (let depth = 0; depth < tunnelDepth; depth++) {
            const depthRatio = depth / tunnelDepth;
            const radius = maxRadius * (0.1 + depthRatio * 0.4) * (1 + this.currentAudioData.bass * 0.5);
            const z = (this.visualizationState.time * 100 + depth * 50) % 500;
            const scale = 500 / (z + 1);

            const tunnelColor = this.shiftColor(palette.highlight, {
                h: this.currentAudioData.energy * 90 + depth * 8,
                l: -depth * 3,
            });
            ctx.strokeStyle = this.hslaString(tunnelColor, 0.65 / (depth + 1));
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

        const starCount = 50;
        for (let i = 0; i < starCount; i++) {
            const angle = (i / starCount) * Math.PI * 2 + this.visualizationState.time * 0.1;
            const distance = 200 + (i % 3) * 100;
            const streak = 10 + this.currentAudioData.level * 20;

            const x1 = centerX + Math.cos(angle) * distance;
            const y1 = centerY + Math.sin(angle) * distance;
            const x2 = centerX + Math.cos(angle) * (distance - streak);
            const y2 = centerY + Math.sin(angle) * (distance - streak);

            ctx.strokeStyle = this.hslaString(this.shiftColor(palette.electric, { h: i * 14, l: 10 }), 0.8);
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.stroke();
        }

        if (this.currentAudioData.beat) {
            ctx.fillStyle = this.hslaString(
                this.shiftColor(palette.ember, { l: 8 }),
                0.18 * (1 + this.currentAudioData.level),
            );
            ctx.fillRect(0, 0, width, height);
        }
    }

    renderBubbles(ctx, width, height, deltaTime) {
        const palette = this.visualizationState.palette || this.getPalette();
        const gradient = ctx.createLinearGradient(0, 0, 0, height);
        gradient.addColorStop(0, this.hslaString(this.shiftColor(palette.cool, { l: 20 }), 0.12));
        gradient.addColorStop(1, this.hslaString(this.shiftColor(palette.cool, { l: -10 }), 0.2));
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);

        if (this.visualizationState.particles.length === 0) {
            this.initializeBubbles();
        }

        const windForce = this.currentAudioData.mid * 8;
        const buoyancy = 1.2 + this.currentAudioData.bass * 1.5;
        const turbulence = this.currentAudioData.treble * 3;
        const currentStrength = this.currentAudioData.level * 2;

        this.visualizationState.particles.forEach((bubble) => {
            bubble.age += deltaTime;

            const bubbleSize = bubble.size * (1 + Math.sin(bubble.age * 0.05) * 0.1);

            const buoyancyForce = -0.03 * buoyancy * (bubbleSize / 20);
            bubble.vy += buoyancyForce;

            const windPhase = bubble.age * 0.02 + bubble.x * 0.01;
            bubble.vx += Math.sin(windPhase) * windForce * 0.1;
            bubble.vx += (Math.random() - 0.5) * currentStrength * 0.5;

            bubble.vx += (Math.random() - 0.5) * turbulence * 0.3;
            bubble.vy += (Math.random() - 0.5) * turbulence * 0.2;

            const resistance = 0.98 - bubbleSize / 1000;
            bubble.vx *= resistance;
            bubble.vy *= resistance;

            bubble.x += bubble.vx * deltaTime;
            bubble.y += bubble.vy * deltaTime;

            if (bubble.x < -bubble.size) bubble.x = width + bubble.size;
            if (bubble.x > width + bubble.size) bubble.x = -bubble.size;

            if (bubble.y < -bubble.size) {
                bubble.y = height + Math.random() * 50;
                bubble.x = Math.random() * width;
                bubble.vx = (Math.random() - 0.5) * 2;
                bubble.vy = -Math.random() * 2 - 1;
                bubble.size = Math.random() * 30 + 15;
                bubble.color = this.hslaString(
                    this.shiftColor(palette.cool, {
                        h: Math.random() * 40 - 20,
                        l: 10 + Math.random() * 20,
                        s: Math.random() * 10,
                    }),
                    0.6,
                );
                bubble.age = 0;
            }

            bubble.life -= deltaTime * 0.002;
            if (bubble.life <= 0) {
                bubble.life = 1;
                bubble.y = height + Math.random() * 50;
                bubble.age = 0;
            }
        });

        this.visualizationState.particles.forEach((bubble) => {
            const bubbleAlpha = bubble.life * 0.8;
            const dynamicSize =
                bubble.size * (1 + Math.sin(bubble.age * 0.05) * 0.1) * (1 + this.currentAudioData.level * 0.3);

            const mainGradient = ctx.createRadialGradient(
                bubble.x - dynamicSize * 0.3,
                bubble.y - dynamicSize * 0.3,
                0,
                bubble.x,
                bubble.y,
                dynamicSize,
            );

            const hslMatch = bubble.color.match(/hsla?\(([-\d.]+),\s*([\d.]+)%?,?\s*([\d.]+)%/);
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

            ctx.strokeStyle = this.hslaString(this.shiftColor(palette.highlight, { l: 20 }), bubbleAlpha * 0.45);
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.arc(bubble.x, bubble.y, dynamicSize, 0, Math.PI * 2);
            ctx.stroke();

            const highlights = [
                { x: -0.35, y: -0.35, size: 0.25, alpha: 0.8 },
                { x: -0.15, y: -0.45, size: 0.12, alpha: 0.6 },
                { x: 0.25, y: -0.25, size: 0.08, alpha: 0.4 },
            ];

            highlights.forEach((highlight, index) => {
                const highlightIntensity =
                    0.4 + this.currentAudioData.treble * 0.6 + Math.sin(bubble.age * 0.1 + index) * 0.2;
                ctx.fillStyle = this.hslaString(
                    this.shiftColor(palette.ember, { l: 25 }),
                    bubbleAlpha * highlight.alpha * highlightIntensity,
                );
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

            if (this.currentAudioData.beat) {
                const causticGradient = ctx.createRadialGradient(
                    bubble.x,
                    bubble.y,
                    0,
                    bubble.x,
                    bubble.y,
                    dynamicSize * 2,
                );
                causticGradient.addColorStop(
                    0,
                    this.hslaString(this.shiftColor(palette.cool, { l: 25 }), this.currentAudioData.level * 0.18),
                );
                causticGradient.addColorStop(
                    0.5,
                    this.hslaString(this.shiftColor(palette.cool, { l: 10 }), this.currentAudioData.level * 0.1),
                );
                causticGradient.addColorStop(1, this.hslaString(this.shiftColor(palette.cool, { l: -10 }), 0));

                ctx.fillStyle = causticGradient;
                ctx.beginPath();
                ctx.arc(bubble.x, bubble.y, dynamicSize * 2, 0, Math.PI * 2);
                ctx.fill();
            }
        });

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

    renderWild(ctx, width, height, deltaTime) {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
        ctx.fillRect(0, 0, width, height);

        const centerX = width / 2;
        const centerY = height / 2;

        const strobeIntensity = this.currentAudioData.beat ? 0.8 : 0.2;
        const hue = (this.visualizationState.time * 50) % 360;
        ctx.fillStyle = `hsla(${hue}, 100%, 50%, ${strobeIntensity * this.currentAudioData.level * 0.3})`;
        ctx.fillRect(0, 0, width, height);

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

            const wildHue = (hue + i * 45 + this.visualizationState.time * 100) % 360;
            ctx.strokeStyle = `hsla(${wildHue}, 100%, 60%, 0.8)`;
            ctx.fillStyle = `hsla(${wildHue + 180}, 90%, 50%, 0.3)`;
            ctx.lineWidth = 3 + this.currentAudioData.bass * 5;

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

        const barCount = 20;
        for (let i = 0; i < barCount; i++) {
            const side = Math.floor(i / 5);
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
                case 0:
                    x = pos * width;
                    y = 0;
                    w = width / 5;
                    h = barHeight;
                    break;
                case 1:
                    x = width - barHeight;
                    y = pos * height;
                    w = barHeight;
                    h = height / 5;
                    break;
                case 2:
                    x = (1 - pos) * width - width / 5;
                    y = height - barHeight;
                    w = width / 5;
                    h = barHeight;
                    break;
                case 3:
                    x = 0;
                    y = (1 - pos) * height - height / 5;
                    w = barHeight;
                    h = height / 5;
                    break;
            }
            ctx.fillRect(x, y, w, h);
        }
    }

    renderRandom(ctx, width, height, deltaTime) {
        const modeList = ['psychedelic', 'particles', 'spiral', 'waveform', 'hyperspace', 'bubbles', 'wild'];
        const cycleDuration = 10000;
        const currentModeIndex = Math.floor((this.visualizationState.time * 100) / cycleDuration) % modeList.length;
        const currentMode = modeList[currentModeIndex];

        const originalMode = this.visualizationState.mode;
        this.visualizationState.mode = currentMode;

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

        const timeInMode = ((this.visualizationState.time * 100) % cycleDuration) / cycleDuration;
        const transitionProgress = Math.min(1, timeInMode * 10);

        if (transitionProgress < 1) {
            ctx.fillStyle = `rgba(0, 0, 0, ${1 - transitionProgress})`;
            ctx.fillRect(0, 0, width, height);
        }

        if (timeInMode < 0.2) {
            ctx.fillStyle = `rgba(255, 255, 255, ${Math.sin(timeInMode * Math.PI * 5) * 0.8 + 0.2})`;
            ctx.font = 'bold 48px Arial';
            ctx.textAlign = 'center';
            ctx.fillText(currentMode.toUpperCase(), width / 2, height / 2);
        }

        this.visualizationState.mode = originalMode;
    }

    isVisualizationActive() {
        return this.visualizationState.isActive;
    }
}
