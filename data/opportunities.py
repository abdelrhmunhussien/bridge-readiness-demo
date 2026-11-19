"""Hand-curated opportunity and role seeds. Roles are real postings checked by a human.

Legacy ``OpportunitySeed`` feeds the old analyze-readiness flow. Day 1 roles
(types ``internship``, ``entry_level_job`` and ``experienced_job``) are ``RoleSeed`` entries below.
"""

import os
from dataclasses import dataclass
from datetime import date, datetime
from typing import Literal
from urllib.parse import urlsplit

from pydantic import BaseModel, Field, HttpUrl, model_validator

from data.requirement_sets import REQUIREMENT_SETS, RequirementSet, overlay_requirement_sets
from models.schemas import Opportunity


class OpportunitySeed(BaseModel):
    """One manually verified program/intake and its source provenance."""

    id: str = Field(min_length=1, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    opportunity: Opportunity
    provider: str = Field(min_length=1)
    intake: str = Field(min_length=1)
    source_urls: list[HttpUrl] = Field(min_length=1)
    verified_on: date
    verified_by: str = Field(min_length=1)
    # None means no precise deadline was recorded, NOT that applications are open.
    application_deadline: datetime | None = None
    verification_notes: str = Field(min_length=1)


# Add 12–15 real opportunities here only after a human checks primary sources.
# Do not add synthetic fixtures or label generated content as hand-verified.
# For each entry, manually verify and record:
# - Official provider, program title, opportunity type, and specific intake/year.
# - Primary source URLs, reviewer identity, and the date sources were checked.
# - Application status, deadline AND timezone (or rolling/unknown in notes).
# - Country/residency, education, age, language, and experience eligibility.
# - Required documents, distinguishing mandatory evidence from optional extras.
# - Published selection criteria, field tags, and genuine nice-to-have criteria.
# - Exact Arabic wording against its source; preserve meaning when translating.
# - Source conflicts, missing requirements, and uncertainties in verification_notes.
# At least three entries should have Arabic-language source material. Set
# Opportunity.language from the opportunity text, not the student's nationality.
# Give each program/intake a unique stable ID; recheck dated claims before demos.
# Metadata records human review, but a Pydantic model cannot prove its accuracy.
CURATED_OPPORTUNITIES: list[OpportunitySeed] = []


def get_sample_opportunities() -> list[OpportunitySeed]:
    """Return curated demo seeds in curation order (empty until populated).

    'Sample' means a selection of real curated programs, never fake examples.
    Deep copies prevent callers from modifying the in-memory source dataset.
    """
    return [seed.model_copy(deep=True) for seed in CURATED_OPPORTUNITIES]


def get_opportunity_by_id(opportunity_id: str) -> OpportunitySeed | None:
    """Return a copy of the seed with the exact stable ID, or None if absent."""
    for seed in CURATED_OPPORTUNITIES:
        if seed.id == opportunity_id:
            return seed.model_copy(deep=True)
    return None


# ---------------------------------------------------------------------------
# Day 1 role catalogue (GET /api/roles, /api/analyze, /api/score).
#
# Separate from OpportunitySeed so the legacy /api/analyze-readiness model is
# untouched. Each RoleSeed links to data/requirement_sets.py by id:
# ``RequirementSet.role_id == RoleSeed.id``. A role without a requirement set is
# not served.
# ---------------------------------------------------------------------------

RoleFamily = Literal[
    "backend", "frontend", "fullstack", "mobile", "data",
    "ml_ai", "devops_cloud", "qa", "embedded", "cybersecurity", "other",
]


RoleType = Literal["internship", "entry_level_job", "experienced_job"]


class Employer(BaseModel):
    """The company that published the posting: employer and source, never the checker.

    The company did not check anything for BRIDGE and does not endorse it. Who checked
    the role is ``RoleSeed.reviewed_by``, which no endpoint returns.
    """

    name: str = Field(min_length=1)
    # Hiring entity exactly as on the posting (e.g. "Souq.com for E-Commerce LLC").
    legal_entity: str | None = None
    # Same-origin file in frontend/public/logos/; never a company's own server.
    logo_path: str = Field(pattern=r"^/logos/[a-z0-9-]+\.(?:png|ico|svg|webp)$")
    # Host of the official posting, shown as "Official posting on <host>".
    careers_host: str = Field(min_length=1, pattern=r"^[a-z0-9.-]+$")


class RoleSeed(BaseModel):
    """One tech role, checked by a human against its official source.

    ``experienced_job`` marks a real posting that asks for substantial prior experience;
    it is labelled as experienced and never listed in the "now" lens.
    """

    id: str = Field(min_length=1, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    title: str = Field(min_length=1)
    title_ar: str | None = None
    company: str = Field(min_length=1)
    type: RoleType
    role_family: RoleFamily
    location: str = Field(min_length=1)
    language: Literal["en", "ar"] = "en"
    employer: Employer | None = None
    # The employer's own posting or requisition id, exactly as on the posting.
    posting_id: str | None = None
    # The official posting first; it becomes RoleSummary.sourceUrl.
    source_urls: list[HttpUrl] = Field(default_factory=list)
    # Date a human last checked the official source; None = never checked (unverified).
    checked_on: date | None = None
    # INTERNAL AUDIT ONLY: who checked the role (e.g. "Project owner (self-reviewed)").
    # Never returned by any endpoint, and never a company name.
    reviewed_by: str | None = None
    # None = no deadline published, NOT that applications are open.
    application_deadline: date | None = None
    # A recorded warning signal (e.g. "Posting removed from careers page").
    warning_note: str | None = None
    founder_connection: str | None = Field(
        default=None, description="Disclose on screen any company connected to the founders"
    )

    @model_validator(mode="after")
    def checked_roles_need_sources(self) -> "RoleSeed":
        if self.checked_on is not None and (not self.source_urls or not self.reviewed_by):
            raise ValueError("A checked role needs source_urls and reviewed_by")
        if self.employer is not None:
            if self.company != self.employer.name:
                raise ValueError("company must equal employer.name")
            host = self.employer.careers_host
            for url in self.source_urls:
                netloc = (urlsplit(str(url)).hostname or "").lower()
                if netloc != host and not netloc.endswith("." + host):
                    raise ValueError("every source URL must be on employer.careers_host")
        return self


# Add real roles only after a human checks the official source. Never add
# synthetic roles here; dev fixtures live in tests/fixtures/dev_roles.py.
#
# The 12 roles below were checked by the project owner against each official posting
# on 2026-11-18 (provenance: data/verified_opportunities.json on the review branch).
# ``employer`` is who posted the role and where; it is never the checker, and no
# company checked or endorsed anything for BRIDGE. Titles, locations, posting ids and
# source URLs are exactly as on the postings; no deadline was published for any of them.
_CHECKED_ON = date(2026, 11, 18)
_REVIEWER = "Project owner (self-reviewed)"

CURATED_ROLES: list[RoleSeed] = [
    RoleSeed(
        id='amazon-10605091', title='Pricing Strategy Manager, MEATR DSP',
        company='Amazon', type='experienced_job', role_family='other', location='Cairo, Egypt',
        employer=Employer(name='Amazon', legal_entity='Souq.com for E-Commerce LLC', logo_path='/logos/amazon.ico', careers_host='amazon.jobs'),
        posting_id='10605091', source_urls=['https://www.amazon.jobs/en/jobs/10605091/pricing-strategy-manager-meatr-dsp'],
        checked_on=_CHECKED_ON, reviewed_by=_REVIEWER,
    ),
    RoleSeed(
        id='amazon-10597471', title='Brand Specialist (E-commerce & Strategic Account Management), AVS (Amazon Vendor Services)',
        company='Amazon', type='entry_level_job', role_family='other', location='Cairo, Egypt',
        employer=Employer(name='Amazon', legal_entity='Souq.com for E-Commerce LLC', logo_path='/logos/amazon.ico', careers_host='amazon.jobs'),
        posting_id='10597471', source_urls=['https://www.amazon.jobs/en/jobs/10597471/brand-specialist-e-commerce-strategic-account-management-avs-amazon-vendor-services'],
        checked_on=_CHECKED_ON, reviewed_by=_REVIEWER,
    ),
    RoleSeed(
        id='amazon-10575522', title='Supply Chain Analyst, Supply Chain Execution',
        company='Amazon', type='entry_level_job', role_family='data', location='Cairo, Egypt',
        employer=Employer(name='Amazon', legal_entity='Souq.com for E-Commerce LLC', logo_path='/logos/amazon.ico', careers_host='amazon.jobs'),
        posting_id='10575522', source_urls=['https://www.amazon.jobs/en/jobs/10575522/supply-chain-analyst-supply-chain-execution'],
        checked_on=_CHECKED_ON, reviewed_by=_REVIEWER,
    ),
    RoleSeed(
        id='amazon-3164498', title='Automation Engineer, Reliability Maintenance Engineering',
        company='Amazon', type='entry_level_job', role_family='embedded', location='Cairo, Egypt',
        employer=Employer(name='Amazon', legal_entity='Souq.com for E-Commerce LLC', logo_path='/logos/amazon.ico', careers_host='amazon.jobs'),
        posting_id='3164498', source_urls=['https://www.amazon.jobs/en/jobs/3164498/automation-engineer-reliability-maintenance-engineering'],
        checked_on=_CHECKED_ON, reviewed_by=_REVIEWER,
    ),
    RoleSeed(
        id='amazon-10573699', title='Catalog Specialist, Amazon Now',
        company='Amazon', type='entry_level_job', role_family='other', location='Cairo, Egypt',
        employer=Employer(name='Amazon', legal_entity='Souq.com for E-Commerce LLC - G32', logo_path='/logos/amazon.ico', careers_host='amazon.jobs'),
        posting_id='10573699', source_urls=['https://www.amazon.jobs/en/jobs/10573699/catalog-specialist-amazon-now'],
        checked_on=_CHECKED_ON, reviewed_by=_REVIEWER,
    ),
    RoleSeed(
        id='amazon-10507731', title='Vendor Operations Associate, Amazon Now',
        company='Amazon', type='entry_level_job', role_family='other', location='Cairo, Egypt',
        employer=Employer(name='Amazon', legal_entity='Souq.com for E-Commerce LLC', logo_path='/logos/amazon.ico', careers_host='amazon.jobs'),
        posting_id='10507731', source_urls=['https://www.amazon.jobs/en/jobs/10507731/vendor-operations-associate-amazon-now'],
        checked_on=_CHECKED_ON, reviewed_by=_REVIEWER,
    ),
    RoleSeed(
        id='amazon-10574365', title='2027 Program Manager Intern, Amazon Operations',
        company='Amazon', type='internship', role_family='other', location='Cairo, Egypt',
        employer=Employer(name='Amazon', legal_entity='Souq.com for E-Commerce LLC', logo_path='/logos/amazon.ico', careers_host='amazon.jobs'),
        posting_id='10574365', source_urls=['https://www.amazon.jobs/en/jobs/10574365/2027-program-manager-intern-amazon-operations'],
        checked_on=_CHECKED_ON, reviewed_by=_REVIEWER,
    ),
    RoleSeed(
        id='amazon-10555808', title='2027 Area Manager Intern, Amazon Operations',
        company='Amazon', type='internship', role_family='other', location='Cairo, Egypt',
        employer=Employer(name='Amazon', legal_entity='Souq.com for E-Commerce LLC', logo_path='/logos/amazon.ico', careers_host='amazon.jobs'),
        posting_id='10555808', source_urls=['https://www.amazon.jobs/en/jobs/10555808/2027-area-manager-intern-amazon-operations'],
        checked_on=_CHECKED_ON, reviewed_by=_REVIEWER,
    ),
    RoleSeed(
        id='amazon-10575772', title='2027 WHS Intern',
        company='Amazon', type='internship', role_family='other', location='Cairo, Egypt',
        employer=Employer(name='Amazon', legal_entity='Q-Tech Egypt for E-Commerce LLC', logo_path='/logos/amazon.ico', careers_host='amazon.jobs'),
        posting_id='10575772', source_urls=['https://www.amazon.jobs/en/jobs/10575772/2027-whs-intern'],
        checked_on=_CHECKED_ON, reviewed_by=_REVIEWER,
    ),
    RoleSeed(
        id='jumia-4975134101', title='Key Account Manager (Electronics) - Jumia (Full Time)',
        company='Jumia', type='entry_level_job', role_family='other', location='Egypt',
        employer=Employer(name='Jumia', legal_entity=None, logo_path='/logos/jumia.png', careers_host='job-boards.eu.greenhouse.io'),
        posting_id='4975134101', source_urls=['https://job-boards.eu.greenhouse.io/jumia/jobs/4975134101'],
        checked_on=_CHECKED_ON, reviewed_by=_REVIEWER,
    ),
    RoleSeed(
        id='anyone-ai-42b1c3db', title='Mathematics Expert (Egypt)',
        company='Anyone AI', type='entry_level_job', role_family='other', location='Remote — Egypt',
        employer=Employer(name='Anyone AI', legal_entity=None, logo_path='/logos/anyone-ai.png', careers_host='jobs.ashbyhq.com'),
        posting_id='42b1c3db-7d03-4b38-9b07-9820235e93ba', source_urls=['https://jobs.ashbyhq.com/anyone-ai/42b1c3db-7d03-4b38-9b07-9820235e93ba'],
        checked_on=_CHECKED_ON, reviewed_by=_REVIEWER,
    ),
    RoleSeed(
        id='decima-4727913006', title='Program Planning & Scheduling Lead (Part-time)',
        company='Decima International', type='experienced_job', role_family='other', location='Heliopolis, Cairo, Egypt',
        employer=Employer(name='Decima International', legal_entity=None, logo_path='/logos/decima.png', careers_host='job-boards.greenhouse.io'),
        posting_id='4727913006', source_urls=['https://job-boards.greenhouse.io/decimainternational/jobs/4727913006'],
        checked_on=_CHECKED_ON, reviewed_by=_REVIEWER,
    ),
]


@dataclass(frozen=True)
class RoleCatalogue:
    roles: list[RoleSeed]
    requirement_sets: list[RequirementSet]
    fixtures: bool

    def role(self, role_id: str) -> RoleSeed | None:
        return next((role for role in self.roles if role.id == role_id), None)

    def latest_requirement_set(self, role_id: str) -> RequirementSet | None:
        versions = [rs for rs in self.requirement_sets if rs.role_id == role_id]
        return max(versions, key=lambda rs: rs.version) if versions else None


def fixtures_enabled() -> bool:
    """Dev fixtures load only when BRIDGE_DEV_FIXTURES is exactly "true"."""
    return os.environ.get("BRIDGE_DEV_FIXTURES") == "true"


def load_role_catalogue() -> RoleCatalogue:
    """Curated roles, or (dev only) the labelled fixtures. Never both mixed.

    BRIDGE_DEV_FIXTURES=candidates is kept as an alias for the curated catalogue: the
    imported postings it used to load now live in CURATED_ROLES.

    Approved market-signal versions (PROJECT_BRIEF.md "Market signals contract") are
    overlaid on the data-file versions, so every endpoint sees the same current version.
    """
    if fixtures_enabled():
        from tests.fixtures.dev_roles import DEV_REQUIREMENT_SETS, DEV_ROLES

        roles, base, fixtures = DEV_ROLES, DEV_REQUIREMENT_SETS, True
    else:
        roles, base, fixtures = CURATED_ROLES, REQUIREMENT_SETS, False
    return RoleCatalogue(
        roles=[role.model_copy(deep=True) for role in roles],
        requirement_sets=overlay_requirement_sets(base, {role.id for role in roles}),
        fixtures=fixtures,
    )
