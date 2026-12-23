/** Pan/zoom transform: screen = document * scale + offset. Plain mutable math, no React. */
export class Viewport {
  scale = 1;
  x = 0;
  y = 0;
  static MIN = 0.01;
  static MAX = 64;

  toDocument(sx: number, sy: number) {
    return { x: (sx - this.x) / this.scale, y: (sy - this.y) / this.scale };
  }

  pan(dx: number, dy: number) {
    this.x += dx;
    this.y += dy;
  }

  /** Zoom while keeping the document point under (sx, sy) stationary. */
  zoomAt(sx: number, sy: number, scale: number) {
    const next = Math.min(Viewport.MAX, Math.max(Viewport.MIN, scale));
    const k = next / this.scale;
    this.x = sx - (sx - this.x) * k;
    this.y = sy - (sy - this.y) * k;
    this.scale = next;
  }

  fit(viewW: number, viewH: number, docW: number, docH: number, pad = 40) {
    const s = Math.min((viewW - pad * 2) / docW, (viewH - pad * 2) / docH, 1);
    this.scale = Math.max(Viewport.MIN, s);
    this.x = (viewW - docW * this.scale) / 2;
    this.y = (viewH - docH * this.scale) / 2;
  }
}
