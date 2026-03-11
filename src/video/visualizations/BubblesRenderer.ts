/**
 * BubblesRenderer - Realistic bubble physics with wind
 */

import type { VisualizationRenderer, VisualizationContext, Particle } from './types';

export class BubblesRenderer implements VisualizationRenderer {
    readonly id = 'bubbles';
    readonly name = 'Bubbles';
    readonly description = 'Realistic bubble physics with wind';

    initialize(context: VisualizationContext): void {
        const { width, height, particles } = context;

        // Clear and initialize bubbles
        particles.length = 0;

        for (let i = 0; i < 25; i++) {
            particles.push({
                x: Math.random() * width,
                y: height + Math.random() * 100,
                vx: (Math.random() - 0.5) * 2,
                vy: -Math.random() * 3 - 1,
                size: Math.random() * 30 + 15,
                color: `hsla(${180 + Math.random() * 60}, 70%, ${60 + Math.random() * 30}%, 0.6)`,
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

    render(context: VisualizationContext): void {
        const { ctx, width, height, deltaTime, audioData, particles } = context;

        // Underwater ambience
        const gradient = ctx.createLinearGradient(0, 0, 0, height);
        gradient.addColorStop(0, 'rgba(0, 30, 60, 0.05)');
        gradient.addColorStop(1, 'rgba(0, 50, 100, 0.1)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);

        // Initialize if needed
        if (particles.length === 0) {
            this.initialize(context);
        }

        // Audio-reactive effects
        const windForce = audioData.mid * 8;
        const buoyancy = 1.2 + audioData.bass * 1.5;
        const turbulence = audioData.treble * 3;
        const currentStrength = audioData.level * 2;

        // Update bubble physics
        particles.forEach((bubble) => {
            bubble.age += deltaTime;

            const bubbleSize = bubble.size * (1 + Math.sin(bubble.age * 0.05) * 0.1);

            // Buoyancy force
            const buoyancyForce = -0.03 * buoyancy * (bubbleSize / 20);
            bubble.vy += buoyancyForce;

            // Wind/current effects
            const windPhase = bubble.age * 0.02 + bubble.x * 0.01;
            bubble.vx += Math.sin(windPhase) * windForce * 0.1;
            bubble.vx += (Math.random() - 0.5) * currentStrength * 0.5;

            // Turbulence
            bubble.vx += (Math.random() - 0.5) * turbulence * 0.3;
            bubble.vy += (Math.random() - 0.5) * turbulence * 0.2;

            // Water resistance
            const resistance = 0.98 - bubbleSize / 1000;
            bubble.vx *= resistance;
            bubble.vy *= resistance;

            // Update position
            bubble.x += bubble.vx * deltaTime;
            bubble.y += bubble.vy * deltaTime;

            // Horizontal wrapping
            if (bubble.x < -bubble.size) bubble.x = width + bubble.size;
            if (bubble.x > width + bubble.size) bubble.x = -bubble.size;

            // Reset at surface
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

        // Render bubbles
        particles.forEach((bubble) => {
            this.renderBubble(ctx, bubble, audioData);
        });

        // Underwater particles
        if (audioData.level > 0.3) {
            const particleCount = Math.floor(audioData.level * 20);
            for (let i = 0; i < particleCount; i++) {
                const px = Math.random() * width;
                const py = Math.random() * height;
                const pSize = Math.random() * 3 + 1;
                const pAlpha = audioData.level * 0.5;

                ctx.fillStyle = `rgba(150, 200, 255, ${pAlpha})`;
                ctx.beginPath();
                ctx.arc(px, py, pSize, 0, Math.PI * 2);
                ctx.fill();
            }
        }
    }

    private renderBubble(
        ctx: CanvasRenderingContext2D,
        bubble: Particle,
        audioData: { level: number; treble: number; beat: boolean },
    ): void {
        const bubbleAlpha = bubble.life * 0.8;
        const dynamicSize = bubble.size * (1 + Math.sin(bubble.age * 0.05) * 0.1) * (1 + audioData.level * 0.3);

        // Main bubble gradient
        const mainGradient = ctx.createRadialGradient(
            bubble.x - dynamicSize * 0.3,
            bubble.y - dynamicSize * 0.3,
            0,
            bubble.x,
            bubble.y,
            dynamicSize,
        );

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
            mainGradient.addColorStop(1, `hsla(${h}, ${s}%, ${Math.max(0, parseInt(l) - 20)}%, ${bubbleAlpha * 0.1})`);
        }

        ctx.fillStyle = mainGradient;
        ctx.beginPath();
        ctx.arc(bubble.x, bubble.y, dynamicSize, 0, Math.PI * 2);
        ctx.fill();

        // Rim effect
        ctx.strokeStyle = `rgba(200, 230, 255, ${bubbleAlpha * 0.6})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(bubble.x, bubble.y, dynamicSize, 0, Math.PI * 2);
        ctx.stroke();

        // Highlights
        const highlights = [
            { x: -0.35, y: -0.35, size: 0.25, alpha: 0.8 },
            { x: -0.15, y: -0.45, size: 0.12, alpha: 0.6 },
            { x: 0.25, y: -0.25, size: 0.08, alpha: 0.4 },
        ];

        highlights.forEach((highlight, index) => {
            const highlightIntensity = 0.4 + audioData.treble * 0.6 + Math.sin(bubble.age * 0.1 + index) * 0.2;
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

        // Caustic light on beat
        if (audioData.beat) {
            const causticGradient = ctx.createRadialGradient(
                bubble.x,
                bubble.y,
                0,
                bubble.x,
                bubble.y,
                dynamicSize * 2,
            );
            causticGradient.addColorStop(0, `rgba(100, 200, 255, ${audioData.level * 0.2})`);
            causticGradient.addColorStop(0.5, `rgba(150, 220, 255, ${audioData.level * 0.1})`);
            causticGradient.addColorStop(1, 'rgba(150, 220, 255, 0)');

            ctx.fillStyle = causticGradient;
            ctx.beginPath();
            ctx.arc(bubble.x, bubble.y, dynamicSize * 2, 0, Math.PI * 2);
            ctx.fill();
        }
    }
}
