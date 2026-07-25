import { defineConfig } from 'vitest/config';

export default defineConfig({
    test: {
        include: ['tests/**/*.spec.ts'],
        coverage: {
            provider: 'v8',
            include: [
                'src/dmx/DMXEngine.ts',
                'src/engine/**/*.ts',
                'src/services/LightShowService.ts',
                'src/video/**/*.ts',
            ],
            exclude: [
                'src/**/*.d.ts',
                'src/**/__mocks__/**',
            ],
            lines: 80,
            statements: 80,
            branches: 80,
            functions: 80,
        },
    },
});
