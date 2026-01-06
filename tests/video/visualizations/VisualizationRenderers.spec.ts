import { describe, it, expect, vi } from 'vitest';
import {
    getAllRenderers,
    getAvailableRendererIds,
    getRenderer,
    ParticlesRenderer,
    PsychedelicRenderer,
    WaveformRenderer,
} from '../../../src/video/visualizations';

const createMockContext = () => {
    const gradientStops: Array<{ offset: number; color: string }> = [];
    const gradient = {
        addColorStop: vi.fn((offset: number, color: string) => {
            gradientStops.push({ offset, color });
        }),
    };

    return {
        gradient,
        gradientStops,
        ctx: {
            createLinearGradient: vi.fn(() => gradient),
            createRadialGradient: vi.fn(() => gradient),
            fillRect: vi.fn(),
            beginPath: vi.fn(),
            stroke: vi.fn(),
            arc: vi.fn(),
            moveTo: vi.fn(),
            lineTo: vi.fn(),
            fill: vi.fn(),
            closePath: vi.fn(),
            set fillStyle(_value: any) {},
            set strokeStyle(_value: any) {},
            set lineWidth(_value: any) {},
        } as unknown as CanvasRenderingContext2D,
    };
};

const baseContext = (overrides?: Partial<Parameters<WaveformRenderer['render']>[0]>) => {
    const { ctx } = createMockContext();
    return {
        ctx,
        width: 800,
        height: 600,
        deltaTime: 16,
        time: 1.5,
        audioData: {
            level: 0.8,
            bass: 0.7,
            mid: 0.5,
            treble: 0.3,
            beat: false,
            tempo: 120,
            energy: 0.6,
        },
        particles: [],
        ...overrides,
    };
};

describe('Visualization registry', () => {
    it('returns renderers for known ids and null for unknown', () => {
        expect(getRenderer('waveform')).not.toBeNull();
        expect(getRenderer('psychedelic')).not.toBeNull();
        expect(getRenderer('missing')).toBeNull();
    });

    it('exposes available ids and renderers consistently', () => {
        const ids = getAvailableRendererIds();
        const renderers = getAllRenderers();
        expect(ids.length).toBeGreaterThan(0);
        expect(renderers.length).toBe(ids.length);
        ids.forEach((id) => {
            const renderer = getRenderer(id);
            expect(renderer?.id).toBe(id);
        });
    });
});

describe('WaveformRenderer', () => {
    it('renders waveforms and beat pulse', () => {
        const renderer = new WaveformRenderer();
        const { ctx, gradient } = createMockContext();
        const context = baseContext({ ctx, audioData: { ...baseContext().audioData, beat: true } });

        renderer.render(context);

        expect(ctx.createLinearGradient).toHaveBeenCalled();
        expect((gradient.addColorStop as any).mock.calls.length).toBe(2);
        expect(ctx.fillRect).toHaveBeenCalled();
        expect(ctx.stroke).toHaveBeenCalled();
        expect(ctx.arc).toHaveBeenCalled();
    });
});

describe('PsychedelicRenderer', () => {
    it('renders gradients and beat flash', () => {
        const renderer = new PsychedelicRenderer();
        const { ctx, gradient } = createMockContext();
        const context = baseContext({ ctx, audioData: { ...baseContext().audioData, beat: true } });

        renderer.render(context);

        expect(ctx.createRadialGradient).toHaveBeenCalled();
        expect((gradient.addColorStop as any).mock.calls.length).toBe(3);
        expect(ctx.fillRect).toHaveBeenCalledTimes(2);
    });
});

describe('ParticlesRenderer', () => {
    it('initializes particles deterministically', () => {
        const renderer = new ParticlesRenderer();
        const context = baseContext();
        const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);

        renderer.initialize(context as any);

        expect(context.particles.length).toBe(120);
        expect(context.particles[0].type).toBeDefined();
        randomSpy.mockRestore();
    });

    it('renders without throwing when particles are empty', () => {
        const renderer = new ParticlesRenderer();
        const { ctx } = createMockContext();
        const context = baseContext({ ctx, particles: [] });
        const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);

        renderer.render(context as any);

        expect(context.particles.length).toBeGreaterThan(0);
        expect(ctx.fillRect).toHaveBeenCalled();
        randomSpy.mockRestore();
    });
});
