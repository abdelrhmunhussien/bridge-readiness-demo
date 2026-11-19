#!/usr/bin/env python3
"""Preview mentor matches over the review-only BitRoot candidate file.

This is a local review tool, not the public API. The candidates have not
confirmed consent, languages, styles, availability or a booking link, so they
must not be loaded into ``data/mentors.py``. This script exists only to check
that the structured skills would find sensible mentors before those
fields are confirmed.

It uses the same deterministic matcher as ``POST /api/mentors/match``. It never
calls an AI model and never reads a free-text question.

Run from the repo root:

    .venv/bin/python scripts/preview_mentor_matches.py --skills fundraising
    .venv/bin/python scripts/preview_mentor_matches.py --skills "product strategy" --skills gtm

The output is not published and must not be shown to candidates as a verified
mentor directory.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

# Running this file directly puts scripts/ on sys.path, not the repo root.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from data.mentors import Mentor, MentorExpertise, MentorTopic  # noqa: E402
from services.mentor_matching import match_mentors  # noqa: E402

DEFAULT_CANDIDATES = Path("data/private/mentor_candidates.json")


def split_values(values: list[str] | None) -> list[str]:
    result: list[str] = []
    for value in values or []:
        result.extend(part.strip() for part in value.split(",") if part.strip())
    return list(dict.fromkeys(result))


def load_preview_mentors(path: Path) -> list[Mentor]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    mentors: list[Mentor] = []
    for candidate in payload.get("candidates", []):
        topics = candidate.get("topics") or []
        expertise = candidate.get("expertise") or []
        if not topics or not expertise:
            continue
        # model_construct keeps the review-only values (consent_to_list=False,
        # no confirmed languages/styles) without pretending they are publishable.
        mentors.append(Mentor.model_construct(
            id=candidate["id"],
            display_name=candidate["displayName"],
            label="expert",
            roles=[candidate.get("headline") or "Coach / mentor"],
            role_ids=[],
            based_in_egypt=None,
            expertise=[
                MentorExpertise(
                    skill=item["skill"],
                    evidence_summary=item["evidenceSummary"],
                    trust_level=item.get("trustLevel", "claimed"),
                )
                for item in expertise
            ],
            topics=[
                MentorTopic(
                    id=item["id"],
                    label=item["label"],
                    label_ar=item.get("labelAr"),
                    keywords=item.get("keywords", []),
                    question_examples=item.get("questionExamples", []),
                    criterion_ids=item.get("criterionIds", []),
                )
                for item in topics
            ],
            languages=[],
            styles=[],
            booking_url=None,
            company_disclosure=None,
            accepting_requests=True,  # preview only; real availability is unknown
            consent_to_list=False,    # review only; never published
            linkedin_url=candidate.get("linkedinUrl"),
            experience=candidate.get("experience", []),
            verification_status="unverified",
            verification_note=(
                "Preview only. Imported from BitRoot Companion; consent and "
                "availability are not confirmed and no LinkedIn page was read."
            ),
            profile_source="bitroot_companion",
        ))
    return mentors


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--candidates", type=Path, default=DEFAULT_CANDIDATES)
    parser.add_argument("--skills", action="append", help="Skill, repeat or comma-separate")
    parser.add_argument("--criterion-ids", action="append", help="Exact criterion ID, repeat or comma-separate")
    parser.add_argument("--limit", type=int, choices=(1, 2, 3), default=3)
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    skills = split_values(args.skills)
    criterion_ids = split_values(args.criterion_ids)
    if not (skills or criterion_ids):
        raise SystemExit("Provide --skills or --criterion-ids.")

    mentors = load_preview_mentors(args.candidates)
    if not mentors:
        raise SystemExit(f"No reviewable candidates in {args.candidates}.")

    matches = match_mentors(
        mentors,
        criterion_ids=criterion_ids,
        skills=skills,
        limit=args.limit,
    )
    print("REVIEW-ONLY PREVIEW — not a published mentor directory.")
    print(f"Candidates checked: {len(mentors)}; consent and availability are not confirmed.")
    print()
    if not matches:
        print("No candidate matched the supplied structured terms.")
        return 0
    for index, match in enumerate(matches, start=1):
        mentor = match.mentor
        print(f"{index}. {mentor.display_name}")
        if mentor.roles:
            print(f"   {mentor.roles[0]}")
        print(f"   verification: {mentor.verification_status}")
        print(f"   reasons: {'; '.join(match.reasons)}")
        if match.matched_keywords:
            print(f"   matched keywords: {', '.join(match.matched_keywords)}")
        if mentor.linkedin_url:
            print(f"   linkedin: {mentor.linkedin_url}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
