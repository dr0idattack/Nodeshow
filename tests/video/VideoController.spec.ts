import { describe, it, expect, vi, afterEach } from 'vitest';
import { VideoController } from '../../src/video/VideoController';

const createMockContext = () =>
    ({
        clearRect: vi.fn(),
        fillRect: vi.fn(),
        beginPath: vi.fn(),
        stroke: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        arc: vi.fn(),
        closePath: vi.fn(),
        fill: vi.fn(),
        createRadialGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
        createLinearGradient: vi.fn(() => ({ addColorStop: vi.fn() })),
    }) as unknown as CanvasRenderingContext2D;

const createMockCanvas = (ctx: CanvasRenderingContext2D) =>
    ({
        width: 800,
        height: 600,
        getContext: vi.fn(() => ctx),
    }) as unknown as HTMLCanvasElement;

describe('VideoController visualization', () => {
    afterEach(() => {
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    it('rejects unknown visualization modes', () => {
        const controller = new VideoController();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        const result = controller.setVisualizationMode('missing-mode');

        expect(result).toBe(false);
        expect(controller.getCurrentMode()).toBe('psychedelic');
        expect(errorSpy).toHaveBeenCalled();
    });

    it('initializes particle modes when canvas is present', () => {
        const controller = new VideoController();
        const ctx = createMockContext();
        const canvas = createMockCanvas(ctx);
        const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.5);

        (controller as any).visualizationState.canvas = canvas;
        (controller as any).visualizationState.context = ctx;

        expect(controller.setVisualizationMode('particles')).toBe(true);
        expect((controller as any).visualizationState.particles.length).toBe(120);

        expect(controller.setVisualizationMode('bubbles')).toBe(true);
        expect((controller as any).visualizationState.particles.length).toBe(25);

        randomSpy.mockRestore();
    });

    it('fails to start visualization without a canvas', () => {
        const controller = new VideoController();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

        expect(controller.startVisualization(null as unknown as HTMLCanvasElement)).toBe(false);
        expect(errorSpy).toHaveBeenCalledWith('Canvas element required for visualization');
    });

    it('fails to start visualization without a 2D context', () => {
        const controller = new VideoController();
        const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        const canvas = {
            width: 800,
            height: 600,
            getContext: vi.fn(() => null),
        } as unknown as HTMLCanvasElement;

        expect(controller.startVisualization(canvas)).toBe(false);
        expect(errorSpy).toHaveBeenCalledWith('Could not get 2D context from canvas');
    });

    it('starts visualization and stores canvas state', () => {
        const controller = new VideoController();
        const ctx = createMockContext();
        const canvas = createMockCanvas(ctx);
        const animateSpy = vi.fn();

        (controller as any).animate = animateSpy;

        expect(controller.startVisualization(canvas)).toBe(true);
        const state = (controller as any).visualizationState;

        expect(state.isActive).toBe(true);
        expect(state.canvas).toBe(canvas);
        expect(state.context).toBe(ctx);
        expect(animateSpy).toHaveBeenCalled();
    });

    it('merges audio data updates', () => {
        const controller = new VideoController();

        controller.updateAudioData({ bass: 0.7, beat: true });

        const audioData = (controller as any).currentAudioData;
        expect(audioData.bass).toBe(0.7);
        expect(audioData.beat).toBe(true);
        expect(audioData.tempo).toBe(120);
    });

    it('stops visualization and clears animation state', () => {
        const controller = new VideoController();
        const cancelSpy = vi.fn();

        vi.stubGlobal('cancelAnimationFrame', cancelSpy);

        (controller as any).visualizationState.animationFrame = 12;
        (controller as any).visualizationState.isActive = true;
        (controller as any).visualizationState.canvas = {} as HTMLCanvasElement;
        (controller as any).visualizationState.context = {} as CanvasRenderingContext2D;

        controller.stopVisualization();

        expect(cancelSpy).toHaveBeenCalledWith(12);
        expect((controller as any).visualizationState.isActive).toBe(false);
        expect((controller as any).visualizationState.canvas).toBeNull();
        expect((controller as any).visualizationState.context).toBeNull();
    });
});
