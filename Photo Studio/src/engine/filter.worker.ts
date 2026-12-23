import { gaussianBlur, sharpen } from './kernels';

self.onmessage = (e: MessageEvent<{ id: number; kind: 'blur' | 'sharpen'; buffer: ArrayBuffer; w: number; h: number; value: number }>) => {
  const { id, kind, buffer, w, h, value } = e.data;
  try {
    const data = new Uint8ClampedArray(buffer);
    if (kind === 'blur') gaussianBlur(data, w, h, value);
    else sharpen(data, w, h, value);
    (self as unknown as Worker).postMessage({ id, buffer }, [buffer]);
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: String(err) });
  }
};
