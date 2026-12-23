/** Neighbourhood filters on RGBA buffers. Pure functions, run inside a Web Worker. */

function boxPass(src: Float32Array, dst: Float32Array, lines: number, len: number, lineStep: number, step: number, r: number) {
  const norm = 1 / (r * 2 + 1);
  for (let line = 0; line < lines; line++) {
    const base = line * lineStep;
    for (let c = 0; c < 4; c++) {
      const at = (i: number) => src[base + (i < 0 ? 0 : i >= len ? len - 1 : i) * step + c];
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < len; i++) {
        dst[base + i * step + c] = sum * norm;
        sum += at(i + r + 1) - at(i - r);
      }
    }
  }
}

/** Gaussian blur approximated by three box blurs, on premultiplied alpha to avoid dark fringes. */
export function gaussianBlur(data: Uint8ClampedArray, w: number, h: number, sigma: number) {
  let a = new Float32Array(data.length), b = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const al = data[i + 3] / 255;
    a[i] = data[i] * al; a[i + 1] = data[i + 1] * al; a[i + 2] = data[i + 2] * al; a[i + 3] = data[i + 3];
  }
  const wl = Math.floor(Math.sqrt(4 * sigma * sigma + 1));
  const lower = wl % 2 ? wl : wl - 1;
  const m = Math.round((12 * sigma * sigma - 3 * lower * lower - 12 * lower - 9) / (-4 * lower - 4));
  for (let pass = 0; pass < 3; pass++) {
    const r = ((pass < m ? lower : lower + 2) - 1) / 2;
    if (r < 1) continue;
    boxPass(a, b, h, w, w * 4, 4, r);
    boxPass(b, a, w, h, 4, w * 4, r);
  }
  for (let i = 0; i < data.length; i += 4) {
    const al = a[i + 3];
    const k = al > 0 ? 255 / al : 0;
    data[i] = a[i] * k; data[i + 1] = a[i + 1] * k; data[i + 2] = a[i + 2] * k; data[i + 3] = al;
  }
}

/** Unsharp mask. */
export function sharpen(data: Uint8ClampedArray, w: number, h: number, amount: number) {
  const soft = data.slice();
  gaussianBlur(soft, w, h, 1.2);
  for (let i = 0; i < data.length; i += 4) {
    for (let c = 0; c < 3; c++) data[i + c] = data[i + c] + (data[i + c] - soft[i + c]) * amount;
  }
}
