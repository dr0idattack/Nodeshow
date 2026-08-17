/**
 * HyperspaceRenderer - 3D tunnel with streaking stars
 */

import type { VisualizationRenderer, VisualizationContext } from './types';

export class HyperspaceRenderer implements VisualizationRenderer {
    readonly id = 'hyperspace';
    readonly name = 'Hyperspace';
    readonly description = '3D tunnel with streaking stars';

    render(context: VisualizationContext): void {
        const { ctx, width, height, time, audioData } = context;

        // Fade background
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
            const radius = maxRadius * (0.1 + depthRatio * 0.4) * (1 + audioData.bass * 0.5);
            const z = (time * 100 + depth * 50) % 500;
            const scale = 500 / (z + 1);

            ctx.strokeStyle = `hsla(${(240 + audioData.energy * 120) % 360}, 70%, ${50 - depth * 3}%, ${0.8 / (depth + 1)})`;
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
            const angle = (i / starCount) * Math.PI * 2 + time * 0.1;
            const distance = 200 + (i % 3) * 100;
            const streak = 10 + audioData.level * 20;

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
        if (audioData.beat) {
            ctx.fillStyle = `rgba(255, 255, 255, ${0.2 * audioData.level})`;
            ctx.fillRect(0, 0, width, height);
        }
    }
}
