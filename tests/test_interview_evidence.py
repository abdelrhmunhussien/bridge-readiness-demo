"""Interview answer -> signed `demonstrated` evidence (PROJECT_BRIEF.md "Trust layer contract").

Synthetic answers only (the labelled demo fixtures). The AI judge and linker are
mocked; no network and no key leave the process.
"""

import os
import unittest
from datetime import date
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

import routes.interview as interview_route
from models.evidence import EvidenceItem
from models.interview import CompetencyResult
from routes import analyze_readiness as app_module
from routes import day1
from routes.interview import get_demo_fallback, interview_evidence
from services import criterion_linking, usage
from services.evidence_signing import evidence_signature_valid
from services.interview.scenario import load_scenario

KEY = "test-signing-key-0123456789abcdef-0123"
STRONG = get_demo_fallback("strong")
QUOTE = "cut the booking steps from seven to three, and shipped it in six weeks"
REFLECTION = "I learned that the hard part was the handover, not the code"


def bands(evidence_band=4, reflection_band=3, quote=QUOTE):
    return [
        CompetencyResult(id="evidence_specificity", labelEn="Evidence and specificity", labelAr="x",
                         band=evidence_band, evidenceQuote=quote, why="Concrete result."),
        CompetencyResult(id="self_awareness", labelEn="Self-awareness and reflection", labelAr="x",
                         band=reflection_band, evidenceQuote=REFLECTION, why="Names a lesson."),
        CompetencyResult(id="english_fluency", labelEn="Clarity and structure", labelAr="x",
                         band=2, evidenceQuote="I led a four-person team", why="Meanders."),
    ]


class Base(unittest.TestCase):
    env = {"EVIDENCE_SIGNING_KEY": KEY, "BRIDGE_DEV_FIXTURES": "true"}

    def setUp(self):
        patcher = patch.dict(os.environ, self.env, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        criterion_linking.clear_link_cache()
        self.addCleanup(criterion_linking.clear_link_cache)
        clock = patch.object(day1, "current_date", return_value=date(2026, 11, 17))
        clock.start()
        self.addCleanup(clock.stop)
        self.client = TestClient(app_module.app)
        self.addCleanup(self.client.close)

    def analyze(self, competencies, judge="llm", payload=None):
        body = (payload or STRONG).model_dump(mode="json")
        with patch.object(interview_route, "judge_answer", new=AsyncMock(return_value=(competencies, judge))):
            response = self.client.post("/api/interview/analyze", json=body)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()


class InterviewEvidenceTests(Base):
    def test_content_scored_answer_proposes_signed_demonstrated_items(self):
        body = self.analyze(bands())
        self.assertEqual(body["evidenceStatus"], "proposed")
        # Band 4 and band 3 qualify; the band-2 competency does not.
        self.assertEqual([i["sourceRef"] for i in body["evidence"]], [
            "interview:tech_intern_panel/project_you_led/evidence_specificity",
            "interview:tech_intern_panel/project_you_led/self_awareness",
        ])
        for raw in body["evidence"]:
            self.assertEqual((raw["sourceType"], raw["trustLevel"], raw["userApproved"], raw["category"]),
                             ("recorded_answer", "demonstrated", False, "skill"))
            self.assertIn(raw["quote"], STRONG.transcript)
            self.assertNotEqual(raw["quote"], STRONG.transcript)  # an excerpt, never the whole answer
            self.assertTrue(evidence_signature_valid(EvidenceItem.model_validate(raw)))
        self.assertTrue(body["evidence"][0]["claim"].startswith("Evidence and specificity: band 4 of 4"))
        self.assertTrue(body["evidence"][0]["id"].startswith("interview-"))

    def test_heuristic_and_mixed_judgements_never_create_evidence(self):
        for judge in ("heuristic", "mixed"):
            body = self.analyze(bands(), judge=judge)
            self.assertEqual((body["evidence"], body["evidenceStatus"]), ([], "not_eligible"))

    def test_low_bands_are_not_eligible(self):
        body = self.analyze(bands(evidence_band=2, reflection_band=1))
        self.assertEqual((body["evidence"], body["evidenceStatus"]), ([], "not_eligible"))

    def test_quote_not_verbatim_in_transcript_is_dropped(self):
        scenario = load_scenario("tech_intern_panel")
        items, status = interview_evidence(
            scenario=scenario, question_id="project_you_led", transcript=STRONG.transcript,
            competencies=bands(quote="I reduced booking steps to three and shipped fast"), judge="llm",
        )
        self.assertEqual([i.sourceRef.rsplit("/", 1)[1] for i in items], ["self_awareness"])
        self.assertEqual(status, "proposed")
        # A single keyword is not a substantial quote either.
        items, status = interview_evidence(
            scenario=scenario, question_id="project_you_led", transcript=STRONG.transcript,
            competencies=bands(quote="shipped", reflection_band=1), judge="llm",
        )
        self.assertEqual((items, status), ([], "not_eligible"))

    def test_delivery_and_face_signals_never_change_evidence(self):
        calm = STRONG.model_copy(deep=True)
        rushed = STRONG.model_copy(deep=True)
        rushed.audio.pauseDurationsMs = [9_000, 9_000]
        rushed.audio.speechDurationMs = 10_000
        rushed.face.offCameraRatio = 0.95
        rushed.face.facePresentRatio = 0.1
        self.assertEqual(self.analyze(bands(), payload=calm)["evidence"],
                         self.analyze(bands(), payload=rushed)["evidence"])
        no_face = STRONG.model_copy(update={"face": None})
        self.assertEqual(self.analyze(bands(), payload=no_face)["evidenceStatus"], "proposed")

    def test_missing_signing_key_withholds_evidence_but_keeps_the_report(self):
        with patch.dict(os.environ, {}, clear=True):
            body = self.analyze(bands())
        self.assertEqual((body["evidence"], body["evidenceStatus"]), ([], "unavailable"))
        self.assertIn("overallBand", body)


class ReadinessThroughScoreTests(Base):
    """A reviewed interview answer raises Readiness through the unchanged /api/score."""

    def request(self, evidence):
        return {"roleId": "fixture-backend-intern",
                "profile": {"targetRoleFamily": "backend", "graduationYear": 2027},
                "evidence": [e.model_dump() for e in evidence]}

    def test_approved_interview_item_raises_readiness(self):
        raw = self.analyze(bands())["evidence"][0]
        item = EvidenceItem.model_validate(raw).model_copy(update={"userApproved": True})
        # The AI linker proposes a link; code keeps it only because the quote is in the item.
        linker = patch.object(criterion_linking, "call_structured", new_callable=AsyncMock, side_effect=[
            criterion_linking._Links.model_validate({"links": [
                {"criterionId": "team-project", "evidenceId": item.id, "quote": "shipped it in six weeks"},
            ]}),
            criterion_linking._Explanation(explanation="The team project is backed by practice."),
        ])
        linker.start()
        self.addCleanup(linker.stop)
        analyzed = self.client.post("/api/analyze", json=self.request([item]))
        self.assertEqual(analyzed.status_code, 200, analyzed.text)
        links = analyzed.json()["links"]
        self.assertEqual(len(links), 1)

        scored = self.client.post("/api/score", json=self.request([item]) | {"links": links, "whatIf": []})
        self.assertEqual(scored.status_code, 200, scored.text)
        views = scored.json()["views"]
        team = next(c for c in views["criteria"] if c["criterionId"] == "team-project")
        self.assertEqual((team["bestTrustLevel"], team["credit"]), ("demonstrated", 1.0))
        # team-project weight 2 of 12, demonstrated credit 1.0 -> round(16.67) = 17.
        self.assertEqual(views["readiness"]["score"], 17)

        # Not approved: the same signed item and link count for nothing.
        unapproved = item.model_copy(update={"userApproved": False})
        scored = self.client.post("/api/score", json=self.request([unapproved]) | {"links": links, "whatIf": []})
        self.assertEqual(scored.json()["views"]["readiness"]["score"], 0)

        # Tampering with the band in the claim breaks the signature: 422.
        forged = item.model_copy(update={"claim": item.claim.replace("band 4", "band 5")})
        scored = self.client.post("/api/score", json=self.request([forged]) | {"links": links, "whatIf": []})
        self.assertEqual(scored.status_code, 422)


if __name__ == "__main__":
    unittest.main()
