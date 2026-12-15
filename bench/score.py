#!/usr/bin/env python3
"""بيحسب CER و WER وخطوط مطابقة بالحرف من bench/results.json."""

import json
import re
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def normalize(text):
    text = unicodedata.normalize("NFC", text or "")
    text = text.replace("\u0640", "")  # تطويل
    for index, digit in enumerate("٠١٢٣٤٥٦٧٨٩"):
        text = text.replace(digit, str(index))
    for index, digit in enumerate("۰۱۲۳۴۵۶۷۸۹"):
        text = text.replace(digit, str(index))
    text = re.sub(r"[\u200e\u200f\u061c\u202a-\u202e]", "", text)
    text = re.sub(r"\s+", " ", text)
    return text.strip()


def levenshtein(source, target):
    if source == target:
        return 0
    if not source:
        return len(target)
    if not target:
        return len(source)
    previous = list(range(len(target) + 1))
    for i, char_source in enumerate(source, 1):
        current = [i]
        for j, char_target in enumerate(target, 1):
            current.append(
                min(
                    previous[j] + 1,
                    current[j - 1] + 1,
                    previous[j - 1] + (char_source != char_target),
                )
            )
        previous = current
    return previous[-1]


def score_item(item):
    truth = normalize(" ".join(item["groundTruth"]))
    predicted = normalize(item["predicted"])
    truth_words = truth.split()
    predicted_words = predicted.split()
    char_edits = levenshtein(truth, predicted)
    word_edits = levenshtein(truth_words, predicted_words)
    truth_lines = [normalize(line) for line in item["groundTruth"]]
    predicted_lines = {normalize(line) for line in item["lines"]}
    matched = sum(1 for line in truth_lines if line in predicted_lines)
    return {
        "file": item["file"],
        "kind": item["kind"],
        "degradation": item["degradation"],
        "cer": char_edits / max(1, len(truth)),
        "wer": word_edits / max(1, len(truth_words)),
        "char_edits": char_edits,
        "chars": len(truth),
        "word_edits": word_edits,
        "words": len(truth_words),
        "line_match": matched / max(1, len(truth_lines)),
        "lines": len(truth_lines),
        "ms": item.get("ms", 0),
    }


def aggregate(rows):
    chars = sum(row["chars"] for row in rows)
    edits = sum(row["char_edits"] for row in rows)
    words = sum(row["words"] for row in rows)
    word_edits = sum(row["word_edits"] for row in rows)
    return {
        "images": len(rows),
        "cer": edits / max(1, chars),
        "wer": word_edits / max(1, words),
        "line_match": sum(row["line_match"] * row["lines"] for row in rows) / max(1, sum(row["lines"] for row in rows)),
        "chars": chars,
        "words": words,
    }


def main():
    data = json.loads((ROOT / "results.json").read_text(encoding="utf-8"))
    rows = [score_item(item) for item in data["images"]]
    by_kind = {}
    by_degradation = {}
    for row in rows:
        by_kind.setdefault(row["kind"], []).append(row)
        by_degradation.setdefault(row["degradation"], []).append(row)

    summary = {
        "overall": aggregate(rows),
        "byKind": {key: aggregate(value) for key, value in by_kind.items()},
        "byDegradation": {key: aggregate(value) for key, value in by_degradation.items()},
        "perImage": rows,
    }
    (ROOT / "results-summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=1), encoding="utf-8"
    )

    print(f"{'':14}{'صور':>5}{'CER':>9}{'WER':>9}{'سطور مطابقة':>14}")
    for label, block in [("الكل", summary["overall"])] + list(summary["byKind"].items()):
        print(
            f"{label:14}{block['images']:>5}{block['cer']*100:>8.1f}%{block['wer']*100:>8.1f}%"
            f"{block['line_match']*100:>13.1f}%"
        )
    print()
    for label, block in summary["byDegradation"].items():
        print(
            f"{label:14}{block['images']:>5}{block['cer']*100:>8.1f}%{block['wer']*100:>8.1f}%"
            f"{block['line_match']*100:>13.1f}%"
        )


if __name__ == "__main__":
    main()
