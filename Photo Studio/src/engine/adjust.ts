import type { Adjustment } from './types';

const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

function lut(fn: (v: number) => number) {
  const t = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) t[i] = fn(i);
  return t;
}

function applyLut(d: Uint8ClampedArray, r: Uint8ClampedArray, g = r, b = r) {
  for (let i = 0; i < d.length; i += 4) { d[i] = r[d[i]]; d[i + 1] = g[d[i + 1]]; d[i + 2] = b[d[i + 2]]; }
}

function hslChannel(p: number, q: number, t: number) {
  t = (t + 1) % 1;
  if (t < 1 / 6) return p + (q - p) * 6 * t;
  if (t < 0.5) return q;
  if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
  return p;
}

/** Apply a colour adjustment in place to unpremultiplied RGBA pixels. Alpha is never changed. */
export function applyAdjustment(d: Uint8ClampedArray, { type, values: v }: Adjustment) {
  switch (type) {
    case 'brightnessContrast': {
      const c = v.contrast * 2.55, f = (259 * (c + 255)) / (255 * (259 - c));
      applyLut(d, lut((x) => f * (x + v.brightness - 128) + 128));
      break;
    }
    case 'exposure': {
      const mul = 2 ** (v.exposure / 100), off = (v.offset / 100) * 128, inv = 100 / v.gamma;
      applyLut(d, lut((x) => 255 * Math.max(0, (x * mul + off) / 255) ** inv));
      break;
    }
    case 'colorBalance': {
      // Midtone-weighted shift so pure black and white stay put.
      const shift = (amount: number) => lut((x) => x + amount * 0.8 * (1 - ((x - 127.5) / 127.5) ** 2));
      applyLut(d, shift(v.red), shift(v.green), shift(v.blue));
      break;
    }
    case 'invert':
      applyLut(d, lut((x) => 255 - x));
      break;
    case 'grayscale':
      for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
      break;
    case 'threshold':
      for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Math.round(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) >= v.level ? 255 : 0;
      break;
    case 'sepia': {
      const k = v.amount / 100;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        d[i] = r + (clamp(0.393 * r + 0.769 * g + 0.189 * b) - r) * k;
        d[i + 1] = g + (clamp(0.349 * r + 0.686 * g + 0.168 * b) - g) * k;
        d[i + 2] = b + (clamp(0.272 * r + 0.534 * g + 0.131 * b) - b) * k;
      }
      break;
    }
    case 'vibrance': {
      const vib = v.vibrance / 100, sat = v.saturation / 100;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const max = Math.max(r, g, b), lum = 0.299 * r + 0.587 * g + 0.114 * b;
        // Vibrance boosts muted colours more than saturated ones.
        const k = (1 + sat) * (1 + vib * (1 - (max - Math.min(r, g, b)) / 255));
        d[i] = lum + (r - lum) * k;
        d[i + 1] = lum + (g - lum) * k;
        d[i + 2] = lum + (b - lum) * k;
      }
      break;
    }
    case 'hueSaturation': {
      const dh = v.hue / 360, ds = v.saturation / 100, dl = v.lightness / 100;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i] / 255, g = d[i + 1] / 255, b = d[i + 2] / 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b), c = max - min;
        let l = (max + min) / 2, h = 0, s = 0;
        if (c) {
          s = c / (1 - Math.abs(2 * l - 1));
          h = (max === r ? ((g - b) / c + 6) % 6 : max === g ? (b - r) / c + 2 : (r - g) / c + 4) / 6;
        }
        h = (h + dh + 1) % 1;
        s = Math.min(1, Math.max(0, s * (1 + ds)));
        l = dl > 0 ? l + (1 - l) * dl : l * (1 + dl);
        const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
        d[i] = Math.round(hslChannel(p, q, h + 1 / 3) * 255);
        d[i + 1] = Math.round(hslChannel(p, q, h) * 255);
        d[i + 2] = Math.round(hslChannel(p, q, h - 1 / 3) * 255);
      }
      break;
    }
  }
}
