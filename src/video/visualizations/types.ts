/**
 * Visualization Types - Shared interfaces for visualization renderers
 */

export interface AudioData {
    level: number;
    bass: number;
    mid: number;
    treble: number;
    beat: boolean;
    tempo: number;
    energy: number;
}

export interface Particle {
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

export interface VisualizationContext {
    ctx: CanvasRenderingContext2D;
    width: number;
    height: number;
    deltaTime: number;
    time: number;
    audioData: AudioData;
    particles: Particle[];
}

export interface VisualizationMode {
    id: string;
    name: string;
    description: string;
    enabled: boolean;
}

/**
 * Base interface for all visualization renderers.
 */
export interface VisualizationRenderer {
    readonly id: string;
    readonly name: string;
    readonly description: string;

    /**
     * Initialize particles or state for this visualization.
     */
    initialize?(context: VisualizationContext): void;

    /**
     * Render a single frame of the visualization.
     */
    render(context: VisualizationContext): void;
}

/**
 * Available visualization mode IDs.
 */
export const VISUALIZATION_MODES = [
    'psychedelic',
    'waveform',
    'particles',
    'spiral',
    'hyperspace',
    'bubbles',
    'wild',
    'random',
] as const;

export type VisualizationModeId = (typeof VISUALIZATION_MODES)[number];
