/**
 * ColorManager - Color utilities, palette management, and color mixing
 *
 * This module handles all color-related operations:
 * - Color name to RGB conversion
 * - Palette resolution from song config
 * - Color mixing and blending
 * - HSL to RGB conversion
 * - Per-light color variation
 */

export interface ColorRGB {
    r: number;
    g: number;
    b: number;
}

export interface SongPalette {
    primaryName: string;
    secondaryName: string;
    primary: ColorRGB;
    secondary: ColorRGB;
}

/**
 * Predefined color map for named colors.
 */
const COLOR_MAP: { [key: string]: ColorRGB } = {
    red: { r: 1, g: 0, b: 0 },
    orange: { r: 1, g: 0.5, b: 0 },
    amber: { r: 1, g: 0.7, b: 0.2 },
    yellow: { r: 1, g: 1, b: 0 },
    gold: { r: 1, g: 0.85, b: 0.2 },
    green: { r: 0, g: 1, b: 0 },
    lime: { r: 0.7, g: 1, b: 0.2 },
    teal: { r: 0, g: 0.7, b: 0.7 },
    blue: { r: 0, g: 0, b: 1 },
    cyan: { r: 0, g: 1, b: 1 },
    aqua: { r: 0.2, g: 0.9, b: 1 },
    purple: { r: 0.8, g: 0, b: 1 },
    violet: { r: 0.7, g: 0.2, b: 1 },
    magenta: { r: 1, g: 0, b: 1 },
    pink: { r: 1, g: 0, b: 0.8 },
    white: { r: 1, g: 1, b: 1 },
};

/**
 * Candidate colors for accent selection (excludes primary palette colors).
 */
const ACCENT_CANDIDATES = ['amber', 'gold', 'lime', 'teal', 'cyan', 'magenta', 'violet', 'aqua'];

/**
 * Clamp a value between 0 and 1.
 */
export function clamp01(value: number): number {
    if (Number.isNaN(value)) {
        return 0;
    }
    return Math.max(0, Math.min(1, value));
}

/**
 * Get RGB color from a color name.
 */
export function getColorFromName(colorName: string): ColorRGB {
    return COLOR_MAP[colorName.toLowerCase()] || { r: 1, g: 1, b: 1 };
}

/**
 * Get all available color names.
 */
export function getAvailableColorNames(): string[] {
    return Object.keys(COLOR_MAP);
}

/**
 * Mix two colors with a given ratio.
 * @param base Base color
 * @param blend Color to blend in
 * @param ratio 0 = all base, 1 = all blend
 */
export function mixColors(base: ColorRGB, blend: ColorRGB, ratio: number): ColorRGB {
    const clampedRatio = clamp01(ratio);
    return {
        r: clamp01(base.r * (1 - clampedRatio) + blend.r * clampedRatio),
        g: clamp01(base.g * (1 - clampedRatio) + blend.g * clampedRatio),
        b: clamp01(base.b * (1 - clampedRatio) + blend.b * clampedRatio),
    };
}

/**
 * Mix multiple colors with weighted contributions.
 * @param choices Array of colors with weights
 * @param fallback Fallback color if weights are invalid
 */
export function weightedColorMix(
    choices: Array<{ color: ColorRGB; weight: number }>,
    fallback: ColorRGB,
): ColorRGB {
    // Validate all input colors
    for (const choice of choices) {
        const c = choice.color;
        if (!Number.isFinite(c.r) || !Number.isFinite(c.g) || !Number.isFinite(c.b)) {
            console.error('ColorManager: Invalid color in weightedColorMix:', choice);
            return fallback;
        }
    }

    let totalWeight = 0;
    for (const choice of choices) {
        totalWeight += Math.max(0, choice.weight);
    }

    if (totalWeight <= 0 || !Number.isFinite(totalWeight)) {
        return fallback;
    }

    let r = 0;
    let g = 0;
    let b = 0;

    for (const choice of choices) {
        const weight = Math.max(0, choice.weight) / totalWeight;
        r += choice.color.r * weight;
        g += choice.color.g * weight;
        b += choice.color.b * weight;
    }

    const result = { r: clamp01(r), g: clamp01(g), b: clamp01(b) };

    if (!Number.isFinite(result.r) || !Number.isFinite(result.g) || !Number.isFinite(result.b)) {
        console.error('ColorManager: Invalid result from weightedColorMix:', result);
        return fallback;
    }

    return result;
}

/**
 * Calculate Euclidean distance between two colors.
 */
export function colorDistance(a: ColorRGB, b: ColorRGB): number {
    const dr = a.r - b.r;
    const dg = a.g - b.g;
    const db = a.b - b.b;
    return Math.sqrt(dr * dr + dg * dg + db * db);
}

/**
 * Check if two colors are equal (within epsilon).
 */
export function colorsEqual(a: ColorRGB, b: ColorRGB, epsilon: number = 1e-6): boolean {
    return (
        Math.abs(a.r - b.r) < epsilon &&
        Math.abs(a.g - b.g) < epsilon &&
        Math.abs(a.b - b.b) < epsilon
    );
}

/**
 * Convert HSL to RGB color.
 * @param h Hue (0-360)
 * @param s Saturation (0-100)
 * @param l Lightness (0-100)
 */
export function hslToRgb(h: number, s: number, l: number): ColorRGB {
    h = h / 360;
    s = s / 100;
    l = l / 100;

    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h * 6) % 2) - 1));
    const m = l - c / 2;

    let r = 0,
        g = 0,
        b = 0;

    if (0 <= h && h < 1 / 6) {
        r = c;
        g = x;
        b = 0;
    } else if (1 / 6 <= h && h < 1 / 3) {
        r = x;
        g = c;
        b = 0;
    } else if (1 / 3 <= h && h < 1 / 2) {
        r = 0;
        g = c;
        b = x;
    } else if (1 / 2 <= h && h < 2 / 3) {
        r = 0;
        g = x;
        b = c;
    } else if (2 / 3 <= h && h < 5 / 6) {
        r = x;
        g = 0;
        b = c;
    } else if (5 / 6 <= h && h < 1) {
        r = c;
        g = 0;
        b = x;
    }

    return {
        r: r + m,
        g: g + m,
        b: b + m,
    };
}

/**
 * Pick an accent color that differs from the palette's primary and secondary.
 */
export function pickAccentColor(palette: SongPalette): ColorRGB {
    const exclusions = new Set([palette.primaryName, palette.secondaryName]);
    const available = ACCENT_CANDIDATES.filter((name) => !exclusions.has(name));
    const choice =
        available.length > 0
            ? available[Math.floor(Math.random() * available.length)]
            : palette.secondaryName;
    return getColorFromName(choice);
}

/**
 * Generate a hash from a light ID string.
 */
export function hashLightId(lightId: string): number {
    let hash = 0;
    for (let i = 0; i < lightId.length; i++) {
        hash = ((hash << 5) - hash) + lightId.charCodeAt(i);
        hash = hash & hash;
    }
    return Math.abs(hash);
}

/**
 * Seeded random number generator.
 */
export function seededRandom(seed: number): number {
    const x = Math.sin(seed) * 10000;
    return x - Math.floor(x);
}

/**
 * Add per-light color variation based on side and random factor.
 */
export function varyColorPerLight(
    baseColor: ColorRGB,
    palette: SongPalette,
    lightId: string,
    side: 'left' | 'right' | 'center',
    randomFactor: number,
    now: number,
): ColorRGB {
    if (randomFactor <= 0) {
        return baseColor;
    }

    const lightSeed = hashLightId(lightId);
    const timeSeed = Math.floor(now / 8000);
    const seed = lightSeed + timeSeed;

    const variationStrength = (randomFactor / 100) * 0.4;

    const hueShift = (seededRandom(seed) - 0.5) * variationStrength;

    let sideBias = 0;
    if (side === 'left') {
        sideBias = variationStrength * 0.3;
    } else if (side === 'right') {
        sideBias = -variationStrength * 0.3;
    }

    const paletteBlend = clamp01(0.5 + sideBias + hueShift);
    const blendColor = mixColors(palette.primary, palette.secondary, paletteBlend);

    const mixAmount = variationStrength * 0.6;
    const paletteVaried = mixColors(baseColor, blendColor, mixAmount);

    const randomChance = clamp01(randomFactor / 100);
    if (seededRandom(seed + 2) < randomChance) {
        const randomHue = seededRandom(seed + 3) * 360;
        const randomSat = 55 + seededRandom(seed + 4) * 40;
        const randomLight = 40 + seededRandom(seed + 5) * 25;
        const randomColor = hslToRgb(randomHue, randomSat, randomLight);
        const randomMix = clamp01(0.35 + randomChance * 0.45);
        return mixColors(paletteVaried, randomColor, randomMix);
    }

    return paletteVaried;
}

/**
 * Generate a random pattern color blended with the palette.
 */
export function generateRandomPatternColor(
    palette: SongPalette,
    randomStrength: number,
    group: 'wash' | 'par' | 'movingHead' | 'accent',
): ColorRGB {
    const accent = pickAccentColor(palette);
    const primary = palette.primary;
    const secondary = palette.secondary;
    const randomHue = Math.random() * 360;
    const vivid = hslToRgb(randomHue, 70, 55);
    const baseRandomBlend = group === 'movingHead' ? 0.35 : 0.28;
    const randomBias = clamp01(randomStrength);
    const randomBlend = clamp01(baseRandomBlend + randomBias * 0.25);
    const accentBlend = clamp01(0.25 + randomBias * 0.15);
    const secondaryBlend = clamp01(0.18 + randomBias * 0.1);
    let color = mixColors(primary, vivid, randomBlend);
    color = mixColors(color, accent, accentBlend);
    color = mixColors(color, secondary, secondaryBlend);
    return color;
}

/**
 * Check if two palettes are equal.
 */
export function palettesEqual(a: SongPalette, b: SongPalette): boolean {
    return (
        a.primaryName === b.primaryName &&
        a.secondaryName === b.secondaryName &&
        colorsEqual(a.primary, b.primary) &&
        colorsEqual(a.secondary, b.secondary)
    );
}

/**
 * Easing function: ease out cubic.
 */
export function easeOutCubic(value: number): number {
    const clamped = clamp01(value);
    const inv = 1 - clamped;
    return 1 - inv * inv * inv;
}

/**
 * Easing function: ease in-out cubic.
 */
export function easeInOutCubic(value: number): number {
    const clamped = clamp01(value);
    if (clamped < 0.5) {
        return 4 * clamped * clamped * clamped;
    }
    const inv = 1 - clamped;
    return 1 - 4 * inv * inv * inv;
}
