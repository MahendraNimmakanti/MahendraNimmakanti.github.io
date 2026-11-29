#!/usr/bin/env python3
"""Weekly AMOC new-paper alert (run by .github/workflows/amoc-alert.yml).

Queries OpenAlex with the SAME search the AMOC page uses (js/amoc.js):
title contains "meridional overturning" or "AMOC", journal articles only,
newest first. Any paper not already listed in data/amoc_seen.json is "new".

Outputs (for the workflow):
  * data/amoc_seen.json  — updated list of seen OpenAlex IDs (committed back)
  * amoc_issue.md        — issue body, written ONLY when there are new papers
Stdlib only, so the workflow needs no pip install.

Usage:  python tools/amoc_alert.py            # normal weekly run
        python tools/amoc_alert.py --seed     # record current papers, no alert
"""
from __future__ import annotations

import json
import sys
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SEEN_PATH = ROOT / "data" / "amoc_seen.json"
ISSUE_PATH = ROOT / "amoc_issue.md"
FETCH = 50            # look this far back each week (≈ several weeks of AMOC papers)
KEEP_SEEN = 500       # cap the state file size
USER_AGENT = "amoc-alert/1.0 (personal academic website)"


def fetch_latest() -> list[dict]:
    flt = ",".join([
        'title.search:"meridional overturning"|AMOC',
        "type:article",
        "primary_location.source.type:journal",
        f"to_publication_date:{date.today().isoformat()}",
    ])
    query = urllib.parse.urlencode({
        "filter": flt,
        "sort": "publication_date:desc",
        "per_page": FETCH,
        "select": "id,doi,title,publication_date,primary_location,authorships",
    })
    req = urllib.request.Request(f"https://api.openalex.org/works?{query}",
                                 headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.load(resp)["results"]


def describe(w: dict) -> str:
    src = ((w.get("primary_location") or {}).get("source") or {}).get("display_name", "")
    names = [a["author"]["display_name"] for a in w.get("authorships", []) if a.get("author")]
    authors = ", ".join(names[:3]) + (", et al." if len(names) > 3 else "")
    link = w.get("doi") or w["id"]
    return f"- **{w['title']}**  \n  {w['publication_date']} · *{src}* · {authors}  \n  {link}"


def main() -> int:
    seed = "--seed" in sys.argv
    seen: list[str] = json.loads(SEEN_PATH.read_text()) if SEEN_PATH.exists() else []
    seen_set = set(seen)

    works = [w for w in fetch_latest() if w.get("title") and w.get("publication_date")]
    new = [w for w in works if w["id"] not in seen_set]

    # Newest IDs first, then the older history, capped.
    updated = [w["id"] for w in new] + seen
    SEEN_PATH.parent.mkdir(parents=True, exist_ok=True)
    SEEN_PATH.write_text(json.dumps(updated[:KEEP_SEEN], indent=1) + "\n")

    if ISSUE_PATH.exists():
        ISSUE_PATH.unlink()
    if seed or not new:
        print(f"{'seeded' if seed else 'no new papers'}: {len(works)} fetched, {len(new)} new")
        return 0

    body = [
        f"{len(new)} new AMOC paper(s) since the last weekly check:",
        "",
        *[describe(w) for w in new],
        "",
        "The [AMOC page](https://mahendranimmakanti.github.io/amoc.html) already shows the 10 newest automatically,",
        "with summaries added in this same weekly run. Open-licence papers can also get a key figure — ask Claude to add it.",
        "_Sent by the weekly `amoc-alert` workflow. Close this issue once read._",
    ]
    ISSUE_PATH.write_text("\n".join(body) + "\n")
    print(f"{len(new)} new paper(s); issue body written to {ISSUE_PATH.name}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
