import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repositoryRoot = path.resolve(__dirname, '../..');

function read(relativePath: string): string {
    return fs.readFileSync(path.join(repositoryRoot, relativePath), 'utf8');
}

describe('public repository safety', () => {
    it('does not publish local device identifiers or absolute user paths', () => {
        const settings = JSON.parse(read('config/settings.json'));
        const songs = JSON.parse(read('config/songs.json'));

        expect(settings.audio.input_device).toBe('');
        expect(settings.audio_intelligence.model_path).toBe('');
        expect(settings.video_mode.camera_id).toBe('');

        for (const song of Object.values(songs.songs) as Array<{ video_path?: string }>) {
            expect(song.video_path ?? '').not.toMatch(/^\/Users\//);
        }

        for (const relativePath of ['architecture.md', 'tools/screenshot_fire.js']) {
            expect(read(relativePath)).not.toContain('/Users/');
        }
    });
});
