import { describe, expect, it } from 'vitest';
import {
  classifyToken,
  digitRatio,
  lineDirection,
  linesFromBlocks,
  orderLine,
  textFromLines,
  toLatinDigits,
} from '../src/ocr/readingOrder.js';

const word = (text, x0, x1, y0 = 0, y1 = 20, confidence = 90) => ({
  text,
  bbox: { x0, x1, y0, y1 },
  confidence,
});

describe('ترتيب السطر', () => {
  it('بيقرا السطر العربي من اليمين للشمال', () => {
    const line = orderLine([word('العربية', 300, 380), word('مصر', 400, 450), word('جمهورية', 460, 540)]);
    expect(line.text).toBe('جمهورية مصر العربية');
    expect(line.direction).toBe('rtl');
  });

  it('بيحافظ على ترتيب الكلمات اللاتينية جوه سطر عربي', () => {
    const line = orderLine([
      word('Invoice', 900, 980),
      word('No.', 860, 895),
      word('2024/17', 780, 855),
      word('الفاتورة', 1100, 1160),
    ]);
    expect(line.text).toBe('الفاتورة No. Invoice 2024/17');
    expect(line.direction).toBe('rtl');
  });

  it('بيقرا السطر اللي كله لاتيني من الشمال لليمين', () => {
    const line = orderLine([word('Total:', 100, 150), word('1250', 160, 200), word('EGP', 210, 240)]);
    expect(line.text).toBe('Total: 1250 EGP');
    expect(line.direction).toBe('ltr');
  });

  it('بيحط الأرقام في مكانها جوه السطر العربي', () => {
    const line = orderLine([
      word('١٢٥٠', 700, 760),
      word('جنيه', 780, 830),
      word('الإجمالي', 850, 940),
    ]);
    expect(line.text).toBe('الإجمالي جنيه ١٢٥٠');
  });

  it('مايحطش مسافة قبل علامة الترقيم', () => {
    const line = orderLine([word('قومي:', 500, 560), word('رقم', 580, 630)]);
    expect(line.text).toBe('رقم قومي:');
  });

  it('بيتجاهل الكلمات الفاضية', () => {
    expect(orderLine([word('  ', 0, 10), word('اسم', 20, 60)])).not.toBeNull();
    expect(orderLine([word('   ', 0, 10)])).toBeNull();
  });
});

describe('اتجاه السطر ونوع الكلمة', () => {
  it('أي حرف عربي بيخلي السطر عربي', () => {
    expect(lineDirection([{ text: 'Hello' }, { text: 'مرحبا' }])).toBe('rtl');
  });

  it('السطر اللاتيني الخالص لاتيني', () => {
    expect(lineDirection([{ text: 'Hello' }, { text: 'World' }])).toBe('ltr');
  });

  it('بيصنّف الكلمات صح', () => {
    expect(classifyToken('مرحبا')).toBe('rtl');
    expect(classifyToken('Hello')).toBe('ltr');
    expect(classifyToken('١٢٣')).toBe('num');
    expect(classifyToken('٪')).toBe('punct');
  });
});

describe('ترتيب السطور', () => {
  it('بيرتب من فوق لتحت ويحط سطور نفس السطر من اليمين', () => {
    const blocks = [
      {
        paragraphs: [
          {
            lines: [
              { words: [word('تحت', 100, 140, 100, 120)] },
              { words: [word('يمين', 300, 360, 40, 60), word('شمال', 100, 160, 40, 60)] },
            ],
          },
        ],
      },
    ];
    const lines = linesFromBlocks(blocks);
    expect(lines.map((line) => line.text)).toEqual(['يمين شمال', 'تحت']);
  });

  it('بيجمع النص سطر لكل سطر', () => {
    expect(textFromLines([{ text: 'أ' }, { text: 'ب' }])).toBe('أ\nب');
  });
});

describe('الأرقام', () => {
  it('بيحوّل الهندية للاتينية', () => {
    expect(toLatinDigits('رقم ٣٠٥٠٩٢١٠١٠٢٣٤٥')).toBe('رقم 30509210102345');
    expect(toLatinDigits('۱۲۳')).toBe('123');
  });

  it('بيحسب نسبة الأرقام في النص', () => {
    expect(digitRatio('١٢٣٤')).toBe(1);
    expect(digitRatio('abc')).toBe(0);
    expect(digitRatio('١٢ab')).toBe(0.5);
  });
});
