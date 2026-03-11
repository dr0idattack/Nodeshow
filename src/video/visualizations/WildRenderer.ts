/**
 * WildRenderer - 1960s rock-inspired high-energy effects
 */

import type { VisualizationRenderer, VisualizationContext } from './types';

export class WildRenderer implements VisualizationRenderer {
    readonly id = 'wild';
    readonly name = 'Wild';
    readonly description = '1960s rock-inspired high-energy effects';

    render(context: VisualizationContext): void {
        const { ctx, width, height, time, audioData } = context;

        // Subtle fade
        ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
        ctx.fillRect(0, 0, width, height);

        const centerX = width / 2;
        const centerY = height / 2;

        // Strobing background
        const strobeIntensity = audioData.beat ? 0.8 : 0.2;
        const hue = (time * 50) % 360;
        ctx.fillStyle = `hsla(${hue}, 100%, 50%, ${strobeIntensity * audioData.level * 0.3})`;
        ctx.fillRect(0, 0, width, height);

        // Crazy geometric shapes
        const shapeCount = 8;
        for (let i = 0; i < shapeCount; i++) {
            const offset = (i / shapeCount) * Math.PI * 2;
            const rotationSpeed = 2 + i * 0.5 + audioData.energy * 3;
            const rotation = time * rotationSpeed + offset;

            const shapeSize = 50 + i * 20 + audioData.level * 100;
            const distance = 100 + Math.sin(time + i) * 50;

            const x = centerX + Math.cos(rotation) * distance;
            const y = centerY + Math.sin(rotation) * distance;

            ctx.save();
            ctx.translate(x, y);
            ctx.rotate(rotation);

            const wildHue = (hue + i * 45 + time * 100) % 360;
            ctx.strokeStyle = `hsla(${wildHue}, 100%, 60%, 0.8)`;
            ctx.fillStyle = `hsla(${wildHue + 180}, 90%, 50%, 0.3)`;
            ctx.lineWidth = 3 + audioData.bass * 5;

            // Star shape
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

        // Lightning effects
        if (audioData.beat || audioData.level > 0.6) {
            const lightningCount = 5;
            for (let i = 0; i < lightningCount; i++) {
                ctx.strokeStyle = `rgba(255, 255, 255, ${Math.random() * 0.8 + 0.2})`;
                ctx.lineWidth = Math.random() * 4 + 1;

                ctx.beginPath();
                let lx = Math.random() * width;
                let ly = Math.random() * height;
                ctx.moveTo(lx, ly);

                const segments = 8;
                for (let j = 0; j < segments; j++) {
                    lx += (Math.random() - 0.5) * 100;
                    ly += (Math.random() - 0.5) * 100;
                    lx = Math.max(0, Math.min(width, lx));
                    ly = Math.max(0, Math.min(height, ly));
                    ctx.lineTo(lx, ly);
                }
                ctx.stroke();
            }
        }

        // Frequency bars around edges
        const barCount = 20;
        for (let i = 0; i < barCount; i++) {
            const side = Math.floor(i / 5);
            const pos = (i % 5) / 5;
            const intensity = [audioData.bass, audioData.mid, audioData.treble, audioData.level][side];
            const barHeight = intensity * 100;

            ctx.fillStyle = `hsla(${(hue + i * 18) % 360}, 90%, 60%, 0.8)`;

            let bx: number, by: number, bw: number, bh: number;
            switch (side) {
                case 0: // top
                    bx = pos * width;
                    by = 0;
                    bw = width / 5;
                    bh = barHeight;
                    break;
                case 1: // right
                    bx = width - barHeight;
                    by = pos * height;
                    bw = barHeight;
                    bh = height / 5;
                    break;
                case 2: // bottom
                    bx = (1 - pos) * width - width / 5;
                    by = height - barHeight;
                    bw = width / 5;
                    bh = barHeight;
                    break;
                case 3: // left
                default:
                    bx = 0;
                    by = (1 - pos) * height - height / 5;
                    bw = barHeight;
                    bh = height / 5;
                    break;
            }
            ctx.fillRect(bx, by, bw, bh);
        }
    }
}
