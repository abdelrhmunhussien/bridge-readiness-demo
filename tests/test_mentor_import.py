"""BitRoot coach-card import is review-only, never copies images and never claims verification.

The promote step is the consent gate: without --confirm-consent it writes nothing.
Synthetic fixtures only; no network call.
"""

import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts import import_bitroot_mentors as importer
from scripts import promote_mentor_candidates as promoter


def row(**overrides):
    value = {
        "person": "12345678-1234-1234-1234-123456789abc",
        "name": "DEMO FIXTURE — Imported coach",
        "role": "coach",
        "headline": "CEO, Example",
        "bio": "Built and sold a company.",
        "background": None,
        "picture_url": "/storage/v1/object/public/avatars/people/x/y.webp",
        "linkedin": "https://linkedin.com/in/demo-fixture",
        "skills": ["GTM", "People & Culture", "Other"],
        "has_card": True,
    }
    value.update(overrides)
    return value


class ImportTests(unittest.TestCase):
    def test_import_stays_review_only(self):
        candidate = importer.build_candidate(row())
        self.assertFalse(candidate["consentToList"])
        self.assertEqual(candidate["verification"]["status"], "unverified")
        self.assertFalse(candidate["verification"]["linkedinProfileFetched"])
        self.assertIn("consent not confirmed", candidate["needsReview"])
        self.assertIn("LinkedIn profile not read (no scraping)", " ".join(candidate["needsReview"]))

    def test_images_are_never_copied(self):
        candidate = importer.build_candidate(row())
        self.assertNotIn("photoUrl", candidate)
        self.assertTrue(candidate["hasBitrootImage"])
        self.assertNotIn("/storage/", json.dumps(candidate))
        self.assertIn("ask the mentor for their own photo file", " ".join(candidate["needsReview"]))

    def test_public_profile_fields_are_copied_without_claiming_them(self):
        candidate = importer.build_candidate(row())
        self.assertEqual(candidate["displayName"], "DEMO FIXTURE — Imported coach")
        self.assertEqual(candidate["linkedinUrl"], "https://www.linkedin.com/in/demo-fixture")
        self.assertEqual(candidate["experience"], ["CEO, Example", "Built and sold a company."])
        self.assertEqual(candidate["expertise"][0]["trustLevel"], "claimed")

    def test_skills_become_draft_topics_with_literal_keywords(self):
        candidate = importer.build_candidate(row())
        topics = {topic["sourceSkill"]: topic for topic in candidate["topics"]}
        self.assertIn("GTM", topics)
        self.assertIn("go-to-market", topics["GTM"]["keywords"])
        self.assertTrue(topics["GTM"]["questionExamples"][0].startswith("[Draft]"))
        self.assertNotIn("Other", topics)
        self.assertIn("Skill needs a specific label: Other", candidate["needsReview"])

    def test_missing_skills_and_links_are_called_out(self):
        candidate = importer.build_candidate(row(skills=[], linkedin=None, picture_url=None))
        joined = " ".join(candidate["needsReview"])
        self.assertIn("no matchable skills listed", joined)
        self.assertIn("no LinkedIn URL supplied", joined)
        self.assertFalse(candidate["hasBitrootImage"])
        self.assertEqual(candidate["topics"], [])
        self.assertEqual(candidate["expertise"], [])


class PromoteTests(unittest.TestCase):
    def run_promote(self, *flags):
        with tempfile.TemporaryDirectory() as folder:
            candidates = Path(folder) / "candidates.json"
            out = Path(folder) / "directory.json"
            candidates.write_text(json.dumps({"candidates": [importer.build_candidate(row())]}), encoding="utf-8")
            argv = ["promote", "--candidates", str(candidates), "--out", str(out), *flags]
            with patch.object(sys, "argv", argv), patch("builtins.print"):
                try:
                    promoter.main()
                    error = None
                except SystemExit as exit_:
                    error = str(exit_)
            return error, (json.loads(out.read_text(encoding="utf-8")) if out.exists() else None)

    def test_refuses_without_consent(self):
        error, written = self.run_promote("--accepting-requests")
        self.assertIn("--confirm-consent", error)
        self.assertIsNone(written)

    def test_promoted_rows_stay_unverified_and_unguessed(self):
        error, written = self.run_promote("--confirm-consent", "--accepting-requests")
        self.assertIsNone(error)
        (mentor,) = written
        self.assertNotIn("photo_url", mentor)
        self.assertEqual(mentor["verification_status"], "unverified")
        self.assertEqual((mentor["languages"], mentor["styles"], mentor["booking_url"], mentor["based_in_egypt"]),
                         ([], [], None, None))
        self.assertTrue(mentor["accepting_requests"])
        self.assertTrue(all(q and not q.startswith("[Draft]") for t in mentor["topics"] for q in t["question_examples"]))


if __name__ == "__main__":
    unittest.main()
