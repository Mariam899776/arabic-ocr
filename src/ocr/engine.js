// تشغيل Tesseract جوه الصفحة نفسها. كل الملفات اللي بيتحمّلها (الـ worker،
// الـ wasm، وملفات اللغة) بتتقدم من نفس الموقع، ومفيش أي عنوان خارجي هنا.
import { createWorker } from 'tesseract.js';
import { linesFromBlocks, textFromLines } from './readingOrder.js';

const BASE = import.meta.env.BASE_URL;

export const PAGE_MODES = [
  { value: '3', label: 'تلقائي (مستند عادي)' },
  { value: '6', label: 'كتلة نص واحدة (فاتورة أو بطاقة)' },
  { value: '11', label: 'نص متفرق (إعلان أو لافتة)' },
];

/** بيعمل الـ worker مرة واحدة ويرجّع الوقت اللي خده في التجهيز. */
export async function createEngine({ onProgress } = {}) {
  const started = performance.now();
  const worker = await createWorker(['ara', 'eng'], 1, {
    workerPath: `${BASE}tesseract/worker.min.js`,
    corePath: `${BASE}tesseract/core`,
    langPath: `${BASE}tessdata`,
    gzip: true,
    cacheMethod: 'none',
    logger: (message) => onProgress?.(message),
  });
  await worker.setParameters({ preserve_interword_spaces: '1' });
  return { worker, readyMs: performance.now() - started };
}

/** بيقرا صورة واحدة ويرجّع السطور بترتيب القراءة ومعاها مكانها. */
export async function recognizeImage(worker, image, { pageMode = '3' } = {}) {
  await worker.setParameters({ tessedit_pageseg_mode: pageMode });
  const started = performance.now();
  const { data } = await worker.recognize(image, {}, { blocks: true, text: true });
  const lines = linesFromBlocks(data.blocks);
  return {
    lines,
    text: textFromLines(lines),
    rawText: data.text || '',
    elapsedMs: performance.now() - started,
  };
}

/** إجمالي اللي اتحمّل على الشبكة من نفس الموقع، بالميجا. */
export function transferredMegabytes() {
  const entries = performance.getEntriesByType('resource');
  let bytes = 0;
  for (const entry of entries) {
    if (entry.transferSize) bytes += entry.transferSize;
  }
  return Math.round((bytes / (1024 * 1024)) * 10) / 10;
}
