renderFire(ctx, width, height, deltaTime) {
    const time = this.visualizationState.time || 0;
    const bass = this.currentAudioData.bass ?? 0;
    const mid = this.currentAudioData.mid ?? 0;
    const treble = this.currentAudioData.treble ?? 0;
    const energy = this.currentAudioData.energy ?? 0;
    const beat = this.currentAudioData.beat ?? false;

    // Initialize FULL-SCREEN fire state
    if (!this.visualizationState.fireState ||
        this.visualizationState.fireState.width !== width ||
        this.visualizationState.fireState.height !== height) {
        this.visualizationState.fireState = {
            buffer: new Float32Array(width * height),
            width,
            height,
            embers: [],
            sparks: [],
            flames: [],
            turbulence: 0,
            flameIntensity: 1,
            lastBeat: 0,
        };
    }

    const fire = this.visualizationState.fireState;
    const fw = fire.width;
    const fh = fire.height;

    // Audio-reactive parameters - MORE DRAMATIC
    fire.flameIntensity = 0.8 + bass * 0.6 + energy * 0.4;
    fire.turbulence += (bass * 0.4 + mid * 0.3) * deltaTime * 3;

    // Beat detection for bursts
    const timeSinceLastBeat = time - (fire.lastBeat || 0);
    const beatPulse = beat && timeSinceLastBeat > 150 ? 1.0 : Math.max(0, 1.0 - timeSinceLastBeat / 300);
    if (beat && timeSinceLastBeat > 150) {
        fire.lastBeat = time;
    }

    // FULL SCREEN FIRE - seed from bottom 30% instead of 12%
    const seedHeight = Math.max(20, Math.floor(fh * 0.30)); // 30% seed height for TALL flames
    const audioBoost = bass * 140 + energy * 100 + beatPulse * 180;

    // Seed bottom rows with INTENSE heat
    for (let y = 0; y < seedHeight; y++) {
        const rowIdx = fh - 1 - y;
        const rowFactor = y / seedHeight;

        for (let x = 0; x < fw; x++) {
            const xPos = x / fw;

            // Multi-octave noise for organic flame base
            const noise1 = Math.sin(xPos * 8 + fire.turbulence * 0.5) * 50;
            const noise2 = Math.cos(xPos * 20 + fire.turbulence * 0.8) * 25;
            const noise3 = Math.sin(xPos * 40 + fire.turbulence * 1.1) * 15;

            // Center-heavy distribution for classic bonfire shape
            const centerDist = Math.abs(xPos - 0.5);
            const centerWeight = Math.pow(1 - centerDist * 2, 2.5);

            const baseHeat = 200 + (noise1 + noise2 + noise3) * centerWeight;
            const fullHeat = Math.min(350, baseHeat + audioBoost * centerWeight);

            fire.buffer[rowIdx * fw + x] = fullHeat * (1 - rowFactor * 0.25);
        }
    }

    // Propagate heat upwards - LESS cooling for TALLER flames
    for (let y = fh - seedHeight - 1; y >= 0; y--) {
        const rowIdx = y * fw;
        const belowIdx = (y + 1) * fw;
        const below2Idx = y + 2 < fh ? (y + 2) * fw : belowIdx;

        const heightRatio = (fh - y) / fh;
        const taperFactor = 1 - Math.pow(heightRatio, 0.8) * 0.5; // Less tapering = taller flames

        for (let x = 0; x < fw; x++) {
            // Turbulent offset for organic motion
            const turbOffset = Math.floor(Math.sin(y * 0.04 + time * 0.0012 + x * 0.03) * 4);
            const left = Math.max(0, Math.min(fw - 1, x - 1 + turbOffset));
            const right = Math.max(0, Math.min(fw - 1, x + 1 - turbOffset));

            // Heat propagation with weighted blend
            const heat =
                fire.buffer[belowIdx + x] * 0.38 +
                fire.buffer[belowIdx + left] * 0.24 +
                fire.buffer[belowIdx + right] * 0.24 +
                fire.buffer[below2Idx + x] * 0.14;

            // REDUCED cooling for taller flames
            const baseCooling = 1.2 + heightRatio * 2.5; // Was 1.5 + heightRatio * 4.0
            const naturalDecay = Math.pow(heightRatio, 1.0) * 0.6; // Was 1.2 * 0.8

            fire.buffer[rowIdx + x] =
                Math.max(0, (heat - baseCooling) * taperFactor * (1 - naturalDecay)) *
                fire.flameIntensity;
        }
    }

    // Render fire with vivid colors
    const imageData = ctx.createImageData(width, height);
    const data = imageData.data;

    for (let i = 0; i < fire.buffer.length; i++) {
        const heat = Math.min(350, fire.buffer[i]);
        const idx = i * 4;

        // Enhanced color gradient: black → deep red → orange → yellow → white
        if (heat < 80) {
            // Dark red/black base
            data[idx] = heat * 2.5;
            data[idx + 1] = heat * 0.3;
            data[idx + 2] = heat * 0.1;
        } else if (heat < 160) {
            // Red to orange transition
            data[idx] = 255;
            data[idx + 1] = (heat - 80) * 2.2;
            data[idx + 2] = 0;
        } else if (heat < 250) {
            // Orange to yellow
            data[idx] = 255;
            data[idx + 1] = 176 + (heat - 160) * 0.8;
            data[idx + 2] = (heat - 160) * 0.6;
        } else {
            // Bright yellow-white core
            data[idx] = 255;
            data[idx + 1] = 245;
            data[idx + 2] = 150 + (heat - 250);
        }
        data[idx + 3] = 255;
    }

    ctx.putImageData(imageData, 0, 0);

    // === PARTICLE SYSTEMS ===
    ctx.globalCompositeOperation = 'lighter';

    // Beat-reactive sparks - MORE on beats
    if (beat || Math.random() < energy * 0.4) {
        const count = 15 + Math.floor(energy * 40) + (beat ? 60 : 0);
        for (let i = 0; i < count; i++) {
            fire.sparks.push({
                x: width * 0.25 + Math.random() * width * 0.5,
                y: height - Math.random() * seedHeight * 6,
                vx: (Math.random() - 0.5) * 10,
                vy: -6 - Math.random() * 18,
                life: 1.0,
                size: 2 + Math.random() * 4,
                color: Math.random() > 0.6 ? 'white' : 'yellow',
            });
        }
    }

    // Update and render sparks
    fire.sparks = fire.sparks.filter(spark => {
        spark.x += spark.vx;
        spark.y += spark.vy;
        spark.vy += 0.3; // Gravity
        spark.vx *= 0.97;
        spark.life -= deltaTime * 0.018;

        if (spark.life > 0) {
            const alpha = spark.life * 0.95;
            const glow = spark.size * spark.life * 5;

            const grad = ctx.createRadialGradient(spark.x, spark.y, 0, spark.x, spark.y, glow);
            if (spark.color === 'white') {
                grad.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
                grad.addColorStop(0.4, `rgba(255, 240, 150, ${alpha * 0.7})`);
                grad.addColorStop(1, 'rgba(255, 120, 0, 0)');
            } else {
                grad.addColorStop(0, `rgba(255, 255, 150, ${alpha})`);
                grad.addColorStop(0.4, `rgba(255, 180, 50, ${alpha * 0.7})`);
                grad.addColorStop(1, 'rgba(255, 80, 0, 0)');
            }
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(spark.x, spark.y, glow, 0, Math.PI * 2);
            ctx.fill();

            return true;
        }
        return false;
    });

    // Continuous embers floating upward
    if (Math.random() < 0.3 + bass * 0.4) {
        for (let i = 0; i < 2 + Math.floor(energy * 5); i++) {
            fire.embers.push({
                x: width * 0.3 + Math.random() * width * 0.4,
                y: height - Math.random() * seedHeight * 4,
                vx: (Math.random() - 0.5) * 3,
                vy: -2 - Math.random() * 6,
                life: 1.0,
                size: 3 + Math.random() * 6,
                rotation: Math.random() * Math.PI * 2,
                rotSpeed: (Math.random() - 0.5) * 0.15,
            });
        }
    }

    // Update and render embers
    fire.embers = fire.embers.filter(ember => {
        ember.x += ember.vx;
        ember.y += ember.vy;
        ember.vy += 0.2; // Gravity
        ember.vx *= 0.96;
        ember.rotation += ember.rotSpeed;
        ember.life -= deltaTime * 0.012;

        if (ember.life > 0) {
            const alpha = ember.life * 0.7;
            const brightness = ember.life * 220;

            // Glowing ember with halo
            const glowGrad = ctx.createRadialGradient(
                ember.x, ember.y, 0,
                ember.x, ember.y, ember.size * ember.life * 2.5
            );
            glowGrad.addColorStop(0, `rgba(${brightness}, ${brightness * 0.6}, ${brightness * 0.15}, ${alpha * 0.8})`);
            glowGrad.addColorStop(0.5, `rgba(${brightness}, ${brightness * 0.4}, 0, ${alpha * 0.4})`);
            glowGrad.addColorStop(1, 'rgba(200, 50, 0, 0)');
            ctx.fillStyle = glowGrad;
            ctx.beginPath();
            ctx.arc(ember.x, ember.y, ember.size * ember.life * 2.5, 0, Math.PI * 2);
            ctx.fill();

            // Core
            ctx.fillStyle = `rgba(${brightness}, ${brightness * 0.6}, ${brightness * 0.2}, ${alpha})`;
            ctx.beginPath();
            ctx.arc(ember.x, ember.y, ember.size * ember.life, 0, Math.PI * 2);
            ctx.fill();

            return true;
        }
        return false;
    });

    // Enhanced glow at base - more dramatic
    ctx.globalCompositeOperation = 'source-over';
    const glowGradient = ctx.createLinearGradient(0, height, 0, height * 0.2); // Covers more height
    glowGradient.addColorStop(0, `rgba(255, 140, 30, ${0.5 + bass * 0.4 + beatPulse * 0.3})`);
    glowGradient.addColorStop(0.5, `rgba(255, 100, 20, ${0.25 + energy * 0.2})`);
    glowGradient.addColorStop(1, 'rgba(50, 20, 0, 0)');
    ctx.fillStyle = glowGradient;
    ctx.fillRect(0, 0, width, height);

    ctx.globalCompositeOperation = 'source-over';
    this.applyPaletteOverlay(ctx, width, height);
}
