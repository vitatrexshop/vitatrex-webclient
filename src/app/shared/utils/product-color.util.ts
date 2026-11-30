import { Product } from '../../core/models/product.model';

export interface ProductColorPair {
  accent: string;
  tint: string;
}

const DEFAULT_COLOR: ProductColorPair = {
  accent: '#1f8a3b',
  tint: '#e3f4d3',
};

const colorCache = new Map<string, ProductColorPair>();

function parseHex(hex: string): [number, number, number] | null {
  const clean = hex.trim().replace(/^#/, '');
  if (/^[0-9a-f]{3}$/i.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (/^[0-9a-f]{6}$/i.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  return null;
}

function parseRgbString(val: string): [number, number, number] | null {
  const m = val.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function buildTintFromRgb(r: number, g: number, b: number, whiteWeight = 0.84): ProductColorPair {
  const accent = rgbToHex(r, g, b);
  const tr = r + (255 - r) * whiteWeight;
  const tg = g + (255 - g) * whiteWeight;
  const tb = b + (255 - b) * whiteWeight;
  return {
    accent,
    tint: rgbToHex(tr, tg, tb),
  };
}

/**
 * Returns explicit product brand color if present on the product object,
 * otherwise returns cached image-derived color or default theme green.
 */
export function getInitialProductColor(product: Product, resolvedImageUrl?: string): ProductColorPair {
  const record = product as unknown as Record<string, unknown>;
  const rawColor =
    (record['brandColor'] as string | undefined) ||
    (record['brand_color'] as string | undefined) ||
    (record['themeColor'] as string | undefined) ||
    (record['accentColor'] as string | undefined) ||
    (record['color'] as string | undefined);

  if (typeof rawColor === 'string' && rawColor.trim()) {
    const rgb = parseHex(rawColor) ?? parseRgbString(rawColor);
    if (rgb) {
      return buildTintFromRgb(rgb[0], rgb[1], rgb[2]);
    }
  }

  if (resolvedImageUrl && colorCache.has(resolvedImageUrl)) {
    return colorCache.get(resolvedImageUrl)!;
  }

  return DEFAULT_COLOR;
}

export function hasExplicitProductColor(product: Product): boolean {
  const record = product as unknown as Record<string, unknown>;
  const raw =
    record['brandColor'] ??
    record['brand_color'] ??
    record['themeColor'] ??
    record['accentColor'] ??
    record['color'];
  return typeof raw === 'string' && raw.trim().length > 0;
}

/**
 * Derives a vibrant dominant color from an image URL using an offscreen canvas.
 * Safe under SSR, CORS-tainted images, and missing/broken URLs (falls back to theme green).
 */
export function extractDominantProductColor(imageUrl: string): Promise<ProductColorPair> {
  if (!imageUrl || typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(DEFAULT_COLOR);
  }
  if (colorCache.has(imageUrl)) {
    return Promise.resolve(colorCache.get(imageUrl)!);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';

    let settled = false;
    const finish = (pair: ProductColorPair) => {
      if (settled) return;
      settled = true;
      colorCache.set(imageUrl, pair);
      resolve(pair);
    };

    const timeout = setTimeout(() => finish(DEFAULT_COLOR), 2500);

    img.onload = () => {
      clearTimeout(timeout);
      try {
        const size = 24;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) {
          finish(DEFAULT_COLOR);
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const { data } = ctx.getImageData(0, 0, size, size);

        let bestScore = -1;
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let weightSum = 0;

        // Pass 1: find highest saturation hue bucket
        let peakR = 0;
        let peakG = 0;
        let peakB = 0;

        for (let i = 0; i < data.length; i += 4) {
          const a = data[i + 3];
          if (a < 120) continue;
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];

          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const lum = (max + min) / 2;
          const sat = max === min ? 0 : (max - min) / (lum > 127 ? 510 - max - min : max + min);

          // Skip near-white background and very dark ink pixels
          if (lum > 235 || lum < 28 || sat < 0.18) continue;

          const score = sat * (1 - Math.abs(lum - 130) / 140);
          if (score > bestScore) {
            bestScore = score;
            peakR = r;
            peakG = g;
            peakB = b;
          }
          sumR += r * score;
          sumG += g * score;
          sumB += b * score;
          weightSum += score;
        }

        if (bestScore <= 0 || weightSum <= 0) {
          finish(DEFAULT_COLOR);
          return;
        }

        // Blend average vibrant color with peak vibrant pixel so accent stays punchy
        const avgR = sumR / weightSum;
        const avgG = sumG / weightSum;
        const avgB = sumB / weightSum;
        const finalR = avgR * 0.45 + peakR * 0.55;
        const finalG = avgG * 0.45 + peakG * 0.55;
        const finalB = avgB * 0.45 + peakB * 0.55;

        finish(buildTintFromRgb(finalR, finalG, finalB));
      } catch {
        finish(DEFAULT_COLOR);
      }
    };

    img.onerror = () => {
      clearTimeout(timeout);
      finish(DEFAULT_COLOR);
    };

    img.src = imageUrl;
  });
}
