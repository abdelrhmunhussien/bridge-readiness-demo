"""The real role catalogue: 12 postings checked by the project owner on 2026-11-18.

Covers PROJECT_BRIEF.md "GET /api/roles" (Catalogue, Role types, Employer is not the
checker) and the experienced-role rules of the Progression contract. No AI, no network.
Run from the repo root: python -m unittest discover -s tests -v
"""

import json
import os
import re
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from data.opportunities import CURATED_ROLES, Employer, RoleSeed, load_role_catalogue
from data.requirement_sets import REQUIREMENT_SETS
from models.evidence import CriterionLink, EvidenceItem
from routes import analyze_readiness as app_module
from routes import day1
from services import usage
from services.evidence_signing import sign_evidence, sign_link


ROOT = Path(__file__).resolve().parent.parent
TODAY = date(2026, 11, 19)
CHECKED_ON = "2026-11-18"
KEY = "test-signing-key-0123456789abcdef-0123"
EXPERIENCED = {"amazon-10605091", "decima-4727913006"}
# roleId: (employer, postingId, type, roleFamily), exactly as checked.
EXPECTED = {
    "amazon-10605091": ("Amazon", "10605091", "experienced_job", "other"),
    "amazon-10597471": ("Amazon", "10597471", "entry_level_job", "other"),
    "amazon-10575522": ("Amazon", "10575522", "entry_level_job", "data"),
    "amazon-3164498": ("Amazon", "3164498", "entry_level_job", "embedded"),
    "amazon-10573699": ("Amazon", "10573699", "entry_level_job", "other"),
    "amazon-10507731": ("Amazon", "10507731", "entry_level_job", "other"),
    "amazon-10574365": ("Amazon", "10574365", "internship", "other"),
    "amazon-10555808": ("Amazon", "10555808", "internship", "other"),
    "amazon-10575772": ("Amazon", "10575772", "internship", "other"),
    "jumia-4975134101": ("Jumia", "4975134101", "entry_level_job", "other"),
    "anyone-ai-42b1c3db": ("Anyone AI", "42b1c3db-7d03-4b38-9b07-9820235e93ba", "entry_level_job", "other"),
    "decima-4727913006": ("Decima International", "4727913006", "experienced_job", "other"),
}
COMPANIES = ("Amazon", "Souq", "Q-Tech", "Jumia", "Anyone AI", "Decima")
REVIEWER_MARKERS = ("Project owner", "self-reviewed", "reviewed_by", "reviewedBy", "checked_by", "checkedBy")
ENDORSEMENT = re.compile(r"\b(?:verified|checked|approved|endorsed)\s+by\b", re.IGNORECASE)


def signed_item(item_id):
    item = sign_evidence(EvidenceItem(
        id=item_id, claim=f"Claim {item_id}", category="skill", sourceType="cv", sourceRef="test",
        quote=f"Quote for {item_id}", trustLevel="claimed",
    ))
    return item.model_copy(update={"userApproved": True}).model_dump()


def signed_link(criterion_id, evidence_id, role_id):
    return sign_link(CriterionLink(criterionId=criterion_id, evidenceId=evidence_id,
                                   quote=f"Quote for {evidence_id}"), role_id, 1).model_dump()


class Base(unittest.TestCase):
    def setUp(self):
        for patcher in (
            patch.dict(os.environ, {"EVIDENCE_SIGNING_KEY": KEY}, clear=True),
            patch.object(day1, "current_date", return_value=TODAY),
            patch("services.ai_provider.get_ai_provider_config", side_effect=AssertionError("AI called")),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        self.client = TestClient(app_module.app)
        self.addCleanup(self.client.close)

    def ok(self, response):
        self.assertEqual(response.status_code, 200, response.text)
        return response


class DefaultCatalogueTests(Base):
    def test_default_roles_are_the_12_checked_postings_with_employer(self):
        body = self.ok(self.client.get("/api/roles")).json()
        self.assertFalse(body["fixtures"])
        self.assertEqual({r["roleId"] for r in body["roles"]}, set(EXPECTED))
        for role in body["roles"]:
            with self.subTest(role=role["roleId"]):
                name, posting_id, role_type, family = EXPECTED[role["roleId"]]
                employer = role["employer"]
                self.assertEqual(set(employer), {"name", "legalEntity", "logoPath", "careersHost"})
                self.assertEqual(employer["name"], name)
                self.assertEqual(role["company"], name)
                self.assertTrue(employer["logoPath"].startswith("/logos/"))
                self.assertEqual(role["postingId"], posting_id)
                self.assertEqual((role["type"], role["roleFamily"]), (role_type, family))
                self.assertEqual(role["deadline"], None)
                self.assertEqual(role["confidence"]["status"], "primary_source_checked")
                self.assertEqual(role["confidence"]["checkedOn"], CHECKED_ON)
                self.assertEqual(role["sourceUrl"], role["confidence"]["sourceUrls"][0])
                self.assertIn(posting_id, role["sourceUrl"])
                self.assertIn(employer["careersHost"], role["sourceUrl"])

    def test_amazon_matches_the_approved_wording_fields(self):
        roles = {r["roleId"]: r for r in self.client.get("/api/roles").json()["roles"]}
        role = roles["amazon-10575522"]
        self.assertEqual(role["employer"], {"name": "Amazon", "legalEntity": "Souq.com for E-Commerce LLC",
                                            "logoPath": "/logos/amazon.ico", "careersHost": "amazon.jobs"})
        self.assertEqual(role["title"], "Supply Chain Analyst, Supply Chain Execution")
        self.assertEqual(role["postingId"], "10575522")
        self.assertEqual(role["sourceUrl"],
                         "https://www.amazon.jobs/en/jobs/10575522/supply-chain-analyst-supply-chain-execution")
        self.assertEqual(roles["amazon-10575772"]["employer"]["legalEntity"], "Q-Tech Egypt for E-Commerce LLC")
        self.assertEqual(roles["jumia-4975134101"]["employer"]["legalEntity"], None)

    def test_confidence_goes_stale_30_days_after_the_check(self):
        for today, status in [(date(2026, 12, 18), "primary_source_checked"), (date(2026, 12, 19), "check_outdated")]:
            with self.subTest(today=today), patch.object(day1, "current_date", return_value=today):
                statuses = {r["confidence"]["status"] for r in self.client.get("/api/roles").json()["roles"]}
                self.assertEqual(statuses, {status})

    def test_experienced_roles_are_labelled_experienced(self):
        roles = self.client.get("/api/roles").json()["roles"]
        self.assertEqual({r["roleId"] for r in roles if r["type"] == "experienced_job"}, EXPERIENCED)
        self.assertTrue(all(r["type"] in {"internship", "entry_level_job"} for r in roles if r["roleId"] not in EXPERIENCED))

    def test_logo_files_exist_same_origin(self):
        for role in CURATED_ROLES:
            with self.subTest(role=role.id):
                path = ROOT / "frontend" / "public" / role.employer.logo_path.lstrip("/")
                self.assertTrue(path.is_file(), path)
                self.assertGreater(path.stat().st_size, 0)

    def test_every_role_has_its_checked_requirement_set(self):
        by_role = {rs.role_id: rs for rs in REQUIREMENT_SETS}
        self.assertEqual(set(by_role), set(EXPECTED))
        self.assertEqual(len(REQUIREMENT_SETS), len(EXPECTED))
        for role in CURATED_ROLES:
            rs = by_role[role.id]
            self.assertEqual((rs.version, rs.changed_on.isoformat()), (1, CHECKED_ON))
            self.assertEqual(rs.source_urls, role.source_urls)
            self.assertTrue(all(c.weight > 0 for c in rs.criteria))
            self.assertTrue(any(not c.mandatory for c in rs.criteria), role.id)
            self.assertEqual(role.reviewed_by, "Project owner (self-reviewed)")
            self.assertEqual(role.checked_on.isoformat(), CHECKED_ON)

    def test_candidates_mode_is_an_alias_for_the_curated_catalogue(self):
        with patch.dict(os.environ, {"BRIDGE_DEV_FIXTURES": "candidates"}):
            catalogue = load_role_catalogue()
        self.assertFalse(catalogue.fixtures)
        self.assertEqual([r.id for r in catalogue.roles], [r.id for r in CURATED_ROLES])
        self.assertEqual({rs.role_id for rs in catalogue.requirement_sets}, set(EXPECTED))


class AttributionTests(Base):
    def responses(self):
        """Every public response that can carry role data, for every role."""
        texts = [self.ok(self.client.get("/api/roles")).text]
        empty = {"profile": {}, "evidence": [], "links": [], "whatIf": []}
        for role_id in EXPECTED:
            texts.append(self.ok(self.client.post("/api/score", json={"roleId": role_id} | empty)).text)
            texts.append(self.ok(self.client.get(
                "/api/opportunities", params={"lens": "goal", "targetRoleId": role_id})).text)
        evidence = {"evidence": [], "links": [], "currentRoleId": "amazon-10575522", "targetRoleId": "amazon-10605091"}
        texts.append(self.ok(self.client.post("/api/progression", json=evidence)).text)
        for lens in ("now", "goal"):
            texts.append(self.ok(self.client.post("/api/opportunities", json=evidence | {"lens": lens})).text)
        return texts

    def test_no_response_carries_the_internal_reviewer(self):
        for text in self.responses():
            for marker in REVIEWER_MARKERS:
                self.assertNotIn(marker, text)

    def test_no_response_says_a_company_checked_or_verified_anything(self):
        for text in self.responses():
            self.assertIsNone(ENDORSEMENT.search(text), ENDORSEMENT.search(text))

    def test_openapi_has_no_reviewer_or_company_endorsement(self):
        text = json.dumps(app_module.app.openapi(), ensure_ascii=False)
        self.assertNotIn("reviewed_by", text)
        self.assertNotIn("reviewedBy", text)
        for match in ENDORSEMENT.finditer(text):
            following = text[match.end():match.end() + 40]
            self.assertFalse(any(name in following for name in COMPANIES), following)

    def test_employer_must_match_company_and_posting_host(self):
        employer = Employer(name="Amazon", logo_path="/logos/amazon.ico", careers_host="amazon.jobs")
        base = dict(id="r", title="t", type="entry_level_job", role_family="data", location="Cairo",
                    employer=employer, checked_on=date(2026, 11, 18), reviewed_by="reviewer")
        RoleSeed(**base, company="Amazon", source_urls=["https://www.amazon.jobs/en/jobs/1"])
        for overrides in [
            dict(company="Amazon (Souq.com for E-Commerce LLC)", source_urls=["https://www.amazon.jobs/en/jobs/1"]),
            dict(company="Amazon", source_urls=["https://evil.example/amazon.jobs/1"]),
        ]:
            with self.subTest(overrides=overrides), self.assertRaises(ValueError):
                RoleSeed(**base | overrides)
        for logo in ["https://www.amazon.com/favicon.ico", "//amazon.jobs/logo.png", "/logos/../secret.png"]:
            with self.subTest(logo=logo), self.assertRaises(ValueError):
                Employer(name="Amazon", logo_path=logo, careers_host="amazon.jobs")


class ExperiencedLensTests(Base):
    """Supply Chain Analyst evidence carries to the Pricing Strategy Manager (shared Excel tags)."""

    CURRENT = "amazon-10575522"
    EXPERIENCED_ROLE = "amazon-10605091"

    def payload(self, current=CURRENT, **extra):
        criteria = {"amazon-10575522": ["excel-pivot-tables", "data-analysis"],
                    "amazon-10605091": ["excel-pivot-tables", "data-analysis"]}[current]
        body = {
            "currentRoleId": current,
            "evidence": [signed_item("cv-1"), signed_item("cv-2")],
            "links": [signed_link(criteria[0], "cv-1", current), signed_link(criteria[1], "cv-2", current)],
        }
        return body | extra

    def test_now_lens_never_lists_an_experienced_role(self):
        progression = self.ok(self.client.post("/api/progression", json=self.payload())).json()
        rows = {r["roleId"]: r for r in progression["roles"]}
        self.assertEqual(rows[self.EXPERIENCED_ROLE]["type"], "experienced_job")
        self.assertGreater(rows[self.EXPERIENCED_ROLE]["readiness"]["score"], 0)  # it would have fit > 0
        self.assertEqual(progression["current"]["type"], "entry_level_job")
        self.assertEqual(progression["current"]["employer"]["name"], "Amazon")
        # Each progression row carries the same posting id and official link as RoleSummary.
        summaries = {r["roleId"]: r for r in self.ok(self.client.get("/api/roles")).json()["roles"]}
        for row in progression["roles"]:
            with self.subTest(role=row["roleId"]):
                self.assertEqual(row["postingId"], summaries[row["roleId"]]["postingId"])
                self.assertEqual(row["sourceUrl"], summaries[row["roleId"]]["sourceUrl"])
                self.assertTrue(row["sourceUrl"].startswith("https://"))

        now = self.ok(self.client.post("/api/opportunities", json=self.payload(lens="now"))).json()
        listed = {e["role"]["roleId"]: e for e in now["roles"]}
        self.assertIn(self.CURRENT, listed)
        self.assertTrue(listed.keys().isdisjoint(EXPERIENCED))
        self.assertTrue(all(e["role"]["type"] in {"internship", "entry_level_job"} for e in now["roles"]))

    def test_now_lens_excludes_an_experienced_current_role(self):
        now = self.ok(self.client.post(
            "/api/opportunities", json=self.payload(current=self.EXPERIENCED_ROLE, lens="now"))).json()
        listed = {e["role"]["roleId"] for e in now["roles"]}
        self.assertTrue(listed.isdisjoint(EXPERIENCED))
        self.assertIn(self.CURRENT, listed)

    def test_goal_lens_lists_an_experienced_target_labelled(self):
        goal = self.ok(self.client.get(
            "/api/opportunities", params={"lens": "goal", "targetRoleId": self.EXPERIENCED_ROLE})).json()
        target = next(e for e in goal["roles"] if e["isTarget"])
        self.assertEqual(target["role"]["roleId"], self.EXPERIENCED_ROLE)
        self.assertEqual(target["role"]["type"], "experienced_job")
        posted = self.ok(self.client.post("/api/opportunities", json=self.payload(
            lens="goal", targetRoleId=self.EXPERIENCED_ROLE))).json()
        self.assertEqual([e["role"]["roleId"] for e in posted["roles"]], [e["role"]["roleId"] for e in goal["roles"]])

    def test_experience_requirement_is_an_eligibility_row_not_a_number(self):
        body = self.ok(self.client.post("/api/score", json={
            "roleId": self.EXPERIENCED_ROLE, "profile": {}, "evidence": [], "links": [], "whatIf": []})).json()
        rows = {r["criterionId"]: r["state"] for r in body["views"]["eligibility"]}
        self.assertEqual(rows["5-years-of-defining-and-implementing-process-imp"], "unresolved")
        scored = {c["criterionId"] for c in body["views"]["criteria"]}
        self.assertNotIn("5-years-of-defining-and-implementing-process-imp", scored)


if __name__ == "__main__":
    unittest.main()
