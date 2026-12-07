#!/usr/bin/env python3
"""Promote reviewed BitRoot candidates into the public mentor directory.

This is the explicit consent gate. It refuses to write the public directory
unless ``--confirm-consent`` is passed, and it refuses to mark a profile
verified. Fields that were not confirmed (languages, styles, booking link,
location) stay empty/None rather than being guessed.

The output is ``data/mentors_directory.json``, which ``data/mentors.py`` loads
at import time. Run from the repo root:

    .venv/bin/python scripts/promote_mentor_candidates.py \\
        --confirm-consent --accepting-requests

Use ``--ids`` to promote a subset. By default every candidate with at least
one matchable topic is promoted; candidates with no skills stay in review.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from data.mentors import Mentor  # noqa: E402

DEFAULT_CANDIDATES = Path("data/private/mentor_candidates.json")
DEFAULT_OUT = Path("data/mentors_directory.json")


def clean_question(value: str) -> str:
    return value.removeprefix("[Draft] ").strip()


def live_row(candidate: dict, *, consent_date: str, accepting_requests: bool) -> dict:
    topics = candidate.get("topics") or []
    expertise = candidate.get("expertise") or []
    return {
        "id": candidate["id"],
        "display_name": candidate["displayName"],
        "label": "expert",
        "roles": [candidate.get("headline") or "Coach / mentor"],
        "role_ids": [],
        "based_in_egypt": None,
        "expertise": [
            {
                "skill": item["skill"],
                "evidence_summary": item["evidenceSummary"],
                "trust_level": item.get("trustLevel", "claimed"),
            }
            for item in expertise
        ],
        "topics": [
            {
                "id": item["id"],
                "label": item["label"],
                "label_ar": None,
                "keywords": item.get("keywords", []),
                "question_examples": [
                    clean_question(question)
                    for question in item.get("questionExamples", [])
                ],
                "criterion_ids": [],
            }
            for item in topics
        ],
        "languages": [],
        "styles": [],
        "booking_url": None,
        "company_disclosure": None,
        "accepting_requests": accepting_requests,
        "consent_to_list": True,
        "linkedin_url": candidate.get("linkedinUrl"),
        "experience": candidate.get("experience", []),
        "verification_status": "unverified",
        "verification_note": (
            f"Listing consent confirmed by the BRIDGE admin on {consent_date}. "
            "Profile data is self-reported on the BitRoot Companion coach card; "
            "languages, styles, booking link and based-in-Egypt are not confirmed. "
            "No LinkedIn page was read. Topic questions are system-generated "
            "suggestions, not mentor-authored quotes."
        ),
        "profile_source": "bitroot_companion",
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--candidates", type=Path, default=DEFAULT_CANDIDATES)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument(
        "--confirm-consent",
        action="store_true",
        help="Required: the BRIDGE admin confirms listing consent for the selected mentors.",
    )
    parser.add_argument(
        "--accepting-requests",
        action="store_true",
        help="Mark selected mentors as accepting requests. Without it, the directory is display-only.",
    )
    parser.add_argument(
        "--ids",
        default=None,
        help="Optional comma-separated candidate IDs. Default: all candidates with topics.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    if not args.confirm_consent:
        raise SystemExit(
            "Refusing to publish without --confirm-consent. "
            "The review file is not a consent record."
        )

    payload = json.loads(args.candidates.read_text(encoding="utf-8"))
    candidates = payload.get("candidates", [])
    wanted = set(item.strip() for item in args.ids.split(",") if item.strip()) if args.ids else None

    selected: list[dict] = []
    skipped: list[str] = []
    consent_date = datetime.now(timezone.utc).date().isoformat()
    for candidate in candidates:
        if wanted is not None and candidate["id"] not in wanted:
            continue
        if not candidate.get("topics") or not candidate.get("expertise"):
            skipped.append(candidate["displayName"])
            continue
        selected.append(live_row(
            candidate,
            consent_date=consent_date,
            accepting_requests=args.accepting_requests,
        ))

    if not selected:
        raise SystemExit("No candidates selected; the public directory was not written.")

    # Validate every row against the live model before writing anything.
    for row in selected:
        Mentor.model_validate(row)

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(
        json.dumps(selected, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    mode = "matchable" if args.accepting_requests else "display-only"
    print(f"Wrote {len(selected)} consenting mentors to {args.out} ({mode}).")
    print(f"Skipped {len(skipped)} candidates with no matchable topics: {', '.join(skipped)}")
    print("Verification remains unverified; languages/styles/booking/location remain unconfirmed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
