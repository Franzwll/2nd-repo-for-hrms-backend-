"""Score dataset_v2 extraction against manifest + .gt.txt ground truth.

Uses the production extractor (app.services.text_extraction.extract_text) so
numbers reflect the real OCR/parsing path, then reports per-file and overall:
token recall vs GT text, and whether expected email/phone/name survived.

Run:  python fixtures/evaluate_dataset_v2.py            (from nlp-service/)
      python fixtures/evaluate_dataset_v2.py --limit 2

OCR on images/PDFs needs Tesseract installed; digital PDF/DOCX files work
without it. Failures are reported per file, never fatal to the whole run.
"""
import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path

NLP_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(NLP_ROOT))
DATA = NLP_ROOT / "data" / "dataset_v2"


def tokens(text):
    return re.findall(r"[a-z0-9@.+-]+", (text or "").lower())


def recall(pred, truth):
    t, p = tokens(truth), tokens(pred)
    if not t:
        return 0.0
    overlap = sum(min(Counter(p)[tok], 1) for tok in set(t))
    # multiset-aware: count each truth token once against prediction counts
    pc, seen = Counter(p), Counter()
    for tok in t:
        if pc[tok] > seen[tok]:
            seen[tok] += 1
    return round(seen.total() / len(t), 3) if t else 0.0


def norm(s):
    return re.sub(r"[^a-z0-9]+", " ", (s or "").lower()).strip()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--scope", choices=["primary", "variants", "all"], default="all")
    ap.add_argument("--json", action="store_true", help="print a single JSON report (for the tester UI)")
    args = ap.parse_args()

    from app.services.text_extraction import extract_text, ExtractionError

    rows = [json.loads(l) for l in (DATA / "manifest.jsonl").read_text(encoding="utf-8").splitlines() if l.strip()]
    if args.scope == "primary":
        rows = [r for r in rows if "variant_of" not in r]
    elif args.scope == "variants":
        rows = [r for r in rows if "variant_of" in r]
    if args.limit:
        rows = rows[: args.limit]

    results, failures = [], []
    for row in rows:
        path = DATA / row["file"]
        gt = (DATA / row["gt_file"]).read_text(encoding="utf-8")
        try:
            out = extract_text(path, row["file"])
            text = out.get("text", "")
        except ExtractionError as e:
            failures.append((row["file"], str(e)))
            if not args.json:
                print(f"FAIL {row['file']}: {e}")
            continue
        checks = {}
        if row.get("email"):
            checks["email"] = row["email"].lower() in text.lower()
        if row.get("phone"):
            checks["phone"] = norm(row["phone"]) in norm(text) or re.sub(r"\D", "", row["phone"]) in re.sub(r"\D", "", text)
        if row.get("name"):
            checks["name"] = norm(row["name"]) in norm(text)
        rec = recall(text, gt)
        results.append({**checks, "recall": rec, "file": row["file"], "method": out.get("method")})
        if not args.json:
            print(f"{row['file']}: recall={rec} method={out.get('method')} checks={checks}")

    overall = {}
    if results:
        keys = ["recall"] + [k for k in ("email", "phone", "name") if any(k in r for r in results)]
        if not args.json:
            print("\n=== OVERALL ===")
        for k in keys:
            vals = [r[k] for r in results if k in r]
            avg = sum(vals) / len(vals) if vals else 0
            overall[k] = {"value": round(avg, 3), "count": len(vals)}
            if not args.json:
                print(f"{k}: {avg:.3f} over {len(vals)} files")
    if failures and not args.json:
        print(f"\n{len(failures)} extraction failures (OCR missing? see README)")

    if args.json:
        print(json.dumps({
            "scope": args.scope,
            "results": results,
            "failures": [{"file": f, "error": e} for f, e in failures],
            "overall": overall,
        }))
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(main())
