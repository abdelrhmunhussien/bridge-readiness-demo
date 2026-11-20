"""Readiness endpoint and standalone demo app.

From the repository root, after installing requirements.txt, run:
    python -m uvicorn routes.analyze_readiness:app --host 127.0.0.1 --port 8000

Set the key for the provider selected by AI_PROVIDER. An existing backend may
mount ``router`` instead; no frontend files or API fields need to change.
"""

import json

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from routes.analyses import router as analyses_router
from routes.coach import router as coach_router
from routes.auth import router as auth_router
from routes.badges import router as badges_router
from routes.day1 import router as day1_router
from routes.interview import router as interview_router
from routes.market import router as market_router
from routes.mentors import router as mentors_router
from routes.tracks import router as tracks_router
from routes.plan import router as plan_router
from routes.progression import router as progression_router
from routes.evidence_sources import router as evidence_sources_router
from routes.precheck import router as precheck_router
from routes.shares import router as shares_router
from routes.review_requests import router as review_requests_router
from routes.skills import router as skills_router
from services.market_store import overlay_middleware
from services.usage import usage_middleware
from models.schemas import (
    ActionPlanItem, AnalyzeReadinessRequest, AnalyzeReadinessResponse,
    Opportunity, ReadinessReport, StudentProfile,
)
from services.opportunity_parser import OpportunityParseError, parse_opportunity
from services.report_generator import ReportGenerationError, _contains_arabic, generate_report
from services.scoring import calculate_score


router = APIRouter()


def _build_action_plan(opportunity: Opportunity, report: ReadinessReport) -> list[ActionPlanItem]:
    """Schedule the AI report's actions in a deterministic seven-day structure.

    Days 1–2 verify requirements/documents, days 3–5 use recommended actions,
    day 6 reviews evidence, and day 7 follows the application recommendation.
    This does not invent new scores or require another provider request.
    """
    arabic = opportunity.language == "ar" or _contains_arabic(
        json.dumps(opportunity.model_dump(), ensure_ascii=False)
    )
    separator = "؛ " if arabic else "; "
    documents = separator.join(report.missingDocuments)
    criteria = separator.join(opportunity.minimumRequirements)
    actions = list(dict.fromkeys(action.strip() for action in report.recommendedActions if action.strip()))

    if arabic:
        defaults = [
            "اختر تجربة أو إنجازًا ذا صلة واكتب دورك والنتيجة مع دليل يمكنك مشاركته.",
            "راجع مهاراتك مقارنة بمعايير الاختيار وحسّن مثالًا عمليًا على المهارة الأكثر صلة.",
            "جهز مسودة إجابات الطلب اعتمادًا على خبراتك الفعلية دون إضافة ادعاءات غير موثقة.",
        ]
        titles = ["تحقق من الأهلية", "جهز المستندات", "نفذ الإجراء الأول", "نفذ الإجراء التالي",
                  "أكمل التحسينات", "راجع أدلة الطلب", "حدد الخطوة التالية"]
        first = "راجع المصدر الرسمي وتحقق من موعد التقديم والشروط غير المؤكدة قبل بذل مزيد من الجهد."
        if criteria:
            first += " الشروط المطلوب التحقق منها: " + criteria
        second = ("جهز أو تحقق من المستندات التالية: " + documents) if documents else (
            "راجع قائمة المستندات في المصدر الرسمي وتأكد من أن النسخ المتاحة كاملة ومحدثة."
        )
        review = "راجع إجاباتك وأدلتك مقابل معايير الاختيار واطلب ملاحظات شخص تثق به إن أمكن."
        final = {
            "apply_now": "راجع الموعد والشروط والمستندات للمرة الأخيرة، ثم قدم إذا كانت جميع المتطلبات مستوفاة.",
            "improve_first": "أعد تقييم جاهزيتك بعد التحسينات. استكمل الفجوات وتحقق من الشروط قبل اتخاذ قرار التقديم.",
            "not_a_fit": "تحقق من سبب عدم الملاءمة في المصدر الرسمي، ثم ابحث عن فرصة أنسب لملفك.",
        }[report.applyRecommendation]
    else:
        defaults = [
            "Choose a relevant experience or achievement and document your role, result, and supporting evidence.",
            "Compare your skills with the selection criteria and improve one practical example of the most relevant skill.",
            "Draft application answers using your actual experience and avoid unsupported claims.",
        ]
        titles = ["Verify eligibility", "Prepare documents", "Complete the first action", "Complete the next action",
                  "Finish improvements", "Review application evidence", "Decide the next step"]
        first = "Check the official source for the deadline and unresolved requirements before investing further effort."
        if criteria:
            first += " Requirements to verify: " + criteria
        second = ("Prepare or verify these documents: " + documents) if documents else (
            "Check the official document list and confirm your available copies are complete and current."
        )
        review = "Review your answers and evidence against the selection criteria; ask a trusted reviewer for feedback if possible."
        final = {
            "apply_now": "Recheck the deadline, eligibility, and documents, then submit if every mandatory requirement is met.",
            "improve_first": "Reassess readiness after your improvements. Resolve remaining gaps and verify requirements before deciding to apply.",
            "not_a_fit": "Verify the mismatch against the official source, then look for an opportunity better suited to your profile.",
        }[report.applyRecommendation]

    # Preserve all recommended actions; additional items share Day 5. Empty AI
    # action lists still produce a complete plan using the application checklist.
    middle = [actions[index] if len(actions) > index else defaults[index] for index in range(3)]
    if len(actions) > 3:
        middle[2] = separator.join(actions[2:])
    if report.applyRecommendation == "not_a_fit":
        # Do not spend a week preparing the current application after a mismatch.
        # Replace its task list with verification and finding a suitable alternative.
        middle = [
            "وثق شرط عدم الملاءمة وتحقق منه لدى الجهة المقدمة إذا كان غير واضح.",
            "ابحث عن فرصة بديلة تتوافق شروطها مع تعليمك وخبرتك.",
            "قارن ملفك بمتطلبات الفرصة البديلة وحدد الأدلة التي تحتاج إلى تجهيزها.",
        ] if arabic else [
            "Document the mismatched requirement and verify it with the provider if unclear.",
            "Find an alternative opportunity whose requirements match your education and experience.",
            "Compare your profile with the alternative opportunity and identify evidence to prepare.",
        ]
        second = "نظم مستنداتك المتاحة للفرص المناسبة لاحقًا." if arabic else "Organize available documents for future suitable opportunities."
        review = "راجع متطلبات الفرصة البديلة وأدلتك قبل اتخاذ قرار التقديم." if arabic else "Review the alternative opportunity's requirements and your evidence before deciding to apply."
    descriptions = [first, second, *middle, review, final]
    return [ActionPlanItem(day=day, title=title, description=description, completed=False)
            for day, (title, description) in enumerate(zip(titles, descriptions), start=1)]


def _service_error(error: OpportunityParseError | ReportGenerationError) -> HTTPException:
    # Fixed messages only: never forward exception text, prompts, or credentials.
    if isinstance(error, OpportunityParseError) and error.code in {"invalid_input", "no_opportunity", "refused"}:
        return HTTPException(422, "Provide one identifiable opportunity, or submit a structured opportunity.")
    if error.code == "timeout":
        return HTTPException(504, "Readiness analysis timed out. Please try again.")
    if error.code in {"configuration_error", "provider_error"}:
        return HTTPException(503, "Readiness analysis is temporarily unavailable.")
    return HTTPException(502, "A valid readiness analysis could not be generated. Please try again.")


@router.post("/api/analyze-readiness", response_model=AnalyzeReadinessResponse)
async def analyze_readiness(request: AnalyzeReadinessRequest) -> AnalyzeReadinessResponse:
    """Structured input takes precedence; otherwise parse text, score, and explain."""
    try:
        opportunity = request.opportunity
        if opportunity is None:
            opportunity = await parse_opportunity(request.opportunityText or "")
        score_breakdown = calculate_score(request.profile, opportunity)
        report = await generate_report(request.profile, opportunity, score_breakdown)
        return AnalyzeReadinessResponse(
            report=report,
            scoreBreakdown=score_breakdown,
            actionPlan=_build_action_plan(opportunity, report),
        )
    except (OpportunityParseError, ReportGenerationError) as error:
        raise _service_error(error) from None
    except Exception:
        # Includes invalid generated reports/score mismatches. Never return partial
        # success or silently switch to another student's demo profile.
        raise HTTPException(500, "Readiness analysis could not be completed.") from None


def get_demo_fallback_request() -> AnalyzeReadinessRequest:
    """Return a fresh, clearly fictional rehearsal pair for MANUAL parser bypass.

    LIVE-DEMO FALLBACK: if Arabic paste parsing fails on stage, explicitly switch
    to this labeled demo and POST its model_dump(mode="json") to the SAME endpoint.
    It contains a structured opportunity, so parsing is skipped. Report generation
    still needs the selected AI provider; this is not an offline/provider-outage fallback.
    This is NOT a real or hand-verified opportunity and must never enter the
    curated dataset. No actual program, deadline, funding, or source is asserted.

    To print the request from the repo root:
        python -c 'from routes.analyze_readiness import get_demo_fallback_request; print(get_demo_fallback_request().model_dump_json())'
    """
    return AnalyzeReadinessRequest(
        profile=StudentProfile(
            name="طالب تجريبي — ملف افتراضي", educationLevel="undergraduate",
            major="Computer Science", graduationYear=2027, location="Cairo",
            skills=["Python"], experiences=["Python project — synthetic demo evidence"],
            achievements=[], englishLevel="intermediate",
            documents={"cv": True, "transcript": False, "portfolio": False,
                       "recommendationLetter": False, "pitchDeck": False},
        ),
        opportunity=Opportunity(
            title="مثال تجريبي فقط — تدريب عملي افتراضي",
            type="internship", language="ar",
            description="فرصة افتراضية للتدريب على العرض فقط. ليست برنامجًا حقيقيًا أو فرصة موثقة.",
            fieldTags=["Python", "SQL"], requiredDocuments=["cv", "transcript"],
            selectionCriteria=[], minimumRequirements=["education: undergraduate"], niceToHave=[],
        ),
    )


# No existing app entrypoint is present in this branch. Keep a standalone app
# runnable here while also exporting the router for later backend integration.
app = FastAPI(title="BRIDGE Readiness API", debug=False)
app.include_router(router)
app.include_router(day1_router)  # Day 1 contract endpoints (routes/day1.py)
app.include_router(auth_router)  # Auth contract: GET /api/me (routes/auth.py)
app.include_router(interview_router)  # Interview Gym (INTERVIEW_MVP.md)
app.include_router(tracks_router)  # Learning tracks (PROJECT_BRIEF.md)
app.include_router(plan_router)  # Adaptive plan and mentor reviews
app.include_router(badges_router)  # Pilot badges (PROJECT_BRIEF.md "Trust layer contract")
app.include_router(evidence_sources_router)  # GitHub evidence and missing-from-CV (PROJECT_BRIEF.md)
app.include_router(precheck_router)  # Plan project pre-check before mentor review (PROJECT_BRIEF.md)
from routes.decode import router as decode_router  # noqa: E402  (kept next to its mount line)
app.include_router(decode_router)  # Decode contract (PROJECT_BRIEF.md)
app.include_router(analyses_router)  # Saved analyses (PROJECT_BRIEF.md "Storage and sharing contract")
app.include_router(shares_router)  # Learner-controlled sharing (same contract)
app.include_router(mentors_router)  # GET /api/mentors, POST /api/mentors/match (PROJECT_BRIEF.md)
app.include_router(coach_router)  # GET /api/coach (PROJECT_BRIEF.md "Coach guide contract")
app.include_router(progression_router)  # Progression and two-lens role list (PROJECT_BRIEF.md)
app.include_router(review_requests_router)  # Mentor review queue (PROJECT_BRIEF.md)
app.include_router(market_router)  # Market signals contract (PROJECT_BRIEF.md)
app.include_router(skills_router)  # Market skills contract (PROJECT_BRIEF.md)
# Rate limits on AI-cost endpoints and privacy-safe usage logs (PROJECT_BRIEF.md "Usage limits and logs").
# Approved market-signal versions are loaded before any request reads the role catalogue.
app.middleware("http")(overlay_middleware)
app.middleware("http")(usage_middleware)


@app.exception_handler(RequestValidationError)
async def invalid_request(request: Request, _error: RequestValidationError) -> JSONResponse:
    # FastAPI's default validation payload includes invalid input values. Omit
    # those values so malformed profiles and pasted text are not echoed to clients.
    if request.url.path == "/api/analyze-readiness":
        detail = "Invalid readiness request. Check the profile and opportunity inputs."
    else:
        detail = "Invalid request. Check the fields against the API contract."
    return JSONResponse(status_code=422, content={"detail": detail})
