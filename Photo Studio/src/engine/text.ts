import { createCanvas, ctx2d } from './canvas';
import type { TextProps } from './types';

export const FONTS = ['Arial', 'Segoe UI', 'Times New Roman', 'Georgia', 'Courier New', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Impact', 'Comic Sans MS'];

const fontOf = (t: TextProps) => `${t.italic ? 'italic ' : ''}${t.bold ? 'bold ' : ''}${t.size}px "${t.font}", sans-serif`;

/** Render text into its own canvas. `anchor` is the x offset of the alignment point inside it. */
export function renderText(t: TextProps) {
  const lines = t.text.split('\n');
  const probe = ctx2d(createCanvas(1, 1));
  probe.font = fontOf(t);
  const lineHeight = Math.ceil(t.size * 1.25);
  const pad = Math.ceil(t.size * 0.3);
  const textWidth = Math.ceil(Math.max(1, ...lines.map((l) => probe.measureText(l).width)));
  const canvas = createCanvas(Math.min(8192, textWidth + pad * 2), Math.min(8192, lineHeight * lines.length + pad * 2));
  const ctx = ctx2d(canvas);
  ctx.font = fontOf(t);
  ctx.fillStyle = t.color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = t.align;
  const anchor = t.align === 'left' ? pad : t.align === 'right' ? pad + textWidth : pad + textWidth / 2;
  lines.forEach((line, i) => ctx.fillText(line, anchor, pad + lineHeight * (i + 0.5)));
  return { canvas, anchor, pad };
}
