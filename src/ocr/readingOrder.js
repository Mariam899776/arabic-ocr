// ترتيب القراءة: Tesseract بيرجّع الكلمات ومعاها مكانها على الصورة، وبيرجّع السطور
// بترتيب مش مضمون للعربي. الملف ده بيعيد بناء كل سطر من مكان الكلمات نفسه:
// السطر العربي بيتقرا من اليمين للشمال، والكلمة اللاتينية اللي جواه تفضل من الشمال
// لليمين، والأرقام تفضل بترتيبها. مفيش أي تبعيات هنا عشان نفس الكود يشتغل في
// المتصفح وفي الاختبارات وفي سكربت القياس.

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
// نفس المدى لكن من غير الأرقام الهندية، عشان «١٢٣» تتحسب أرقام مش حروف عربية.
const ARABIC_LETTER = /[\u0621-\u065F\u066E-\u06EF\u06FA-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const LATIN = /[A-Za-z\u00C0-\u024F]/;
const ARABIC_INDIC = /[\u0660-\u0669]/g;
const EXTENDED_ARABIC_INDIC = /[\u06F0-\u06F9]/g;

/** نوع الكلمة: عربي، لاتيني، أرقام، أو علامة. */
export function classifyToken(text) {
  const value = text || '';
  if (ARABIC_LETTER.test(value)) return 'rtl';
  if (LATIN.test(value)) return 'ltr';
  if (/[0-9\u0660-\u0669\u06F0-\u06F9]/.test(value)) return 'num';
  return 'punct';
}

/**
 * اتجاه السطر: أي حرف عربي في السطر بيخليه عربي، لأن السطر في مستند عربي بيبدأ
 * من اليمين حتى لو نصه أسماء لاتينية وأرقام. السطر اللي مافيهوش عربي خالص لاتيني.
 */
export function lineDirection(words) {
  for (const word of words) {
    if (ARABIC.test(word.text || '')) return 'rtl';
  }
  return 'ltr';
}

function joinTokens(tokens) {
  // مسافة عادية بين الكلمات، لكن مفيش مسافة قبل علامة ترقيم ولا بعد قوس فاتح.
  let out = '';
  for (const token of tokens) {
    if (!token) continue;
    if (!out) {
      out = token;
      continue;
    }
    const noSpaceBefore = /^[،,.:;؛!?؟)\]}»"'%-]/.test(token);
    const noSpaceAfter = /[(\[{«"']$/.test(out);
    out += noSpaceBefore || noSpaceAfter ? token : ' ' + token;
  }
  return out;
}

/**
 * بيرتب كلمات سطر واحد في ترتيب القراءة المنطقي.
 * الفكرة: نبدأ بالترتيب البصري (شمال لليمين)، نقسّمه مجموعات بنفس الاتجاه،
 * نقلب جوه كل مجموعة عربية، وبعدين نرتب المجموعات نفسها حسب اتجاه السطر.
 */
export function orderLine(words) {
  const clean = (words || [])
    .filter((word) => word && typeof word.text === 'string' && word.text.trim() !== '')
    .map((word) => ({
      text: word.text.trim(),
      x0: word.bbox ? word.bbox.x0 : 0,
      x1: word.bbox ? word.bbox.x1 : 0,
      y0: word.bbox ? word.bbox.y0 : 0,
      y1: word.bbox ? word.bbox.y1 : 0,
      confidence: typeof word.confidence === 'number' ? word.confidence : 0,
    }))
    .sort((a, b) => a.x0 - b.x0);

  if (clean.length === 0) return null;

  const direction = lineDirection(clean);
  const runs = [];
  for (const word of clean) {
    const kind = classifyToken(word.text);
    // الأرقام والعلامات بتاخد اتجاه السطر نفسه: ٢٠٢٤ جوه سطر عربي مش كلمة إنجليزية.
    const runDirection = kind === 'rtl' ? 'rtl' : kind === 'ltr' ? 'ltr' : direction;
    const last = runs[runs.length - 1];
    if (last && last.direction === runDirection) last.words.push(word);
    else runs.push({ direction: runDirection, words: [word] });
  }

  for (const run of runs) {
    if (run.direction === 'rtl') run.words.reverse();
    run.right = Math.max(...run.words.map((word) => word.x1));
    run.left = Math.min(...run.words.map((word) => word.x0));
  }
  if (direction === 'rtl') runs.sort((a, b) => b.right - a.right);
  else runs.sort((a, b) => a.left - b.left);

  const tokens = runs.flatMap((run) => run.words.map((word) => word.text));
  const bbox = {
    x0: Math.min(...clean.map((word) => word.x0)),
    y0: Math.min(...clean.map((word) => word.y0)),
    x1: Math.max(...clean.map((word) => word.x1)),
    y1: Math.max(...clean.map((word) => word.y1)),
  };
  const totalChars = clean.reduce((sum, word) => sum + word.text.length, 0) || 1;
  const confidence =
    clean.reduce((sum, word) => sum + word.confidence * word.text.length, 0) / totalChars;

  return {
    text: joinTokens(tokens),
    direction,
    bbox,
    confidence: Math.round(confidence * 10) / 10,
    words: clean,
  };
}

/** بيحوّل مخرجات Tesseract (blocks → paragraphs → lines → words) لسطور مرتبة. */
export function linesFromBlocks(blocks) {
  const raw = [];
  for (const block of blocks || []) {
    for (const paragraph of block.paragraphs || []) {
      for (const line of paragraph.lines || []) {
        const ordered = orderLine(line.words || []);
        if (ordered) raw.push(ordered);
      }
    }
  }
  // السطور بتترتب من فوق لتحت، ولو سطرين على نفس الارتفاع من اليمين للشمال.
  return raw.sort((a, b) => {
    const overlap =
      Math.min(a.bbox.y1, b.bbox.y1) - Math.max(a.bbox.y0, b.bbox.y0);
    const shorter = Math.min(a.bbox.y1 - a.bbox.y0, b.bbox.y1 - b.bbox.y0) || 1;
    if (overlap / shorter > 0.5) return b.bbox.x1 - a.bbox.x1;
    return a.bbox.y0 - b.bbox.y0;
  });
}

/** نص واحد من السطور، سطر لكل سطر. */
export function textFromLines(lines) {
  return (lines || []).map((line) => line.text).join('\n');
}

/** ٠١٢٣ → 0123 (والعكس مستخدم في العرض التاني). */
export function toLatinDigits(text) {
  return (text || '')
    .replace(ARABIC_INDIC, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(EXTENDED_ARABIC_INDIC, (digit) => String(digit.charCodeAt(0) - 0x06f0));
}

/** نسبة الحروف اللي في السطر أرقام، عشان نعرف السطر ده رقمي. */
export function digitRatio(text) {
  const value = (text || '').replace(/\s/g, '');
  if (!value) return 0;
  const digits = (value.match(/[0-9\u0660-\u0669\u06F0-\u06F9]/g) || []).length;
  return digits / value.length;
}
