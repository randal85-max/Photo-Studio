/**
 * Scanline flood fill. Returns a mask (1 = matched) of pixels whose channels are all within
 * `tolerance` of the seed pixel; non-contiguous mode matches anywhere in the image.
 */
export function floodMask(data: Uint8ClampedArray, w: number, h: number, sx: number, sy: number, tolerance: number, contiguous: boolean) {
  const out = new Uint8Array(w * h);
  if (sx < 0 || sy < 0 || sx >= w || sy >= h) return out;
  const s = (sy * w + sx) * 4;
  const [r, g, b, a] = [data[s], data[s + 1], data[s + 2], data[s + 3]];
  const match = (p: number) => {
    const i = p * 4;
    if (a === 0) return data[i + 3] <= tolerance;
    return Math.abs(data[i] - r) <= tolerance && Math.abs(data[i + 1] - g) <= tolerance && Math.abs(data[i + 2] - b) <= tolerance && Math.abs(data[i + 3] - a) <= tolerance;
  };
  if (!contiguous) {
    for (let p = 0; p < w * h; p++) if (match(p)) out[p] = 1;
    return out;
  }
  const stack = [sy * w + sx];
  while (stack.length) {
    let p = stack.pop()!;
    if (out[p] || !match(p)) continue;
    const row = Math.floor(p / w) * w;
    while (p > row && !out[p - 1] && match(p - 1)) p--;
    let up = false, down = false;
    for (; p < row + w && !out[p] && match(p); p++) {
      out[p] = 1;
      if (p >= w) {
        const open = !out[p - w] && match(p - w);
        if (open && !up) stack.push(p - w);
        up = open;
      }
      if (p < w * (h - 1)) {
        const open = !out[p + w] && match(p + w);
        if (open && !down) stack.push(p + w);
        down = open;
      }
    }
  }
  return out;
}
