import FilterWorker from './filter.worker?worker&inline';

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, { resolve: (d: ImageData) => void; reject: (e: Error) => void; w: number; h: number }>();

export function runFilter(kind: 'blur' | 'sharpen', image: ImageData, value: number): Promise<ImageData> {
  if (!worker) {
    worker = new FilterWorker();
    worker.onmessage = (e) => {
      const job = pending.get(e.data.id);
      if (!job) return;
      pending.delete(e.data.id);
      if (e.data.error) job.reject(new Error('Filter failed: ' + e.data.error));
      else job.resolve(new ImageData(new Uint8ClampedArray(e.data.buffer), job.w, job.h));
    };
  }
  const id = ++nextId;
  const buffer = image.data.slice().buffer;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject, w: image.width, h: image.height });
    worker!.postMessage({ id, kind, buffer, w: image.width, h: image.height, value }, [buffer]);
  });
}
