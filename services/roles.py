"""Opportunity Confidence and role summaries, computed by code (contract GET /api/roles).

Rules, first match wins:
1. ``warning``: the deadline has passed (deadline < today) or a warning note is recorded.
2. ``primary_source_checked``: a human checked the official source within 30 days.
3. ``check_outdated``: the last check is older than 30 days.
4. ``unverified``: never checked.
``today`` is injected so tests control the clock; the route uses Cairo's date.
"""

from datetime import date, datetime, timezone

from data.opportunities import RoleSeed
from data.requirement_sets import RequirementSet
from models.evidence import Employer, OpportunityConfidence, RoleSummary


CHECK_WINDOW_DAYS = 30


def today_in_cairo() -> date:
    try:
        from zoneinfo import ZoneInfo

        return datetime.now(ZoneInfo("Africa/Cairo")).date()
    except Exception:
        return datetime.now(timezone.utc).date()


def compute_confidence(role: RoleSeed, today: date) -> OpportunityConfidence:
    checked_on = role.checked_on.isoformat() if role.checked_on else None
    sources = [str(url) for url in role.source_urls]
    if role.application_deadline is not None and role.application_deadline < today:
        return OpportunityConfidence(status="warning", checkedOn=checked_on, sourceUrls=sources, note="Deadline passed")
    if role.warning_note:
        return OpportunityConfidence(status="warning", checkedOn=checked_on, sourceUrls=sources, note=role.warning_note)
    if role.checked_on is None:
        return OpportunityConfidence(status="unverified", checkedOn=None, sourceUrls=sources, note=None)
    if (today - role.checked_on).days <= CHECK_WINDOW_DAYS:
        return OpportunityConfidence(status="primary_source_checked", checkedOn=checked_on, sourceUrls=sources, note=None)
    return OpportunityConfidence(
        status="check_outdated", checkedOn=checked_on, sourceUrls=sources, note="Check older than 30 days",
    )


def employer_view(role: RoleSeed) -> Employer | None:
    """Public employer block. Carries no reviewer: ``reviewed_by`` stays internal."""
    if role.employer is None:
        return None
    return Employer(
        name=role.employer.name, legalEntity=role.employer.legal_entity,
        logoPath=role.employer.logo_path, careersHost=role.employer.careers_host,
    )


def primary_source_url(role: RoleSeed) -> str | None:
    """The official posting a role card links to (RoleSummary.sourceUrl, ProgressionRole.sourceUrl)."""
    return str(role.source_urls[0]) if role.source_urls else None


def role_summary(role: RoleSeed, requirement_set: RequirementSet, today: date) -> RoleSummary:
    return RoleSummary(
        roleId=role.id, title=role.title, company=role.company, type=role.type,
        roleFamily=role.role_family, location=role.location,
        deadline=role.application_deadline.isoformat() if role.application_deadline else None,
        confidence=compute_confidence(role, today), requirementVersion=requirement_set.version,
        employer=employer_view(role), postingId=role.posting_id,
        sourceUrl=primary_source_url(role),
    )
