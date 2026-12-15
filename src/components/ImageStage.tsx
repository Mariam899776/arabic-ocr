import { useState } from 'react';

export interface Line {
  text: string;
  direction: 'rtl' | 'ltr';
  confidence: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

interface Props {
  src: string | null;
  natural: { width: number; height: number } | null;
  lines: Line[];
  activeLine: number | null;
  onPick: (file: File) => void;
  onHover: (index: number | null) => void;
}

/** الصورة ومعاها مستطيل لكل سطر، مرقّم بنفس رقمه في جدول السطور. */
export default function ImageStage({ src, natural, lines, activeLine, onPick, onHover }: Props) {
  const [dragging, setDragging] = useState(false);
  // حجم رقم السطر بيتناسب مع عرض الصورة، عشان يبان على سكان 3000 بكسل وعلى سكرين شوت 800.
  const labelSize = natural ? Math.max(11, Math.round(natural.width / 58)) : 14;

  if (!src) {
    return (
      <label
        className={`dropzone${dragging ? ' is-dragging' : ''}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          const file = event.dataTransfer.files && event.dataTransfer.files[0];
          if (file) onPick(file);
        }}
      >
        <input
          type="file"
          accept="image/*"
          onChange={(event) => {
            const file = event.target.files && event.target.files[0];
            if (file) onPick(file);
          }}
        />
        <svg viewBox="0 0 48 48" aria-hidden="true" className="dropzone-icon">
          <rect x="7" y="11" width="34" height="26" rx="4" fill="none" stroke="currentColor" strokeWidth="2.5" />
          <circle cx="17" cy="20" r="3.2" fill="currentColor" />
          <path d="M10 33l9-8 7 6 5-4 7 6" fill="none" stroke="currentColor" strokeWidth="2.5" />
        </svg>
        <strong>اسحب صورة هنا، أو اضغط عشان تختار</strong>
        <span>مستند، بطاقة، فاتورة، أو سكرين شوت. الصورة ما بتسيبش الجهاز.</span>
      </label>
    );
  }

  return (
    <figure className="stage">
      <div className="stage-frame">
        <img src={src} alt="الصورة اللي هتتقرا" />
        {natural && (
          <svg
            className="overlay"
            viewBox={`0 0 ${natural.width} ${natural.height}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {lines.map((line, index) => {
              const { x0, y0, x1, y1 } = line.bbox;
              return (
                <g key={index} className={activeLine === index ? 'box is-active' : 'box'}>
                  <rect
                    x={x0}
                    y={y0}
                    width={Math.max(1, x1 - x0)}
                    height={Math.max(1, y1 - y0)}
                    onMouseEnter={() => onHover(index)}
                    onMouseLeave={() => onHover(null)}
                  />
                  <text
                    x={Math.max(0, x0 - 6)}
                    y={y0 + labelSize}
                    textAnchor="end"
                    fontSize={labelSize}
                  >
                    {index + 1}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </figure>
  );
}
