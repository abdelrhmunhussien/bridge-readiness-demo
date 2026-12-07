"""Missing-from-CV suggestions (pure function and POST /api/evidence/missing-from-cv). Synthetic data only."""

import os
import unittest
from datetime import date
from unittest.mock import patch

from fastapi.testclient import TestClient

from models.evidence import EvidenceItem
from routes import analyze_readiness as app_module
from services.evidence_signing import sign_evidence
from services.github_evidence import build_items
from services.missing_from_cv import match_reason, missing_from_cv

ENV = {"BRIDGE_ALLOW_EPHEMERAL_KEY": "true"}


def item(id, source, claim, quote=None, category="skill", approved=True, matches=()):
    return sign_evidence(EvidenceItem(
        id=id, claim=claim, category=category, sourceType=source, sourceRef="ref", quote=quote or claim,
        trustLevel="claimed", userApproved=approved, matchesEvidenceIds=list(matches),
    ))


class PureTests(unittest.TestCase):
    def setUp(self) -> None:
        env = patch.dict(os.environ, ENV); env.start(); self.addCleanup(env.stop)
        os.environ.pop("EVIDENCE_SIGNING_KEY", None)

    def github(self):
        repos = [{"fork": False, "language": "Python", "stargazers_count": 0, "pushed_at": "2026-10-02T00:00:00Z"},
                 {"fork": False, "language": "Kotlin", "stargazers_count": 0, "pushed_at": "2026-09-02T00:00:00Z"}]
        return build_items("someone", repos, date(2026, 11, 19))

    def test_github_match_raises_claim_and_non_match_becomes_suggestion(self) -> None:
        cv = item("cv1", "cv", "Built a REST API with Python and FastAPI")
        gh = self.github()
        result = missing_from_cv([cv, *gh])
        claim = result.claims[0]
        self.assertEqual((claim.evidenceId, claim.ownTrustLevel, claim.effectiveTrustLevel), ("cv1", "claimed", "verified"))
        python = next(i for i in gh if "Python" in i.claim)
        kotlin = next(i for i in gh if "Kotlin" in i.claim)
        self.assertEqual([(b.evidenceId, b.matchedBy) for b in claim.backedBy], [(python.id, "skill_tag")])
        suggested = {s.evidenceId for s in result.suggestions}
        self.assertIn(kotlin.id, suggested)
        self.assertNotIn(python.id, suggested)
        self.assertTrue(all(s.message == "Add this to your CV." for s in result.suggestions))
        self.assertEqual(result.ruleVersion, "missing-from-cv-v1")

    def test_linkedin_uses_signed_matches_only(self) -> None:
        cv = item("cv1", "cv", "Python developer")
        matched = item("li1", "linkedin_pdf", "Python developer", matches=["cv1"])
        unmatched = item("li2", "linkedin_pdf", "Python developer")  # same words, no signed match
        result = missing_from_cv([cv, matched, unmatched])
        self.assertEqual([(b.evidenceId, b.matchedBy) for b in result.claims[0].backedBy], [("li1", "signed_match")])
        self.assertEqual(result.claims[0].effectiveTrustLevel, "supported")
        self.assertEqual([s.evidenceId for s in result.suggestions], ["li2"])

    def test_text_overlap_and_category_compatibility(self) -> None:
        cv = item("cv1", "cv", "Won first place in the ECPC programming contest", category="achievement")
        same = item("s1", "screenshot", "First place, ECPC programming contest", category="achievement")
        other_category = item("s2", "screenshot", "First place, ECPC programming contest", category="education")
        self.assertEqual(match_reason(cv, same), "text")
        self.assertIsNone(match_reason(cv, other_category))
        # skill and project are compatible with each other.
        self.assertEqual(match_reason(item("cv2", "cv", "React"), item("g", "github", "Repos in React", category="project")),
                         "skill_tag")

    def test_whole_token_tags(self) -> None:
        self.assertIsNone(match_reason(item("cv", "cv", "Java"), item("g", "github", "JavaScript repositories")))

    def test_dated_disagreement_is_flagged_not_fraud_and_does_not_raise(self) -> None:
        cv = item("cv1", "cv", "Backend intern at Acme", "Backend intern at Acme 2023 - 2024", category="experience")
        li = item("li1", "linkedin_pdf", "Backend intern at Acme", "Backend intern at Acme 2021 - 2024",
                  category="experience", matches=["cv1"])
        result = missing_from_cv([cv, li])
        self.assertEqual(result.claims[0].effectiveTrustLevel, "claimed")
        self.assertEqual(result.claims[0].backedBy, [])
        self.assertEqual([(d.cvEvidenceId, d.otherEvidenceId, d.message) for d in result.disagreements],
                         [("cv1", "li1", "Sources disagree, please check.")])
        self.assertEqual(result.suggestions, [])
        self.assertNotIn("fraud", result.model_dump_json().lower())

    def test_unapproved_cv_items_are_not_cv_claims(self) -> None:
        cv = item("cv1", "cv", "Python", approved=False)
        gh = item("g1", "github", "Public GitHub repositories in Python")
        result = missing_from_cv([cv, gh])
        self.assertEqual(result.claims, [])
        self.assertEqual([s.evidenceId for s in result.suggestions], ["g1"])

    def test_deterministic(self) -> None:
        evidence = [item("cv1", "cv", "Python and SQL"), *self.github()]
        self.assertEqual(missing_from_cv(evidence), missing_from_cv(evidence))


class RouteTests(unittest.TestCase):
    def setUp(self) -> None:
        env = patch.dict(os.environ, ENV); env.start(); self.addCleanup(env.stop)
        os.environ.pop("EVIDENCE_SIGNING_KEY", None)
        self.client = TestClient(app_module.app)

    def test_endpoint(self) -> None:
        evidence = [item("cv1", "cv", "Python"), item("g1", "github", "Public GitHub repositories in Kotlin")]
        response = self.client.post("/api/evidence/missing-from-cv",
                                    json={"evidence": [e.model_dump() for e in evidence]})
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["claims"][0]["effectiveTrustLevel"], "claimed")
        self.assertEqual(body["suggestions"][0]["evidenceId"], "g1")

    def test_forged_items_rejected(self) -> None:
        forged = item("g1", "github", "Python").model_dump()
        forged["claim"] = "Python expert"
        response = self.client.post("/api/evidence/missing-from-cv", json={"evidence": [forged]})
        self.assertEqual(response.status_code, 422)

    def test_not_rate_limited(self) -> None:
        from services import usage
        self.assertNotIn("/api/evidence/missing-from-cv", usage.AI_PATHS)


if __name__ == "__main__":
    unittest.main()
