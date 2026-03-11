const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { Essentia, EssentiaWASM } = require('essentia.js');

const DEFAULT_CONFIG_PATH = path.join(process.cwd(), 'config', 'songs.json');
const DEFAULT_OUTPUT_PATH = path.join(process.cwd(), 'config', 'song_fingerprints.json');
const SAMPLE_RATE = 11025;
const FFT_SIZE = 2048;
const HOP_SIZE = 2048;
const MAX_DURATION_SECONDS = Number(process.env.NODE_SHOW_FINGERPRINT_MAX_SEC || 180);

const BASS_RANGE = [40, 220];
const MID_RANGE = [220, 2000];
const TREBLE_RANGE = [2000, 9000];

const essentia = new Essentia(EssentiaWASM);

const clamp01 = (value) => Math.max(0, Math.min(1, value));

const applyHannWindow = (buffer) => {
    const windowed = new Array(buffer.length);
    const n = buffer.length;
    for (let i = 0; i < n; i += 1) {
        const multiplier = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (n - 1)));
        windowed[i] = buffer[i] * multiplier;
    }
    return windowed;
};

const computeBandEnergy = (magnitudeSpectrum, sampleRate) => {
    const binWidth = sampleRate / FFT_SIZE;
    const bassStart = Math.floor(BASS_RANGE[0] / binWidth);
    const bassEnd = Math.floor(BASS_RANGE[1] / binWidth);
    const midStart = bassEnd;
    const midEnd = Math.floor(MID_RANGE[1] / binWidth);
    const trebleStart = midEnd;
    const trebleEnd = Math.min(Math.floor(TREBLE_RANGE[1] / binWidth), magnitudeSpectrum.length - 1);

    let bass = 0;
    let mid = 0;
    let treble = 0;

    for (let i = bassStart; i <= bassEnd && i < magnitudeSpectrum.length; i += 1) {
        bass += magnitudeSpectrum[i] * magnitudeSpectrum[i];
    }
    for (let i = midStart; i <= midEnd && i < magnitudeSpectrum.length; i += 1) {
        mid += magnitudeSpectrum[i] * magnitudeSpectrum[i];
    }
    for (let i = trebleStart; i <= trebleEnd && i < magnitudeSpectrum.length; i += 1) {
        treble += magnitudeSpectrum[i] * magnitudeSpectrum[i];
    }

    const total = bass + mid + treble + 1e-9;
    return {
        bass: bass / total,
        mid: mid / total,
        treble: treble / total,
    };
};

const computeRms = (frame) => {
    let sum = 0;
    for (let i = 0; i < frame.length; i += 1) {
        sum += frame[i] * frame[i];
    }
    return Math.sqrt(sum / frame.length);
};

const parseArgs = () => {
    const args = process.argv.slice(2);
    const options = {
        configPath: DEFAULT_CONFIG_PATH,
        outputPath: DEFAULT_OUTPUT_PATH,
    };
    args.forEach((arg) => {
        if (arg.startsWith('--config=')) {
            options.configPath = arg.replace('--config=', '');
        }
        if (arg.startsWith('--output=')) {
            options.outputPath = arg.replace('--output=', '');
        }
    });
    return options;
};

const resolveSongSource = (songConfig) => {
    if (songConfig.audio_path && songConfig.audio_path.trim()) {
        return songConfig.audio_path.trim();
    }
    if (songConfig.video_path && songConfig.video_path.trim()) {
        return songConfig.video_path.trim();
    }
    return '';
};

const buildFingerprintForSong = async (songName, songConfig, options) =>
    new Promise((resolve, reject) => {
        const sourcePath = resolveSongSource(songConfig);
        if (!sourcePath) {
            resolve({ songName, skipped: true, reason: 'Missing audio/video path' });
            return;
        }

        const absolutePath = path.isAbsolute(sourcePath)
            ? sourcePath
            : path.join(process.cwd(), sourcePath);

        if (!fs.existsSync(absolutePath)) {
            resolve({ songName, skipped: true, reason: `Missing file: ${absolutePath}` });
            return;
        }

        const args = [
            '-v',
            'error',
            '-i',
            absolutePath,
            '-vn',
            '-ac',
            '1',
            '-ar',
            String(SAMPLE_RATE),
            '-f',
            'f32le',
            '-t',
            String(MAX_DURATION_SECONDS),
            'pipe:1',
        ];

        const ffmpeg = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
        const floatBuffer = [];
        const frames = [];
        let rmsMax = 0;

        ffmpeg.stdout.on('data', (chunk) => {
            const floatView = new Float32Array(chunk.buffer, chunk.byteOffset, chunk.length / 4);
            for (let i = 0; i < floatView.length; i += 1) {
                floatBuffer.push(floatView[i]);
            }

            while (floatBuffer.length >= FFT_SIZE) {
                const frame = floatBuffer.slice(0, FFT_SIZE);
                floatBuffer.splice(0, HOP_SIZE);

                const windowed = applyHannWindow(frame);
                const fft = essentia.FFT(windowed);
                const magnitude = essentia.Magnitude(fft);
                const bands = computeBandEnergy(magnitude, SAMPLE_RATE);
                const rms = computeRms(frame);
                rmsMax = Math.max(rmsMax, rms);

                frames.push({
                    bass: bands.bass,
                    mid: bands.mid,
                    treble: bands.treble,
                    rms,
                });
            }
        });

        let stderrOutput = '';
        ffmpeg.stderr.on('data', (chunk) => {
            stderrOutput += chunk.toString();
        });

        ffmpeg.on('error', (error) => {
            reject(error);
        });

        ffmpeg.on('close', (code) => {
            if (code !== 0) {
                reject(new Error(`ffmpeg failed for ${songName}: ${stderrOutput.trim()}`));
                return;
            }

            const normalizedFrames = frames.map((frame) => {
                const normalizedRms = rmsMax > 0 ? clamp01(frame.rms / rmsMax) : 0;
                return [
                    Math.round(clamp01(frame.bass) * 255),
                    Math.round(clamp01(frame.mid) * 255),
                    Math.round(clamp01(frame.treble) * 255),
                    Math.round(normalizedRms * 255),
                ];
            });

            resolve({
                songName,
                fingerprint: {
                    source_path: absolutePath,
                    frame_count: normalizedFrames.length,
                    frames: normalizedFrames,
                },
            });
        });
    });

const buildFingerprints = async () => {
    const options = parseArgs();
    if (!fs.existsSync(options.configPath)) {
        throw new Error(`Songs config not found at ${options.configPath}`);
    }

    const songsConfig = JSON.parse(fs.readFileSync(options.configPath, 'utf8'));
    const songs = songsConfig?.songs || {};
    const songNames = Object.keys(songs);
    if (!songNames.length) {
        throw new Error('No songs found in config.');
    }

    const output = {
        version: 1,
        frame_hz: SAMPLE_RATE / HOP_SIZE,
        sample_rate: SAMPLE_RATE,
        fft_size: FFT_SIZE,
        hop_size: HOP_SIZE,
        bass_range_hz: BASS_RANGE,
        mid_range_hz: MID_RANGE,
        treble_range_hz: TREBLE_RANGE,
        max_duration_seconds: MAX_DURATION_SECONDS,
        songs: {},
    };

    for (const songName of songNames) {
        const songConfig = songs[songName];
         
        const result = await buildFingerprintForSong(songName, songConfig, options);
        if (result.skipped) {
            console.log(`Skipping ${songName}: ${result.reason}`);
            continue;
        }
        output.songs[songName] = result.fingerprint;
        console.log(`Fingerprint built for ${songName} (${result.fingerprint.frame_count} frames).`);
    }

    fs.writeFileSync(options.outputPath, JSON.stringify(output, null, 2));
    console.log(`Fingerprint data saved to ${options.outputPath}`);
};

buildFingerprints().catch((error) => {
    console.error(`Fingerprint build failed: ${error.message}`);
    process.exit(1);
});
