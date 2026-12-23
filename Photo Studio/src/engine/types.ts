export interface Rect { x: number; y: number; w: number; h: number }

export const BLEND_MODES = [
  ['source-over', 'Normal'], ['multiply', 'Multiply'], ['screen', 'Screen'], ['overlay', 'Overlay'], ['darken', 'Darken'],
  ['lighten', 'Lighten'], ['color-dodge', 'Color Dodge'], ['color-burn', 'Color Burn'], ['soft-light', 'Soft Light'],
  ['hard-light', 'Hard Light'], ['difference', 'Difference'],
] as const;
export type BlendMode = (typeof BLEND_MODES)[number][0];

export const ADJUSTMENTS = {
  brightnessContrast: { label: 'Brightness/Contrast', params: [['brightness', 'Brightness', -150, 150, 0], ['contrast', 'Contrast', -100, 100, 0]] },
  hueSaturation: { label: 'Hue/Saturation', params: [['hue', 'Hue', -180, 180, 0], ['saturation', 'Saturation', -100, 100, 0], ['lightness', 'Lightness', -100, 100, 0]] },
  exposure: { label: 'Exposure', params: [['exposure', 'Exposure (x0.01 stop)', -500, 500, 0], ['offset', 'Offset', -100, 100, 0], ['gamma', 'Gamma (x0.01)', 10, 300, 100]] },
  colorBalance: { label: 'Color Balance', params: [['red', 'Cyan – Red', -100, 100, 0], ['green', 'Magenta – Green', -100, 100, 0], ['blue', 'Yellow – Blue', -100, 100, 0]] },
  vibrance: { label: 'Vibrance', params: [['vibrance', 'Vibrance', -100, 100, 0], ['saturation', 'Saturation', -100, 100, 0]] },
  invert: { label: 'Invert', params: [] },
  grayscale: { label: 'Grayscale', params: [] },
  sepia: { label: 'Sepia', params: [['amount', 'Amount', 0, 100, 100]] },
  threshold: { label: 'Threshold', params: [['level', 'Level', 1, 255, 128]] },
} as const satisfies Record<string, { label: string; params: readonly (readonly [string, string, number, number, number])[] }>;

export type AdjustType = keyof typeof ADJUSTMENTS;
export interface Adjustment { type: AdjustType; values: Record<string, number> }

export const defaultAdjustment = (type: AdjustType): Adjustment => ({
  type, values: Object.fromEntries(ADJUSTMENTS[type].params.map((p) => [p[0], p[4]])),
});

export interface TextProps { text: string; font: string; size: number; bold: boolean; italic: boolean; color: string; align: 'left' | 'center' | 'right' }
export type Matrix = [number, number, number, number, number, number];

/** Mask pixels store how much is HIDDEN (alpha 255 = hidden). Anything outside the canvas is visible. */
export interface Mask { canvas: HTMLCanvasElement; x: number; y: number }

/**
 * Layers are immutable records and their canvases are copy-on-write:
 * history entries share canvases, so nothing may draw on a committed canvas.
 */
export interface Layer {
  id: string;
  name: string;
  type: 'raster' | 'text' | 'adjustment';
  canvas: HTMLCanvasElement | null;
  x: number;
  y: number;
  visible: boolean;
  opacity: number;
  fill: number;
  blend: BlendMode;
  locked: boolean;
  clip: boolean;
  mask: Mask | null;
  maskOn: boolean;
  text?: TextProps;
  matrix?: Matrix;        // text layers: local text pixels -> document
  adjust?: Adjustment;
  preview?: DOMMatrix;    // live free-transform, never committed
}

export interface Selection { mask: HTMLCanvasElement; bounds: Rect; path: Path2D }

export interface Doc {
  name: string;
  width: number;
  height: number;
  layers: Layer[];        // bottom to top
  activeId: string;
  selection: Selection | null;
}
