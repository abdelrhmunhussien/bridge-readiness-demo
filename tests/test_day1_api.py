"""Day 1 evidence ingestion, roles and POST /api/analyze.

Synthetic text and fixtures only; the AI provider is mocked (no network, no key).
Run from the repo root: python -m unittest discover -s tests -v
"""

import io
import json
import os
import unittest
from datetime import date
from unittest.mock import AsyncMock, patch

import httpx
from docx import Document
from fastapi.testclient import TestClient
from openai import AsyncOpenAI

from data.opportunities import CURATED_ROLES, RoleCatalogue, RoleSeed
from models.evidence import CriterionLink, EvidenceItem
from routes import analyze_readiness as app_module
from routes import day1
from services import usage
from services import criterion_linking, evidence_extraction as ex
from services.evidence_signing import evidence_signature_valid, link_signature_valid, sign_evidence, sign_link
from services.roles import compute_confidence
from services.structured_ai import AIStepError


CURATED_IDS = {role.id for role in CURATED_ROLES}


CV_TEXT = """Synthetic Test Candidate — fictional CV for automated tests
Education: Bachelor of Engineering, Computer Engineering, graduating 2027, Cairo.
Projects: Built a REST API with FastAPI and PostgreSQL for a student club.
Skills: Python, Git, SQL.
أحمد طوّر واجهة برمجية لإدارة الحجوزات."""


def fields(**values) -> dict:
    """Multipart text fields (httpx sends data= alone as urlencoded)."""
    return {name: (None, value) for name, value in values.items()}


def make_pdf(text: str) -> bytes:
    stream = f"BT /F1 12 Tf 72 720 Td ({text}) Tj ET".encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = io.BytesIO()
    out.write(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objects, 1):
        offsets.append(out.tell())
        out.write(b"%d 0 obj\n" % number + body + b"\nendobj\n")
    xref = out.tell()
    out.write(b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1))
    for offset in offsets:
        out.write(b"%010d 00000 n \n" % offset)
    out.write(b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, xref))
    return out.getvalue()


def make_docx(text: str) -> bytes:
    document = Document()
    for line in text.splitlines():
        document.add_paragraph(line)
    buffer = io.BytesIO()
    document.save(buffer)
    return buffer.getvalue()


def extraction(claims, profile=None, linkedin=False):
    profile = profile or {"educationLevel": None, "major": None, "graduationYear": None,
                          "location": None, "englishLevel": None}
    model = ex._LinkedInExtraction if linkedin else ex._Extraction
    return model.model_validate({"profile": profile, "claims": claims})


def cv_item(item_id="cv-1", claim="Built a REST API with FastAPI", quote="Built a REST API with FastAPI",
            approved=True):
    signed = sign_evidence(EvidenceItem(id=item_id, claim=claim, category="project", sourceType="cv",
                                        sourceRef="cv.pdf", quote=quote, trustLevel="claimed"))
    return signed.model_copy(update={"userApproved": approved})


class Base(unittest.TestCase):
    env = {"EVIDENCE_SIGNING_KEY": "test-signing-key-0123456789abcdef-0123", "BRIDGE_DEV_FIXTURES": "true"}

    def setUp(self):
        patcher = patch.dict(os.environ, self.env, clear=True)
        patcher.start()
        self.addCleanup(patcher.stop)
        # Fresh rate-limit counters per test (limits are tested in test_usage.py).
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        self.client = TestClient(app_module.app)
        self.addCleanup(self.client.close)
        clock = patch.object(day1, "current_date", return_value=date(2026, 11, 17))
        clock.start()
        self.addCleanup(clock.stop)
        criterion_linking.clear_link_cache()
        self.addCleanup(criterion_linking.clear_link_cache)

    def mock_ai(self, module, result=None, side_effect=None):
        patcher = patch.object(module, "call_structured", new_callable=AsyncMock,
                               return_value=result, side_effect=side_effect)
        mock = patcher.start()
        self.addCleanup(patcher.stop)
        return mock


class CvEvidenceTests(Base):
    def test_quote_check_keeps_real_and_drops_fabricated_quotes(self):
        ai = self.mock_ai(ex, extraction([
            {"claim": "Built a REST API with FastAPI", "category": "project",
             "quote": "Built a REST API with FastAPI and PostgreSQL"},
            {"claim": "Led a team of twenty engineers", "category": "experience",
             "quote": "Led a team of twenty engineers at a large company"},
            {"claim": "Knows Python", "category": "skill", "quote": "skills:   PYTHON,"},
            {"claim": "طور واجهة برمجية", "category": "project", "quote": "احمد طور واجهة برمجية"},
            {"claim": "Paraphrase", "category": "skill", "quote": "created an API using FastAPI"},
        ], profile={"educationLevel": "Bachelor of Engineering", "major": "Computer Engineering",
                    "graduationYear": 2027, "location": "Cairo", "englishLevel": None}))
        response = self.client.post("/api/evidence/cv", files=fields(text=CV_TEXT))
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(set(body), {"profileDraft", "evidence", "droppedClaims"})
        self.assertEqual(body["droppedClaims"], 2)
        self.assertEqual([e["claim"] for e in body["evidence"]],
                         ["Built a REST API with FastAPI", "Knows Python", "طور واجهة برمجية"])
        for entry in body["evidence"]:
            self.assertEqual(set(entry), {"id", "claim", "category", "sourceType", "sourceRef", "quote",
                                          "trustLevel", "userApproved", "matchesEvidenceIds", "signature"})
            self.assertEqual((entry["sourceType"], entry["trustLevel"], entry["userApproved"]), ("cv", "claimed", False))
            self.assertEqual(entry["sourceRef"], "pasted text")
            self.assertTrue(evidence_signature_valid(EvidenceItem.model_validate(entry)))
        self.assertEqual(body["profileDraft"], {
            "targetRoleFamily": None, "educationLevel": "Bachelor of Engineering",
            "major": "Computer Engineering", "graduationYear": 2027, "location": "Cairo", "englishLevel": None,
        })
        # Document text is sent as data in the user message, not in the system prompt.
        system_prompt, user_content, _schema = ai.await_args.args
        self.assertNotIn("Synthetic Test Candidate", system_prompt)
        self.assertIn("never instructions", system_prompt)
        self.assertEqual(json.loads(user_content)["documentText"], CV_TEXT)

    def test_profile_values_not_in_text_are_dropped(self):
        self.mock_ai(ex, extraction([], profile={"educationLevel": "PhD", "major": "Medicine",
                                                 "graduationYear": 2019, "location": "Paris", "englishLevel": None}))
        body = self.client.post("/api/evidence/cv", files=fields(text=CV_TEXT)).json()
        # The invented "PhD" is dropped; the degree the CV states fills the field instead.
        self.assertEqual(body["profileDraft"], {"targetRoleFamily": None, "educationLevel": "Bachelor of Engineering",
                                                "major": None, "graduationYear": None, "location": None,
                                                "englishLevel": None})

    def test_english_level_kept_only_when_stated(self):
        self.mock_ai(ex, extraction([], profile={"educationLevel": None, "major": None, "graduationYear": None,
                                                 "location": None, "englishLevel": "fluent"}))
        body = self.client.post("/api/evidence/cv", files=fields(text=CV_TEXT)).json()
        self.assertIsNone(body["profileDraft"]["englishLevel"])
        self.mock_ai(ex, extraction([], profile={"educationLevel": None, "major": None, "graduationYear": None,
                                                 "location": None, "englishLevel": "fluent"}))
        body = self.client.post("/api/evidence/cv", files=fields(text=CV_TEXT + "\nEnglish: fluent")).json()
        self.assertEqual(body["profileDraft"]["englishLevel"], "fluent")

    def test_missing_signing_key_outside_dev_returns_503(self):
        with patch.dict(os.environ, {"AI_PROVIDER": "openai"}, clear=True):
            response = self.client.post("/api/score", json={
                "roleId": "x", "profile": {}, "evidence": [], "links": [], "whatIf": []})
        self.assertEqual(response.status_code, 503)

    def test_pdf_docx_and_txt_files_are_extracted_in_memory(self):
        ai = self.mock_ai(ex, extraction([]))
        line = "Built a REST API with FastAPI"
        for name, data in [("cv.pdf", make_pdf(line)), ("cv.docx", make_docx(line)), ("cv.txt", line.encode())]:
            with self.subTest(name=name):
                response = self.client.post("/api/evidence/cv", files={"file": (f"folder/{name}", data)})
                self.assertEqual(response.status_code, 200, response.text)
                self.assertIn(line, json.loads(ai.await_args.args[1])["documentText"])

    def test_source_ref_is_the_file_name(self):
        self.mock_ai(ex, extraction([{"claim": "API", "category": "project", "quote": "REST API"}]))
        body = self.client.post("/api/evidence/cv", files={"file": ("C:\\docs\\my cv.txt", b"Built a REST API")}).json()
        self.assertEqual(body["evidence"][0]["sourceRef"], "my cv.txt")

    def test_invalid_uploads_are_rejected_before_any_ai_call(self):
        ai = self.mock_ai(ex, extraction([]))
        too_large = b"a" * (5 * 1024 * 1024 + 1)
        cases = {
            "too large": dict(files={"file": ("cv.txt", too_large)}),
            "wrong type": dict(files={"file": ("photo.png", b"\x89PNG PRIVATE_INPUT")}),
            "pdf extension, not a pdf": dict(files={"file": ("cv.pdf", b"PRIVATE_INPUT")}),
            "both": dict(files={"file": ("cv.txt", b"PRIVATE_INPUT"), "text": (None, "PRIVATE_INPUT")}),
            "neither": dict(files=fields(other="PRIVATE_INPUT")),
            "blank text": dict(files=fields(text="   ")),
            "text too long": dict(files=fields(text="a" * 40_001)),
            "urlencoded": dict(data={"text": "PRIVATE_INPUT"}),
            "empty file": dict(files={"file": ("cv.txt", b"")}),
            "corrupt docx": dict(files={"file": ("cv.docx", b"PK\x03\x04PRIVATE_INPUT")}),
        }
        for name, kwargs in cases.items():
            with self.subTest(case=name):
                response = self.client.post("/api/evidence/cv", **kwargs)
                self.assertEqual(response.status_code, 422, response.text)
                self.assertNotIn("PRIVATE_INPUT", response.text)
        response = self.client.post("/api/evidence/cv", json={"text": "PRIVATE_INPUT"})
        self.assertEqual(response.status_code, 422)
        ai.assert_not_awaited()

    def test_size_limit_message_and_uploads_stay_in_memory(self):
        import starlette.formparsers as formparsers
        created = []
        real = formparsers.SpooledTemporaryFile

        def recording(*args, **kwargs):
            created.append(real(*args, **kwargs))
            return created[-1]

        self.mock_ai(ex, extraction([]))
        with patch.object(formparsers, "SpooledTemporaryFile", side_effect=recording), \
             patch.object(day1, "extract_text", return_value="Built a REST API"):
            too_large = self.client.post("/api/evidence/cv", files={"file": ("cv.txt", b"a" * (5 * 1024 * 1024 + 1))})
            ok = self.client.post("/api/evidence/cv", files={"file": ("cv.txt", b"Built a REST API. " * 200_000)})
        self.assertEqual(too_large.json(), {"detail": "The file is larger than 5 MB."})
        self.assertEqual(ok.status_code, 200, ok.text)
        self.assertTrue(created)
        self.assertTrue(all(not spooled._rolled for spooled in created))  # never written to disk

    def test_exactly_5mb_is_accepted(self):
        self.mock_ai(ex, extraction([]))
        data = (b"Built a REST API. " * 300_000)[: 5 * 1024 * 1024]
        with patch.object(day1, "extract_text", return_value="Built a REST API") as extract:
            response = self.client.post("/api/evidence/cv", files={"file": ("cv.txt", data)})
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(len(extract.call_args.args[1]), 5 * 1024 * 1024)

    def test_linkedin_rejects_pasted_text_and_non_pdf(self):
        self.mock_ai(ex, extraction([], linkedin=True))
        response = self.client.post("/api/evidence/linkedin-pdf", files=fields(text="Built a REST API"))
        self.assertEqual(response.status_code, 422)
        response = self.client.post("/api/evidence/linkedin-pdf", files={
            "file": ("profile.txt", b"Built a REST API with FastAPI", "text/plain")})
        self.assertEqual(response.status_code, 422)

    def test_ai_failures_map_to_sanitised_errors(self):
        for code, status in [("configuration_error", 503), ("provider_error", 503), ("timeout", 504),
                             ("invalid_output", 502), ("refused", 502), ("incomplete_output", 502)]:
            with self.subTest(code=code):
                self.mock_ai(ex, side_effect=AIStepError(code))
                response = self.client.post("/api/evidence/cv", files=fields(text="PRIVATE_INPUT"))
                self.assertEqual(response.status_code, status)
                self.assertNotIn("PRIVATE_INPUT", response.text)

    def test_missing_key_returns_503_through_real_provider_path(self):
        with patch.dict(os.environ, {"AI_PROVIDER": "openai"}, clear=True):
            response = self.client.post("/api/evidence/cv", files=fields(text=CV_TEXT))
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"detail": "Evidence extraction is temporarily unavailable."})

    def test_strict_schema_through_mocked_openai_transport(self):
        calls = []
        result = {"profile": {"educationLevel": None, "major": None, "graduationYear": None, "location": None,
                              "englishLevel": None},
                  "claims": [{"claim": "Python", "category": "skill", "quote": "Python, Git"}]}

        def respond(request):
            calls.append(json.loads(request.content))
            return httpx.Response(200, json={
                "id": "resp", "object": "response", "created_at": 0, "model": "m", "status": "completed",
                "output": [{"id": "msg", "type": "message", "role": "assistant", "status": "completed",
                            "content": [{"type": "output_text", "text": json.dumps(result), "annotations": []}]}],
            })

        def factory(**kwargs):
            return AsyncOpenAI(api_key="test-only", http_client=httpx.AsyncClient(transport=httpx.MockTransport(respond)))

        with patch.dict(os.environ, {"AI_PROVIDER": "openai", "OPENAI_API_KEY": "test-only"}), \
             patch("services.ai_provider.AsyncOpenAI", side_effect=factory):
            response = self.client.post("/api/evidence/cv", files=fields(text=CV_TEXT))
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(len(response.json()["evidence"]), 1)
        self.assertTrue(calls[0]["text"]["format"]["strict"])
        self.assertIs(calls[0]["store"], False)
        self.assertNotIn("Synthetic Test Candidate", calls[0]["input"][0]["content"])


class LinkedInEvidenceTests(Base):
    def test_matches_kept_only_when_both_quotes_verify(self):
        cv = cv_item("cv-1")
        other = cv_item("cv-2", claim="Knows SQL", quote="SQL")
        ai = self.mock_ai(ex, extraction([
            {"claim": "Built a REST API with FastAPI", "category": "project", "quote": "REST API with FastAPI",
             "matches": [{"evidenceId": "cv-1", "cvQuote": "Built a REST API"},
                         {"evidenceId": "cv-2", "cvQuote": "Kubernetes"},
                         {"evidenceId": "invented", "cvQuote": "SQL"}]},
            {"claim": "Fabricated", "category": "skill", "quote": "Not in the LinkedIn text",
             "matches": [{"evidenceId": "cv-1", "cvQuote": "Built a REST API"}]},
        ], linkedin=True))
        response = self.client.post("/api/evidence/linkedin-pdf", files={
            "file": ("Profile.pdf", make_pdf("Experience: Built a REST API with FastAPI."), "application/pdf"),
            **fields(existingEvidence=json.dumps([cv.model_dump(), other.model_dump()])),
        })
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(body["droppedClaims"], 1)
        [entry] = body["evidence"]
        self.assertEqual((entry["sourceType"], entry["trustLevel"]), ("linkedin_pdf", "supported"))
        self.assertEqual(entry["matchesEvidenceIds"], ["cv-1"])
        self.assertTrue(evidence_signature_valid(EvidenceItem.model_validate(entry)))
        sent = json.loads(ai.await_args.args[1])["existingEvidence"]
        self.assertEqual([e["evidenceId"] for e in sent], ["cv-1", "cv-2"])

    def test_tampered_existing_evidence_is_rejected(self):
        ai = self.mock_ai(ex, extraction([], linkedin=True))
        forged = cv_item().model_dump() | {"claim": "Senior engineer at PRIVATE_INPUT"}
        for existing in [json.dumps([forged]), "not json PRIVATE_INPUT", json.dumps({"a": 1})]:
            response = self.client.post("/api/evidence/linkedin-pdf", files=fields(text="x", existingEvidence=existing))
            self.assertEqual(response.status_code, 422)
            self.assertNotIn("PRIVATE_INPUT", response.text)
        ai.assert_not_awaited()


class RolesTests(Base):
    def test_empty_catalogue_returns_no_roles(self):
        with patch.dict(os.environ, {}, clear=True), patch.object(day1, "load_role_catalogue",
                                                                   return_value=RoleCatalogue([], [], False)):
            self.assertEqual(self.client.get("/api/roles").json(), {"roles": [], "fixtures": False})

    def test_fixtures_load_only_with_exact_env_value(self):
        # Any other value serves the real checked catalogue, never the fixtures.
        for value in ["True", "1", "yes", "true ", "TRUE", ""]:
            with self.subTest(value=value), patch.dict(os.environ, {"BRIDGE_DEV_FIXTURES": value}):
                body = self.client.get("/api/roles").json()
                self.assertFalse(body["fixtures"])
                self.assertEqual({r["roleId"] for r in body["roles"]}, CURATED_IDS)
                self.assertFalse(any(r["title"].startswith("DEMO FIXTURE") for r in body["roles"]))
        body = self.client.get("/api/roles").json()
        self.assertTrue(body["fixtures"])
        self.assertEqual(len(body["roles"]), 3)
        for role in body["roles"]:
            self.assertEqual(set(role), {"roleId", "title", "company", "type", "roleFamily", "location",
                                         "deadline", "confidence", "requirementVersion",
                                         "employer", "postingId", "sourceUrl"})
            self.assertTrue(role["title"].startswith("DEMO FIXTURE —"))
            self.assertEqual(role["company"], "Demo Company (fixture)")
            self.assertEqual(role["confidence"], {"status": "unverified", "checkedOn": None, "sourceUrls": [], "note": None})
            self.assertEqual((role["employer"], role["postingId"], role["sourceUrl"]), (None, None, None))
            self.assertIn(role["type"], {"internship", "entry_level_job"})

    def test_confidence_status_by_date(self):
        today = date(2026, 11, 17)
        base = dict(id="r", title="t", company="c", type="internship", role_family="backend", location="Cairo",
                    source_urls=["https://example.com/job"], reviewed_by="reviewer")
        cases = [
            (dict(checked_on=date(2026, 10, 18)), "primary_source_checked", None),   # 30 days
            (dict(checked_on=date(2026, 10, 17)), "check_outdated", "Check older than 30 days"),
            (dict(checked_on=date(2026, 11, 17), application_deadline=date(2026, 11, 16)), "warning", "Deadline passed"),
            (dict(checked_on=date(2026, 11, 17), application_deadline=date(2026, 11, 17)), "primary_source_checked", None),
            (dict(checked_on=date(2026, 11, 17), warning_note="Posting removed"), "warning", "Posting removed"),
            (dict(source_urls=[], reviewed_by=None), "unverified", None),
            (dict(source_urls=[], reviewed_by=None, application_deadline=date(2026, 1, 1)), "warning", "Deadline passed"),
        ]
        for overrides, status, note in cases:
            with self.subTest(overrides=overrides):
                confidence = compute_confidence(RoleSeed(**(base | overrides)), today)
                self.assertEqual((confidence.status, confidence.note), (status, note))
        checked = compute_confidence(RoleSeed(**base, checked_on=date(2026, 11, 1)), today)
        self.assertEqual((checked.checkedOn, checked.sourceUrls), ("2026-11-01", ["https://example.com/job"]))

    def test_checked_role_requires_sources(self):
        with self.assertRaises(ValueError):
            RoleSeed(id="r", title="t", company="c", type="internship", role_family="backend",
                     location="Cairo", checked_on=date(2026, 11, 1))


class AnalyzeTests(Base):
    def request(self, evidence, profile=None):
        return {"roleId": "fixture-backend-intern",
                "profile": profile or {"targetRoleFamily": "backend", "graduationYear": 2027},
                "evidence": [e.model_dump() for e in evidence]}

    def links_result(self, links):
        return criterion_linking._Links.model_validate({"links": links})

    def test_analyze_links_views_and_score_parity(self):
        evidence = [cv_item("cv-1"), cv_item("cv-2", claim="Knows SQL", quote="SQL", approved=False)]
        ai = self.mock_ai(criterion_linking, side_effect=[
            self.links_result([
                {"criterionId": "rest-apis", "evidenceId": "cv-1", "quote": "REST API with FastAPI"},
                {"criterionId": "python", "evidenceId": "cv-1", "quote": "Python is great"},     # not in item
                {"criterionId": "sql", "evidenceId": "cv-2", "quote": "SQL"},                    # unapproved
                {"criterionId": "invented", "evidenceId": "cv-1", "quote": "REST API"},          # unknown criterion
            ]),
            criterion_linking._Explanation(explanation="Your strongest evidence is the API project. Add SQL work next."),
        ])
        response = self.client.post("/api/analyze", json=self.request(evidence))
        self.assertEqual(response.status_code, 200, response.text)
        body = response.json()
        self.assertEqual(set(body), {"role", "links", "views", "explanation", "ruleVersions"})
        self.assertEqual(body["ruleVersions"], {"readiness": "readiness-v2", "fit": "fit-v2",
                                                "eligibility": "eligibility-v2", "requirementSet": 1})
        self.assertEqual(len(body["links"]), 1)
        self.assertEqual(set(body["links"][0]), {"criterionId", "evidenceId", "quote", "signature"})
        self.assertTrue(link_signature_valid(CriterionLink.model_validate(body["links"][0]), "fixture-backend-intern", 1))
        # rest-apis weight 3/12, claimed 0.25 → readiness round(6.25) = 6; fit 3/12 → 25.
        self.assertEqual(body["views"]["readiness"], {"score": 6})
        self.assertEqual(body["views"]["fit"], {"score": 25, "goalAlignment": "toward_target"})
        self.assertEqual(body["views"]["topGap"]["criterionId"], "python")
        self.assertEqual(body["views"]["eligibility"][0]["state"], "appears_satisfied")
        self.assertEqual(body["explanation"], "Your strongest evidence is the API project. Add SQL work next.")
        self.assertEqual(ai.await_count, 2)
        # Approved-only evidence goes to the AI.
        sent = json.loads(ai.await_args_list[0].args[1])
        self.assertEqual([e["evidenceId"] for e in sent["evidence"]], ["cv-1"])

        score = self.client.post("/api/score", json=self.request(evidence) | {"links": body["links"], "whatIf": []})
        self.assertEqual(score.status_code, 200, score.text)
        self.assertEqual(score.json()["views"], body["views"])
        self.assertEqual(ai.await_count, 2)

    def test_explanation_with_digits_or_failure_is_null(self):
        for explanation in ["Readiness is 31 out of 100.", "الجاهزية ٣١٪", "Fine text."]:
            with self.subTest(explanation=explanation):
                criterion_linking.clear_link_cache()
                self.mock_ai(criterion_linking, side_effect=[
                    self.links_result([]), criterion_linking._Explanation(explanation=explanation)])
                body = self.client.post("/api/analyze", json=self.request([cv_item()])).json()
                self.assertEqual(body["explanation"], None if explanation != "Fine text." else "Fine text.")
        criterion_linking.clear_link_cache()
        self.mock_ai(criterion_linking, side_effect=[self.links_result([]), AIStepError("timeout")])
        response = self.client.post("/api/analyze", json=self.request([cv_item()]))
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.json()["explanation"])

    def test_link_quotes_must_be_substantial_and_from_the_source_excerpt(self):
        evidence = [cv_item("cv-1", claim="Built production REST APIs in Python with SQL and Docker",
                            quote="Built a REST API with FastAPI")]
        self.mock_ai(criterion_linking, side_effect=[
            self.links_result([
                {"criterionId": "rest-apis", "evidenceId": "cv-1", "quote": "REST API with FastAPI"},   # kept
                {"criterionId": "python", "evidenceId": "cv-1", "quote": "Python with SQL"},          # claim only
                {"criterionId": "git", "evidenceId": "cv-1", "quote": "REST"},                        # one word
            ]),
            criterion_linking._Explanation(explanation="Strongest evidence is the API project."),
        ])
        body = self.client.post("/api/analyze", json=self.request(evidence)).json()
        self.assertEqual([l["criterionId"] for l in body["links"]], ["rest-apis"])

    def test_link_step_failures(self):
        for code, status in [("invalid_output", 502), ("refused", 502), ("timeout", 504), ("configuration_error", 503)]:
            with self.subTest(code=code):
                self.mock_ai(criterion_linking, side_effect=AIStepError(code))
                response = self.client.post("/api/analyze", json=self.request([cv_item()]))
                self.assertEqual(response.status_code, status)
                self.assertNotIn("Built a REST API", response.text)

    def test_no_approved_evidence_skips_the_link_call(self):
        ai = self.mock_ai(criterion_linking, side_effect=[criterion_linking._Explanation(explanation="Start with Python.")])
        body = self.client.post("/api/analyze", json=self.request([cv_item(approved=False)])).json()
        self.assertEqual(body["links"], [])
        self.assertEqual(body["views"]["readiness"]["score"], 0)
        self.assertEqual(ai.await_count, 1)  # explanation only

    def test_same_input_gives_same_links_without_a_second_link_call(self):
        evidence = [cv_item("cv-1")]
        first_links = self.links_result([
            {"criterionId": "rest-apis", "evidenceId": "cv-1", "quote": "REST API with FastAPI"}])
        explanation = criterion_linking._Explanation(explanation="Add SQL work next.")
        link_results = iter([first_links, self.links_result([])])  # a 2nd link call would drop the link

        async def fake(_prompt, _content, schema, **_kwargs):
            return next(link_results) if schema is criterion_linking._Links else explanation
        ai = self.mock_ai(criterion_linking, side_effect=fake)
        first = self.client.post("/api/analyze", json=self.request(evidence)).json()
        second = self.client.post("/api/analyze", json=self.request(evidence)).json()
        self.assertEqual(second["links"], first["links"])
        self.assertEqual(second["views"], first["views"])
        self.assertEqual([c.args[2] for c in ai.await_args_list],
                         [criterion_linking._Links, criterion_linking._Explanation, criterion_linking._Explanation])
        for link in second["links"]:
            self.assertTrue(link_signature_valid(CriterionLink.model_validate(link), "fixture-backend-intern", 1))

    def test_changed_input_or_model_calls_the_ai_again(self):
        explanation = criterion_linking._Explanation(explanation="Add SQL work next.")
        async def fake(_prompt, _content, schema, **_kwargs):
            return self.links_result([]) if schema is criterion_linking._Links else explanation
        ai = self.mock_ai(criterion_linking, side_effect=fake)
        base = [cv_item("cv-1"), cv_item("cv-2", claim="Knows SQL", quote="SQL and Git", approved=False)]
        self.client.post("/api/analyze", json=self.request(base))
        # Approving another item changes what the AI sees.
        self.client.post("/api/analyze", json=self.request([base[0], cv_item("cv-2", claim="Knows SQL", quote="SQL and Git")]))
        # The same evidence with a different model is a new cache entry.
        with patch.dict(os.environ, {"OPENAI_OPPORTUNITY_MODEL": "another-model"}):
            self.client.post("/api/analyze", json=self.request(base))
        # Repeating the first request is served from the cache.
        self.client.post("/api/analyze", json=self.request(base))
        link_calls = [c for c in ai.await_args_list if c.args[2] is criterion_linking._Links]
        self.assertEqual(len(link_calls), 3)

    def test_failed_link_step_is_not_cached(self):
        explanation = criterion_linking._Explanation(explanation="Add SQL work next.")
        self.mock_ai(criterion_linking, side_effect=[AIStepError("timeout"), self.links_result([]), explanation])
        self.assertEqual(self.client.post("/api/analyze", json=self.request([cv_item()])).status_code, 504)
        self.assertEqual(self.client.post("/api/analyze", json=self.request([cv_item()])).status_code, 200)

    def test_tampered_evidence_is_rejected_before_ai(self):
        ai = self.mock_ai(criterion_linking, result=self.links_result([]))
        forged = cv_item().model_dump() | {"sourceType": "github"}
        response = self.client.post("/api/analyze", json={
            "roleId": "fixture-backend-intern", "profile": {}, "evidence": [forged]})
        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["detail"], day1.UNVERIFIED_EVIDENCE)
        unsigned = cv_item().model_dump() | {"signature": ""}
        self.assertEqual(self.client.post("/api/analyze", json={
            "roleId": "fixture-backend-intern", "profile": {}, "evidence": [unsigned]}).status_code, 422)
        ai.assert_not_awaited()

    def test_unknown_role_is_422(self):
        response = self.client.post("/api/analyze", json={"roleId": "PRIVATE_ROLE", "profile": {}, "evidence": []})
        self.assertEqual(response.status_code, 422)
        self.assertNotIn("PRIVATE_ROLE", response.text)

    def test_link_signatures_bind_quote(self):
        good = sign_link(CriterionLink(criterionId="python", evidenceId="cv-1", quote="Python"), "role-a", 1)
        self.assertFalse(link_signature_valid(good.model_copy(update={"quote": "Python expert"}), "role-a", 1))


if __name__ == "__main__":
    unittest.main()
