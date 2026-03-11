/**
 * WaveformRenderer - Audio waveforms with morphing shapes
 */

import type { VisualizationRenderer, VisualizationContext } from './types';

export class WaveformRenderer implements VisualizationRenderer {
    readonly id = 'waveform';
    readonly name = 'Waveform';
    readonly description = 'Audio waveforms with morphing shapes';

    render(context: VisualizationContext): void {
        const { ctx, width, height, time, audioData } = context;

        // Gradient background
        const gradient = ctx.createLinearGradient(0, 0, 0, height);
        gradient.addColorStop(0, 'rgba(10, 10, 40, 1)');
        gradient.addColorStop(1, 'rgba(0, 0, 10, 1)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, width, height);

        const centerY = height / 2;
        const points = 100;

        // Bass waveform (bottom)
        ctx.beginPath();
        ctx.strokeStyle = '#ff6b35';
        ctx.lineWidth = 3 + audioData.bass * 5;

        for (let i = 0; i <= points; i++) {
            const x = (i / points) * width;
            const progress = (i / points) * Math.PI * 4 + time;
            const amplitude = audioData.bass * 100;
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
        ctx.lineWidth = 2 + audioData.mid * 4;

        for (let i = 0; i <= points; i++) {
            const x = (i / points) * width;
            const progress = (i / points) * Math.PI * 6 + time * 1.5;
            const amplitude = audioData.mid * 80;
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
        ctx.lineWidth = 1 + audioData.treble * 3;

        for (let i = 0; i <= points; i++) {
            const x = (i / points) * width;
            const progress = (i / points) * Math.PI * 8 + time * 2;
            const amplitude = audioData.treble * 60;
            const y = centerY + Math.sin(progress) * amplitude - height * 0.25;

            if (i === 0) {
                ctx.moveTo(x, y);
            } else {
                ctx.lineTo(x, y);
            }
        }
        ctx.stroke();

        // Beat pulse effect
        if (audioData.beat) {
            ctx.beginPath();
            ctx.arc(width / 2, height / 2, 50 + audioData.level * 100, 0, Math.PI * 2);
            ctx.strokeStyle = `rgba(255, 255, 255, ${0.6 * audioData.level})`;
            ctx.lineWidth = 5;
            ctx.stroke();
        }
    }
}
