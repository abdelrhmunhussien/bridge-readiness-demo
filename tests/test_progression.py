"""POST /api/progression and the two-lens role list (PROJECT_BRIEF.md "Progression contract").

Uses the synthetic dev fixture roles, patched in-test to carry a check date so they are
listable. No real roles, no AI provider, no network.
Run from the repo root: python -m unittest discover -s tests -v
"""

import os
import time
import unittest
from datetime import date
from unittest.mock import patch

from fastapi.testclient import TestClient

from data.opportunities import RoleCatalogue
from data.requirement_sets import Criterion
from models.evidence import CandidateProfile, CriterionLink, EvidenceItem
from routes import analyze_readiness as app_module
from routes import day1
from routes import progression as progression_route
from services import usage
from services.evidence_signing import sign_evidence, sign_link
from services.progression import listable_roles
from services.readiness_v1 import compute_views
from services.roles import compute_confidence
from tests.fixtures.dev_roles import DEV_REQUIREMENT_SETS, DEV_ROLES


TODAY = date(2026, 11, 17)
CHECK = {"checked_on": date(2026, 11, 10), "reviewed_by": "test reviewer",
         "source_urls": ["https://example.org/fixture-posting"]}
BACKEND, FRONTEND, DATA = "fixture-backend-intern", "fixture-frontend-junior", "fixture-data-intern"


def item(item_id, source="cv", approved=True, matches=()):
    signed = sign_evidence(EvidenceItem(
        id=item_id, claim=f"Claim {item_id}", category="skill", sourceType=source, sourceRef="test",
        quote=f"Quote for {item_id}", trustLevel="claimed", matchesEvidenceIds=list(matches),
    ))
    return signed.model_copy(update={"userApproved": approved})


def link(criterion_id, evidence_id, role_id=BACKEND, version=1):
    return sign_link(CriterionLink(criterionId=criterion_id, evidenceId=evidence_id,
                                   quote=f"Quote for {evidence_id}"), role_id, version)


def dump(models):
    return [m.model_dump() for m in models]


def catalogue(extra_roles=(), extra_sets=(), replace_sets=None):
    """Fixture roles patched as checked, plus an unverified, an outdated and a warning copy."""
    roles = [r.model_copy(update=CHECK, deep=True) for r in DEV_ROLES]
    data_role = roles[2]
    roles += [
        data_role.model_copy(update={"id": "unverified-data", "checked_on": None}),
        data_role.model_copy(update={"id": "outdated-data", "checked_on": date(2026, 9, 1)}),
        data_role.model_copy(update={"id": "warning-data", "warning_note": "Posting removed"}),
        *extra_roles,
    ]
    sets = [rs.model_copy(deep=True) for rs in (replace_sets or DEV_REQUIREMENT_SETS)]
    data_set = next(rs for rs in sets if rs.role_id == DATA)
    for copy_id in ("unverified-data", "outdated-data", "warning-data"):
        sets.append(data_set.model_copy(update={"role_id": copy_id}, deep=True))
    return RoleCatalogue(roles=roles, requirement_sets=sets + list(extra_sets), fixtures=False)


class Base(unittest.TestCase):
    env = {"EVIDENCE_SIGNING_KEY": "test-signing-key-0123456789abcdef-0123"}

    def setUp(self):
        for patcher in (
            patch.dict(os.environ, self.env, clear=True),
            patch.object(day1, "current_date", return_value=TODAY),
            # Any AI path would need the provider config; make it fail loudly.
            patch("services.ai_provider.get_ai_provider_config", side_effect=AssertionError("AI called")),
        ):
            patcher.start()
            self.addCleanup(patcher.stop)
        self.catalogue = catalogue()
        cat = patch.object(progression_route, "load_role_catalogue", side_effect=lambda: self.catalogue)
        cat.start()
        self.addCleanup(cat.stop)
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        self.client = TestClient(app_module.app)
        self.addCleanup(self.client.close)
        # cv-1 (claimed) → python; gh-1 (verified) → sql; cv-2 (claimed) → git;
        # cv-3 unapproved → testing; gh-2 approved but unlinked.
        self.evidence = [item("cv-1"), item("gh-1", "github"), item("cv-2"),
                         item("cv-3", approved=False), item("gh-2", "github")]
        self.links = [link("python", "cv-1"), link("sql", "gh-1"), link("git", "cv-2"), link("testing", "cv-3")]

    def body(self, **extra):
        payload = {"currentRoleId": BACKEND, "evidence": dump(self.evidence), "links": dump(self.links)}
        payload.update(extra)
        return payload

    def progression(self, **extra):
        return self.client.post("/api/progression", json=self.body(**extra))


class ProgressionTests(Base):
    def test_carries_evidence_by_shared_skill_tags(self):
        response = self.progression()
        self.assertEqual(response.status_code, 200, response.text)
        data = response.json()
        self.assertEqual(data["rule"], "progression-v1")
        self.assertEqual(data["readinessRule"], "readiness-v2")
        self.assertEqual(data["sortedBy"], "readiness desc, then roleId asc")
        self.assertIn("estimate", data["note"])
        self.assertEqual([r["roleId"] for r in data["roles"]], [DATA, FRONTEND])

        data_role = data["roles"][0]
        # python 3×0.25 + sql 3×0.75 over weights 3+3+2+2+1 = 3/11 → 27.
        self.assertEqual(data_role["readiness"], {"score": 27, "basis": "carried"})
        self.assertEqual(data_role["confidence"]["status"], "primary_source_checked")
        self.assertEqual(data_role["confidence"]["checkedOn"], "2026-11-10")
        # Same official link as RoleSummary.sourceUrl; fixtures carry no posting id.
        self.assertEqual(data_role["sourceUrl"], "https://example.org/fixture-posting")
        self.assertIsNone(data_role["postingId"])
        carried = {c["criterionId"]: c for c in data_role["carriedCriteria"]}
        self.assertEqual(set(carried), {"python", "sql"})
        self.assertEqual(carried["python"]["fromCriterionId"], "python")
        self.assertEqual(carried["python"]["bestTrustLevel"], "claimed")
        self.assertEqual(carried["python"]["sharedSkills"], ["python"])
        self.assertEqual(carried["sql"]["bestTrustLevel"], "verified")
        self.assertEqual(carried["sql"]["evidenceIds"], ["gh-1"])
        # Highest impact: python 3×0.75 beats statistics 2×1.
        self.assertEqual(data_role["topGap"]["criterionId"], "python")
        self.assertEqual(data_role["goalAlignment"], "no_target")

        frontend = data["roles"][1]
        self.assertEqual(frontend["readiness"]["score"], 2)  # git 1×0.25 / 11
        self.assertEqual([c["criterionId"] for c in frontend["carriedCriteria"]], ["git"])

    def test_current_role_is_analysed_and_equals_api_score(self):
        data = self.progression().json()
        self.assertNotIn(BACKEND, [r["roleId"] for r in data["roles"]])
        with patch.object(day1, "load_role_catalogue", side_effect=lambda: self.catalogue):
            score = self.client.post("/api/score", json={
                "roleId": BACKEND, "profile": {}, "evidence": dump(self.evidence), "links": dump(self.links),
                "whatIf": [],
            })
        self.assertEqual(score.status_code, 200, score.text)
        self.assertEqual(data["current"]["readiness"], {"score": 21, "basis": "analysed"})
        self.assertEqual(score.json()["views"]["readiness"]["score"], 21)

    def test_carried_numbers_equal_readiness_v1_code(self):
        data = self.progression().json()
        for row in data["roles"]:
            resolved = next(r for r in listable_roles(self.catalogue, TODAY) if r.role.id == row["roleId"])
            ev = {e.id: e for e in self.evidence}
            carried_links = [CriterionLink(criterionId=c["criterionId"], evidenceId=i, quote=ev[i].quote)
                             for c in row["carriedCriteria"] for i in c["evidenceIds"]]
            views = compute_views(
                requirement_set=resolved.requirement_set, role_family=resolved.role.role_family,
                profile=CandidateProfile(), evidence=self.evidence, links=carried_links,
                confidence=compute_confidence(resolved.role, TODAY),
            )
            self.assertEqual(row["readiness"]["score"], views.readiness.score)
            self.assertEqual(row["topGap"], views.topGap.model_dump() if views.topGap else None)

    def test_unapproved_and_unlinked_items_carry_nothing(self):
        self.links = [link("testing", "cv-3"), link("python", "cv-3")]
        data = self.progression().json()
        for row in data["roles"]:
            self.assertEqual(row["carriedCriteria"], [])
            self.assertEqual(row["readiness"]["score"], 0)
        self.assertEqual(data["current"]["readiness"]["score"], 0)

    def test_unmatched_linkedin_item_carries_nothing(self):
        self.evidence = [item("li-1", "linkedin_pdf", matches=["missing"])]
        self.links = [link("python", "li-1")]
        data = self.progression().json()
        self.assertTrue(all(row["carriedCriteria"] == [] for row in data["roles"]))

    def test_only_checked_roles_are_listed(self):
        ids = [r["roleId"] for r in self.progression().json()["roles"]]
        for excluded in ("unverified-data", "outdated-data", "warning-data"):
            self.assertNotIn(excluded, ids)
        # GET /api/roles is unchanged and still lists every catalogue role.
        with patch.object(day1, "load_role_catalogue", side_effect=lambda: self.catalogue):
            roles = self.client.get("/api/roles").json()["roles"]
        self.assertEqual(len(roles), 6)

    def test_dev_fixtures_are_never_listed(self):
        self.catalogue = RoleCatalogue(roles=list(DEV_ROLES), requirement_sets=list(DEV_REQUIREMENT_SETS),
                                       fixtures=True)
        data = self.progression().json()
        self.assertEqual(data["roles"], [])
        self.assertTrue(data["fixtures"])

    def test_mandatory_target_criteria_never_receive_carried_evidence(self):
        sets = [rs.model_copy(deep=True) for rs in DEV_REQUIREMENT_SETS]
        data_set = next(rs for rs in sets if rs.role_id == DATA)
        data_set.criteria[0] = data_set.criteria[0].model_copy(update={"skills": ["python"]})
        self.catalogue = catalogue(replace_sets=sets)
        row = next(r for r in self.progression().json()["roles"] if r["roleId"] == DATA)
        self.assertNotIn("graduation-from", [c["criterionId"] for c in row["carriedCriteria"]])

    def test_from_criterion_is_best_level_then_earliest(self):
        sets = [rs.model_copy(deep=True) for rs in DEV_REQUIREMENT_SETS]
        data_set = next(rs for rs in sets if rs.role_id == DATA)
        data_set.criteria.append(Criterion(id="python-and-git", label="Python and Git", weight=1,
                                           skills=["python", "git"]))
        data_set.criteria.append(Criterion(id="python-and-sql", label="Python and SQL", weight=1,
                                           skills=["Python", " SQL "]))
        self.catalogue = catalogue(replace_sets=sets)
        row = next(r for r in self.progression().json()["roles"] if r["roleId"] == DATA)
        carried = {c["criterionId"]: c for c in row["carriedCriteria"]}
        # python (claimed) and git (claimed) tie → earlier source criterion, python.
        self.assertEqual(carried["python-and-git"]["fromCriterionId"], "python")
        self.assertEqual(carried["python-and-git"]["evidenceIds"], ["cv-1", "cv-2"])
        # sql (verified) beats python (claimed); tags are trimmed and case-folded.
        self.assertEqual(carried["python-and-sql"]["fromCriterionId"], "sql")
        self.assertEqual(carried["python-and-sql"]["bestTrustLevel"], "verified")
        self.assertEqual(carried["python-and-sql"]["sharedSkills"], ["sql"])

    def test_target_role_sets_goal_alignment(self):
        data = self.progression(targetRoleId=DATA).json()
        alignment = {r["roleId"]: r["goalAlignment"] for r in data["roles"]}
        self.assertEqual(alignment, {DATA: "toward_target", FRONTEND: "off_path"})
        self.assertEqual(data["targetRoleId"], DATA)

    def test_forged_inputs_are_rejected(self):
        forged = self.evidence[0].model_dump()
        forged["sourceType"] = "mentor_review"
        cases = {
            "evidence": self.body(evidence=[forged] + dump(self.evidence[1:])),
            "link for another role": self.body(links=[link("python", "cv-1", role_id=DATA).model_dump()]),
            "older version": self.body(links=[link("python", "cv-1", version=2).model_dump()]),
            "unsigned link": self.body(links=[{"criterionId": "python", "evidenceId": "gh-1", "quote": "x"}]),
        }
        for name, payload in cases.items():
            with self.subTest(name):
                response = self.client.post("/api/progression", json=payload)
                self.assertEqual(response.status_code, 422)
                self.assertEqual(response.json()["detail"], day1.UNVERIFIED_EVIDENCE)

    def test_unknown_roles_are_rejected(self):
        for payload in (self.body(currentRoleId="nope"), self.body(targetRoleId="nope")):
            response = self.client.post("/api/progression", json=payload)
            self.assertEqual(response.status_code, 422)
            self.assertEqual(response.json()["detail"], "Unknown role. Choose a role from the role list.")

    def test_missing_signing_key_is_503(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertEqual(self.progression().status_code, 503)

    def test_deterministic_and_fast(self):
        start = time.perf_counter()
        first = self.progression().json()
        self.assertLess(time.perf_counter() - start, 1.0)
        self.assertEqual(first, self.progression().json())


class OpportunitiesTests(Base):
    def test_goal_lens_get_orders_by_overlap(self):
        response = self.client.get("/api/opportunities", params={"lens": "goal", "targetRoleId": DATA})
        self.assertEqual(response.status_code, 200, response.text)
        data = response.json()
        self.assertEqual(data["rule"], "opportunities-v1")
        # frontend shares no tag with the data role and is left out; unchecked copies never appear.
        self.assertEqual([e["role"]["roleId"] for e in data["roles"]], [DATA, BACKEND])
        target, backend = data["roles"]
        self.assertTrue(target["isTarget"])
        self.assertEqual(target["overlap"], 6)
        self.assertEqual(backend["sharedSkills"], ["python", "sql"])
        self.assertEqual(backend["goalAlignment"], "off_path")
        self.assertIsNone(backend["fit"])
        self.assertEqual(backend["role"]["confidence"]["checkedOn"], "2026-11-10")

    def test_get_errors(self):
        cases = [
            ({"lens": "now"}, progression_route.NOW_NEEDS_EVIDENCE),
            ({"lens": "goal"}, progression_route.GOAL_NEEDS_TARGET),
            ({"lens": "goal", "targetRoleId": "nope"}, "Unknown role. Choose a role from the role list."),
            ({"lens": "later"}, None),
        ]
        for params, detail in cases:
            with self.subTest(params):
                response = self.client.get("/api/opportunities", params=params)
                self.assertEqual(response.status_code, 422)
                if detail:
                    self.assertEqual(response.json()["detail"], detail)

    def test_now_lens_post_ranks_by_fit(self):
        response = self.client.post("/api/opportunities", json=self.body(lens="now"))
        self.assertEqual(response.status_code, 200, response.text)
        entries = response.json()["roles"]
        # data carried fit 6/11 = 55; backend analysed fit 6/12 = 50; frontend carried 1/11 = 9.
        self.assertEqual([(e["role"]["roleId"], e["fit"]["score"], e["fit"]["basis"]) for e in entries],
                         [(DATA, 55, "carried"), (BACKEND, 50, "analysed"), (FRONTEND, 9, "carried")])
        self.assertTrue(entries[1]["isCurrent"])
        self.assertEqual(entries[1]["readiness"], {"score": 21, "basis": "analysed"})

    def test_now_lens_excludes_zero_fit(self):
        self.links = [link("python", "cv-1")]
        entries = self.client.post("/api/opportunities", json=self.body(lens="now")).json()["roles"]
        # data 3/11 → 27, backend 3/12 → 25; frontend has no python criterion → fit 0, left out.
        self.assertEqual([e["role"]["roleId"] for e in entries], [DATA, BACKEND])

    def test_goal_lens_post_keeps_goal_order_with_numbers(self):
        get = self.client.get("/api/opportunities", params={"lens": "goal", "targetRoleId": DATA}).json()
        post = self.client.post("/api/opportunities", json=self.body(lens="goal", targetRoleId=DATA)).json()
        self.assertEqual([e["role"]["roleId"] for e in post["roles"]], [e["role"]["roleId"] for e in get["roles"]])
        self.assertEqual(post["roles"][0]["readiness"], {"score": 27, "basis": "carried"})
        self.assertEqual(post["roles"][1]["readiness"], {"score": 21, "basis": "analysed"})

    def test_post_goal_needs_target_and_rejects_forgery(self):
        self.assertEqual(self.client.post("/api/opportunities", json=self.body(lens="goal")).status_code, 422)
        bad = self.body(lens="now", links=[link("python", "cv-1", role_id=DATA).model_dump()])
        response = self.client.post("/api/opportunities", json=bad)
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["detail"], day1.UNVERIFIED_EVIDENCE)


if __name__ == "__main__":
    unittest.main()
