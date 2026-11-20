"""Market skills map, skills profile and market plan (PROJECT_BRIEF.md "Market skills contract").

Synthetic evidence only, signed in-test. Uses the curated role catalogue (read-only) and,
for live-count tests, an in-process approved version. No AI provider, no network.
Run from the repo root: python -m unittest tests.test_market_skills -v
"""

import contextlib
import io
import json
import os
import shutil
import sys
import tempfile
import time
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from data.opportunities import CURATED_ROLES, load_role_catalogue
from data.requirement_sets import Criterion, clear_runtime_requirement_sets, set_runtime_requirement_sets
from models.evidence import EvidenceItem
from routes import analyze_readiness as app_module
from routes import day1
from services import market_skills, market_store, usage
from services.evidence_signing import sign_evidence


ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data" / "market_skills.json"
KEY = "test-signing-key-0123456789abcdef-0123"
TODAY = date(2026, 11, 20)
SUPPLY_CHAIN = "amazon-10575522"   # role_family "data"
PRICING = "amazon-10605091"        # experienced_job, role_family "other"
AUTOMATION = "amazon-3164498"      # role_family "embedded"

MAP_KEYS = {"version", "generatedOn", "reviewStatus", "affectsScoring", "sources", "coreSkillIds", "categories"}
SOURCE_KEYS = {"id", "title", "url", "publisher", "checkedOn", "publishedOn"}
CATEGORY_KEYS = {"id", "label", "labelAr", "summary", "positions", "skills"}
MAP_SKILL_KEYS = {"id", "label", "labelAr", "core", "checkedPostings", "totalCheckedPostings", "marketEvidence"}
PROFILE_KEYS = {"tracks", "unmatchedEvidenceIds", "ruleVersion"}
TRACK_KEYS = {"categoryId", "label", "labelAr", "coverage", "skills"}
PROFILE_SKILL_KEYS = {"id", "label", "core", "status", "bestTrustLevel", "evidenceIds"}
PLAN_KEYS = {"dataVersion", "ruleVersion", "targetCategoryId", "groups", "steps", "disclaimer", "marketUpdatedOn",
             "optionalTotal"}
GROUP_KEYS = {"everyone", "lane", "role", "notNeeded", "emerging", "optional"}
STEP_KEYS = {"id", "label", "status", "bestTrustLevel", "why", "proofArtifact", "checkedPostings", "totalCheckedPostings",
             "sourceStale"}


def item(item_id, claim, source="cv", approved=True, category="skill", quote=None):
    signed = sign_evidence(EvidenceItem(
        id=item_id, claim=claim, category=category, sourceType=source, sourceRef="test",
        quote=quote or claim, trustLevel="claimed",
    ))
    return signed.model_copy(update={"userApproved": approved}).model_dump()


class DataFileTests(unittest.TestCase):
    """Schema and provenance checks on data/market_skills.json (ported from the draft)."""

    @classmethod
    def setUpClass(cls):
        cls.data = json.loads(DATA.read_text(encoding="utf-8"))
        cls.sources = {s["id"]: s for s in cls.data["sources"]}
        cls.skills = {s["id"]: s for s in cls.data["skills"]}
        cls.categories = {c["id"]: c for c in cls.data["categories"]}

    def test_never_affects_scoring(self):
        self.assertFalse(self.data["affectsScoring"])
        self.assertEqual(self.data["reviewStatus"], "draft")

    def test_counts_match_the_catalogue(self):
        self.assertEqual(self.data["checkedPostings"]["count"], len(CURATED_ROLES))
        self.assertEqual({str(r.checked_on) for r in CURATED_ROLES}, {self.data["checkedPostings"]["checkedOn"]})
        self.assertEqual((len(self.categories), len(self.skills), len(self.sources)), (9, 133, 14))

    def test_every_reference_resolves(self):
        for skill in self.skills.values():
            self.assertTrue(skill["sourceIds"], skill["id"])
            self.assertLessEqual(set(skill["sourceIds"]), set(self.sources), skill["id"])
            self.assertLessEqual(set(skill["categoryIds"]), set(self.categories), skill["id"])
        for category in self.categories.values():
            self.assertLessEqual(set(category["skillIds"]), set(self.skills), category["id"])
            for position in category["positions"]:
                self.assertLessEqual(set(position["skillIds"]), set(self.skills), position["id"])
        self.assertLessEqual(set(self.data["coreSkillIds"]), set(self.skills))

    def test_no_linkedin_source_and_no_unreviewed_arabic(self):
        for source in self.sources.values():
            self.assertNotIn("linkedin", (source["url"] or "").lower())
            self.assertNotIn("linkedin", source["title"].lower())
        # Arabic labels stay null until a person reviews them.
        self.assertTrue(all(s["labelAr"] is None for s in self.skills.values()))
        self.assertTrue(all(c["labelAr"] is None for c in self.categories.values()))

    def test_every_skill_is_backed(self):
        data = market_skills.load_market_skills()
        counts = market_skills.checked_counts(data, load_role_catalogue())
        market = data.market_source_ids()
        for skill in data.skills.values():
            self.assertTrue(counts.by_skill[skill.id] > 0 or set(skill.source_ids) & market, skill.id)


class Base(unittest.TestCase):
    env = {"EVIDENCE_SIGNING_KEY": KEY}

    def setUp(self):
        for patcher in (
            patch.dict(os.environ, self.env, clear=True),
            patch.object(day1, "current_date", return_value=TODAY),
            patch("services.ai_provider.get_ai_provider_config", side_effect=AssertionError("AI called")),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        market_store.reset_overlay()
        self.addCleanup(market_store.reset_overlay)
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        self.client = TestClient(app_module.app)
        self.addCleanup(self.client.close)

    def profile(self, evidence):
        return self.client.post("/api/skills/profile", json={"evidence": evidence})

    def plan(self, evidence, **extra):
        return self.client.post("/api/progression/market-plan", json={"evidence": evidence, **extra})

    def skill_map(self):
        response = self.client.get("/api/skills/map")
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def map_skill(self, data, skill_id):
        return next(s for c in data["categories"] for s in c["skills"] if s["id"] == skill_id)

    def approve_version(self, role_id, criteria, signals=("signal-a", "signal-b"), changed_on=date(2026, 11, 19)):
        """An approved market-signal version (latest + 1) for a curated role, in-process only."""
        base = load_role_catalogue().latest_requirement_set(role_id)
        version = base.model_copy(update={
            "version": base.version + 1, "changed_on": changed_on, "change_note": "Test approval of signals.",
            "market_signal_ids": list(signals), "criteria": base.criteria + list(criteria),
        }, deep=True)
        set_runtime_requirement_sets([version])
        self.addCleanup(clear_runtime_requirement_sets)


class MapTests(Base):
    def test_shape_exactly(self):
        data = self.skill_map()
        self.assertLessEqual(MAP_KEYS, set(data))
        self.assertIs(data["affectsScoring"], False)
        self.assertEqual(len(data["sources"]), 14)
        self.assertTrue(all(set(s) == SOURCE_KEYS for s in data["sources"]))
        self.assertEqual(len(data["categories"]), 9)
        for category in data["categories"]:
            self.assertLessEqual(CATEGORY_KEYS, set(category))
            self.assertTrue(all(set(p) == {"id", "label"} for p in category["positions"]))
            for skill in category["skills"]:
                self.assertLessEqual(MAP_SKILL_KEYS, set(skill))
                self.assertIn(skill["marketEvidence"], {"postings", "market_sources", "both"})
                self.assertEqual(skill["totalCheckedPostings"], 12)
                self.assertEqual(skill["core"], skill["id"] in data["coreSkillIds"])

    def test_counts_are_computed_from_the_catalogue(self):
        data = self.skill_map()
        counts = {s["id"]: s["checkedPostings"] for c in data["categories"] for s in c["skills"]}
        self.assertEqual(counts["english"], 8)
        self.assertEqual(counts["excel"], 7)
        self.assertEqual(counts["sql"], 3)
        self.assertEqual(counts["python"], 1)
        self.assertEqual(counts["docker"], 0)
        self.assertEqual(self.map_skill(data, "english")["marketEvidence"], "both")
        self.assertEqual(self.map_skill(data, "docker")["marketEvidence"], "market_sources")
        self.assertEqual(self.map_skill(data, "scada")["marketEvidence"], "postings")

    def test_counts_change_when_an_approved_version_adds_a_mapped_criterion(self):
        before = self.map_skill(self.skill_map(), "docker")["checkedPostings"]
        self.approve_version(SUPPLY_CHAIN, [Criterion(id="docker", label="Docker", weight=1, skills=["Docker"])])
        after = self.skill_map()
        self.assertEqual(self.map_skill(after, "docker")["checkedPostings"], before + 1)
        self.assertEqual(self.map_skill(after, "docker")["marketEvidence"], "both")
        self.assertEqual(self.map_skill(after, "docker")["totalCheckedPostings"], 12)


class ProfileTests(Base):
    def test_shape_and_sorting(self):
        evidence = [item("cv-1", "Advanced Excel with Pivot Tables"), item("cv-2", "Built dashboards in Power BI"),
                    item("cv-3", "Volunteer tour guide")]
        response = self.profile(evidence)
        self.assertEqual(response.status_code, 200, response.text)
        data = response.json()
        self.assertLessEqual(PROFILE_KEYS, set(data))
        self.assertEqual(data["ruleVersion"], "skills-profile-v1")
        self.assertEqual(data["unmatchedEvidenceIds"], ["cv-3"])
        self.assertEqual(len(data["tracks"]), 9)
        ratios = []
        for track in data["tracks"]:
            self.assertLessEqual(TRACK_KEYS, set(track))
            self.assertEqual(set(track["coverage"]), {"have", "total"})
            self.assertEqual(track["coverage"]["have"], sum(s["status"] == "have" for s in track["skills"]))
            ratios.append(track["coverage"]["have"] / track["coverage"]["total"])
            for skill in track["skills"]:
                self.assertLessEqual(PROFILE_SKILL_KEYS, set(skill))
            keys = [(not s["core"], -s["checkedPostings"]) for s in track["skills"]]
            self.assertEqual(keys, sorted(keys))
        self.assertEqual(ratios, sorted(ratios, reverse=True))
        excel = next(s for t in data["tracks"] for s in t["skills"] if s["id"] == "excel")
        self.assertEqual((excel["status"], excel["bestTrustLevel"], excel["evidenceIds"]), ("have", "claimed", ["cv-1"]))

    def test_forged_evidence_is_rejected(self):
        forged = item("cv-1", "Python")
        forged["claim"] = "Python, Kubernetes and Rust"
        response = self.profile([forged])
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["detail"], day1.UNVERIFIED_EVIDENCE)
        self.assertEqual(self.plan([forged]).status_code, 422)

    def test_unapproved_and_unbacked_github_items_do_not_count(self):
        evidence = [
            item("cv-1", "Python scripting for reports"),
            item("cv-2", "Docker", approved=False),
            item("gh-1", "Repository written in Java", source="github"),         # backs no CV claim
            item("gh-2", "Repository written in Python", source="github"),       # backs cv-1
        ]
        data = self.profile(evidence).json()
        skills = {s["id"]: s for t in data["tracks"] for s in t["skills"]}
        self.assertEqual(skills["docker"]["status"], "missing")
        self.assertEqual(skills["java"]["status"], "missing")
        self.assertEqual(skills["python"]["evidenceIds"], ["cv-1", "gh-2"])
        self.assertEqual(skills["python"]["bestTrustLevel"], "verified")
        self.assertEqual(data["unmatchedEvidenceIds"], [])

    def test_java_is_not_javascript(self):
        skills = {s["id"]: s for t in self.profile([item("cv-1", "Frontend work in JavaScript")]).json()["tracks"]
                  for s in t["skills"]}
        self.assertEqual(skills["javascript"]["status"], "have")
        self.assertEqual(skills["java"]["status"], "missing")
        skills = {s["id"]: s for t in self.profile([item("cv-1", "Backend services in Java")]).json()["tracks"]
                  for s in t["skills"]}
        self.assertEqual(skills["java"]["status"], "have")
        self.assertEqual(skills["javascript"]["status"], "missing")

    def test_no_signing_key_is_503(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(self.client.post("/api/skills/profile", json={"evidence": []}).status_code, 503)


class PlanTests(Base):
    def test_shape_and_core_first(self):
        evidence = [item("cv-1", "English (fluent)", category="language"), item("cv-2", "Built a Tableau dashboard")]
        started = time.perf_counter()
        response = self.plan(evidence, targetRoleId=SUPPLY_CHAIN)
        self.assertLess(time.perf_counter() - started, 1.0)
        self.assertEqual(response.status_code, 200, response.text)
        data = response.json()
        self.assertLessEqual(PLAN_KEYS, set(data))
        self.assertEqual(set(data["groups"]), GROUP_KEYS)
        self.assertEqual(data["ruleVersion"], "market-plan-v1")
        self.assertEqual(data["targetCategoryId"], "data-ai")  # role family "data"
        self.assertIn("not a hiring prediction", data["disclaimer"])
        for step in data["steps"] + [s for g in ("everyone", "lane", "role", "optional") for s in data["groups"][g]]:
            self.assertLessEqual(STEP_KEYS, set(step))
        self.assertTrue(all(set(n) == {"id", "label", "reason"} for n in data["groups"]["notNeeded"]))

        core = set(data["groups"]["everyone"][i]["id"] for i in range(len(data["groups"]["everyone"])))
        self.assertEqual(core, set(market_skills.load_market_skills().core_ids))
        english = next(s for s in data["groups"]["everyone"] if s["id"] == "english")
        self.assertEqual((english["status"], english["why"]), ("have", "Asked for in 8 of 12 checked postings"))
        steps = data["steps"]
        self.assertTrue(all(s["status"] == "missing" for s in steps))
        self.assertEqual(len(steps), 6)  # 6 missing core skills, cap max(5, 6 + 0)
        self.assertTrue(all(s["id"] in core for s in steps))
        self.assertEqual([s["id"] for s in steps][:2], ["excel", "communication"])

        role_ids = [s["id"] for s in data["groups"]["role"]]
        self.assertIn("tableau", role_ids)
        self.assertFalse(set(role_ids) & core)
        self.assertFalse(set(role_ids) & {s["id"] for s in data["groups"]["lane"]})
        tableau = next(s for s in data["groups"]["role"] if s["id"] == "tableau")
        self.assertEqual(tableau["status"], "have")

    def test_role_steps_follow_core_when_core_is_covered(self):
        evidence = [item(f"cv-{i}", claim) for i, claim in enumerate([
            "English", "Communication", "Excel", "SQL", "Data literacy", "AI literacy", "Ethical AI use"])]
        data = self.plan(evidence, targetRoleId=SUPPLY_CHAIN).json()
        self.assertEqual(len(data["steps"]), 5)
        role_ids = {s["id"] for s in data["groups"]["role"]}
        self.assertTrue(all(s["id"] in role_ids for s in data["steps"]))
        counts = [s["checkedPostings"] for s in data["steps"]]
        self.assertEqual(counts, sorted(counts, reverse=True))

    def test_market_source_why_and_fixed_proof(self):
        data = self.plan([], targetCategoryId="software-engineering").json()
        docker = next(s for s in data["groups"]["lane"] if s["id"] == "docker")
        # WUZZUF's backend article was published 2026-05-20, more than 90 days before TODAY.
        self.assertEqual(docker["why"], "Named in market sources (WUZZUF Careers) older than 90 days")
        self.assertTrue(docker["sourceStale"])
        english = next(s for s in data["groups"]["everyone"] if s["id"] == "english")
        self.assertFalse(english["sourceStale"])
        self.assertEqual(docker["proofArtifact"], "A small deployed project that uses Docker, with tests and a short README")
        self.assertIsNone(data["targetRoleId"])
        self.assertEqual(data["groups"]["role"], [])

    def test_experienced_role_works_as_target(self):
        response = self.plan([item("cv-1", "SQL and Excel VLOOKUP")], targetRoleId=PRICING)
        self.assertEqual(response.status_code, 200, response.text)
        data = response.json()
        self.assertEqual(data["targetRoleId"], PRICING)
        self.assertIsNotNone(data["targetCategoryId"])  # inferred by overlap for family "other"
        self.assertIn("process-improvement", {s["id"] for s in data["groups"]["role"]})

    def test_not_needed_is_neutral(self):
        evidence = [item("cv-1", "PLC programming and SCADA")]
        data = self.plan(evidence, targetCategoryId="digital-marketing").json()
        not_needed = data["groups"]["notNeeded"]
        self.assertEqual({n["id"] for n in not_needed}, {"plc", "scada"})
        self.assertTrue(all(n["reason"] == "Not asked for in this lane's checked postings" for n in not_needed))
        self.assertEqual(self.plan(evidence).json()["groups"]["notNeeded"], [])

    def test_unknown_role_and_category(self):
        self.assertEqual(self.plan([], targetRoleId="no-such-role").status_code, 422)
        response = self.plan([], targetCategoryId="no-such-track")
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["detail"], "Unknown skill track. Choose a track from the skills map.")

    def test_optional_excludes_role_required_and_held_skills(self):
        evidence = [item("cv-1", "Python")]
        data = self.plan(evidence, targetRoleId=SUPPLY_CHAIN).json()
        optional = data["groups"]["optional"]
        self.assertTrue(optional)
        self.assertTrue(all(s["optional"] is True for s in optional))
        optional_ids = {s["id"] for s in optional}
        role_ids = {s["id"] for s in data["groups"]["role"]}
        lane_ids = {s["id"] for s in data["groups"]["lane"]}
        core = {s["id"] for s in data["groups"]["everyone"]}
        self.assertFalse(optional_ids & (role_ids | lane_ids | core))
        self.assertNotIn("python", optional_ids)
        self.assertLessEqual(len(optional), 12)
        self.assertGreater(data["optionalTotal"], len(optional))  # "12 of N"
        # Without a lane, optional holds only market-source-only core-human skills.
        bare = self.plan(evidence).json()
        self.assertIn("critical-thinking", {s["id"] for s in bare["groups"]["optional"]})
        self.assertTrue(all(s["checkedPostings"] == 0 for s in bare["groups"]["optional"]))

    def test_optional_ranking(self):
        data = self.plan([], targetCategoryId="software-engineering").json()
        skills = market_skills.load_market_skills()
        lane = skills.category("software-engineering")
        core = set(skills.core_ids)
        lane_set = set(lane.skill_ids) - core
        shared = {c.id: len(lane_set & (set(c.skill_ids) - core)) for c in skills.categories if c.id != lane.id}
        rank = {"both": 0, "postings": 1, "market_sources": 2}
        evidence_of = {s["id"]: s["marketEvidence"] for c in self.skill_map()["categories"] for s in c["skills"]}
        keys = [(-max((shared.get(c, 0) for c in skills.skills[s["id"]].category_ids), default=0),
                 -s["checkedPostings"], rank[evidence_of[s["id"]]], s["label"].casefold())
                for s in data["groups"]["optional"]]
        self.assertEqual(keys, sorted(keys))
        self.assertEqual(len(data["groups"]["optional"]), 12)
        # Neighbours share >= 2 non-core skills with the lane; core-human adds market-only skills.
        allowed = {sid for c in skills.categories if c.id != "core-human" and shared.get(c.id, 0) >= 2
                   for sid in c.skill_ids}
        allowed |= set(skills.category("core-human").skill_ids)
        self.assertLessEqual({s["id"] for s in data["groups"]["optional"]}, allowed)
        self.assertTrue(all(s["optional"] is False for s in data["steps"] + data["groups"]["lane"]))

    def test_chosen_skills_appear_in_steps_after_core(self):
        data = self.plan([], targetRoleId=SUPPLY_CHAIN, chosenSkillIds=["seo", "docker", "english"]).json()
        ids = [s["id"] for s in data["steps"]]
        core_missing = [s["id"] for s in data["groups"]["everyone"] if s["status"] == "missing"]
        self.assertEqual(len(core_missing), 7)
        self.assertEqual(ids, core_missing + ["seo", "docker"])  # cap = max(5, 7 + 2); english is core
        # Covered core: chosen come first, then role skills fill up to 5.
        evidence = [item(f"cv-{i}", claim) for i, claim in enumerate([
            "English", "Communication", "Excel", "SQL", "Data literacy", "AI literacy", "Ethical AI use"])]
        ids = [s["id"] for s in self.plan(evidence, targetRoleId=SUPPLY_CHAIN, chosenSkillIds=["seo"]).json()["steps"]]
        self.assertEqual(ids[0], "seo")
        self.assertEqual(len(ids), 5)

    def test_unknown_chosen_skill_is_422(self):
        response = self.plan([], chosenSkillIds=["no-such-skill"])
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["detail"], "Unknown skill. Choose a skill from the skills map.")

    def test_emerging_newest_first_and_market_updated_on(self):
        raw = json.loads(DATA.read_text(encoding="utf-8"))
        data = self.plan([]).json()
        self.assertEqual(data["marketUpdatedOn"], raw["generatedOn"])

        raw["generatedOn"] = "2026-11-20"  # independent of later daily refreshes
        for skill in raw["skills"]:
            skill["addedOn"] = skill["lastChangedOn"] = None
        with patch("routes.skills.load_market_skills", return_value=market_skills.parse_market_skills(raw)):
            self.assertEqual(self.plan([]).json()["groups"]["emerging"], [])
        for skill in raw["skills"]:
            if skill["id"] == "seo":
                skill["addedOn"] = "2026-11-01"
            if skill["id"] == "accessibility":
                skill["lastChangedOn"] = "2026-11-10"
            if skill["id"] == "spark":
                skill["addedOn"] = "2026-08-01"  # older than 60 days: not emerging
        parsed = market_skills.parse_market_skills(raw)
        self.approve_version(SUPPLY_CHAIN, [Criterion(id="docker", label="Docker", weight=1, skills=["Docker"])],
                             changed_on=date(2026, 11, 22))
        with patch("routes.skills.load_market_skills", return_value=parsed), \
                patch.object(day1, "current_date", return_value=date(2026, 11, 25)):
            data = self.plan([]).json()
        emerging = data["groups"]["emerging"]
        self.assertEqual([e["id"] for e in emerging], ["docker", "accessibility", "seo"])
        self.assertEqual([e["addedOn"] for e in emerging], ["2026-11-22", "2026-11-10", "2026-11-01"])
        self.assertEqual(emerging[0]["source"]["publisher"], "BRIDGE market signals")
        self.assertIsNone(emerging[0]["source"]["url"])
        self.assertEqual(set(emerging[2]["source"]), {"title", "url", "publisher"})
        self.assertEqual(data["marketUpdatedOn"], "2026-11-22")
        self.assertLessEqual(STEP_KEYS, set(emerging[0]))

    def test_market_data_never_changes_readiness(self):
        # The plan reads the catalogue and never writes it.
        before = [rs.model_dump() for rs in load_role_catalogue().requirement_sets]
        self.plan([item("cv-1", "Docker")], targetRoleId=AUTOMATION, chosenSkillIds=["docker"])
        self.assertEqual([rs.model_dump() for rs in load_role_catalogue().requirement_sets], before)


class CacheTests(Base):
    """Per-data-file and per-requirement-set caches never change an answer."""

    TEXTS = [
        "Python and SQL for data analysis with Pandas", "Frontend work in JavaScript", "Backend services in Java",
        "C++ and C# on .NET, ASP.NET Core", "React Native and Next.js apps", "PLC-controlled automation",
        "Strategic planning and reporting", "Advanced Excel: Pivot Tables, VLOOKUP", "Fluent English, IELTS 7.5",
        "Machine learning with scikit-learn", "Docker, Kubernetes (k8s) and AWS", "  spaced   out  words ", "",
        "مهارات التواصل باللغة الإنجليزية", "Root cause analysis using Six Sigma", "Negotiation with vendors",
    ]

    @staticmethod
    def fresh():
        return market_skills.parse_market_skills(json.loads(DATA.read_text(encoding="utf-8")))

    def test_matcher_equals_the_rule(self):
        data = self.fresh()
        catalogue = load_role_catalogue()
        labels = [c.label for rs in catalogue.requirement_sets for c in rs.criteria]
        for text in self.TEXTS + labels:
            padded = market_skills._padded(text)
            expected = [s.id for s in data.skills.values() if market_skills._has_phrase(padded, s.phrases)]
            self.assertEqual(market_skills._matching_skill_ids(data, padded), expected, text)
        for rs in catalogue.requirement_sets:
            expected = [s.id for s in data.skills.values()
                        if any(market_skills.criterion_maps_to(c, s) for c in rs.criteria)]
            self.assertEqual(market_skills.requirement_set_skill_ids(data, rs), expected, rs.role_id)
            self.assertEqual(market_skills.requirement_set_skill_ids(data, rs), expected, rs.role_id)  # cached

    def test_cached_responses_equal_uncached(self):
        evidence = [item(f"cv-{i}", text) for i, text in enumerate(self.TEXTS) if text.strip()]
        evidence.append(item("gh-1", "Repository written in Python", source="github"))
        requests = [
            ("/api/skills/profile", {"evidence": evidence}),
            ("/api/skills/profile", {"evidence": evidence[:3]}),
            ("/api/progression/market-plan", {"evidence": evidence}),
            ("/api/progression/market-plan", {"evidence": evidence[:4], "targetRoleId": SUPPLY_CHAIN}),
            ("/api/progression/market-plan", {"evidence": evidence[2:], "targetCategoryId": "data-ai",
                                              "chosenSkillIds": ["docker", "sql"]}),
            ("/api/progression/market-plan", {"evidence": [], "targetRoleId": AUTOMATION}),
        ]
        warm = [self.client.post(path, json=body).content for path, body in requests]
        warm_again = [self.client.post(path, json=body).content for path, body in requests]
        cold = []
        for path, body in requests:
            with patch.object(market_skills, "load_market_skills", side_effect=self.fresh):
                cold.append(self.client.post(path, json=body).content)
        self.assertEqual(warm, warm_again)
        self.assertEqual(warm, cold)
        self.assertTrue(market_skills.load_market_skills().memo)

    def test_an_approved_version_invalidates_the_cached_counts(self):
        evidence = [item("cv-1", "Docker")]
        plan_before = self.plan(evidence, targetRoleId=SUPPLY_CHAIN).json()
        before = self.map_skill(self.skill_map(), "docker")["checkedPostings"]
        self.approve_version(SUPPLY_CHAIN, [Criterion(id="docker", label="Docker", weight=1, skills=["Docker"])])
        self.assertEqual(self.map_skill(self.skill_map(), "docker")["checkedPostings"], before + 1)
        profile = self.profile(evidence).json()
        docker = next(s for t in profile["tracks"] for s in t["skills"] if s["id"] == "docker")
        self.assertEqual(docker["checkedPostings"], before + 1)
        plan_after = self.plan(evidence, targetRoleId=SUPPLY_CHAIN)
        self.assertNotEqual(plan_after.json()["dataVersion"], plan_before["dataVersion"])
        with patch.object(market_skills, "load_market_skills", side_effect=self.fresh):
            self.assertEqual(self.plan(evidence, targetRoleId=SUPPLY_CHAIN).content, plan_after.content)
        clear_runtime_requirement_sets()
        self.assertEqual(self.map_skill(self.skill_map(), "docker")["checkedPostings"], before)
        self.assertEqual(self.plan(evidence, targetRoleId=SUPPLY_CHAIN).json(), plan_before)


sys.path.insert(0, str(ROOT / "scripts"))
import refresh_market_skills  # noqa: E402


class RefreshScriptTests(unittest.TestCase):
    def setUp(self):
        self.dir = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.dir)
        self.path = self.dir / "market_skills.json"
        shutil.copy(DATA, self.path)

    def run_script(self, *args):
        out = io.StringIO()
        with contextlib.redirect_stdout(out), patch.dict(os.environ, {}, clear=True):
            code = refresh_market_skills.main(["--path", str(self.path), *args])
        self.assertEqual(code, 0)
        return out.getvalue()

    def test_report_only_writes_nothing(self):
        before = self.path.read_bytes()
        output = self.run_script("--today", "2026-11-20")
        self.assertIn("Report only", output)
        self.assertEqual(self.path.read_bytes(), before)

    def test_shipped_snapshot_is_current(self):
        raw = json.loads(DATA.read_text(encoding="utf-8"))
        refreshed, report = refresh_market_skills.refresh(
            raw, load_role_catalogue(), date.fromisoformat(raw["generatedOn"]))
        self.assertEqual(refresh_market_skills.render(refreshed), DATA.read_text(encoding="utf-8"))
        self.assertFalse([line for line in report if line.startswith("count")])

    def test_write_is_deterministic(self):
        self.run_script("--today", "2027-03-01", "--write")
        first = self.path.read_bytes()
        shutil.copy(DATA, self.path)
        self.run_script("--today", "2027-03-01", "--write")
        self.assertEqual(self.path.read_bytes(), first)
        data = json.loads(first)
        self.assertEqual(data["generatedOn"], "2027-03-01")
        self.assertFalse(data["affectsScoring"])
        skills = {s["id"]: s for s in data["skills"]}
        # Market sources were last checked 2026-11-20, more than 90 days before 2027-03-01.
        self.assertTrue(skills["docker"]["stale"])
        self.assertFalse(skills["english"]["stale"])  # asked for in checked postings
        self.assertEqual(sorted(p.name for p in self.dir.iterdir()), ["market_skills.json"])

    def test_raised_count_and_new_skill_get_dates(self):
        raw = json.loads(DATA.read_text(encoding="utf-8"))
        for skill in raw["skills"]:
            if skill["id"] == "sql":
                skill["checkedPostingMentions"] = 1
        raw["skills"].append({**raw["skills"][-1], "id": "test-new-skill", "label": "Test new skill"})
        del raw["skills"][-1]["addedOn"]
        refreshed, report = refresh_market_skills.refresh(raw, load_role_catalogue(), date(2026, 12, 1))
        skills = {s["id"]: s for s in refreshed["skills"]}
        self.assertEqual((skills["sql"]["checkedPostingMentions"], skills["sql"]["lastChangedOn"]), (3, "2026-12-01"))
        self.assertEqual(skills["test-new-skill"]["addedOn"], "2026-12-01")
        self.assertIn("count   sql: 1 -> 3 of 12", report)
        self.assertEqual(raw["skills"][2]["checkedPostingMentions"], 1)  # input untouched

    def test_daily_workflow_is_review_only(self):
        """The founder approved a daily refresh (2026-11-20). It may only open a PR."""
        import re
        text = (ROOT / ".github" / "workflows" / "market-skills-daily.yml").read_text(encoding="utf-8")
        self.assertIn('cron: "0 4 * * *"', text)
        self.assertIn("refresh_market_skills.py --write", text)
        self.assertIn("python -m unittest discover -s tests", text)
        self.assertIn("gh pr create", text)
        # Least privilege, built-in token only, never merges.
        self.assertRegex(text, r"permissions:\n  contents: write\n  pull-requests: write\n")
        self.assertEqual(re.findall(r"secrets\.", text), [])
        for forbidden in ("gh pr merge", "--auto", "--admin", "git push origin frontend/integration"):
            self.assertNotIn(forbidden, text)
        # Only data/market_skills.json is committed.
        self.assertIn("git add data/market_skills.json", text)
        self.assertNotIn("git add -A", text)
        self.assertNotIn("git add .", text)


if __name__ == "__main__":
    unittest.main()
