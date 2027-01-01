#!/usr/bin/env python3
"""
StylePeek Notification Schema Matcher powered by TU Delft's Valentine (delftdata/valentine).
Supports one-shot JSON on stdin OR `--stream` (NDJSON line-by-line persistent worker).
Input:  { "rows": [ { ... }, ... ] }
Output: { "ok": true, "engine": "jaccard+similarity_flooding", "mapping": { ... }, "scores": { ... } }
"""
import json
import sys


def build_ref_df(pd):
    return pd.DataFrame([
        {
            "id": 101,
            "title": "New Message",
            "body": "Your midterm permit is ready to download from the student portal.",
            "logo_url": "https://cdn.example.com/avatars/sender1.png",
            "image_url": "https://cdn.example.com/banners/exam_notice.jpg",
            "unread": True,
            "created_at": "2026-01-18T08:30:00Z",
        },
        {
            "id": 102,
            "title": "Payment Confirmed",
            "body": "January dues payment of 50.00 has been verified by the accounting office.",
            "logo_url": "https://cdn.example.com/avatars/sender2.png",
            "image_url": "https://cdn.example.com/banners/receipt_ok.png",
            "unread": False,
            "created_at": "2h",
        },
        {
            "id": 103,
            "title": "Attendance Alert",
            "body": "Gate attendance recorded at 07:45 AM for BSIT 3A.",
            "logo_url": "https://cdn.example.com/icons/bell.webp",
            "image_url": "https://cdn.example.com/photos/campus.jpg",
            "unread": True,
            "created_at": "Just now",
        },
        {
            "id": 104,
            "title": "Requirements Needed",
            "body": "Please upload your signed promissory note and receipt before Friday.",
            "logo_url": "https://cdn.example.com/avatars/admin.png",
            "image_url": "https://cdn.example.com/uploads/checklist.png",
            "unread": False,
            "created_at": "2d",
        },
    ])


def match_rows(req, pd, valentine_match, JaccardDistanceMatcher, SimilarityFlooding, ref_df):
    rows = req.get("rows") if isinstance(req, dict) else req
    if isinstance(rows, dict):
        rows = [rows]
    if not isinstance(rows, list) or not rows:
        return {"ok": False, "error": "No sample rows provided"}

    clean_rows = []
    for r in rows[:50]:
        if not isinstance(r, dict):
            continue
        flat = {}
        for k, v in r.items():
            if isinstance(v, (str, int, float, bool)) or v is None:
                flat[str(k)] = v
        if flat:
            clean_rows.append(flat)

    if not clean_rows:
        return {"ok": False, "error": "No flat object rows found"}

    src_df = pd.DataFrame(clean_rows)
    combined_scores = {}
    engines_used = []

    for name, algo in [
        ("jaccard", JaccardDistanceMatcher()),
        ("similarity_flooding", SimilarityFlooding()),
    ]:
        try:
            try:
                matches = valentine_match([src_df, ref_df], algo)
            except TypeError:
                matches = valentine_match(src_df, ref_df, algo)
            engines_used.append(name)
            for pair, score in matches.items():
                if hasattr(pair, "source_column"):
                    src_col = str(pair.source_column)
                    ref_col = str(pair.target_column)
                else:
                    src_col = str(pair[0][1])
                    ref_col = str(pair[1][1])
                prev = combined_scores.get((src_col, ref_col), 0.0)
                if float(score) > prev:
                    combined_scores[(src_col, ref_col)] = float(score)
        except Exception:
            continue

    ref_to_key = {
        "id": "idKey",
        "title": "titleKey",
        "body": "bodyKey",
        "logo_url": "logoKey",
        "image_url": "imageKey",
        "unread": "unreadKey",
    }
    mapping = {
        "idKey": "",
        "titleKey": "",
        "bodyKey": "",
        "logoKey": "",
        "imageKey": "",
        "unreadKey": "",
    }
    used_src = set()
    used_ref = set()
    scored_out = {}

    for (src_col, ref_col), score in sorted(combined_scores.items(), key=lambda kv: kv[1], reverse=True):
        if ref_col not in ref_to_key or score < 0.25:
            continue
        if src_col in used_src or ref_col in used_ref:
            continue
        target_field = ref_to_key[ref_col]
        mapping[target_field] = src_col
        scored_out[target_field] = round(score, 4)
        used_src.add(src_col)
        used_ref.add(ref_col)

    return {
        "ok": True,
        "engine": "+".join(engines_used) or "valentine",
        "mapping": mapping,
        "scores": scored_out,
    }


def main():
    try:
        import pandas as pd
        from valentine import valentine_match
        from valentine.algorithms import JaccardDistanceMatcher, SimilarityFlooding
    except Exception as exc:
        print(json.dumps({"ok": False, "error": f"valentine unavailable: {exc}"}))
        return

    ref_df = build_ref_df(pd)

    if "--stream" in sys.argv:
        for line in sys.stdin:
            line = line.strip()
            if not line:
                continue
            try:
                req = json.loads(line)
                res = match_rows(req, pd, valentine_match, JaccardDistanceMatcher, SimilarityFlooding, ref_df)
            except Exception as exc:
                res = {"ok": False, "error": str(exc)}
            print(json.dumps(res), flush=True)
        return

    raw = sys.stdin.read()
    if not raw.strip():
        print(json.dumps({"ok": False, "error": "Empty stdin"}))
        return
    req = json.loads(raw)
    res = match_rows(req, pd, valentine_match, JaccardDistanceMatcher, SimilarityFlooding, ref_df)
    print(json.dumps(res))


if __name__ == "__main__":
    main()
