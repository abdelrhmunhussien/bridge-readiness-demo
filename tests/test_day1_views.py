"""Day 1 trust, signing, readiness-v1 views and POST /api/score.

Synthetic fixtures only (tests/fixtures/dev_roles.py); no network, no API key.
Run from the repo root: python -m unittest discover -s tests -v
"""

import os
import time
import unittest
from datetime import date
from unittest.mock import patch

from fastapi.testclient import TestClient

from data.opportunities import RoleCatalogue, RoleSeed
from data.requirement_sets import Criterion, RequirementSet
from models.evidence import (
    TRUST_BY_SOURCE, CandidateProfile, CriterionLink, EvidenceItem, OpportunityConfidence,
    trust_level_for,
)
from routes import analyze_readiness as app_module
from routes import day1
from services import evidence_signing
from services.evidence_signing import (
    evidence_signature_valid, link_signature_valid, sign_evidence, sign_link,
)
from services.readiness_v1 import compute_views, goal_alignment
from tests.fixtures.dev_roles import DEV_REQUIREMENT_SETS, DEV_ROLES


BACKEND_RS = next(rs for rs in DEV_REQUIREMENT_SETS if rs.role_id == "fixture-backend-intern")
CONFIDENCE = OpportunityConfidence(status="unverified", checkedOn=None, sourceUrls=[], note=None)
FIXTURE_ENV = {"BRIDGE_DEV_FIXTURES": "true", "EVIDENCE_SIGNING_KEY": "test-signing-key-0123456789abcdef-0123"}


def item(item_id, source_type, claim="Built a REST API with FastAPI", quote="REST API with FastAPI",
         approved=True, category="skill", matches=None):
    signed = sign_evidence(EvidenceItem(
        id=item_id, claim=claim, category=category, sourceType=source_type,
        sourceRef="cv.pdf", quote=quote, trustLevel="claimed", matchesEvidenceIds=matches or [],
    ))
    return signed.model_copy(update={"userApproved": approved})


def link(criterion_id, evidence_id, quote="REST API", role_id="fixture-backend-intern"):
    return sign_link(CriterionLink(criterionId=criterion_id, evidenceId=evidence_id, quote=quote), role_id, 1)


def worked_example():
    """Hand-computed: weights python 3, rest-apis 3, sql 2, git 1, testing 1, team-project 2 (sum 12).
    python: claimed+supported → 0.5; rest-apis: supported → 0.5; git: verified → 0.75.
    Readiness = (1.5 + 1.5 + 0.75) / 12 = 0.3125 → 31. Fit = 7 / 12 = 0.5833 → 58.
    Impacts: sql 2/12 and team-project 2/12 tie → top gap is sql (earlier)."""
    evidence = [item("e-cv", "cv"), item("e-li", "linkedin_pdf", matches=["e-cv"]), item("e-gh", "github")]
    links = [link("python", "e-cv"), link("python", "e-li"), link("rest-apis", "e-li"), link("git", "e-gh")]
    return evidence, links


def views_for(evidence, links, profile=None, what_if=None, requirement_set=BACKEND_RS):
    return compute_views(
        requirement_set=requirement_set, role_family="backend",
        profile=profile or CandidateProfile(graduationYear=2027), evidence=evidence, links=links,
        confidence=CONFIDENCE, what_if=what_if,
    )


class TrustAndSigningTests(unittest.TestCase):
    def setUp(self):
        patcher = patch.dict(os.environ, {"EVIDENCE_SIGNING_KEY": "test-signing-key-0123456789abcdef-0123"})
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_trust_mapping_for_every_source_type(self):
        expected = {
            "cv": "claimed", "manual": "claimed",
            "linkedin_pdf": "supported", "social_export": "supported", "screenshot": "supported",
            "certificate_upload": "supported",
            "github": "verified", "credential_url": "verified", "referee": "verified",
            "project_review": "demonstrated", "mentor_review": "demonstrated",
            "assessment": "demonstrated", "recorded_answer": "demonstrated",
        }
        self.assertEqual(TRUST_BY_SOURCE, expected)
        for source, level in expected.items():
            self.assertEqual(trust_level_for(source), level)
            self.assertEqual(item("x", source).trustLevel, level)

    def test_uploads_never_reach_verified(self):
        for source in ["cv", "manual", "linkedin_pdf", "social_export", "screenshot", "certificate_upload"]:
            self.assertIn(trust_level_for(source), {"claimed", "supported"})

    def test_client_trust_level_is_ignored(self):
        signed = item("e1", "cv").model_dump()
        signed["trustLevel"] = "demonstrated"
        parsed = EvidenceItem.model_validate(signed)
        self.assertEqual(parsed.trustLevel, "claimed")
        self.assertTrue(evidence_signature_valid(parsed))

    def test_user_approved_is_outside_the_signature(self):
        signed = item("e1", "cv", approved=False)
        self.assertTrue(evidence_signature_valid(signed.model_copy(update={"userApproved": True})))

    def test_tampering_breaks_signatures(self):
        signed = item("e1", "cv")
        for field, value in [("claim", "Senior engineer"), ("quote", "x"), ("sourceType", "github"),
                             ("id", "e2"), ("category", "project"), ("sourceRef", "other.pdf")]:
            with self.subTest(field=field):
                tampered = EvidenceItem.model_validate(signed.model_dump() | {field: value})
                self.assertFalse(evidence_signature_valid(tampered))
        good = link("python", "e1")
        self.assertTrue(link_signature_valid(good, "fixture-backend-intern", 1))
        self.assertFalse(link_signature_valid(good.model_copy(update={"criterionId": "sql"}), "fixture-backend-intern", 1))
        self.assertFalse(link_signature_valid(good.model_copy(update={"signature": ""}), "fixture-backend-intern", 1))
        # A link signed for one role must not verify for another role (replay protection).
        self.assertFalse(link_signature_valid(good, "another-role", 1))

    def test_key_change_invalidates_signatures(self):
        signed = item("e1", "cv")
        with patch.dict(os.environ, {"EVIDENCE_SIGNING_KEY": "another-signing-key-0123456789abcdef-01"}):
            self.assertFalse(evidence_signature_valid(signed))

    def test_unset_key_uses_random_process_key_only_in_dev(self):
        with patch.dict(os.environ, {"BRIDGE_ALLOW_EPHEMERAL_KEY": "true"}, clear=True):
            self.assertEqual(evidence_signing._key(), evidence_signing._PROCESS_KEY)
            self.assertEqual(len(evidence_signing._PROCESS_KEY), 32)
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(evidence_signing.SigningKeyError):
                evidence_signing._key()
        with patch.dict(os.environ, {"EVIDENCE_SIGNING_KEY": "too-short"}, clear=True):
            with self.assertRaises(evidence_signing.SigningKeyError):
                evidence_signing._key()

    def test_link_signature_bound_to_requirement_version(self):
        good = link("python", "e1")
        self.assertTrue(link_signature_valid(good, "fixture-backend-intern", 1))
        self.assertFalse(link_signature_valid(good, "fixture-backend-intern", 2))

    def test_unmatched_linkedin_item_never_counts(self):
        evidence = [item("e-cv", "cv", approved=False), item("e-li", "linkedin_pdf", matches=["e-cv"]),
                    item("e-li2", "linkedin_pdf")]
        links = [link("python", "e-li"), link("rest-apis", "e-li2")]
        views = views_for(evidence, links)
        # e-li's CV match is not approved and e-li2 matches nothing: neither earns credit.
        self.assertEqual(views.readiness.score, 0)
        self.assertEqual(views.fit.score, 0)
        # A forged match list breaks the signature.
        forged = item("e-li3", "linkedin_pdf").model_copy(update={"matchesEvidenceIds": ["e-cv"]})
        self.assertFalse(evidence_signature_valid(forged))


class ReadinessV1Tests(unittest.TestCase):
    def setUp(self):
        patcher = patch.dict(os.environ, {"EVIDENCE_SIGNING_KEY": "test-signing-key-0123456789abcdef-0123"})
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_hand_computed_readiness_fit_and_top_gap(self):
        views = views_for(*worked_example())
        self.assertEqual(views.readiness.score, 31)
        self.assertEqual(views.fit.score, 58)
        self.assertEqual(views.fit.goalAlignment, "no_target")
        by_id = {c.criterionId: c for c in views.criteria}
        self.assertEqual([c.criterionId for c in views.criteria],
                         ["python", "rest-apis", "sql", "git", "testing", "team-project"])
        self.assertAlmostEqual(sum(c.weight for c in views.criteria), 1.0)
        self.assertEqual(by_id["python"].bestTrustLevel, "supported")
        self.assertEqual(by_id["python"].credit, 0.5)
        self.assertEqual(by_id["python"].status, "partial")
        self.assertEqual(by_id["python"].evidenceIds, ["e-cv", "e-li"])
        self.assertEqual(by_id["git"].status, "met")
        self.assertEqual(by_id["sql"].status, "missing")
        self.assertIsNone(by_id["sql"].bestTrustLevel)
        self.assertAlmostEqual(by_id["sql"].impact, 2 / 12)
        self.assertEqual(views.topGap.criterionId, "sql")  # ties with team-project; earlier wins
        self.assertEqual(views.disclaimer, "This is a readiness measure, not a hiring prediction.")
        # Displayed numbers equal the code-computed values.
        readiness = sum(c.weight * c.credit for c in views.criteria)
        self.assertEqual(views.readiness.score, round(100 * readiness))

    def test_mandatory_criteria_never_appear_in_numeric_views(self):
        views = views_for(*worked_example())
        self.assertNotIn("graduation-window", {c.criterionId for c in views.criteria})
        self.assertEqual([row.criterionId for row in views.eligibility], ["graduation-window", "enrolled-cs-related"])

    def test_eligibility_never_changes_fit_or_readiness(self):
        evidence, links = worked_example()
        baseline = views_for(evidence, links)
        for profile in [CandidateProfile(graduationYear=2030), CandidateProfile(), CandidateProfile(graduationYear=2020)]:
            for extra in [[], [link("enrolled-cs-related", "e-cv")]]:
                views = views_for(evidence, links + extra, profile=profile)
                self.assertEqual((views.fit.score, views.readiness.score),
                                 (baseline.fit.score, baseline.readiness.score))
                self.assertEqual(views.criteria, baseline.criteria)

    def test_eligibility_rule_states(self):
        evidence, links = worked_example()
        for year, state in [(2027, "appears_satisfied"), (2026, "appears_satisfied"),
                            (2028, "appears_unmet"), (None, "unresolved")]:
            with self.subTest(year=year):
                row = views_for(evidence, links, profile=CandidateProfile(graduationYear=year)).eligibility[0]
                self.assertEqual((row.state, row.basis), (state, "rule"))

    def test_eligibility_without_rule_uses_linked_approved_evidence(self):
        evidence, links = worked_example()
        row = views_for(evidence, links).eligibility[1]
        self.assertEqual((row.state, row.basis, row.evidenceIds), ("unresolved", "none", []))
        row = views_for(evidence, links + [link("enrolled-cs-related", "e-cv")]).eligibility[1]
        self.assertEqual((row.state, row.basis, row.evidenceIds), ("appears_satisfied", "evidence", ["e-cv"]))

    def test_unsupported_rules_and_not_applicable(self):
        rs = RequirementSet(role_id="t", version=1, changed_on=date(2026, 1, 1), change_note="test", criteria=[
            Criterion(id="nationality", label="Egyptian nationality", weight=1, mandatory=True, rule="nationality: Egyptian"),
            Criterion(id="english", label="English", weight=1, mandatory=True, rule="english: advanced"),
            Criterion(id="waived", label="Waived", weight=1, mandatory=True, not_applicable=True),
            Criterion(id="python", label="Python", weight=1),
        ])
        rows = views_for([], [], profile=CandidateProfile(englishLevel="fluent"), requirement_set=rs).eligibility
        self.assertEqual([r.state for r in rows], ["unresolved", "appears_satisfied", "not_applicable"])
        rows = views_for([], [], profile=CandidateProfile(englishLevel="basic"), requirement_set=rs).eligibility
        self.assertEqual(rows[1].state, "appears_unmet")

    def test_unapproved_evidence_is_ignored(self):
        evidence, links = worked_example()
        evidence = [e.model_copy(update={"userApproved": False}) for e in evidence]
        views = views_for(evidence, links)
        self.assertEqual((views.readiness.score, views.fit.score), (0, 0))
        self.assertTrue(all(c.evidenceIds == [] for c in views.criteria))
        self.assertEqual(views.topGap.criterionId, "python")

    def test_top_gap_is_none_when_everything_is_demonstrated(self):
        rs = RequirementSet(role_id="t", version=1, changed_on=date(2026, 1, 1), change_note="t",
                            criteria=[Criterion(id="a", label="A", weight=1), Criterion(id="b", label="B", weight=1)])
        evidence = [item("d", "project_review")]
        views = views_for(evidence, [link("a", "d"), link("b", "d")], requirement_set=rs)
        self.assertIsNone(views.topGap)
        self.assertEqual(views.readiness.score, 100)

    def test_what_if_floors_credit_and_never_changes_eligibility(self):
        evidence, links = worked_example()
        profile = CandidateProfile(graduationYear=2030)
        base = views_for(evidence, links, profile=profile)
        views = views_for(evidence, links, profile=profile, what_if={"sql": "verified", "git": "claimed"})
        by_id = {c.criterionId: c for c in views.criteria}
        self.assertEqual(by_id["sql"].credit, 0.75)
        self.assertEqual(by_id["sql"].evidenceIds, [])        # no evidence is created
        self.assertIsNone(by_id["sql"].bestTrustLevel)
        self.assertEqual(by_id["git"].credit, 0.75)           # a lower assumption never lowers credit
        self.assertEqual(views.readiness.score, 44)           # (3.75 + 1.5) / 12 = 0.4375
        self.assertEqual(views.fit.score, 75)                 # 9 / 12
        self.assertEqual(views.eligibility, base.eligibility)
        self.assertEqual(views.topGap.criterionId, "team-project")

    def test_goal_alignment(self):
        self.assertEqual(goal_alignment("backend", None), "no_target")
        self.assertEqual(goal_alignment("backend", "backend"), "toward_target")
        for a, b in [("backend", "fullstack"), ("frontend", "fullstack"), ("data", "ml_ai"),
                     ("devops_cloud", "backend"), ("mobile", "frontend")]:
            self.assertEqual(goal_alignment(a, b), "adjacent")
            self.assertEqual(goal_alignment(b, a), "adjacent")
        self.assertEqual(goal_alignment("backend", "frontend"), "off_path")

    def test_rounding_is_half_up(self):
        rs = RequirementSet(role_id="t", version=1, changed_on=date(2026, 1, 1), change_note="t", criteria=[
            Criterion(id="a", label="A", weight=1), Criterion(id="b", label="B", weight=1),
            Criterion(id="c", label="C", weight=1), Criterion(id="d", label="D", weight=1),
            Criterion(id="e", label="E", weight=4),
        ])
        # a claimed: 0.25 × 1/8 = 0.03125 → 3.125 → 3
        views = views_for([item("c1", "cv")], [link("a", "c1")], requirement_set=rs)
        self.assertEqual(views.readiness.score, 3)
        # Fit covers a (1/8) and e (4/8): 5/8 = 62.5 must round half up to 63, not 62.
        views = views_for([item("c1", "cv")], [link("a", "c1"), link("e", "c1")], requirement_set=rs)
        self.assertEqual(views.fit.score, 63)


class ScoreEndpointTests(unittest.TestCase):
    def setUp(self):
        patcher = patch.dict(os.environ, FIXTURE_ENV)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.client = TestClient(app_module.app)
        self.addCleanup(self.client.close)
        self.today = patch.object(day1, "current_date", return_value=date(2026, 11, 17))
        self.today.start()
        self.addCleanup(self.today.stop)

    def payload(self, what_if=(), evidence=None, links=None, profile=None):
        default_evidence, default_links = worked_example()
        return {
            "roleId": "fixture-backend-intern",
            "profile": profile or {"targetRoleFamily": "fullstack", "educationLevel": None, "major": None,
                                   "graduationYear": 2027, "location": None, "englishLevel": None},
            "evidence": [e.model_dump() for e in (evidence or default_evidence)],
            "links": [l.model_dump() for l in (links or default_links)],
            "whatIf": list(what_if),
        }

    def no_ai(self):
        def fail(*_args, **_kwargs):
            raise AssertionError("AI must not be called")
        return [
            patch("services.ai_provider.AsyncOpenAI", side_effect=fail),
            patch("services.structured_ai.call_structured", side_effect=fail),
            patch("services.criterion_linking.call_structured", side_effect=fail),
            patch("services.evidence_extraction.call_structured", side_effect=fail),
        ]

    def test_score_shape_values_and_zero_ai_calls(self):
        patches = self.no_ai()
        mocks = [p.start() for p in patches]
        for p in patches:
            self.addCleanup(p.stop)
        response = self.client.post("/api/score", json=self.payload(
            [{"criterionId": "sql", "assumeTrustLevel": "verified"}]))
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(set(body), {"views", "baseline", "whatIfApplied"})
        self.assertEqual(set(body["views"]), {"confidence", "eligibility", "fit", "readiness", "criteria", "topGap", "disclaimer"})
        self.assertEqual(set(body["views"]["criteria"][0]), {
            "criterionId", "label", "weight", "status", "bestTrustLevel", "credit", "evidenceIds", "quotes", "impact", "skills"})
        self.assertEqual(set(body["views"]["eligibility"][0]), {"criterionId", "label", "state", "basis", "evidenceIds"})
        self.assertEqual(body["baseline"], {"fit": 58, "readiness": 31})
        self.assertEqual(body["views"]["readiness"], {"score": 44})
        self.assertEqual(body["views"]["fit"], {"score": 75, "goalAlignment": "adjacent"})
        self.assertTrue(body["whatIfApplied"])
        for mock in mocks:
            mock.assert_not_called()

    def test_empty_what_if_equals_baseline_and_mandatory_what_if_is_ignored(self):
        empty = self.client.post("/api/score", json=self.payload()).json()
        self.assertFalse(empty["whatIfApplied"])
        self.assertEqual(empty["baseline"], {"fit": empty["views"]["fit"]["score"],
                                             "readiness": empty["views"]["readiness"]["score"]})
        mandatory = self.client.post("/api/score", json=self.payload(
            [{"criterionId": "enrolled-cs-related", "assumeTrustLevel": "demonstrated"},
             {"criterionId": "unknown", "assumeTrustLevel": "demonstrated"}])).json()
        self.assertFalse(mandatory["whatIfApplied"])
        self.assertEqual(mandatory["views"], empty["views"])

    def test_what_if_never_changes_eligibility_via_endpoint(self):
        base = self.client.post("/api/score", json=self.payload()).json()
        what_if = [{"criterionId": c, "assumeTrustLevel": "demonstrated"}
                   for c in ["python", "rest-apis", "sql", "git", "testing", "team-project"]]
        result = self.client.post("/api/score", json=self.payload(what_if)).json()
        self.assertEqual(result["views"]["eligibility"], base["views"]["eligibility"])
        self.assertEqual(result["views"]["readiness"]["score"], 100)
        self.assertIsNone(result["views"]["topGap"])

    def test_tampered_evidence_or_link_is_rejected(self):
        evidence, links = worked_example()
        forged = evidence[0].model_copy(update={"sourceType": "project_review"})
        response = self.client.post("/api/score", json=self.payload(evidence=[forged, *evidence[1:]]))
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["detail"], day1.UNVERIFIED_EVIDENCE)
        added = CriterionLink(criterionId="sql", evidenceId="e-gh", quote="REST API", signature="0" * 64)
        response = self.client.post("/api/score", json=self.payload(links=[*links, added]))
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["detail"], day1.UNVERIFIED_EVIDENCE)

    def test_client_trust_level_ignored_via_endpoint(self):
        evidence, links = worked_example()
        payload = self.payload()
        for entry in payload["evidence"]:
            entry["trustLevel"] = "demonstrated"
        body = self.client.post("/api/score", json=payload).json()
        self.assertEqual(body["baseline"], {"fit": 58, "readiness": 31})

    def test_unknown_role_and_invalid_input_are_sanitised(self):
        response = self.client.post("/api/score", json=self.payload() | {"roleId": "PRIVATE_ROLE"})
        self.assertEqual(response.status_code, 422)
        self.assertNotIn("PRIVATE_ROLE", response.text)
        response = self.client.post("/api/score", json={"roleId": "x", "profile": "PRIVATE_INPUT"})
        self.assertEqual(response.status_code, 422)
        self.assertNotIn("PRIVATE_INPUT", response.text)

    def test_score_under_300ms_for_30_criteria(self):
        criteria = [Criterion(id=f"c{i}", label=f"Criterion {i}", weight=1 + i % 3) for i in range(30)]
        rs = RequirementSet(role_id="perf-role", version=1, changed_on=date(2026, 1, 1), change_note="t", criteria=criteria)
        role = RoleSeed(id="perf-role", title="DEMO FIXTURE — perf", company="Demo Company (fixture)",
                        type="internship", role_family="backend", location="Cairo")
        catalogue = RoleCatalogue(roles=[role], requirement_sets=[rs], fixtures=True)
        evidence = [item(f"e{i}", ["cv", "linkedin_pdf", "github"][i % 3]) for i in range(30)]
        links = [link(f"c{i}", f"e{(i + j) % 30}", role_id="perf-role") for i in range(30) for j in range(3)]
        payload = {
            "roleId": "perf-role", "profile": {}, "evidence": [e.model_dump() for e in evidence],
            "links": [l.model_dump() for l in links],
            "whatIf": [{"criterionId": f"c{i}", "assumeTrustLevel": "verified"} for i in range(0, 30, 2)],
        }
        with patch.object(day1, "load_role_catalogue", return_value=catalogue):
            self.client.post("/api/score", json=payload)  # warm-up
            started = time.perf_counter()
            response = self.client.post("/api/score", json=payload)
            elapsed = time.perf_counter() - started
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(len(response.json()["views"]["criteria"]), 30)
        self.assertLess(elapsed, 0.3)


if __name__ == "__main__":
    unittest.main()
