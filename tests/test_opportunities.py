"""Trust-layer tests: verified-only public data and human promotion guards."""

import unittest
from datetime import date, datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi.testclient import TestClient
from pydantic import ValidationError

from data import opportunities as curated
from data.curation import (
    CandidateError, OpportunityCandidate, build_verified_seed, load_candidates,
    render_seed, save_candidates, stage_candidate,
)
from data.opportunities import OpportunitySeed
from models.schemas import Documents, Opportunity, StudentProfile
from routes import analyze_readiness as route
from services.scoring import calculate_score


def make_opportunity() -> Opportunity:
    return Opportunity(
        title="Test Fellowship",
        type="fellowship",
        description="A test-only fellowship used to exercise the trust layer.",
        fieldTags=["testing"],
        requiredDocuments=["cv"],
        selectionCriteria=["motivation"],
        minimumRequirements=["undergraduate"],
        niceToHave=["research"],
        language="en",
    )


def make_seed(
    *,
    seed_id: str = "test-fellowship-2027",
    status: str = "verified",
    deadline: datetime | None = datetime(2027, 1, 15, 23, 59, tzinfo=timezone.utc),
) -> OpportunitySeed:
    return OpportunitySeed(
        id=seed_id,
        opportunity=make_opportunity(),
        provider="Test Provider",
        intake="2027",
        source_urls=["https://example.org/program"],
        arabic_source_urls=["https://example.org/ar/program"],
        source_type="official_page",
        source_checked_at=datetime(2026, 11, 17, 12, 0, tzinfo=timezone.utc),
        verified_on=date(2026, 11, 17),
        verified_by="Test Provider",
        reviewed_by="Test Reviewer",
        application_status="open",
        application_deadline=deadline,
        deadline_timezone="UTC" if deadline else None,
        verification_notes="Checked the official program page.",
        verification_status=status,
    )


class OpportunityListingTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(route.app)
        self.addCleanup(self.client.close)

    def test_endpoint_is_empty_until_human_verification(self):
        with patch.object(curated, "CURATED_OPPORTUNITIES", []):
            response = self.client.get("/api/opportunities")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"opportunities": []})

    def test_endpoint_returns_only_verified_seeds_and_hides_internal_fields(self):
        verified = make_seed()
        needs_recheck = make_seed(seed_id="draft-fellowship-2027", status="needs_recheck")
        with patch.object(curated, "CURATED_OPPORTUNITIES", [verified, needs_recheck]):
            response = self.client.get("/api/opportunities")
        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(len(body["opportunities"]), 1)
        item = body["opportunities"][0]
        self.assertEqual(item["id"], "test-fellowship-2027")
        self.assertEqual(item["provider"], "Test Provider")
        self.assertEqual(item["verifiedBy"], "Test Provider")
        self.assertEqual(item["sourceUrls"], ["https://example.org/program"])
        self.assertEqual(item["arabicSourceUrls"], ["https://example.org/ar/program"])
        self.assertNotIn("reviewedBy", item)
        self.assertNotIn("verificationNotes", item)
        self.assertNotIn("sourceType", item)

    def test_deadline_requires_offset_and_named_timezone(self):
        with self.assertRaises(ValidationError):
            make_seed(deadline=datetime(2027, 1, 15, 23, 59))
        with self.assertRaises(ValidationError):
            OpportunitySeed(
                **{
                    **make_seed().model_dump(),
                    "application_deadline": datetime(2027, 1, 15, 23, 59, tzinfo=timezone.utc),
                    "deadline_timezone": "",
                }
            )
        with self.assertRaises(ValidationError):
            OpportunitySeed(
                **{
                    **make_seed().model_dump(),
                    "verified_by": " ",
                }
            )
        with self.assertRaises(ValidationError):
            OpportunitySeed(
                **{
                    **make_seed().model_dump(),
                    "source_checked_at": datetime(2026, 11, 17, 12, 0),
                }
            )


class PromotedDatasetTests(unittest.TestCase):
    def test_project_owner_starter_batch_is_complete_and_publicly_safe(self):
        seeds = curated.CURATED_OPPORTUNITIES
        self.assertEqual(len(seeds), 15)
        self.assertTrue(all(seed.verification_status == "verified" for seed in seeds))
        self.assertTrue(all(seed.reviewed_by == "Project owner (self-reviewed)" for seed in seeds))
        self.assertTrue(all(seed.verified_by == seed.provider for seed in seeds))
        self.assertEqual(sum(bool(seed.arabic_source_urls) for seed in seeds), 3)
        self.assertEqual(
            sum(seed.opportunity.type == "part_time_job" for seed in seeds), 2,
        )
        for seed in seeds:
            if seed.opportunity.type in {"full_time_job", "part_time_job"}:
                self.assertTrue(seed.opportunity.requiredSkills, seed.id)
                self.assertTrue(seed.opportunity.responsibilities, seed.id)
                self.assertTrue(seed.opportunity.location, seed.id)

    def test_live_listing_matches_promoted_seeds_without_internal_review_data(self):
        client = TestClient(route.app)
        self.addCleanup(client.close)
        response = client.get("/api/opportunities")
        self.assertEqual(response.status_code, 200)
        items = response.json()["opportunities"]
        self.assertEqual(len(items), len(curated.CURATED_OPPORTUNITIES))
        self.assertTrue(items)
        self.assertTrue(all(item["verifiedBy"] == item["provider"] for item in items))
        self.assertTrue(all("reviewedBy" not in item for item in items))
        self.assertTrue(all("verificationNotes" not in item for item in items))


class CurationTests(unittest.TestCase):
    def test_opportunity_schema_accepts_job_work_arrangements(self):
        for job_type in ("full_time_job", "part_time_job"):
            with self.subTest(job_type=job_type):
                opportunity = Opportunity(
                    **{
                        **make_opportunity().model_dump(),
                        "type": job_type,
                    }
                )
                self.assertEqual(opportunity.type, job_type)

    def test_job_skill_fields_are_structured_and_legacy_payloads_still_validate(self):
        opportunity = Opportunity(
            **{
                **make_opportunity().model_dump(),
                "type": "full_time_job",
                "responsibilities": ["Own pricing analysis"],
                "requiredSkills": ["SQL", "Excel"],
                "preferredSkills": ["Python"],
                "seniority": "senior",
                "workplace": "hybrid",
                "location": "Cairo, Egypt",
            }
        )
        self.assertEqual(opportunity.requiredSkills, ["SQL", "Excel"])
        self.assertEqual(opportunity.seniority, "senior")
        self.assertEqual(opportunity.workplace, "hybrid")

        legacy = make_opportunity()
        self.assertEqual(legacy.responsibilities, [])
        self.assertEqual(legacy.requiredSkills, [])
        self.assertEqual(legacy.preferredSkills, [])
        self.assertEqual(legacy.seniority, "not_specified")
        self.assertEqual(legacy.workplace, "not_specified")
        self.assertEqual(legacy.location, "")

    def test_required_skills_drive_job_skills_match_not_broad_field_tags(self):
        profile = StudentProfile(
            name="Test Student",
            educationLevel="Undergraduate",
            major="Computer Science",
            graduationYear=2027,
            location="Cairo",
            skills=["SQL", "Excel"],
            experiences=["Built dashboards with SQL"],
            achievements=[],
            englishLevel="advanced",
            documents=Documents(
                cv=True, transcript=True, portfolio=False,
                recommendationLetter=False, pitchDeck=False,
            ),
        )
        job = Opportunity(
            **{
                **make_opportunity().model_dump(),
                "type": "full_time_job",
                "fieldTags": ["marketing"],
                "selectionCriteria": ["portfolio"],
                "requiredSkills": ["SQL", "Excel"],
            }
        )
        breakdown = calculate_score(profile, job)
        self.assertEqual(breakdown.skillsMatch, 100.0)

    def make_candidate(self) -> OpportunityCandidate:
        return stage_candidate(
            candidate_id="test-fellowship",
            source_url="https://example.org/program",
            provider="Test Provider",
            title="Test Fellowship",
            source_language="en",
            source_type="official_page",
            raw_text="Official page text for review only.",
            fetched_at=datetime(2026, 11, 17, 12, 0, tzinfo=timezone.utc),
        )

    def test_promotion_requires_a_human_reviewer_and_notes(self):
        candidate = self.make_candidate()
        with self.assertRaises(CandidateError):
            build_verified_seed(
                candidate,
                opportunity=make_opportunity(),
                reviewer="  ",
                verified_on=date(2026, 11, 17),
                source_checked_at=datetime(2026, 11, 17, 12, 0, tzinfo=timezone.utc),
                verification_notes="Checked.",
                intake="2027",
            )
        with self.assertRaises(CandidateError):
            build_verified_seed(
                candidate,
                opportunity=make_opportunity(),
                reviewer="Reviewer",
                verified_on=date(2026, 11, 17),
                source_checked_at=datetime(2026, 11, 17, 12, 0, tzinfo=timezone.utc),
                verification_notes=" ",
                intake="2027",
            )

    def test_promotion_returns_a_verified_seed_with_public_provenance(self):
        candidate = self.make_candidate()
        seed = build_verified_seed(
            candidate,
            opportunity=make_opportunity(),
            reviewer="Test Reviewer",
            verified_on=date(2026, 11, 17),
            source_checked_at=datetime(2026, 11, 17, 12, 0, tzinfo=timezone.utc),
            verification_notes="Checked the official program page.",
            intake="2027",
            source_urls=["https://example.org/official-page"],
            application_status="open",
            application_deadline=datetime(2027, 1, 15, 23, 59, tzinfo=timezone.utc),
            deadline_timezone="UTC",
            arabic_source_urls=["https://example.org/ar/program"],
        )
        self.assertEqual(seed.verification_status, "verified")
        self.assertEqual(seed.verified_by, "Test Provider")
        self.assertEqual(seed.reviewed_by, "Test Reviewer")
        public = seed.to_public()
        self.assertEqual(public.id, candidate.candidate_id)
        self.assertEqual(public.verifiedBy, "Test Provider")
        self.assertEqual(
            [str(url) for url in public.sourceUrls],
            ["https://example.org/program", "https://example.org/official-page"],
        )

    def test_candidate_round_trip_and_render_seed(self):
        candidate = self.make_candidate().model_copy(
            update={"draft_opportunity": make_opportunity()}
        )
        with TemporaryDirectory() as directory:
            path = Path(directory) / "candidates.json"
            save_candidates([candidate], path)
            loaded = load_candidates(path)
        self.assertEqual(loaded, [candidate])
        self.assertEqual(loaded[0].status, "unverified")
        self.assertEqual(loaded[0].draft_opportunity, make_opportunity())

        seed = make_seed()
        rendered = render_seed(seed)
        self.assertEqual(
            eval(rendered, {"OpportunitySeed": OpportunitySeed}),
            seed,
        )


if __name__ == "__main__":
    unittest.main()
