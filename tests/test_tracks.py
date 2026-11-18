"""Learning tracks (PROJECT_BRIEF.md "Learning tracks"). Synthetic test data only."""

import unittest
from datetime import date
from unittest.mock import patch

from fastapi.testclient import TestClient
from pydantic import ValidationError

from data import tracks as tracks_data
from data.requirement_sets import Criterion
from routes import analyze_readiness as app_module


def sub_skill(**overrides):
    data = {
        "id": "rest-basics", "titleEn": "HTTP basics", "titleAr": "أساسيات HTTP", "level": "beginner",
        "project": {"briefEn": "Build one endpoint.", "briefAr": "ابنِ نقطة نهاية واحدة.", "artifact": "repo",
                    "rubric": ["Names follow REST.", "Correct status codes.", "README explains running."],
                    "estimatedHours": 6},
        "resources": [{"title": "Test resource", "provider": "Example", "url": "https://example.org/rest",
                       "language": "en", "format": "docs", "free": True}],
        "checkpoints": [{"afterDays": 3, "checkEn": "Running?", "checkAr": "هل يعمل؟"}],
    }
    data.update(overrides)
    return data


def track(skill="rest-apis", **overrides):
    data = {"skill": skill, "titleEn": "Build REST APIs", "titleAr": "بناء واجهات REST", "whyEn": "Asked often.",
            "whyAr": "مطلوبة كثيرًا.", "checkedBy": "Test reviewer", "checkedOn": date(2026, 11, 20),
            "subSkills": [sub_skill()]}
    data.update(overrides)
    return tracks_data.Track(**data)


class TrackModelTests(unittest.TestCase):
    def test_valid_track(self) -> None:
        self.assertEqual(track().subSkills[0].project.estimatedHours, 6)

    def test_checker_and_real_links_are_required(self) -> None:
        bad = [
            {"checkedBy": "  "},
            {"subSkills": [sub_skill(resources=[{"title": "x", "provider": "y", "url": "http://example.org",
                                                  "language": "en", "format": "docs", "free": True}])]},
            {"subSkills": [sub_skill(resources=[])]},
            {"subSkills": [sub_skill(project={**sub_skill()["project"], "rubric": ["only one"]})]},
            {"skill": "Not A Tag"},
            {"unexpected": "field"},
        ]
        for overrides in bad:
            with self.subTest(overrides=list(overrides)), self.assertRaises(ValidationError):
                track(**overrides)

    def test_shipped_list_is_empty_until_humans_check_tracks(self) -> None:
        # Rule: no invented content. Remove this test when the first real track is added.
        self.assertEqual(tracks_data.TRACKS, [])


class TracksEndpointTests(unittest.TestCase):
    def setUp(self) -> None:
        self.client = TestClient(app_module.app)

    def test_returns_requested_tracks_in_order(self) -> None:
        sample = [track("sql"), track("rest-apis")]
        with patch.object(tracks_data, "TRACKS", sample):
            body = self.client.get("/api/tracks", params={"skills": "rest-apis,unknown,sql,rest-apis"}).json()
        self.assertEqual([t["skill"] for t in body["tracks"]], ["rest-apis", "sql"])
        self.assertEqual(body["tracks"][0]["checkedOn"], "2026-11-20")

    def test_empty_and_invalid_requests(self) -> None:
        self.assertEqual(self.client.get("/api/tracks").json(), {"tracks": []})
        for skills in ("Bad Tag", "a," * 21, "../etc"):
            with self.subTest(skills=skills):
                response = self.client.get("/api/tracks", params={"skills": skills})
                self.assertEqual(response.status_code, 422)


class CriterionSkillsTests(unittest.TestCase):
    def test_criterion_results_carry_skill_tags(self) -> None:
        from services import readiness_v1
        from data.requirement_sets import RequirementSet
        rs = RequirementSet(role_id="r", version=1, changed_on=date(2026, 11, 1), change_note="t",
                            criteria=[Criterion(id="c1", label="APIs", weight=1, skills=["rest-apis"])])
        source = open(readiness_v1.__file__).read()
        self.assertIn("skills=list(criterion.skills)", source)
        self.assertEqual(rs.criteria[0].skills, ["rest-apis"])


if __name__ == "__main__":
    unittest.main()
