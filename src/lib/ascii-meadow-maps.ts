// --- Structure Tensor & Two-Scale Height Map Derivation ---------------------

const gaussianBlur2D = (
  src: Float32Array,
  width: number,
  height: number,
  sigma: number
): Float32Array => {
  const radius = Math.ceil(sigma * 3);
  const kernel = new Float32Array(radius * 2 + 1);
  let sum = 0;
  for (let i = -radius; i <= radius; i += 1) {
    const w = Math.exp(-(i * i) / (2 * sigma * sigma));
    kernel[i + radius] = w;
    sum += w;
  }
  for (let i = 0; i < kernel.length; i += 1) {
    kernel[i] /= sum;
  }

  const tmp = new Float32Array(width * height);
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * width;
    for (let x = 0; x < width; x += 1) {
      let acc = 0;
      for (let i = -radius; i <= radius; i += 1) {
        const sx = Math.min(width - 1, Math.max(0, x + i));
        acc += src[rowOff + sx] * kernel[i + radius];
      }
      tmp[rowOff + x] = acc;
    }
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let acc = 0;
      for (let i = -radius; i <= radius; i += 1) {
        const sy = Math.min(height - 1, Math.max(0, y + i));
        acc += tmp[sy * width + x] * kernel[i + radius];
      }
      out[y * width + x] = acc;
    }
  }
  return out;
};

const normalizePercentile = (values: Float32Array): Float32Array => {
  const sorted = Float32Array.from(values).sort();
  const lo = sorted[Math.floor(values.length * 0.01)] ?? 0;
  const hi = sorted[Math.floor(values.length * 0.99)] ?? 1;
  const inv = 1 / Math.max(hi - lo, 1e-6);
  const out = new Float32Array(values.length);
  for (let i = 0; i < values.length; i += 1) {
    out[i] = Math.min(1, Math.max(0, (values[i] - lo) * inv));
  }
  return out;
};

export interface DerivedMeadowMaps {
  /** Dominant texture flow angle in screen coords (+x right, +y down), pointing rightward. */
  dominantAngleRad: number;
  height: number;
  /** Top-down RGBA8 texture: R = ridge height, G = clump height, BA = doubled-angle strand dir. */
  rgba: Uint8Array;
  /** Average linear color normalized to max channel 1, used to tint gust sheen. */
  sheenTint: readonly [number, number, number];
  width: number;
}

/**
 * Computes ridge height, clump height, and structure-tensor strand direction
 * directly from a top-down RGBA8 photograph (exact living-ascii/src/maps.js math).
 */
export const deriveMeadowMapsFromRgba = (
  pixels: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number
): DerivedMeadowMaps => {
  const count = width * height;
  const luma = new Float32Array(count);
  let tintR = 0;
  let tintG = 0;
  let tintB = 0;

  for (let i = 0; i < count; i += 1) {
    const o = i * 4;
    const r = pixels[o] / 255;
    const g = pixels[o + 1] / 255;
    const b = pixels[o + 2] / 255;
    luma[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    tintR += r ** 2.2;
    tintG += g ** 2.2;
    tintB += b ** 2.2;
  }

  const maxTint = Math.max(tintR, tintG, tintB, 1e-6);
  const ridge = normalizePercentile(gaussianBlur2D(luma, width, height, 14));
  const clump = normalizePercentile(gaussianBlur2D(luma, width, height, 3.5));
  const fine = gaussianBlur2D(luma, width, height, 1.0);

  const gxx = new Float32Array(count);
  const gyy = new Float32Array(count);
  const gxy = new Float32Array(count);

  for (let y = 1; y < height - 1; y += 1) {
    const row = y * width;
    for (let x = 1; x < width - 1; x += 1) {
      const i = row + x;
      const gx = (fine[i + 1] - fine[i - 1]) * 0.5;
      const gy = (fine[i + width] - fine[i - width]) * 0.5;
      gxx[i] = gx * gx;
      gyy[i] = gy * gy;
      gxy[i] = gx * gy;
    }
  }

  const jxx = gaussianBlur2D(gxx, width, height, 4);
  const jyy = gaussianBlur2D(gyy, width, height, 4);
  const jxy = gaussianBlur2D(gxy, width, height, 4);

  const rgba = new Uint8Array(count * 4);
  let sumVx = 0;
  let sumVy = 0;

  for (let i = 0; i < count; i += 1) {
    const trace = jxx[i] + jyy[i] + 1e-9;
    // Strands run perpendicular to the luminance gradient: negate doubled-angle vector.
    const vx = -(jxx[i] - jyy[i]) / trace;
    const vy = -(2 * jxy[i]) / trace;
    sumVx += vx;
    sumVy += vy;
    const o = i * 4;
    rgba[o] = Math.round(ridge[i] * 255);
    rgba[o + 1] = Math.round(clump[i] * 255);
    rgba[o + 2] = Math.round((0.5 + 0.5 * vx) * 255);
    rgba[o + 3] = Math.round((0.5 + 0.5 * vy) * 255);
  }

  let dominantAngleRad = 0.5 * Math.atan2(sumVy, sumVx);
  if (Math.abs(Math.cos(dominantAngleRad)) < 0.2) {
    dominantAngleRad = -Math.PI * 0.25;
  }

  return {
    dominantAngleRad,
    height,
    rgba,
    sheenTint: [tintR / maxTint, tintG / maxTint, tintB / maxTint],
    width,
  };
};
