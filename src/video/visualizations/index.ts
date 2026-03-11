/**
 * Visualization Renderers - Index and Registry
 *
 * This module exports all visualization renderers and provides
 * a registry for dynamic renderer lookup.
 */

export * from './types';
export { PsychedelicRenderer } from './PsychedelicRenderer';
export { WaveformRenderer } from './WaveformRenderer';
export { ParticlesRenderer } from './ParticlesRenderer';
export { SpiralRenderer } from './SpiralRenderer';
export { HyperspaceRenderer } from './HyperspaceRenderer';
export { BubblesRenderer } from './BubblesRenderer';
export { WildRenderer } from './WildRenderer';

import type { VisualizationRenderer, VisualizationModeId } from './types';
import { PsychedelicRenderer } from './PsychedelicRenderer';
import { WaveformRenderer } from './WaveformRenderer';
import { ParticlesRenderer } from './ParticlesRenderer';
import { SpiralRenderer } from './SpiralRenderer';
import { HyperspaceRenderer } from './HyperspaceRenderer';
import { BubblesRenderer } from './BubblesRenderer';
import { WildRenderer } from './WildRenderer';

/**
 * Registry of all available visualization renderers.
 */
export const RENDERER_REGISTRY: Record<string, VisualizationRenderer> = {
    psychedelic: new PsychedelicRenderer(),
    waveform: new WaveformRenderer(),
    particles: new ParticlesRenderer(),
    spiral: new SpiralRenderer(),
    hyperspace: new HyperspaceRenderer(),
    bubbles: new BubblesRenderer(),
    wild: new WildRenderer(),
};

/**
 * Get a renderer by mode ID.
 */
export function getRenderer(mode: VisualizationModeId | string): VisualizationRenderer | null {
    return RENDERER_REGISTRY[mode] || null;
}

/**
 * Get all available renderer IDs.
 */
export function getAvailableRendererIds(): string[] {
    return Object.keys(RENDERER_REGISTRY);
}

/**
 * Get all renderers as an array.
 */
export function getAllRenderers(): VisualizationRenderer[] {
    return Object.values(RENDERER_REGISTRY);
}
