"""Adaptive plan and links for mentor-reviewed projects (PROJECT_BRIEF.md "Adaptive plan").

Deterministic: the order comes from the human-written track and the learner's signed
evidence. No AI call.
"""

from typing import Literal

from pydantic import BaseModel

from data.requirement_sets import RequirementSet
from data.tracks import tracks_for
from models.evidence import CriterionLink, EvidenceItem, TrustLevel
from services.evidence_signing import evidence_signature_valid, sign_link

Status = Literal["done", "next", "later", "skipped"]

REASONS = {
    "done": "A mentor reviewed this project against the rubric.",
    "skipped": "Your evidence for this skill is already verified, so the beginner step is skipped.",
    "next": "Recommended next: the first step you have not completed.",
    "later": "Unlocks after the steps before it.",
}


def track_ref(skill: str, sub_skill_id: str) -> str:
    return f"track:{skill}/{sub_skill_id}"


def reviewed_refs(evidence: list[EvidenceItem]) -> set[str]:
    """sourceRefs of approved, signed project reviews."""
    return {
        item.sourceRef for item in evidence
        if item.sourceType == "project_review" and item.userApproved and evidence_signature_valid(item)
    }


def review_links(requirement_set: RequirementSet, evidence: list[EvidenceItem]) -> list[CriterionLink]:
    links: list[CriterionLink] = []
    for item in evidence:
        if not (item.sourceType == "project_review" and item.userApproved and item.sourceRef.startswith("track:")
                and evidence_signature_valid(item)):
            continue
        skill = item.sourceRef[len("track:"):].split("/", 1)[0]
        for criterion in requirement_set.criteria:
            if not criterion.not_applicable and skill in criterion.skills:
                links.append(sign_link(
                    CriterionLink(criterionId=criterion.id, evidenceId=item.id, quote=item.quote),
                    requirement_set.role_id, requirement_set.version,
                ))
    return links


class PlanCriterion(BaseModel):
    criterionId: str
    skills: list[str] = []
    bestTrustLevel: TrustLevel | None = None


class PlanStep(BaseModel):
    subSkillId: str
    status: Status
    reason: str


class Plan(BaseModel):
    criterionId: str
    skill: str
    complete: bool
    steps: list[PlanStep]


def build_plans(criteria: list[PlanCriterion], evidence: list[EvidenceItem]) -> list[Plan]:
    done_refs = reviewed_refs(evidence)
    plans: list[Plan] = []
    for criterion in criteria:
        strong = criterion.bestTrustLevel in ("verified", "demonstrated")
        for track in tracks_for(criterion.skills):
            steps: list[PlanStep] = []
            next_given = False
            for sub in track.subSkills:
                if track_ref(track.skill, sub.id) in done_refs:
                    status: Status = "done"
                elif strong and sub.level == "beginner":
                    status = "skipped"
                elif not next_given:
                    status, next_given = "next", True
                else:
                    status = "later"
                steps.append(PlanStep(subSkillId=sub.id, status=status, reason=REASONS[status]))
            plans.append(Plan(criterionId=criterion.criterionId, skill=track.skill, complete=not next_given, steps=steps))
    return plans
