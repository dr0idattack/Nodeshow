/**
 * ParticlesRenderer - 120 dynamic particles with physics
 */

import type { VisualizationRenderer, VisualizationContext, Particle } from './types';

export class ParticlesRenderer implements VisualizationRenderer {
    readonly id = 'particles';
    readonly name = 'Particles';
    readonly description = '120 dynamic particles with physics';

    initialize(context: VisualizationContext): void {
        const { width, height, particles } = context;
        particles.length = 0;

        const particleTypes = [
            { type: 'emitter' as const, count: 8, color: '#ff6b35', size: 8 },
            { type: 'spark' as const, count: 50, color: '#ffd23f', size: 3 },
            { type: 'trail' as const, count: 30, color: '#58a6ff', size: 5 },
            { type: 'explosion' as const, count: 12, color: '#bc8cff', size: 6 },
            { type: 'gravity' as const, count: 20, color: '#56d364', size: 4 },
        ];

        particleTypes.forEach(({ type, count, color, size }) => {
            for (let i = 0; i < count; i++) {
                particles.push({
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

    render(context: VisualizationContext): void {
        const { ctx, width, height, deltaTime, audioData, particles } = context;

        // Deep space background
        ctx.fillStyle = 'rgba(5, 0, 20, 0.15)';
        ctx.fillRect(0, 0, width, height);

        if (particles.length === 0) {
            this.initialize(context);
        }

        // Audio-reactive forces
        const audioIntensity = audioData.level * 5;
        const bassForce = audioData.bass * 15;
        const midForce = audioData.mid * 10;
        const trebleForce = audioData.treble * 8;
        const beatPulse = audioData.beat ? 3 : 1;
        const centerX = width / 2;
        const centerY = height / 2;
        const gravityStrength = audioIntensity * 0.1;

        // Update particles
        particles.forEach((particle) => {
            particle.age += deltaTime;

            // Update trail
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
                    this.updateEmitter(particle, width, height, deltaTime, bassForce, centerX, centerY);
                    break;
                case 'spark':
                    this.updateSpark(particle, width, height, deltaTime, trebleForce, beatPulse);
                    break;
                case 'trail':
                    this.updateTrail(particle, width, height, deltaTime, midForce);
                    break;
                case 'explosion':
                    this.updateExplosion(particle, width, height, deltaTime, audioIntensity, beatPulse);
                    break;
                case 'gravity':
                    this.updateGravity(particle, width, height, deltaTime, gravityStrength, centerX, centerY);
                    break;
            }

            particle.life -= deltaTime * 0.003;
            if (particle.life <= 0) {
                this.respawn(particle, width, height);
            }
        });

        // Render by type for layering
        const byType = particles.reduce(
            (acc, p) => {
                if (!acc[p.type]) acc[p.type] = [];
                acc[p.type].push(p);
                return acc;
            },
            {} as Record<string, Particle[]>,
        );

        ['gravity', 'trail', 'emitter', 'explosion', 'spark'].forEach((type) => {
            if (byType[type]) {
                byType[type].forEach((p) => this.renderParticle(ctx, p, beatPulse));
            }
        });

        // Electromagnetic field on beat
        if (audioData.beat) {
            ctx.strokeStyle = `rgba(255, 255, 255, ${audioIntensity * 0.1})`;
            ctx.lineWidth = 2;

            for (let i = 0; i < particles.length; i++) {
                const p1 = particles[i];
                if (p1.type !== 'emitter' && p1.type !== 'explosion') continue;

                for (let j = i + 1; j < particles.length; j++) {
                    const p2 = particles[j];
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

    private updateEmitter(p: Particle, w: number, h: number, dt: number, bf: number, cx: number, cy: number): void {
        const angle = p.age * 0.01;
        const radius = 100 + Math.sin(p.age * 0.005) * 50;
        const targetX = cx + Math.cos(angle) * radius;
        const targetY = cy + Math.sin(angle) * radius;

        p.vx += (targetX - p.x) * 0.001;
        p.vy += (targetY - p.y) * 0.001;
        p.vx += (Math.random() - 0.5) * bf * 0.1;
        p.vy += (Math.random() - 0.5) * bf * 0.1;
        p.vx *= 0.98;
        p.vy *= 0.98;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
    }

    private updateSpark(p: Particle, w: number, h: number, dt: number, tf: number, bp: number): void {
        p.vx += (Math.random() - 0.5) * tf * 0.5;
        p.vy += (Math.random() - 0.5) * tf * 0.5;
        if (bp > 1) {
            const angle = Math.random() * Math.PI * 2;
            p.vx += Math.cos(angle) * tf;
            p.vy += Math.sin(angle) * tf;
        }
        p.vx *= 0.95;
        p.vy *= 0.95;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x < 0) p.x = w;
        if (p.x > w) p.x = 0;
        if (p.y < 0) p.y = h;
        if (p.y > h) p.y = 0;
    }

    private updateTrail(p: Particle, w: number, h: number, dt: number, mf: number): void {
        p.vx += Math.sin(p.age * 0.01 + p.x * 0.001) * mf * 0.1;
        p.vy += Math.cos(p.age * 0.01 + p.y * 0.001) * mf * 0.1;
        p.vx *= 0.99;
        p.vy *= 0.99;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x < 0 || p.x > w) p.vx *= -0.5;
        if (p.y < 0 || p.y > h) p.vy *= -0.5;
        p.x = Math.max(0, Math.min(w, p.x));
        p.y = Math.max(0, Math.min(h, p.y));
    }

    private updateExplosion(p: Particle, w: number, h: number, dt: number, ai: number, bp: number): void {
        if (p.age < 100) {
            const force = ai * bp * 2;
            p.vx += p.vx * force * 0.01;
            p.vy += p.vy * force * 0.01;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.x < 0 || p.x > w) {
            p.vx *= -0.6;
            p.x = Math.max(0, Math.min(w, p.x));
        }
        if (p.y < 0 || p.y > h) {
            p.vy *= -0.6;
            p.y = Math.max(0, Math.min(h, p.y));
        }
    }

    private updateGravity(p: Particle, w: number, h: number, dt: number, gs: number, cx: number, cy: number): void {
        const dx = cx - p.x;
        const dy = cy - p.y;
        const distance = Math.sqrt(dx * dx + dy * dy) + 1;
        const force = (gs * p.mass) / (distance * distance);
        p.vx += (dx / distance) * force * dt;
        p.vy += (dy / distance) * force * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (distance < 50) {
            const angle = Math.atan2(dy, dx) + Math.PI / 2;
            p.vx += Math.cos(angle) * 2;
            p.vy += Math.sin(angle) * 2;
        }
    }

    private renderParticle(ctx: CanvasRenderingContext2D, p: Particle, bp: number): void {
        const alpha = p.life * 0.9;
        const size = p.size * (0.8 + bp * 0.4);

        switch (p.type) {
            case 'emitter':
                this.renderEmitter(ctx, p, alpha, size);
                break;
            case 'spark':
                this.renderSpark(ctx, p, alpha, size);
                break;
            case 'trail':
                this.renderTrail(ctx, p, alpha, size);
                break;
            case 'explosion':
                this.renderExplosion(ctx, p, alpha, size);
                break;
            case 'gravity':
                this.renderGravityParticle(ctx, p, alpha, size);
                break;
        }
    }

    private renderEmitter(ctx: CanvasRenderingContext2D, p: Particle, alpha: number, size: number): void {
        const gradient = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, size * 2);
        gradient.addColorStop(0, `rgba(255, 107, 53, ${alpha})`);
        gradient.addColorStop(0.5, `rgba(255, 107, 53, ${alpha * 0.5})`);
        gradient.addColorStop(1, `rgba(255, 107, 53, 0)`);
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(p.x, p.y, size * 2, 0, Math.PI * 2);
        ctx.fill();

        if (p.trail.length > 1) {
            ctx.strokeStyle = `rgba(255, 147, 30, ${alpha * 0.6})`;
            ctx.lineWidth = 3;
            ctx.beginPath();
            ctx.moveTo(p.trail[0].x, p.trail[0].y);
            for (let i = 1; i < p.trail.length; i++) {
                ctx.lineTo(p.trail[i].x, p.trail[i].y);
            }
            ctx.stroke();
        }
    }

    private renderSpark(ctx: CanvasRenderingContext2D, p: Particle, alpha: number, size: number): void {
        ctx.fillStyle = `rgba(255, 210, 63, ${alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = `rgba(255, 255, 255, ${alpha * 0.8})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x - size * 2, p.y);
        ctx.lineTo(p.x + size * 2, p.y);
        ctx.moveTo(p.x, p.y - size * 2);
        ctx.lineTo(p.x, p.y + size * 2);
        ctx.stroke();
    }

    private renderTrail(ctx: CanvasRenderingContext2D, p: Particle, alpha: number, size: number): void {
        if (p.trail.length > 1) {
            for (let i = 0; i < p.trail.length - 1; i++) {
                const t1 = p.trail[i];
                const t2 = p.trail[i + 1];
                const trailAlpha = t1.alpha * alpha * 0.7;
                ctx.strokeStyle = `rgba(88, 166, 255, ${trailAlpha})`;
                ctx.lineWidth = size * (i / p.trail.length);
                ctx.beginPath();
                ctx.moveTo(t1.x, t1.y);
                ctx.lineTo(t2.x, t2.y);
                ctx.stroke();
            }
        }
        ctx.fillStyle = `rgba(88, 166, 255, ${alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, size, 0, Math.PI * 2);
        ctx.fill();
    }

    private renderExplosion(ctx: CanvasRenderingContext2D, p: Particle, alpha: number, size: number): void {
        const spikes = 8;
        const innerRadius = size * 0.5;
        const outerRadius = size * 1.5;
        ctx.fillStyle = `rgba(188, 140, 255, ${alpha})`;
        ctx.beginPath();
        for (let i = 0; i < spikes * 2; i++) {
            const angle = (i * Math.PI) / spikes;
            const radius = i % 2 === 0 ? outerRadius : innerRadius;
            const x = p.x + Math.cos(angle) * radius;
            const y = p.y + Math.sin(angle) * radius;
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
    }

    private renderGravityParticle(ctx: CanvasRenderingContext2D, p: Particle, alpha: number, size: number): void {
        const gradient = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, size * 1.5);
        gradient.addColorStop(0, `rgba(86, 211, 100, ${alpha * 0.1})`);
        gradient.addColorStop(0.7, `rgba(86, 211, 100, ${alpha})`);
        gradient.addColorStop(1, `rgba(86, 211, 100, 0)`);
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(p.x, p.y, size * 1.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = `rgba(86, 211, 100, ${alpha})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, size * 0.3, 0, Math.PI * 2);
        ctx.fill();
    }

    private respawn(p: Particle, w: number, h: number): void {
        p.life = 1;
        p.age = 0;
        p.trail = [];

        switch (p.type) {
            case 'emitter':
                p.x = w / 2 + (Math.random() - 0.5) * 200;
                p.y = h / 2 + (Math.random() - 0.5) * 200;
                p.vx = (Math.random() - 0.5) * 2;
                p.vy = (Math.random() - 0.5) * 2;
                break;
            case 'spark':
                p.x = Math.random() * w;
                p.y = Math.random() * h;
                p.vx = (Math.random() - 0.5) * 8;
                p.vy = (Math.random() - 0.5) * 8;
                break;
            case 'trail':
                p.x = Math.random() * w;
                p.y = Math.random() * h;
                p.vx = (Math.random() - 0.5) * 4;
                p.vy = (Math.random() - 0.5) * 4;
                break;
            case 'explosion':
                p.x = w / 2 + (Math.random() - 0.5) * w * 0.5;
                p.y = h / 2 + (Math.random() - 0.5) * h * 0.5;
                const angle = Math.random() * Math.PI * 2;
                const speed = Math.random() * 10 + 5;
                p.vx = Math.cos(angle) * speed;
                p.vy = Math.sin(angle) * speed;
                break;
            case 'gravity':
                const spawnRadius = Math.random() * 300 + 100;
                const spawnAngle = Math.random() * Math.PI * 2;
                p.x = w / 2 + Math.cos(spawnAngle) * spawnRadius;
                p.y = h / 2 + Math.sin(spawnAngle) * spawnRadius;
                p.vx = Math.cos(spawnAngle + Math.PI / 2) * 3;
                p.vy = Math.sin(spawnAngle + Math.PI / 2) * 3;
                break;
        }
    }
}
