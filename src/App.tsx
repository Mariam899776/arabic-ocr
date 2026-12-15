import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArabicProvider, Button, Dialog, Select, formatNumber } from 'arabic-rtl-ui-kit';
import 'arabic-rtl-ui-kit/styles.css';
import ImageStage, { type Line } from './components/ImageStage';
import { PAGE_MODES, createEngine, recognizeImage, transferredMegabytes } from './ocr/engine.js';
import { toLatinDigits } from './ocr/readingOrder.js';
import { networkReport } from './ocr/netguard.js';

const BASE = import.meta.env.BASE_URL;

type Phase = 'idle' | 'loading' | 'reading' | 'done' | 'error';

interface Stats {
  firstLoadSeconds: number | null;
  firstLoadMegabytes: number | null;
  readSeconds: number | null;
}

interface StorageCheck {
  found: number;
  total: number;
  megabytes: number;
}

const STATUS_LABELS: Record<string, string> = {
  'loading tesseract core': 'بتحميل محرك القراءة',
  'initializing tesseract': 'بجهّز المحرك',
  'loading language traineddata': 'بتحميل موديل اللغة',
  'initializing api': 'بجهّز اللغة',
  'recognizing text': 'بقرا الصورة',
};

export default function App() {
  const [file, setFile] = useState<File | null>(null);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [statusText, setStatusText] = useState('');
  const [progress, setProgress] = useState(0);
  const [lines, setLines] = useState<Line[]>([]);
  const [text, setText] = useState('');
  const [rawText, setRawText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pageMode, setPageMode] = useState('3');
  const [latinDigits, setLatinDigits] = useState(false);
  const [activeLine, setActiveLine] = useState<number | null>(null);
  const [stats, setStats] = useState<Stats>({ firstLoadSeconds: null, firstLoadMegabytes: null, readSeconds: null });
  const [storageCheck, setStorageCheck] = useState<StorageCheck | null>(null);
  const [storageBusy, setStorageBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [howOpen, setHowOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [externalRequests, setExternalRequests] = useState(0);

  const workerRef = useRef<any>(null);
  const engineReadyRef = useRef<Promise<any> | null>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const displayText = useMemo(() => (latinDigits ? toLatinDigits(text) : text), [text, latinDigits]);
  const averageConfidence = useMemo(() => {
    if (!lines.length) return null;
    const total = lines.reduce((sum, line) => sum + line.confidence, 0);
    return Math.round(total / lines.length);
  }, [lines]);

  const loadImage = useCallback((picked: File) => {
    if (!picked.type.startsWith('image/')) {
      setError('الملف ده مش صورة. اختار صورة بصيغة JPG أو PNG أو WEBP.');
      setPhase('error');
      return;
    }
    setFile(picked);
    setError(null);
    setPhase('idle');
    setLines([]);
    setText('');
    setRawText('');
    setActiveLine(null);
    setStats((current) => ({ ...current, readSeconds: null }));
    setImageUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(picked);
    });
    const probe = new Image();
    const url = URL.createObjectURL(picked);
    probe.onload = () => {
      setNatural({ width: probe.naturalWidth, height: probe.naturalHeight });
      URL.revokeObjectURL(url);
    };
    probe.src = url;
  }, []);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const item = Array.from(event.clipboardData?.files || [])[0];
      if (item) loadImage(item);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [loadImage]);

  useEffect(() => {
    const timer = window.setInterval(() => setExternalRequests(networkReport().external.length), 2000);
    return () => window.clearInterval(timer);
  }, []);

  const ensureEngine = useCallback(async () => {
    if (workerRef.current) return workerRef.current;
    if (!engineReadyRef.current) {
      engineReadyRef.current = createEngine({
        onProgress: (message: { status: string; progress: number }) => {
          setStatusText(STATUS_LABELS[message.status] || 'بجهّز');
          setProgress(Math.round((message.progress || 0) * 100));
        },
      }).then((engine) => {
        workerRef.current = engine.worker;
        setStats((current) => ({
          ...current,
          firstLoadSeconds: Math.round((engine.readyMs / 1000) * 10) / 10,
          firstLoadMegabytes: transferredMegabytes(),
        }));
        return engine.worker;
      });
    }
    return engineReadyRef.current;
  }, []);

  const runOcr = useCallback(async () => {
    if (!file) return;
    setPhase('loading');
    setError(null);
    setStatusText('بجهّز المحرك');
    setProgress(0);
    try {
      const worker = await ensureEngine();
      setPhase('reading');
      const result = await recognizeImage(worker, file, { pageMode });
      setLines(result.lines);
      setText(result.text);
      setRawText(result.rawText);
      setStats((current) => ({
        ...current,
        readSeconds: Math.round((result.elapsedMs / 1000) * 10) / 10,
      }));
      setPhase('done');
      setProgress(100);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'حصلت مشكلة وأنا بقرا الصورة.');
      setPhase('error');
    }
  }, [file, pageMode, ensureEngine]);

  const copyText = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(displayText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setError('المتصفح رفض النسخ. حدد النص وانسخه بإيدك.');
    }
  }, [displayText]);

  const downloadText = useCallback(() => {
    const blob = new Blob([displayText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'نص-الصورة.txt';
    link.click();
    URL.revokeObjectURL(url);
  }, [displayText]);

  const checkStorage = useCallback(async () => {
    setStorageBusy(true);
    try {
      const response = await fetch(`${BASE}precache.json`);
      const manifest = (await response.json()) as { files: Array<{ url: string; size: number }> };
      let found = 0;
      let bytes = 0;
      for (const entry of manifest.files) {
        const hit = await caches.match(entry.url);
        if (hit) {
          found += 1;
          bytes += entry.size;
        }
      }
      setStorageCheck({
        found,
        total: manifest.files.length,
        megabytes: Math.round((bytes / (1024 * 1024)) * 10) / 10,
      });
    } catch {
      setStorageCheck(null);
      setError('مش قادر أقرا قايمة الملفات المحفوظة.');
    } finally {
      setStorageBusy(false);
    }
  }, []);

  const reset = () => {
    setFile(null);
    setLines([]);
    setText('');
    setRawText('');
    setPhase('idle');
    setActiveLine(null);
    setImageUrl((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
    setNatural(null);
  };

  const busy = phase === 'loading' || phase === 'reading';
  const n = (value: number) => formatNumber(value, { numerals: 'arabic-indic' });

  return (
    <ArabicProvider numerals="arabic-indic" calendar="both" className="page">
      <header className="topbar">
        <a className="brand" href={BASE}>
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <rect width="64" height="64" rx="14" fill="#0b0a0c" />
            <path d="M20 16h18l8 8v24H20z" fill="none" stroke="#8a1c2b" strokeWidth="4" />
            <path d="M26 32h14M26 40h10" stroke="#f2eef0" strokeWidth="3" />
          </svg>
          <span>نَصّ</span>
        </a>
        <nav className="topnav">
          <button type="button" className="link" onClick={() => setHowOpen(true)}>إزاي بيشتغل</button>
          <button type="button" className="link" onClick={() => setPrivacyOpen(true)}>الخصوصية</button>
          <a className="link" href="https://github.com/Mariam899776/arabic-ocr">GitHub</a>
        </nav>
      </header>

      <main>
        <section className="hero">
          <p className="eyebrow">قارئ عربي على الجهاز</p>
          <h1>
            اقرا نص عربي من صورة،
            <br />
            من غير ما الصورة تسيب جهازك.
          </h1>
          <p className="lede">
            مستند مطبوع، بطاقة رقم قومي، أو فاتورة. التعرف بيحصل جوه المتصفح بـ WebAssembly،
            والصورة والنص بيفضلوا على جهازك. بعد أول تحميل الصفحة بتشتغل بدون نت.
          </p>
          <ul className="chips">
            <li>مفيش رفع</li>
            <li>مفيش سيرفر</li>
            <li>بيشتغل بدون نت</li>
            <li>ترتيب قراءة عربي</li>
          </ul>
        </section>

        <section className="workspace">
          <div className="stage-column">
            <ImageStage
              src={imageUrl}
              natural={natural}
              lines={lines}
              activeLine={activeLine}
              onPick={loadImage}
              onHover={setActiveLine}
            />
            {file && (
              <div className="stage-actions">
                <Button variant="primary" onClick={runOcr} loading={busy} disabled={busy}>
                  {phase === 'done' ? 'اقرا تاني' : 'اقرا الصورة'}
                </Button>
                <Button variant="ghost" onClick={reset} disabled={busy}>
                  صورة تانية
                </Button>
                <span className="file-name">{file.name}</span>
              </div>
            )}
            {busy && (
              <div className="progress" role="status">
                <div className="progress-bar" style={{ width: `${progress}%` }} />
                <span>{statusText}… {n(progress)}٪</span>
              </div>
            )}
            {error && <p className="error">{error}</p>}
          </div>

          <div className="panel">
            <div className="controls">
              <Select
                label="نوع الصورة"
                options={PAGE_MODES}
                value={pageMode}
                onChange={setPageMode}
                hint="تلقائي بيشتغل مع أغلب المستندات. الفاتورة الضيقة والبطاقة بيحبوا كتلة نص واحدة."
              />
              <label className="switch">
                <input
                  type="checkbox"
                  checked={latinDigits}
                  onChange={(event) => setLatinDigits(event.target.checked)}
                />
                <span>اعرض الأرقام ٠١٢٣ كـ 0123</span>
              </label>
            </div>

            {phase === 'done' && lines.length > 0 && (
              <>
                <div className="result-head">
                  <div>
                    <h2>النص</h2>
                    <p className="meta">
                      {n(lines.length)} سطر · متوسط الثقة {n(averageConfidence ?? 0)}٪
                      {stats.readSeconds !== null && <> · القراءة خدت {n(stats.readSeconds)} ثانية</>}
                    </p>
                  </div>
                  <div className="result-actions">
                    <Button size="sm" onClick={copyText}>{copied ? 'اتنسخ' : 'انسخ النص'}</Button>
                    <Button size="sm" variant="ghost" onClick={downloadText}>نزّل .txt</Button>
                  </div>
                </div>

                <pre className="output" dir="rtl">{displayText || 'ما لقيتش نص واضح في الصورة.'}</pre>

                <h3 className="lines-title">السطور ومكانها على الصورة</h3>
                <ol className="lines">
                  {lines.map((line, index) => (
                    <li key={index}>
                      <button
                        type="button"
                        ref={(element) => { lineRefs.current[index] = element; }}
                        className={activeLine === index ? 'line is-active' : 'line'}
                        onClick={() => setActiveLine(index)}
                        onMouseEnter={() => setActiveLine(index)}
                        onMouseLeave={() => setActiveLine(null)}
                      >
                        <span className="line-index">{n(index + 1)}</span>
                        <span className="line-text" dir={line.direction}>{line.text}</span>
                        <span className="line-conf">{n(Math.round(line.confidence))}٪</span>
                      </button>
                    </li>
                  ))}
                </ol>

                {rawText && rawText.trim() !== text.trim() && (
                  <details className="raw">
                    <summary>النص الخام من المحرك (قبل ترتيب القراءة)</summary>
                    <pre dir="rtl">{rawText}</pre>
                  </details>
                )}
              </>
            )}

            {phase === 'done' && lines.length === 0 && (
              <p className="empty">المحرك ما لقاش نص. جرّب صورة أوضح، أو غيّر «نوع الصورة» لكتلة نص واحدة.</p>
            )}

            <div className="privacy-card">
              <h2>الصورة ما بتسيبش الجهاز</h2>
              <ul>
                <li>
                  <strong>مفيش رفع.</strong> الكود مافيهوش أي طلب لعنوان بره الموقع، والـ CSP في الصفحة
                  بيمنع المتصفح من الاتصال بأي سيرفر تاني.
                </li>
                <li>
                  <strong>مفيش سيرفر.</strong> الموديل بيتحمّل على جهازك مرة واحدة وبيشتغل محليًا.
                </li>
                <li>
                  <strong>بيشتغل بدون نت.</strong> كل الملفات محفوظة في الكاش، تقدر تقفل النت وتقرا عادي.
                </li>
              </ul>
              <dl className="metrics">
                <div>
                  <dt>طلبات خارج الجهاز</dt>
                  <dd>{n(externalRequests)}</dd>
                </div>
                <div>
                  <dt>أول تحميل</dt>
                  <dd>
                    {stats.firstLoadMegabytes !== null
                      ? `${n(stats.firstLoadMegabytes)} ميجا في ${n(stats.firstLoadSeconds ?? 0)} ثانية`
                      : 'لسه ما اتحمّلش'}
                  </dd>
                </div>
                <div>
                  <dt>الملفات المحفوظة</dt>
                  <dd>
                    {storageCheck
                      ? `${n(storageCheck.found)}/${n(storageCheck.total)} · ${n(storageCheck.megabytes)} ميجا`
                      : 'اختبر بنفسك'}
                  </dd>
                </div>
              </dl>
              <Button size="sm" variant="secondary" onClick={checkStorage} loading={storageBusy}>
                اختبر التخزين المحلي
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="footer">
        <span>نَصّ · قارئ نصوص عربية على الجهاز</span>
        <span>
          مبني بمكتبة{' '}
          <a href="https://mariam899776.github.io/arabic-rtl-ui-kit/">arabic-rtl-ui-kit</a>
          {' '}·{' '}
          <a href="https://github.com/Mariam899776/arabic-ocr">الكود</a>
        </span>
      </footer>

      <Dialog
        open={howOpen}
        onClose={() => setHowOpen(false)}
        title="إزاي بيشتغل"
        description="من غير سيرفر، ومن غير ما حاجة تطلع من جهازك."
      >
        <ol className="how">
          <li>الصورة بتتقري في المتصفح نفسه عن طريق محرك Tesseract المبني على WebAssembly.</li>
          <li>المحرك بيرجّع كل كلمة ومعاها مكانها على الصورة، مش نص جاهز.</li>
          <li>
            الكود بيعيد بناء كل سطر من مكان الكلمات: السطر العربي من اليمين للشمال، والكلمة اللاتينية
            جواه من الشمال لليمين، والأرقام بترتيبها.
          </li>
          <li>السطور بتترتب من فوق لتحت، وكل سطر ليه مستطيل على الصورة عشان تراجعه بنفسك.</li>
        </ol>
      </Dialog>

      <Dialog
        open={privacyOpen}
        onClose={() => setPrivacyOpen(false)}
        title="الخصوصية"
        description="الوعد هنا مش كلام تسويق، هو إعدادات المتصفح نفسه."
      >
        <ul className="how">
          <li>
            الصفحة فيها <code>Content-Security-Policy</code> بـ <code>connect-src &apos;self&apos;</code>،
            يعني المتصفح بيرفض أي طلب شبكة لعنوان تاني.
          </li>
          <li>مافيش تحليلات، مفيش خطوط من جوجل، مفيش أي سكربت خارجي. كل حاجة من نفس الموقع.</li>
          <li>الصورة بتتقرا من الذاكرة، ومابتتحفظش على أي سيرفر ولا بتتبعت لأي مكان.</li>
          <li>تقدر تتأكد بنفسك: افتح أدوات المتصفح، شوف تبويب Network، وبعدين اقفل النت وجرّب تاني.</li>
        </ul>
      </Dialog>
    </ArabicProvider>
  );
}
