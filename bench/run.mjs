// بيشغّل نفس المحرك ونفس ترتيب القراءة اللي في الصفحة على صور مجموعة الاختبار،
// وبيكتب النتيجة في bench/results.json عشان bench/score.py يحسب الأرقام.
import { readFileSync, writeFileSync } from 'node:fs';
import { createWorker } from 'tesseract.js';
import { linesFromBlocks, textFromLines } from '../src/ocr/readingOrder.js';

const truth = JSON.parse(readFileSync('bench/ground-truth.json', 'utf8'));
const langs = (process.env.OCR_LANGS || 'ara,eng').split(',');
const langPath = process.env.OCR_LANGPATH || 'public/tessdata';
const psm = process.env.OCR_PSM || '3';
const outFile = process.env.OCR_OUT || 'bench/results.json';
const worker = await createWorker(langs, 1, {
  langPath,
  gzip: true,
  cacheMethod: 'none',
  logger: () => {},
});
await worker.setParameters({ preserve_interword_spaces: '1', tessedit_pageseg_mode: psm });

const results = [];
for (const item of truth.images) {
  const started = Date.now();
  const { data } = await worker.recognize(`bench/images/${item.file}`, {}, { blocks: true, text: true });
  const lines = linesFromBlocks(data.blocks);
  const ms = Date.now() - started;
  results.push({
    file: item.file,
    kind: item.kind,
    degradation: item.degradation,
    groundTruth: item.lines,
    predicted: textFromLines(lines),
    lines: lines.map((line) => line.text),
    ms,
  });
  console.log(`${item.file.padEnd(28)} ${String(lines.length).padStart(3)} سطر  ${ms} مللي`);
}

writeFileSync(outFile, JSON.stringify({ images: results }, null, 1));
console.log(`\n${results.length} صورة، متوسط ${Math.round(results.reduce((sum, r) => sum + r.ms, 0) / results.length)} مللي للصورة`);
await worker.terminate();
