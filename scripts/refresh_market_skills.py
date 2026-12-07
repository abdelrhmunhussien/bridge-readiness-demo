"""Refresh the snapshot in data/market_skills.json from the role catalogue.

Deterministic and offline: no network, no AI, no scraping. The API already computes
counts live; this script only keeps the file's snapshot and dates current.

- recomputes each skill's ``checkedPostingMentions`` and ``checkedPostings.count``
  from the catalogue (data files; approved market-signal versions are live-only);
- sets ``generatedOn`` to today;
- sets ``lastChangedOn`` to today on skills whose count rose, and ``addedOn`` to today
  on skills added without that key;
- flags ``stale: true`` on skills that no checked posting asks for and whose market
  sources were all last checked more than 90 days ago;
- prints a short change report.

Writes data/market_skills.json only with --write. New sources are added by a person
(MARKET_SKILLS.md "Keeping it current"). There is no scheduled run.

    python scripts/refresh_market_skills.py [--write] [--today YYYY-MM-DD] [--path FILE]
"""

import argparse
import copy
import json
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from data.opportunities import RoleCatalogue, load_role_catalogue  # noqa: E402
from services.market_skills import (  # noqa: E402
    DATA_PATH, PRIMARY_KIND, checked_counts, parse_market_skills, stale_skill_ids,
)
from services.roles import today_in_cairo  # noqa: E402


def refresh(raw: dict, catalogue: RoleCatalogue, today: date) -> tuple[dict, list[str]]:
    """The refreshed file content and the report lines. Pure: does not touch ``raw``."""
    result = copy.deepcopy(raw)
    data = parse_market_skills(result)
    counts = checked_counts(data, catalogue)
    stale = set(stale_skill_ids(data, counts, today))
    primary = {s["id"] for s in result["sources"] if s.get("kind") == PRIMARY_KIND}
    market = {s["id"] for s in result["sources"] if s.get("kind") != PRIMARY_KIND}
    today_text = today.isoformat()
    report: list[str] = []

    for skill in result["skills"]:
        old, new = skill.get("checkedPostingMentions", 0), counts.by_skill[skill["id"]]
        if new != old:
            report.append(f"count   {skill['id']}: {old} -> {new} of {counts.total}")
        if new > old:
            skill["lastChangedOn"] = today_text
        skill["checkedPostingMentions"] = new
        if "addedOn" not in skill:
            skill["addedOn"] = today_text
            report.append(f"added   {skill['id']}: addedOn {today_text}")
        is_stale = skill["id"] in stale
        if is_stale != bool(skill.get("stale", False)):
            report.append(f"stale   {skill['id']}: {'now stale' if is_stale else 'no longer stale'}")
        skill["stale"] = is_stale
        if new == 0 and set(skill["sourceIds"]) & primary:
            report.append(f"check   {skill['id']}: cites the checked postings but no posting maps to it")
        if new == 0 and not set(skill["sourceIds"]) & market:
            report.append(f"check   {skill['id']}: backed by no posting and no market source")

    if result["checkedPostings"].get("count") != counts.total:
        report.append(f"total   checked postings: {result['checkedPostings'].get('count')} -> {counts.total}")
    result["checkedPostings"]["count"] = counts.total
    if result.get("generatedOn") != today_text:
        report.append(f"date    generatedOn: {result.get('generatedOn')} -> {today_text}")
    result["generatedOn"] = today_text
    return result, report


def render(raw: dict) -> str:
    return json.dumps(raw, indent=2, ensure_ascii=False) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Refresh data/market_skills.json from the role catalogue.")
    parser.add_argument("--write", action="store_true", help="write the refreshed file (default: report only)")
    parser.add_argument("--today", type=date.fromisoformat, default=None, help="date to use (default: Cairo today)")
    parser.add_argument("--path", type=Path, default=DATA_PATH, help=argparse.SUPPRESS)
    args = parser.parse_args(argv)

    raw = json.loads(args.path.read_text(encoding="utf-8"))
    refreshed, report = refresh(raw, load_role_catalogue(), args.today or today_in_cairo())
    print(f"Market skills refresh ({len(report)} change{'s' if len(report) != 1 else ''}):")
    for line in report:
        print(f"  {line}")
    if not report:
        print("  nothing changed")
    if args.write:
        args.path.write_text(render(refreshed), encoding="utf-8")
        print(f"Wrote {args.path.name}.")
    else:
        print("Report only. Run with --write to update the file.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
