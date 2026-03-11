/**
 * SpiralRenderer - 8 concurrent audio-reactive spirals
 */

import type { VisualizationRenderer, VisualizationContext } from './types';

export class SpiralRenderer implements VisualizationRenderer {
    readonly id = 'spiral';
    readonly name = 'Spiral';
    readonly description = '8 concurrent audio-reactive spirals';

    render(context: VisualizationContext): void {
        const { ctx, width, height, time, audioData } = context;

        // Dark background with slight fade
        ctx.fillStyle = 'rgba(0, 0, 20, 0.1)';
        ctx.fillRect(0, 0, width, height);

        const centerX = width / 2;
        const centerY = height / 2;
        const spiralCount = 8;

        for (let i = 0; i < spiralCount; i++) {
            const offset = (i / spiralCount) * Math.PI * 2;
            const rotationSpeed = 0.5 + i * 0.1 + audioData.bass;
            const spiralTime = time * rotationSpeed + offset;

            // Audio reactive radius
            const baseRadius = Math.min(width, height) * 0.3;
            const audioRadius = baseRadius * (1 + audioData.level * 0.5);
            const frequencyEffect = [audioData.bass, audioData.mid, audioData.treble][i % 3];
            const radius = audioRadius * (1 + frequencyEffect);

            ctx.beginPath();
            ctx.strokeStyle = `hsla(${(i * 45 + time * 20) % 360}, 80%, 60%, 0.8)`;
            ctx.lineWidth = 2 + audioData.level * 4;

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
            if (audioData.beat) {
                ctx.beginPath();
                ctx.arc(centerX, centerY, radius * 1.5, 0, Math.PI * 2);
                ctx.strokeStyle = `hsla(${(i * 45) % 360}, 100%, 80%, 0.3)`;
                ctx.lineWidth = 8;
                ctx.stroke();
            }
        }
    }
}
