/**
 * PsychedelicRenderer - Flowing gradients with spirals visualization
 */

import type { VisualizationRenderer, VisualizationContext } from './types';

export class PsychedelicRenderer implements VisualizationRenderer {
    readonly id = 'psychedelic';
    readonly name = 'Psychedelic';
    readonly description = 'Flowing gradients with spirals';

    render(context: VisualizationContext): void {
        const { ctx, width, height, time, audioData } = context;

        // Create flowing gradient background
        const gradient = ctx.createRadialGradient(
            width / 2,
            height / 2,
            0,
            width / 2,
            height / 2,
            Math.max(width, height) / 2,
        );

        const hue1 = (time * 30 + audioData.bass * 180) % 360;
        const hue2 = (hue1 + 120 + audioData.mid * 60) % 360;
        const hue3 = (hue2 + 120 + audioData.treble * 40) % 360;

        gradient.addColorStop(0, `hsla(${hue1}, 70%, 50%, 0.8)`);
        gradient.addColorStop(0.5, `hsla(${hue2}, 60%, 40%, 0.6)`);
        gradient.addColorStop(1, `hsla(${hue3}, 80%, 30%, 0.4)`);

        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);

        // Draw spirals
        const spiralCount = 12;
        const centerX = width / 2;
        const centerY = height / 2;
        const bassEffect = 1 + audioData.bass * 2;

        for (let i = 0; i < spiralCount; i++) {
            const offset = (i / spiralCount) * Math.PI * 2;
            const radius = 150 * bassEffect;
            const spiralTime = time + offset;

            ctx.beginPath();
            ctx.strokeStyle = `hsla(${(hue1 + i * 30) % 360}, 80%, 60%, 0.6)`;
            ctx.lineWidth = 3 + audioData.level * 5;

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
        if (audioData.beat) {
            ctx.fillStyle = `rgba(255, 255, 255, ${0.3 * audioData.level})`;
            ctx.fillRect(0, 0, width, height);
        }
    }
}
