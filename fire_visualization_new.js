// NEW FIRE VISUALIZATION - Professional Multi-Layer Fire Effect
// This replaces the renderFire() function in visualization.html

renderFire(ctx, width, height, deltaTime) {
    const time = this.visualizationState.time || 0;
    const bass = this.currentAudioData.bass ?? 0;
    const mid = this.currentAudioData.mid ?? 0;
    const treble = this.currentAudioData.treble ?? 0;
    const energy = this.currentAudioData.energy ?? 0;
    const beat = this.currentAudioData.beat ?? false;

    // Initialize enhanced fire state
    if (!this.visualizationState.fireState ||
        this.visualizationState.fireState.width !== width ||
        this.visualizationState.fireState.height !== height) {
        this.visualizationState.fireState = {
            // Multi-layer heat buffers for depth
            frontLayer: new Float32Array(width * height),
            midLayer: new Float32Array(width * height),
            backLayer: new Float32Array(width * height),
            width,
            height,
            embers: [],
            flames: [],
            sparks: [],
            heatWaves: [],
            turbulence: 0,
            flameIntensity: 1,
            lastBeat: 0,
        };
    }

    const fire = this.visualizationState.fireState;
    const fw = fire.width;
    const fh = fire.height;

    // Dynamic audio-reactive parameters
    fire.flameIntensity = 0.7 + bass * 0.5 + energy * 0.3;
    fire.turbulence += (bass * 0.3 + mid * 0.2 + treble * 0.1) * deltaTime * 2;

    // Beat creates dramatic flame bursts
    const timeSinceLastBeat = time - fire.lastBeat;
    const beatPulse = beat && timeSinceLastBeat > 200 ? 1.0 : Math.max(0, 1.0 - timeSinceLastBeat / 400);
    if (beat && timeSinceLastBeat > 200) {
        fire.lastBeat = time;
    }

    // Clear background with subtle radial glow
    const bgGradient = ctx.createRadialGradient(width/2, height, 0, width/2, height, height * 0.8);
    bgGradient.addColorStop(0, `rgba(40, 10, 0, 1)`);
    bgGradient.addColorStop(0.6, `rgba(20, 5, 0, 1)`);
    bgGradient.addColorStop(1, `rgba(5, 0, 0, 1)`);
    ctx.fillStyle = bgGradient;
    ctx.fillRect(0, 0, width, height);

    // === IMPROVED HEAT BUFFER SIMULATION ===
    const seedHeight = Math.max(12, Math.floor(fh * 0.15));
    const audioBoost = bass * 120 + energy * 80 + beatPulse * 150;

    // Seed all three layers with varied intensities
    for (let y = 0; y < seedHeight; y++) {
        const rowIdx = fh - 1 - y;
        const rowFactor = y / seedHeight; // 0 at bottom, 1 at top of seed

        for (let x = 0; x < fw; x++) {
            const xPos = x / fw;

            // Create organic flame base with multiple octaves of noise
            const noise1 = Math.sin(xPos * 10 + fire.turbulence * 0.5) * 40;
            const noise2 = Math.cos(xPos * 25 + fire.turbulence * 0.8) * 20;
            const noise3 = Math.sin(xPos * 50 + fire.turbulence * 1.2) * 10;

            // Center-weighted distribution for natural flame shape
            const centerDist = Math.abs(xPos - 0.5);
            const centerWeight = Math.pow(1 - centerDist * 2, 2);

            const baseHeat = 180 + (noise1 + noise2 + noise3) * centerWeight;
            const fullHeat = Math.min(320, baseHeat + audioBoost * centerWeight);

            const idx = rowIdx * fw + x;

            // Front layer: hottest, most intense
            fire.frontLayer[idx] = fullHeat * (1 - rowFactor * 0.3);

            // Mid layer: medium intensity with offset
            fire.midLayer[idx] = fullHeat * 0.7 * (1 - rowFactor * 0.4);

            // Back layer: coolest, widest
            fire.backLayer[idx] = fullHeat * 0.5 * (1 - rowFactor * 0.5);
        }
    }

    // Propagate heat upwards with improved algorithm
    for (let y = fh - seedHeight - 1; y >= 0; y--) {
        const rowIdx = y * fw;
        const belowIdx = (y + 1) * fw;
        const below2Idx = y + 2 < fh ? (y + 2) * fw : belowIdx;

        const heightRatio = (fh - y) / fh;
        const taperFactor = 1 - Math.pow(heightRatio, 1.2) * 0.6;

        for (let x = 0; x < fw; x++) {
            // Dynamic turbulent offset based on height
            const turbOffset = Math.floor(Math.sin(y * 0.05 + time * 0.001 + x * 0.02) * 3);
            const left = Math.max(0, Math.min(fw - 1, x - 1 + turbOffset));
            const right = Math.max(0, Math.min(fw - 1, x + 1 - turbOffset));
            const center = x;

            // Different propagation for each layer
            const processlayer = (buffer, cooling) => {
                const heat =
                    buffer[belowIdx + center] * 0.35 +
                    buffer[belowIdx + left] * 0.25 +
                    buffer[belowIdx + right] * 0.25 +
                    buffer[below2Idx + center] * 0.15;

                const heightCooling = cooling + heightRatio * (cooling * 2);
                const decay = Math.pow(heightRatio, 1.5) * 0.7;

                return Math.max(0, (heat - heightCooling) * taperFactor * (1 - decay));
            };

            fire.frontLayer[rowIdx + x] = processlayer(fire.frontLayer, 2.0) * fire.flameIntensity;
            fire.midLayer[rowIdx + x] = processlayer(fire.midLayer, 2.5) * fire.flameIntensity * 0.85;
            fire.backLayer[rowIdx + x] = processlayer(fire.backLayer, 3.0) * fire.flameIntensity * 0.7;
        }
    }

    // === RENDER LAYERED FLAMES ===
    ctx.globalCompositeOperation = 'lighter';

    // Render back layer (blue-ish core)
    const renderLayer = (buffer, colorFunc, alpha) => {
        for (let y = 0; y < fh; y++) {
            for (let x = 0; x < fw; x++) {
                const heat = buffer[y * fw + x];
                if (heat > 10) {
                    const color = colorFunc(heat);
                    ctx.fillStyle = `rgba(${color.r}, ${color.g}, ${color.b}, ${alpha * (heat / 320)})`;
                    const size = Math.ceil(width / fw);
                    ctx.fillRect(x * size, y * size, size + 1, size + 1);
                }
            }
        }
    };

    // Back layer: deep red/purple tones
    renderLayer(fire.backLayer, (heat) => ({
        r: Math.min(255, heat * 0.6),
        g: Math.min(120, heat * 0.15),
        b: Math.min(180, heat * 0.4),
    }), 0.4);

    // Mid layer: orange/red
    renderLayer(fire.midLayer, (heat) => ({
        r: Math.min(255, heat * 0.9),
        g: Math.min(200, heat * 0.5),
        b: Math.min(100, heat * 0.2),
    }), 0.6);

    // Front layer: bright yellow/white core
    renderLayer(fire.frontLayer, (heat) => {
        if (heat < 100) {
            return { r: heat * 2.5, g: heat * 0.8, b: heat * 0.2 };
        } else if (heat < 200) {
            return { r: 255, g: 80 + heat * 0.8, b: 20 };
        } else {
            return { r: 255, g: 240, b: 140 + (heat - 200) * 0.5 };
        }
    }), 0.8);

    // === PARTICLE SYSTEMS ===
    ctx.globalCompositeOperation = 'lighter';

    // Generate sparks on beat
    if (beat || Math.random() < energy * 0.3) {
        const count = 10 + Math.floor(energy * 30) + (beat ? 40 : 0);
        for (let i = 0; i < count; i++) {
            fire.sparks.push({
                x: width * 0.3 + Math.random() * width * 0.4,
                y: height - Math.random() * seedHeight * 8,
                vx: (Math.random() - 0.5) * 8,
                vy: -5 - Math.random() * 15,
                life: 1.0,
                size: 1 + Math.random() * 3,
                color: Math.random() > 0.7 ? 'white' : 'yellow',
            });
        }
    }

    // Update and render sparks
    fire.sparks = fire.sparks.filter(spark => {
        spark.x += spark.vx;
        spark.y += spark.vy;
        spark.vy += 0.25; // Gravity
        spark.vx *= 0.98;
        spark.life -= deltaTime * 0.02;

        if (spark.life > 0) {
            const alpha = spark.life * 0.9;
            const glow = spark.size * spark.life * 4;

            // Glow
            const grad = ctx.createRadialGradient(spark.x, spark.y, 0, spark.x, spark.y, glow);
            if (spark.color === 'white') {
                grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
                grad.addColorStop(0.3, `rgba(255, 220, 100, ${alpha * 0.6})`);
                grad.addColorStop(1, 'rgba(255, 100, 0, 0)');
            } else {
                grad.addColorStop(0, `rgba(255, 255, 100, ${alpha})`);
                grad.addColorStop(0.3, `rgba(255, 150, 0, ${alpha * 0.6})`);
                grad.addColorStop(1, 'rgba(255, 0, 0, 0)');
            }
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(spark.x, spark.y, glow, 0, Math.PI * 2);
            ctx.fill();

            return true;
        }
        return false;
    });

    // Flame tendrils/wisps for organic motion
    if (Math.random() < 0.15 + bass * 0.2) {
        fire.flames.push({
            x: width * 0.2 + Math.random() * width * 0.6,
            y: height - seedHeight * 5,
            points: [],
            life: 1.0,
            sway: Math.random() * Math.PI * 2,
        });
    }

    fire.flames = fire.flames.filter(flame => {
        if (flame.points.length === 0) {
            // Initialize flame tendril path
            for (let i = 0; i < 25; i++) {
                flame.points.push({
                    x: flame.x,
                    y: flame.y - i * 8,
                    vx: 0,
                    vy: 0,
                });
            }
        }

        // Update flame motion
        for (let i = 0; i < flame.points.length; i++) {
            const point = flame.points[i];
            const sway = Math.sin(time * 0.003 + flame.sway + i * 0.2) * (i * 0.8);
            const targetX = flame.x + sway;
            point.vx += (targetX - point.x) * 0.05;
            point.x += point.vx;
            point.vx *= 0.9;
            point.y -= 0.5; // Rise
        }

        flame.life -= deltaTime * 0.008;

        if (flame.life > 0) {
            // Render flame tendril
            ctx.beginPath();
            ctx.moveTo(flame.points[0].x, flame.points[0].y);
            for (let i = 1; i < flame.points.length; i++) {
                ctx.lineTo(flame.points[i].x, flame.points[i].y);
            }
            const gradient = ctx.createLinearGradient(
                flame.points[0].x, flame.points[0].y,
                flame.points[flame.points.length-1].x, flame.points[flame.points.length-1].y
            );
            gradient.addColorStop(0, `rgba(255, 200, 50, ${flame.life * 0.8})`);
            gradient.addColorStop(0.5, `rgba(255, 100, 20, ${flame.life * 0.5})`);
            gradient.addColorStop(1, `rgba(200, 50, 10, ${flame.life * 0.2})`);
            ctx.strokeStyle = gradient;
            ctx.lineWidth = 4 + flame.life * 8;
            ctx.lineCap = 'round';
            ctx.stroke();

            return true;
        }
        return false;
    });

    // Heat shimmer effect
    ctx.globalCompositeOperation = 'source-over';
    const shimmer = ctx.createLinearGradient(0, height, 0, height * 0.3);
    shimmer.addColorStop(0, `rgba(255, 150, 50, ${0.3 + bass * 0.4 + beatPulse * 0.3})`);
    shimmer.addColorStop(0.4, `rgba(255, 80, 20, ${0.15 + energy * 0.15})`);
    shimmer.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = shimmer;
    ctx.fillRect(0, 0, width, height);

    // Optional: Apply subtle palette overlay
    this.applyPaletteOverlay(ctx, width, height);

    ctx.globalCompositeOperation = 'source-over';
}
