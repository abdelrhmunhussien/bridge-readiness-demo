#!/usr/bin/env python3
"""Build review-only mentor candidates from a BitRoot Companion coach-card export.

This script never contacts LinkedIn. It only reads a JSON export of the
``coach_cards`` RPC (or a saved copy of it) and produces:

- ``data/private/mentor_candidates.json``: a review file, never loaded by the
  public mentor directory.
- ``data/private/mentor_candidates_review.csv``: a compact review sheet.

Every candidate is written with ``consentToList=false``. Nothing here is
published; a human must confirm consent, availability, languages, styles,
booking links and role mapping before a candidate is copied into
``data/mentors.py``.

LinkedIn profile content is deliberately not fetched. ``verification.status``
is ``unverified`` for every candidate; the LinkedIn URL is recorded only as a
link supplied on the BitRoot card. A mentor can become ``mentor_confirmed``
later through a user-supplied LinkedIn PDF or the official LinkedIn API, with
the mentor's explicit approval.

Run from the repo root:

    .venv/bin/python scripts/import_bitroot_mentors.py \
        --input data/private/bitroot_coach_cards.json

"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import unicodedata
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse, urlunparse

SOURCE = "bitroot_companion"
DEFAULT_INPUT = Path("data/private/bitroot_coach_cards.json")
DEFAULT_OUTPUT = Path("data/private/mentor_candidates.json")
DEFAULT_CSV = Path("data/private/mentor_candidates_review.csv")

# Display-only expansions for abbreviations that would otherwise read badly.
# They do not add expertise: the original skill text is preserved in ``sourceSkill``.
LABEL_EXPANSIONS = {
    "gtm": "Go-to-market",
    "b2b": "B2B",
    "b2c": "B2C",
    "b2b2c": "B2B2C",
    "inv advice": "Investment advice",
    "cs exp": "Customer success experience",
    "vdr": "Virtual data room (VDR)",
    "ai": "AI",
}

# Extra literal search terms. These are terminology aliases, not new claims.
KEYWORD_ALIASES = {
    "gtm": ["go-to-market", "go to market"],
    "b2b": ["business-to-business", "business to business"],
    "b2c": ["business-to-consumer", "business to consumer"],
    "b2b2c": ["business-to-business-to-consumer"],
    "inv advice": ["investment advice", "investing", "investment"],
    "cs exp": ["customer success"],
    "vdr": ["virtual data room"],
    "people culture": ["hiring", "recruiting", "talent", "hr", "people", "culture"],
    "operations": ["ops", "operational"],
    "fundraising": ["fundraise", "investor", "investors"],
}

STOPWORDS = {
    "a", "an", "and", "as", "at", "by", "for", "from", "in", "into", "of",
    "on", "or", "the", "to", "with",
}

GENERIC_SKILLS = {"other", "none", "n/a", "n a", "na", "tbd", "tbc", "general"}


def normalize(value: str) -> str:
    """Case-fold and keep words in any script, including Arabic.

    This mirrors the matcher's tokenization closely enough for review files.
    Topic IDs still use an ASCII slug or a stable hash because the live model
    only accepts ``[a-z0-9-]`` IDs.
    """
    text = unicodedata.normalize("NFKC", value).casefold()
    return " ".join(re.findall(r"[^\W_]+(?:[+#]+)?", text))


def ascii_key(value: str) -> str:
    text = unicodedata.normalize("NFKD", value)
    text = text.encode("ascii", "ignore").decode("ascii").casefold()
    return " ".join(re.findall(r"[a-z0-9]+(?:[+#]+)?", text))


def slug(value: str, *, fallback: str = "mentor") -> str:
    text = ascii_key(value)
    text = re.sub(r"[^a-z0-9]+", "-", text).strip("-")
    if text:
        return text
    digest = hashlib.sha256(value.encode("utf-8")).hexdigest()[:10]
    return f"{fallback}-{digest}"


def clean_text(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    text = value.strip()
    return text or None


def clean_list(values: object) -> list[str]:
    if not isinstance(values, list):
        return []
    result: list[str] = []
    seen: set[str] = set()
    for value in values:
        text = clean_text(value)
        if not text:
            continue
        key = normalize(text)
        if key and key not in seen:
            seen.add(key)
            result.append(text)
    return result


def linkedin_url(value: object) -> tuple[str | None, str | None]:
    """Return (normalized_url, problem). No network request is made."""
    text = clean_text(value)
    if not text:
        return None, "no LinkedIn URL supplied"
    parsed = urlparse(text)
    if parsed.scheme not in {"http", "https"}:
        return None, f"LinkedIn URL has an unsupported scheme: {text}"
    host = parsed.netloc.casefold().strip(".")
    if host not in {"linkedin.com", "www.linkedin.com"}:
        return None, f"LinkedIn URL has an unsupported host: {text}"
    normalized = urlunparse((
        "https",
        "www.linkedin.com",
        parsed.path or "/",
        "",
        "",
        "",
    ))
    if "/in/" not in parsed.path:
        return normalized, f"LinkedIn URL is not a personal profile path: {text}"
    return normalized, None


def skill_label(skill: str) -> str:
    key = normalize(skill)
    return LABEL_EXPANSIONS.get(key, skill)


def skill_keywords(skill: str) -> list[str]:
    key = normalize(skill)
    if not key:
        return []
    keywords: list[str] = []
    seen: set[str] = set()
    for candidate in [key, *KEYWORD_ALIASES.get(key, [])]:
        for term in [candidate, *candidate.split()]:
            term = term.strip()
            if not term or term in STOPWORDS or term in seen:
                continue
            seen.add(term)
            keywords.append(term)
    return keywords


def build_topics(skills: list[str]) -> tuple[list[dict], list[str]]:
    topics: list[dict] = []
    notes: list[str] = []
    used: dict[str, int] = {}
    for skill in skills:
        key = normalize(skill)
        if not key:
            continue
        if key in GENERIC_SKILLS:
            notes.append(f"Skill needs a specific label: {skill}")
            continue
        base = slug(skill, fallback="topic")
        used[base] = used.get(base, 0) + 1
        topic_id = base if used[base] == 1 else f"{base}-{used[base]}"
        label = skill_label(skill)
        topics.append({
            "id": topic_id,
            "label": label,
            "labelAr": None,
            "sourceSkill": skill,
            "keywords": skill_keywords(skill),
            "questionExamples": [
                f"[Draft] How should I approach {label}?",
                f"[Draft] Can you review my work on {label}?",
            ],
            "criterionIds": [],
        })
    return topics, notes


def build_candidate(row: dict) -> dict:
    name = clean_text(row.get("name")) or "Unnamed coach"
    person_id = clean_text(row.get("person")) or ""
    headline = clean_text(row.get("headline"))
    bio = clean_text(row.get("bio"))
    background = clean_text(row.get("background"))
    skills = clean_list(row.get("skills"))
    # The card image lives in another company's storage: record only that one exists.
    has_image = bool(clean_text(row.get("picture_url")))
    linkedin, linkedin_problem = linkedin_url(row.get("linkedin"))
    has_card = bool(row.get("has_card"))
    topics, topic_notes = build_topics(skills)
    experience = [part for part in [headline, bio, background] if part]

    needs_review: list[str] = [
        "consent not confirmed",
        "languages not confirmed",
        "styles not confirmed",
        "booking link not provided",
        "availability not confirmed",
        "based_in_egypt not confirmed",
        "role_ids not mapped",
    ]
    if not skills:
        needs_review.append("no matchable skills listed")
    if not topics:
        needs_review.append("no matchable topics after cleaning skills")
    if not linkedin:
        needs_review.append(linkedin_problem or "no LinkedIn URL supplied")
    elif linkedin_problem:
        needs_review.append(linkedin_problem)
    if has_image:
        needs_review.append(
            "image on the BitRoot card not copied; ask the mentor for their own photo file (stored same-origin)"
        )
    if not experience:
        needs_review.append("no experience summary supplied")
    if not has_card:
        needs_review.append("BitRoot card is incomplete")
    if linkedin:
        needs_review.append(
            "LinkedIn profile not read (no scraping); verification requires a "
            "mentor-provided PDF or the official LinkedIn API"
        )
    needs_review.extend(topic_notes)

    expertise = [
        {
            "skill": slug(skill, fallback="skill"),
            "sourceSkill": skill,
            "evidenceSummary": (
                "Self-reported on the BitRoot Companion coach card. "
                "Not independently checked."
            ),
            "trustLevel": "claimed",
        }
        for skill in skills
        if normalize(skill) and normalize(skill) not in GENERIC_SKILLS
    ]

    return {
        "id": f"bitroot-{person_id.replace('-', '')[:12]}" if person_id else slug(name),
        "source": SOURCE,
        "sourcePersonId": person_id or None,
        "sourceRole": clean_text(row.get("role")),
        "sourceHasCard": has_card,
        "displayName": name,
        "headline": headline,
        "experience": experience,
        "skills": skills,
        "hasBitrootImage": has_image,
        "linkedinUrl": linkedin,
        "linkedinInput": clean_text(row.get("linkedin")),
        "verification": {
            "status": "unverified",
            "sourceRecorded": True,
            "bitrootCardPresent": has_card,
            "linkedinUrlPresent": bool(linkedin),
            "linkedinProfileFetched": False,
            "note": (
                "Name, headline, experience summary and skills are copied from the "
                "BitRoot Companion coach-card export; the image is not. No LinkedIn page "
                "was opened automatically. Do not describe this mentor as "
                "verified until the mentor confirms the profile or a second "
                "source is checked."
            ),
        },
        "expertise": expertise,
        "topics": topics,
        "languages": [],
        "styles": [],
        "bookingUrl": None,
        "companyDisclosure": None,
        "acceptingRequests": None,
        "consentToList": False,
        "needsReview": list(dict.fromkeys(needs_review)),
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, default=DEFAULT_INPUT)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV)
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    rows = json.loads(args.input.read_text(encoding="utf-8"))
    if not isinstance(rows, list):
        raise SystemExit("Input must be a JSON array of coach cards.")

    candidates = [build_candidate(row) for row in rows if isinstance(row, dict)]
    payload = {
        "source": SOURCE,
        "sourceFile": str(args.input),
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "warning": (
            "Review-only. Every candidate is unverified and consent is not "
            "confirmed. Do not load this file into the public mentor directory."
        ),
        "candidates": candidates,
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    args.csv.parent.mkdir(parents=True, exist_ok=True)
    with args.csv.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=[
            "id", "displayName", "headline", "skills", "linkedinUrl",
            "hasBitrootImage", "experience", "verificationStatus", "consentToList",
            "needsReview",
        ])
        writer.writeheader()
        for candidate in candidates:
            writer.writerow({
                "id": candidate["id"],
                "displayName": candidate["displayName"],
                "headline": candidate["headline"] or "",
                "skills": json.dumps(candidate["skills"], ensure_ascii=False),
                "linkedinUrl": candidate["linkedinUrl"] or "",
                "hasBitrootImage": "true" if candidate["hasBitrootImage"] else "false",
                "experience": json.dumps(candidate["experience"], ensure_ascii=False),
                "verificationStatus": candidate["verification"]["status"],
                "consentToList": "false",
                "needsReview": json.dumps(candidate["needsReview"], ensure_ascii=False),
            })

    with_skills = sum(1 for candidate in candidates if candidate["topics"])
    with_linkedin = sum(1 for candidate in candidates if candidate["linkedinUrl"])
    with_image = sum(1 for candidate in candidates if candidate["hasBitrootImage"])
    print(f"Read {len(candidates)} coach cards from {args.input}")
    print(f"Wrote {args.out} and {args.csv}")
    print(f"Matchable topics: {with_skills}; LinkedIn URLs: {with_linkedin}; BitRoot images (not copied): {with_image}")
    print("All candidates are unverified and consentToList=false. Nothing was published.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
