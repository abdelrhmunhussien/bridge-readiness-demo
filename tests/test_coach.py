"""Draft progression-coach plan: deterministic shape, provenance, and API.

No AI, network or candidate data. Run from the repo root:
.venv/bin/python -m unittest tests.test_coach -v
"""

import json
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

from routes import analyze_readiness as app_module
from data.opportunities import load_role_catalogue
from services.coach import build_coach_plan, clear_coach_cache
from services.market_skills import load_market_skills, skills_map


DATA = Path(__file__).resolve().parents[1] / "data" / "market_skills.json"
COACH = Path(__file__).resolve().parents[1] / "data" / "coach_plan.json"


class CoachPlanTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        clear_coach_cache()
        cls.market = json.loads(DATA.read_text(encoding="utf-8"))
        cls.coach = json.loads(COACH.read_text(encoding="utf-8"))
        cls.plan = build_coach_plan()
        cls.market_skills = {skill["id"]: skill for skill in cls.market["skills"]}
        cls.categories = {category["id"]: category for category in cls.market["categories"]}

    @classmethod
    def tearDownClass(cls) -> None:
        clear_coach_cache()

    def test_draft_does_not_affect_scoring(self) -> None:
        self.assertEqual(self.plan.review_status, "draft")
        self.assertFalse(self.plan.affects_scoring)
        self.assertFalse(self.coach["affectsScoring"])
        self.assertEqual(self.coach["reviewStatus"], "draft")
        self.assertEqual(self.plan.source_map, "data/market_skills.json")

    def test_core_layer_starts_with_a_small_cross_role_set(self) -> None:
        self.assertEqual(self.plan.core.id, "core")
        self.assertGreaterEqual(len(self.plan.core.skills), 5)
        self.assertLessEqual(len(self.plan.core.skills), 7)
        for skill in self.plan.core.skills:
            self.assertEqual(skill.scope, "cross-role", skill.id)
            self.assertIn(skill.demand, {"high", "medium"}, skill.id)
            self.assertTrue(skill.label_ar.strip(), skill.id)
            self.assertTrue(skill.note.strip(), skill.id)

    def test_each_non_core_lane_has_three_to_five_role_skills(self) -> None:
        lane_ids = {lane.id for lane in self.plan.lanes}
        self.assertEqual(
            lane_ids,
            {category_id for category_id in self.categories if category_id != "core-human"},
        )
        for lane in self.plan.lanes:
            with self.subTest(lane=lane.id):
                self.assertGreaterEqual(len(lane.skills), 3)
                self.assertLessEqual(len(lane.skills), 5)
                category_skills = set(self.categories[lane.id]["skillIds"])
                for skill in lane.skills:
                    self.assertIn(skill.id, category_skills)
                    self.assertIn(skill.id, self.market_skills)
                    self.assertTrue(skill.label_ar.strip())
                self.assertTrue(lane.proof_artifact.en.strip())
                self.assertTrue(lane.proof_artifact.ar.strip())

    def test_counts_are_the_live_map_counts(self) -> None:
        live = skills_map(load_market_skills(), load_role_catalogue())
        by_id = {s.id: s for c in live.categories for s in c.skills}
        self.assertEqual(self.plan.source_count, len(self.market["sources"]))
        for layer in [self.plan.core, *self.plan.lanes]:
            for skill in layer.skills:
                self.assertEqual(skill.checked_postings, by_id[skill.id].checkedPostings, skill.id)
                self.assertEqual(skill.total_checked_postings, by_id[skill.id].totalCheckedPostings)
                self.assertEqual(self.plan.total_checked_postings, skill.total_checked_postings)

    def test_every_selected_skill_has_an_arabic_label(self) -> None:
        selected = {
            skill.id
            for layer in [self.plan.core, *self.plan.lanes]
            for skill in layer.skills
        }
        self.assertEqual(selected, set(self.coach["skillLabelsAr"]))
        for skill_id, label in self.coach["skillLabelsAr"].items():
            self.assertIn(skill_id, self.market_skills)
            self.assertTrue(label.strip(), skill_id)

    def test_plan_is_deterministic(self) -> None:
        self.assertEqual(build_coach_plan().model_dump(), self.plan.model_dump())

    def test_public_endpoint_returns_camel_case_plan(self) -> None:
        client = TestClient(app_module.app)
        self.addCleanup(client.close)
        response = client.get("/api/coach")
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["reviewStatus"], "draft")
        self.assertFalse(body["affectsScoring"])
        self.assertEqual(body["totalCheckedPostings"], self.plan.total_checked_postings)
        self.assertEqual(body["sourceCount"], len(self.market["sources"]))
        self.assertEqual(body["core"]["labelAr"], "المهارات الأساسية أولًا")
        self.assertEqual(len(body["lanes"]), 8)
        self.assertIn("proofArtifact", body["lanes"][0])
        self.assertIn("labelAr", body["lanes"][0]["skills"][0])
        self.assertIn("checkedPostings", body["core"]["skills"][0])
        self.assertNotIn("checkedPostingMentions", body["core"]["skills"][0])
        self.assertNotIn("review_status", body)

    def test_lane_skill_outside_its_category_fails_closed(self) -> None:
        import tempfile
        from unittest import mock
        from services import coach as coach_module

        broken = json.loads(COACH.read_text(encoding="utf-8"))
        broken["lanes"][0]["skillIds"][0] = "plc"  # an automation skill in the software lane
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "coach_plan.json"
            path.write_text(json.dumps(broken), encoding="utf-8")
            clear_coach_cache()
            self.addCleanup(clear_coach_cache)
            with mock.patch.object(coach_module, "COACH_PATH", path):
                with self.assertRaises(coach_module.CoachDataError):
                    build_coach_plan()
                client = TestClient(app_module.app)
                self.addCleanup(client.close)
                response = client.get("/api/coach")
                self.assertEqual(response.status_code, 500)
                self.assertEqual(response.json()["detail"], "The coach guide is not available right now.")


class CoachArabicLabelTests(unittest.TestCase):
    """The map's null labelAr values are filled from the coach file's editorial labels."""

    def test_map_returns_coach_labels_where_the_file_has_none(self) -> None:
        coach = json.loads(COACH.read_text(encoding="utf-8"))
        body = TestClient(app_module.app).get("/api/skills/map").json()
        skills = {s["id"]: s for c in body["categories"] for s in c["skills"]}
        for skill_id, label in coach["skillLabelsAr"].items():
            self.assertEqual(skills[skill_id]["labelAr"], label, skill_id)
        categories = {c["id"]: c for c in body["categories"]}
        for lane in coach["lanes"]:
            self.assertEqual(categories[lane["id"]]["labelAr"], lane["labelAr"])
        unlabelled = [s for s in skills if s not in coach["skillLabelsAr"]]
        self.assertTrue(unlabelled)
        self.assertTrue(all(skills[s]["labelAr"] is None for s in unlabelled))

    def test_merge_never_overwrites_and_is_pure(self) -> None:
        from services.market_skills import with_coach_labels

        raw = {"skills": [{"id": "sql", "labelAr": "موجود"}, {"id": "excel", "labelAr": None}],
               "categories": [{"id": "data-ai", "labelAr": None}], "version": 1}
        coach = {"skillLabelsAr": {"sql": "SQL", "excel": "Excel"}, "lanes": [{"id": "data-ai", "labelAr": "بيانات"}]}
        merged = with_coach_labels(raw, coach)
        self.assertEqual(merged["skills"][0]["labelAr"], "موجود")
        self.assertEqual(merged["skills"][1]["labelAr"], "Excel")
        self.assertEqual(merged["categories"][0]["labelAr"], "بيانات")
        self.assertIsNone(raw["skills"][1]["labelAr"])
        self.assertIs(with_coach_labels(raw, None), raw)


if __name__ == "__main__":
    unittest.main()
