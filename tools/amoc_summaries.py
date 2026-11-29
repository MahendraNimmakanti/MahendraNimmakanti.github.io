#!/usr/bin/env python3
"""Write plain-language summaries for the newest AMOC papers (AMOC page cards).

For each of the 10 newest AMOC journal papers (same OpenAlex query as
js/amoc.js and tools/amoc_alert.py) that is not yet in data/amoc_papers.json:
  * rebuild the abstract from OpenAlex's inverted index,
  * ask Gemini for {question, finding, why} grounded ONLY in that abstract,
  * record licence info so the page knows whether a figure may be shown.
Existing entries (including hand-picked `figure` blocks) are never overwritten.

Key: $GEMINI_API_KEY (GitHub secret in the workflow; never committed).
Stdlib only.  Usage:  GEMINI_API_KEY=... python tools/amoc_summaries.py
"""
from __future__ import annotations

import json
import os
import sys
import time
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STORE = ROOT / "data" / "amoc_papers.json"
N_PAPERS = 10
KEEP = 60                       # keep summaries for a while after papers drop off the list
UA = "amoc-summaries/1.0 (personal academic website)"
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/interactions"
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.8-flash")

# Licences under which a figure may be reproduced on this (non-commercial) site.
FIGURE_OK = {"cc-by", "cc-by-sa", "cc-by-nc", "cc-by-nc-sa", "public-domain", "cc0"}

PROMPT = """You summarise climate-science papers for students on a scientist's website.
Use ONLY the abstract below. Do not add numbers, places or claims that are not in it.
Return strict JSON with three string fields, plain English, no markdown:
  "question": the main research question the paper asks, phrased as a question (max 25 words),
  "finding":  the key result, keeping the abstract's most important numbers (max 45 words),
  "why":      why it matters for climate or society (max 30 words).

Title: {title}
Abstract: {abstract}
"""


def http_json(url: str, body: dict | None = None, headers: dict | None = None) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, headers={
        "User-Agent": UA, **({"Content-Type": "application/json"} if data else {}), **(headers or {})})
    with urllib.request.urlopen(req, timeout=120) as resp:
        return json.load(resp)


def newest_papers() -> list[dict]:
    flt = ",".join([
        'title.search:"meridional overturning"|AMOC',
        "type:article",
        "primary_location.source.type:journal",
        f"to_publication_date:{date.today().isoformat()}",
    ])
    q = urllib.parse.urlencode({
        "filter": flt, "sort": "publication_date:desc", "per_page": 25,
        "select": "id,doi,title,publication_date,primary_location,best_oa_location,abstract_inverted_index",
    })
    seen, out = set(), []
    for w in http_json(f"https://api.openalex.org/works?{q}")["results"]:
        key = "".join(c for c in (w.get("title") or "").lower() if c.isalnum())
        if key and key not in seen:
            seen.add(key)
            out.append(w)
    return out[:N_PAPERS]


def abstract_text(inv: dict | None) -> str:
    if not inv:
        return ""
    pos = {p: word for word, ps in inv.items() for p in ps}
    return " ".join(pos[i] for i in sorted(pos))


def gemini_summary(title: str, abstract: str) -> dict:
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not key:
        raise RuntimeError("GEMINI_API_KEY not set")
    body = {"model": GEMINI_MODEL, "input": PROMPT.format(title=title, abstract=abstract),
            "generation_config": {"temperature": 0.2}}
    for attempt in range(4):                 # Gemini free tier is often busy (503) — back off
        try:
            data = http_json(GEMINI_URL, body, {"x-goog-api-key": key})
            break
        except Exception:
            if attempt == 3:
                raise
            time.sleep(15 * (attempt + 1))
    text = "".join(c.get("text", "") for st in data.get("steps", []) if st.get("type") == "model_output"
                   for c in st.get("content", []) if c.get("type") == "text").strip()
    if text.startswith("```"):
        text = text.strip("`").split("\n", 1)[1].rsplit("```", 1)[0]
    s = json.loads(text)
    return {k: str(s[k]).strip() for k in ("question", "finding", "why")}


def main() -> int:
    store: dict = json.loads(STORE.read_text()) if STORE.exists() else {"papers": {}}
    papers: dict = store["papers"]
    added = 0
    for w in newest_papers():
        if w["id"] in papers and papers[w["id"]].get("summary"):
            continue
        lic = ((w.get("best_oa_location") or {}).get("license")
               or (w.get("primary_location") or {}).get("license"))
        entry = papers.setdefault(w["id"], {})
        entry.update({
            "doi": w.get("doi"),
            "title": w["title"],
            "date": w["publication_date"],
            "license": lic,
            "figure_allowed": lic in FIGURE_OK,
        })
        abstract = abstract_text(w.get("abstract_inverted_index"))
        if not abstract:
            entry["summary"] = None          # no public abstract → card says so
            continue
        try:
            entry["summary"] = gemini_summary(w["title"], abstract)
            entry["summary_source"] = f"AI summary of the abstract ({GEMINI_MODEL})"
            added += 1
            time.sleep(2)                    # stay well inside free-tier rate limits
        except Exception as exc:             # leave unsummarised; retried next week
            print(f"summary failed for {w['id']}: {exc}", file=sys.stderr)

    # Newest first, capped.
    ordered = sorted(papers.items(), key=lambda kv: kv[1].get("date", ""), reverse=True)[:KEEP]
    store["papers"] = dict(ordered)
    store["updated"] = date.today().isoformat()
    STORE.parent.mkdir(parents=True, exist_ok=True)
    STORE.write_text(json.dumps(store, indent=1, ensure_ascii=False) + "\n")
    print(f"{added} new summaries; {len(store['papers'])} papers stored")
    return 0


if __name__ == "__main__":
    sys.exit(main())
