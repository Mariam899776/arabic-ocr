#!/usr/bin/env python3
"""بيبني مجموعة الاختبار اللي أرقام الدقة في README اتحسبت عليها.

الطريقة: كل صفحة بتترسم HTML وتتصور بمتصفح حقيقي (Chrome) عشان الحروف العربية
تتشكّل صح والتخطيط يبقى طبيعي، وبعدين الصورة النضيفة بتتدهور لمحاكاة صورة موبايل
(ميل بسيط، ظل، ضباب، نويز، JPEG) أو صورة قديمة بجودة واطية.

كل صورة معاها نصها الأصلي بالحرف في ground-truth.json، عشان الحساب يبقى على نص
معروف مش على تخمين.

    python3 bench/make_corpus.py
"""

import json
import math
import os
import random
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "images"
HTML_DIR = Path(tempfile.gettempdir()) / "nass-corpus-html"
CHROME = "/usr/bin/google-chrome"

ARABIC_FONT = "'Noto Naskh Arabic', 'Noto Sans Arabic', serif"
SANS_FONT = "'Noto Sans Arabic', 'Noto Kufi Arabic', sans-serif"
LATIN_FONT = "'DejaVu Sans', 'Noto Sans', sans-serif"


def base_css(body_class="doc"):
    return f"""
    * {{ box-sizing: border-box; }}
    html, body {{ margin: 0; padding: 0; background: #fff; }}
    body {{ font-family: {ARABIC_FONT}; color: #14110f; }}
    .doc {{ width: 100%; padding: 64px 72px; }}
    .doc h1 {{ font-family: {SANS_FONT}; font-size: 30px; margin: 0 0 6px; text-align: center; }}
    .doc h2 {{ font-family: {SANS_FONT}; font-size: 22px; margin: 0 0 4px; text-align: center; font-weight: 600; }}
    .doc h3 {{ font-size: 18px; margin: 0 0 26px; text-align: center; font-weight: 500; }}
    .doc p {{ font-size: 19px; line-height: 2.05; margin: 0 0 14px; }}
    .rule {{ height: 2px; background: #14110f; margin: 18px 0 26px; }}
    .meta {{ display: flex; justify-content: space-between; font-size: 17px; margin-bottom: 26px; }}
    .sign {{ margin-top: 40px; text-align: left; font-size: 18px; line-height: 2; }}
    """


def doc_template(variant):
    names = [
        ("مريم محمد شبل محمد", "٢٠٢٦/٤١٧", "٢٠٢٦/١٢/١٥"),
        ("أحمد سامي عبد الله", "٢٠٢٦/٤١٨", "٢٠٢٦/١٢/١٦"),
        ("سلمى إبراهيم فتحي", "٢٠٢٦/٤١٩", "٢٠٢٦/١٢/١٧"),
    ]
    student, ref, date = names[variant % 3]
    lines = [
        "جمهورية مصر العربية",
        "وزارة التربية والتعليم",
        "إدارة الزقازيق التعليمية — مدرسة الشهيد الثانوية",
        f"الرقم: {ref}        التاريخ: {date}",
        "السيد الأستاذ / مدير إدارة الزقازيق التعليمية",
        "تحية طيبة وبعد،",
        f"بالإشارة إلى الكتاب الوارد إلينا بشأن الطالب / {student}، والخاص بطلب نقل القيد",
        "إلى مدرسة أخرى داخل الإدارة التعليمية، نتشرف بإفادتكم بأن المدرسة لا تمانع في نقل",
        "الطالب المذكور بعد سداد الرسوم المقررة واستيفاء جميع المستندات المطلوبة.",
        "برجاء التكرم بالموافقة على اعتماد الطلب المرفق، وإفادتنا بأي ملاحظات قبل بدء",
        "الفصل الدراسي الثاني، حتى يتسنى لنا استكمال الإجراءات في المواعيد المحددة.",
        "وتفضلوا بقبول فائق الاحترام،",
        "مدير المدرسة",
        "أ. محمد عبد الرحمن",
    ]
    html = f"""<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
    <style>{base_css()}</style></head><body><div class="doc">
      <h1>{lines[0]}</h1><h2>{lines[1]}</h2><h3>{lines[2]}</h3>
      <div class="rule"></div>
      <div class="meta"><span>{lines[3].split("        ")[0]}</span><span>{lines[3].split("        ")[1]}</span></div>
      <p>{lines[4]}</p><p>{lines[5]}</p>
      <p>{lines[6]}</p><p>{lines[7]}</p><p>{lines[8]}</p><p>{lines[9]}</p><p>{lines[10]}</p>
      <p>{lines[11]}</p>
      <div class="sign">{lines[12]}<br>{lines[13]}</div>
    </div></body></html>"""
    return html, lines, (1240, 1754), 1.5


def id_template(variant):
    people = [
        ("مريم محمد شبل محمد", "٣٠٥٠٩٢١٠١٠٢٣٤٥", "٢١/٠٩/٢٠٠٥", "الزقازيق — الشرقية"),
        ("أحمد سامي عبد الله", "٣٠١٠٧٢٥١٢٠١٨٩٦", "٢٥/٠٧/٢٠٠١", "بلبيس — الشرقية"),
        ("سلمى إبراهيم فتحي", "٣٠٢١١٢٠٣٠١٥٤٣٢", "٠٣/١٢/٢٠٠٢", "منيا القمح — الشرقية"),
    ]
    name, nid, birth, place = people[variant % 3]
    fields = [
        ("الاسم", name),
        ("الرقم القومي", nid),
        ("تاريخ الميلاد", birth),
        ("محل الميلاد", place),
        ("العنوان", "٩ شارع الجيش — الزقازيق — الشرقية"),
        ("المهنة", "طالبة"),
        ("الحالة الاجتماعية", "عزباء"),
    ]
    lines = ["جمهورية مصر العربية", "وزارة الداخلية", "بطاقة تحقيق الشخصية"]
    lines += [f"{label}: {value}" for label, value in fields]
    lines.append("سارية حتى ٢٠٢٩/٠٩/٢٠")
    rows = "".join(
        f'<div class="row"><span class="label">{label}</span><span class="value">{value}</span></div>'
        for label, value in fields
    )
    html = f"""<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
    <style>{base_css()}
      body {{ background: #fff; }}
      .card {{ width: 1012px; height: 638px; margin: 0; padding: 34px 40px; position: relative;
               background: linear-gradient(135deg, #f7f4ee, #eef3f1 60%, #f6f1ea);
               border: 1px solid #d8d2c6; }}
      .head {{ text-align: center; }}
      .head .g {{ font-family: {SANS_FONT}; font-size: 27px; font-weight: 700; }}
      .head .m {{ font-family: {SANS_FONT}; font-size: 18px; margin-top: 2px; }}
      .head .t {{ font-size: 20px; margin-top: 10px; letter-spacing: 0.5px; }}
      .body {{ display: flex; gap: 26px; margin-top: 26px; }}
      .photo {{ width: 190px; height: 230px; border: 2px solid #b9b1a3; background: #e9e6df;
                display: flex; align-items: center; justify-content: center; font-size: 14px; color: #8d8578; }}
      .rows {{ flex: 1; }}
      .row {{ display: flex; justify-content: flex-start; gap: 14px; font-size: 19px; line-height: 1.85; }}
      .label {{ min-width: 150px; color: #4a443c; }}
      .value {{ font-weight: 600; }}
      .foot {{ position: absolute; bottom: 26px; inset-inline-start: 40px; font-size: 16px; color: #4a443c; }}
      .code {{ position: absolute; bottom: 26px; inset-inline-end: 40px; font-family: {LATIN_FONT};
               font-size: 15px; letter-spacing: 2px; color: #3a3530; }}
    </style></head><body><div class="card">
      <div class="head"><div class="g">{lines[0]}</div><div class="m">{lines[1]}</div><div class="t">{lines[2]}</div></div>
      <div class="body">
        <div class="photo">صورة</div>
        <div class="rows">{rows}</div>
      </div>
      <div class="foot">{lines[-1]}</div>
      <div class="code">EG 3050921010234 5</div>
    </div></body></html>"""
    return html, lines, (1012, 638), 1.5


def receipt_template(variant):
    shops = [
        ("سوبر ماركت النور", "٩ شارع الجيش، الزقازيق", "ت: ٠١٠١٢٣٤٥٦٧٨", "٢٠٢٦/١٢/١٤ — ١٩:٤٢"),
        ("مخبز الأمانة", "٣ شارع المديرية، الزقازيق", "ت: ٠١١٢٤٥٦٧٨٩٠", "٢٠٢٦/١٢/١٥ — ٠٨:١٧"),
        ("صيدلية الشفاء", "١٢ شارع القومية، بلبيس", "ت: ٠١٢٢٤٥٦٧٨٩١", "٢٠٢٦/١٢/١٥ — ٢١:٠٥"),
    ]
    shop, addr, phone, when = shops[variant % 3]
    items = [
        ("أرز مصري ١ كجم", "٣٥٫٥٠"),
        ("زيت عافية ١ لتر", "٨٩٫٠٠"),
        ("شاي العروسة ٢٥٠ جم", "٦٤٫٧٥"),
        ("سكر ١ كجم", "٣٢٫٠٠"),
    ]
    lines = [shop, addr, phone, when]
    lines += [f"{name}   {price}" for name, price in items]
    lines += ["الإجمالي: ٢٢١٫٢٥", "ض.ق.م ١٤٪: ٣٠٫٩٨", "الصافي: ٢٥٢٫٢٣", "شكرًا لزيارتكم"]
    rows = "".join(
        f'<div class="item"><span>{name}</span><span>{price}</span></div>' for name, price in items
    )
    html = f"""<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
    <style>{base_css()}
      body {{ width: 380px; background: #fff; font-family: {SANS_FONT}; }}
      .receipt {{ width: 380px; padding: 18px 20px 26px; }}
      .shop {{ text-align: center; font-size: 21px; font-weight: 700; }}
      .line {{ text-align: center; font-size: 14px; color: #2b2723; margin-top: 3px; }}
      .dash {{ border-top: 1px dashed #6b645c; margin: 12px 0; }}
      .item {{ display: flex; justify-content: space-between; font-size: 15px; line-height: 1.9; }}
      .totals {{ font-size: 15px; line-height: 1.95; }}
      .totals .big {{ font-size: 18px; font-weight: 700; }}
      .thanks {{ text-align: center; font-size: 15px; margin-top: 14px; }}
      .bars {{ display: flex; gap: 2px; justify-content: center; margin-top: 14px; height: 34px; align-items: flex-end; }}
      .bars i {{ display: block; width: 3px; background: #1b1815; }}
    </style></head><body><div class="receipt">
      <div class="shop">{lines[0]}</div>
      <div class="line">{lines[1]}</div>
      <div class="line">{lines[2]}</div>
      <div class="line">{lines[3]}</div>
      <div class="dash"></div>
      {rows}
      <div class="dash"></div>
      <div class="totals">
        <div>{lines[8]}</div><div>{lines[9]}</div><div class="big">{lines[10]}</div>
      </div>
      <div class="thanks">{lines[11]}</div>
      <div class="bars">{''.join('<i style="height:%dpx"></i>' % random.Random(variant * 100 + i).randint(14, 34) for i in range(46))}</div>
    </div></body></html>"""
    return html, lines, (380, 780), 2.0


def mixed_template(variant):
    companies = [
        ("شركة النيل للتوريدات", "NILE SUPPLIES CO."),
        ("مؤسسة الدلتا التجارية", "DELTA TRADING EST."),
        ("شركة الشرق للأجهزة", "SHARQ DEVICES"),
    ]
    arabic_name, latin_name = companies[variant % 3]
    rows = [
        ("Laptop Lenovo V15", "٣٧٠٠٠٫٠٠"),
        ("Mouse Logitech M170", "١٦٢٥٫٠٠"),
        ("Printer HP LaserJet M404", "٩٨٠٠٫٠٠"),
    ]
    lines = [
        "فاتورة مبيعات",
        f"{arabic_name} — {latin_name}",
        "التاريخ: ٢٠٢٦/١٢/١٥        رقم الفاتورة: INV-2026-0417",
        "العميل: مدرسة الشهيد الثانوية — الزقازيق",
    ]
    lines += [f"{name} — {price} جنيه" for name, price in rows]
    lines += [
        "الإجمالي قبل الضريبة: ٤٨٤٢٥٫٠٠ جنيه",
        "ضريبة القيمة المضافة ١٤٪: ٦٧٧٩٫٥٠ جنيه",
        "الإجمالي المستحق: ٥٥٢٠٤٫٥٠ جنيه",
        "Payment due within 30 days — الدفع خلال ٣٠ يومًا",
    ]
    body = "".join(
        f'<div class="row"><span class="item">{name}</span><span class="amount">{price} جنيه</span></div>'
        for name, price in rows
    )
    html = f"""<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
    <style>{base_css()}
      .invoice {{ width: 100%; padding: 54px 64px; }}
      .top {{ display: flex; justify-content: space-between; align-items: flex-start; }}
      .co {{ font-size: 22px; font-weight: 700; }}
      .co small {{ display: block; font-family: {LATIN_FONT}; font-size: 15px; font-weight: 400; color: #4a443c; }}
      .title {{ font-family: {SANS_FONT}; font-size: 30px; font-weight: 700; }}
      .meta {{ display: flex; justify-content: space-between; font-size: 17px; margin: 26px 0 20px; }}
      .row {{ display: flex; justify-content: space-between; font-size: 19px; line-height: 2.1;
              border-bottom: 1px solid #d7d0c6; }}
      .item {{ font-family: {LATIN_FONT}; direction: ltr; }}
      .amount {{ font-weight: 600; }}
      .totals {{ margin-top: 24px; font-size: 19px; line-height: 2.05; }}
      .totals .big {{ font-size: 22px; font-weight: 700; }}
      .foot {{ margin-top: 30px; font-size: 16px; color: #4a443c; }}
    </style></head><body><div class="invoice">
      <div class="top"><div class="co">{lines[1].split(' — ')[0]}<small>{latin_name}</small></div><div class="title">{lines[0]}</div></div>
      <div class="meta"><span>{lines[2].split('        ')[0]}</span><span>{lines[2].split('        ')[1]}</span></div>
      <div class="meta"><span>{lines[3]}</span></div>
      {body}
      <div class="totals">
        <div>{lines[7]}</div><div>{lines[8]}</div><div class="big">{lines[9]}</div>
      </div>
      <div class="foot">{lines[10]}</div>
    </div></body></html>"""
    return html, lines, (1240, 900), 1.5


TEMPLATES = {"doc": doc_template, "id": id_template, "receipt": receipt_template, "mixed": mixed_template}


def render(html, size, scale, name):
    HTML_DIR.mkdir(parents=True, exist_ok=True)
    path = HTML_DIR / f"{name}.html"
    path.write_text(html, encoding="utf-8")
    out = HTML_DIR / f"{name}.png"
    width, height = size
    subprocess.run(
        [
            CHROME, "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
            "--force-device-scale-factor=%s" % scale,
            "--window-size=%d,%d" % (width, height),
            "--virtual-time-budget=2500",
            "--screenshot=%s" % out,
            "file://%s" % path,
        ],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    return Image.open(out).convert("RGB")


def perspective(image, rng, strength):
    width, height = image.size
    src = [(0, 0), (width, 0), (width, height), (0, height)]
    dst = []
    for x, y in src:
        dx = rng.uniform(-strength, strength) * width
        dy = rng.uniform(-strength, strength) * height
        dst.append((min(max(x + dx, 0), width - 1), min(max(y + dy, 0), height - 1)))

    matrix, _ = _homography(dst, src)
    return image.transform((width, height), Image.PERSPECTIVE, matrix, Image.BICUBIC, fillcolor=(250, 248, 244))


def _homography(src, dst):
    a, b = [], []
    for (x, y), (u, v) in zip(src, dst):
        a.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        b.append(u)
        a.append([0, 0, 0, x, y, 1, -v * x, -v * y])
        b.append(v)
    coeffs = np.linalg.solve(np.array(a, dtype=float), np.array(b, dtype=float))
    return coeffs.tolist(), None


def shadow(image, rng):
    width, height = image.size
    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)
    angle = rng.uniform(0, math.pi)
    ramp = (xx * math.cos(angle) + yy * math.sin(angle))
    ramp = (ramp - ramp.min()) / (ramp.max() - ramp.min())
    mask = 1.0 - rng.uniform(0.16, 0.34) * ramp
    array = np.asarray(image, dtype=np.float32) * mask[..., None]
    return Image.fromarray(np.clip(array, 0, 255).astype(np.uint8))


def noise(image, rng, sigma):
    array = np.asarray(image, dtype=np.float32)
    array = array + np.random.default_rng(rng.randint(0, 10**6)).normal(0, sigma, array.shape)
    return Image.fromarray(np.clip(array, 0, 255).astype(np.uint8))


def degrade(image, kind, doc_kind, rng):
    if kind == "clean":
        return image
    if kind == "photo":
        out = image.rotate(rng.uniform(-1.6, 1.6), resample=Image.BICUBIC, expand=False, fillcolor=(250, 248, 244))
        out = perspective(out, rng, 0.006)
        out = shadow(out, rng)
        out = out.filter(ImageFilter.GaussianBlur(rng.uniform(0.6, 1.0)))
        out = noise(out, rng, rng.uniform(4, 8))
        return out
    if kind == "lowres":
        # صورة موبايل اتضغطت على واتساب: العرض بيبقى حوالي ١٤٠٠ بكسل للصفحة،
        # وأقل للفاتورة الضيقة. مش صورة مصغّرة، الصورة المصغّرة بتبقى غير واقعية.
        width, height = image.size
        target = {"doc": 1400, "mixed": 1400, "id": 1100, "receipt": 700}[doc_kind]
        scale = target / max(width, height)
        out = image.resize((max(1, int(width * scale)), max(1, int(height * scale))), Image.LANCZOS)
        out = out.filter(ImageFilter.GaussianBlur(0.7))
        out = noise(out, rng, 5)
        return out
    raise ValueError(kind)


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    random.seed(20261215)
    rng = random.Random(20261215)
    manifest = []
    for kind, builder in TEMPLATES.items():
        for variant in range(3):
            html, lines, size, scale = builder(variant)
            rendered = render(html, size, scale, f"{kind}-v{variant + 1}")
            for degradation in ("clean", "photo", "lowres"):
                image = degrade(rendered.copy(), degradation, kind, rng)
                quality = {"clean": 92, "photo": 62, "lowres": 45}[degradation]
                name = f"{kind}-v{variant + 1}-{degradation}.jpg"
                image.save(OUT / name, "JPEG", quality=quality, optimize=True)
                manifest.append(
                    {
                        "file": name,
                        "kind": kind,
                        "degradation": degradation,
                        "lines": lines,
                    }
                )
                print(f"{name}  {image.size[0]}x{image.size[1]}  {len(lines)} سطر")
    (ROOT / "ground-truth.json").write_text(
        json.dumps({"generated": "2026-12-15", "images": manifest}, ensure_ascii=False, indent=1),
        encoding="utf-8",
    )
    print(f"\n{len(manifest)} صورة في {OUT}")


if __name__ == "__main__":
    main()
