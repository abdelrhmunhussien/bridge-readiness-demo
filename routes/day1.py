"""Day 1 endpoints (PROJECT_BRIEF.md "Day 1 contract (locked)").

POST /api/evidence/cv, POST /api/evidence/linkedin-pdf, GET /api/roles,
POST /api/analyze, POST /api/score. Mounted on the app in routes/analyze_readiness.py.

Errors are fixed, sanitised strings: never user input, document text, provider
diagnostics or keys. Uploads are parsed in memory only (never spooled to disk)
and nothing from them is logged.
"""

import json
from datetime import date

from fastapi import APIRouter, HTTPException, Request
from pydantic import TypeAdapter, ValidationError
from starlette.formparsers import MultiPartException, MultiPartParser

from data.opportunities import RoleCatalogue, RoleSeed, load_role_catalogue
from data.requirement_sets import RequirementSet
from models.evidence import (
    TRUST_RANK, AnalyzeRequest, AnalyzeResponse, Baseline, EvidenceExtractionResponse, EvidenceItem,
    LinkedInExtractionResponse, RolesResponse, RuleVersions, ScoreRequest, ScoreResponse,
)
from services.criterion_linking import explain, propose_links
from services.plan import review_links
from services.evidence_extraction import extract_cv_evidence, extract_linkedin_evidence
from services.evidence_signing import SignatureError, SigningKeyError, ensure_signing_key, verify_evidence, verify_links
from services.readiness_v1 import compute_views
from services.roles import compute_confidence, role_summary, today_in_cairo
from services.structured_ai import AIStepError
from services.text_extraction import MAX_FILE_BYTES, ExtractionError, check_text, extract_text


router = APIRouter()

UNVERIFIED_EVIDENCE = "Evidence could not be verified. Re-add the source and try again."
_FIELD_LIMIT = 2 * 1024 * 1024          # text and existingEvidence parts
_BODY_LIMIT = MAX_FILE_BYTES + 2 * _FIELD_LIMIT + 64 * 1024
_MAX_EXISTING_EVIDENCE = 200


def current_date() -> date:
    """Injectable clock (tests patch this)."""
    return today_in_cairo()


# --------------------------------------------------------------------------- uploads

class _UploadRejected(Exception):
    def __init__(self, message: str) -> None:
        super().__init__(message)
        self.message = message


class _InMemoryMultiPartParser(MultiPartParser):
    # Larger than any accepted body, so the SpooledTemporaryFile never rolls to disk.
    spool_max_size = _BODY_LIMIT + 1

    def __init__(self, *args, **kwargs) -> None:
        super().__init__(*args, **kwargs)
        self._file_bytes = 0

    def on_part_data(self, data: bytes, start: int, end: int) -> None:
        if self._current_part.file is not None:
            self._file_bytes += end - start
            if self._file_bytes > MAX_FILE_BYTES:
                raise _UploadRejected("The file is larger than 5 MB.")
        super().on_part_data(data, start, end)


async def _limited_stream(request: Request):
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > _BODY_LIMIT:
            raise _UploadRejected("The file is larger than 5 MB.")
        yield chunk


async def _read_form(request: Request):
    content_type = request.headers.get("content-type", "")
    if not content_type.lower().startswith("multipart/form-data"):
        raise _UploadRejected("Send multipart/form-data with a file or text field.")
    declared = request.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > _BODY_LIMIT:
        raise _UploadRejected("The file is larger than 5 MB.")
    parser = _InMemoryMultiPartParser(
        request.headers, _limited_stream(request), max_files=1, max_fields=5, max_part_size=_FIELD_LIMIT,
    )
    try:
        return await parser.parse()
    except _UploadRejected:
        raise
    except (MultiPartException, KeyError, ValueError):
        raise _UploadRejected("The upload could not be read. Send one PDF, DOCX or TXT file, or text.") from None


def _safe_filename(name: str) -> str:
    base = name.replace("\\", "/").rsplit("/", 1)[-1]
    cleaned = "".join(ch for ch in base if ch.isprintable()).strip()
    return cleaned[:200] or "upload"


def _require_signing_key(what: str) -> None:
    try:
        ensure_signing_key()
    except SigningKeyError:
        raise HTTPException(503, f"{what} is temporarily unavailable.") from None


async def _source_text(request: Request, *, allow_text: bool = True) -> tuple[str, str, object]:
    """Return (text, sourceRef, form). Exactly one of file / non-blank text
    (file only when allow_text is False)."""
    form = await _read_form(request)
    try:
        upload = form.get("file")
        raw_text = form.get("text")
        has_file = upload is not None and not isinstance(upload, str)
        if isinstance(upload, str):
            raise _UploadRejected("Send the file as a file upload.")
        has_text = isinstance(raw_text, str) and raw_text.strip() != ""
        if not allow_text and has_text:
            raise _UploadRejected("Upload the PDF saved from your LinkedIn profile.")
        if has_file == has_text:
            raise _UploadRejected("Provide exactly one of file or text.")
        if has_file:
            data = await upload.read()
            filename = upload.filename or ""
            if not allow_text and not filename.lower().endswith(".pdf"):
                raise _UploadRejected("Upload the PDF saved from your LinkedIn profile.")
            return extract_text(filename, data), _safe_filename(filename), form
        return check_text(raw_text), "pasted text", form
    except ExtractionError as error:
        raise _UploadRejected(error.message) from None
    finally:
        await form.close()  # releases in-memory upload buffers; text fields stay readable


def _ai_error(error: AIStepError, what: str) -> HTTPException:
    if error.code == "timeout":
        return HTTPException(504, f"{what} timed out. Please try again.")
    if error.code in {"configuration_error", "provider_error"}:
        return HTTPException(503, f"{what} is temporarily unavailable.")
    return HTTPException(502, f"A valid {what.lower()} could not be generated. Please try again.")


_MULTIPART_DOC = {
    "requestBody": {
        "required": True,
        "content": {"multipart/form-data": {"schema": {
            "type": "object",
            "properties": {
                "file": {"type": "string", "format": "binary", "description": "PDF, DOCX or TXT, at most 5 MB"},
                "text": {"type": "string", "minLength": 1, "maxLength": 40000},
            },
        }}},
    }
}
_LINKEDIN_DOC = json.loads(json.dumps(_MULTIPART_DOC))
_LINKEDIN_DOC["requestBody"]["content"]["multipart/form-data"]["schema"]["properties"]["existingEvidence"] = {
    "type": "string", "description": "JSON array of signed EvidenceItem objects from the CV step",
}


@router.post("/api/evidence/cv", response_model=EvidenceExtractionResponse, openapi_extra=_MULTIPART_DOC)
async def evidence_cv(request: Request) -> EvidenceExtractionResponse:
    _require_signing_key("Evidence extraction")
    try:
        text, source_ref, _form = await _source_text(request)
    except _UploadRejected as rejected:
        raise HTTPException(422, rejected.message) from None
    try:
        result = await extract_cv_evidence(text, source_ref)
    except AIStepError as error:
        raise _ai_error(error, "Evidence extraction") from None
    except Exception:
        raise HTTPException(500, "Evidence extraction could not be completed.") from None
    return EvidenceExtractionResponse(
        profileDraft=result.profileDraft, evidence=result.evidence, droppedClaims=result.droppedClaims,
    )


_EVIDENCE_LIST = TypeAdapter(list[EvidenceItem])


@router.post("/api/evidence/linkedin-pdf", response_model=LinkedInExtractionResponse, openapi_extra=_LINKEDIN_DOC)
async def evidence_linkedin(request: Request) -> LinkedInExtractionResponse:
    _require_signing_key("Evidence extraction")
    try:
        # File only: pasted text would let a candidate submit their own CV as a "second source".
        text, source_ref, form = await _source_text(request, allow_text=False)
        existing: list[EvidenceItem] = []
        raw_existing = form.get("existingEvidence")
        if isinstance(raw_existing, str) and raw_existing.strip():
            try:
                parsed = json.loads(raw_existing)
                if not isinstance(parsed, list) or len(parsed) > _MAX_EXISTING_EVIDENCE:
                    raise ValueError
                existing = _EVIDENCE_LIST.validate_python(parsed)
            except (ValueError, ValidationError):
                raise _UploadRejected("existingEvidence must be a JSON array of evidence items.") from None
            try:
                verify_evidence(existing)
            except SignatureError:
                raise _UploadRejected(UNVERIFIED_EVIDENCE) from None
    except _UploadRejected as rejected:
        raise HTTPException(422, rejected.message) from None
    try:
        result = await extract_linkedin_evidence(text, source_ref, existing)
    except AIStepError as error:
        raise _ai_error(error, "Evidence extraction") from None
    except Exception:
        raise HTTPException(500, "Evidence extraction could not be completed.") from None
    return LinkedInExtractionResponse(
        profileDraft=result.profileDraft, evidence=result.evidence, droppedClaims=result.droppedClaims,
    )


# --------------------------------------------------------------------------- roles

@router.get("/api/roles", response_model=RolesResponse)
async def roles() -> RolesResponse:
    catalogue = load_role_catalogue()
    today = current_date()
    summaries = []
    for role in catalogue.roles:
        requirement_set = catalogue.latest_requirement_set(role.id)
        if requirement_set is not None:
            summaries.append(role_summary(role, requirement_set, today))
    return RolesResponse(roles=summaries, fixtures=catalogue.fixtures)


def _resolve_role(catalogue: RoleCatalogue, role_id: str) -> tuple[RoleSeed, RequirementSet]:
    role = catalogue.role(role_id)
    requirement_set = catalogue.latest_requirement_set(role_id) if role else None
    if role is None or requirement_set is None:
        raise HTTPException(422, "Unknown role. Choose a role from the role list.")
    return role, requirement_set


# --------------------------------------------------------------------------- analysis

@router.post("/api/analyze", response_model=AnalyzeResponse)
async def analyze(request: AnalyzeRequest) -> AnalyzeResponse:
    _require_signing_key("Readiness analysis")
    role, requirement_set = _resolve_role(load_role_catalogue(), request.roleId)
    try:
        verify_evidence(request.evidence)
    except SignatureError:
        raise HTTPException(422, UNVERIFIED_EVIDENCE) from None
    try:
        links = await propose_links(requirement_set, request.evidence)
    except AIStepError as error:
        raise _ai_error(error, "Analysis") from None
    except Exception:
        raise HTTPException(500, "Analysis could not be completed.") from None
    # Mentor-reviewed projects link by skill tag, without AI (PROJECT_BRIEF.md "Adaptive plan").
    seen = {(link.criterionId, link.evidenceId) for link in links}
    links = links + [link for link in review_links(requirement_set, request.evidence)
                     if (link.criterionId, link.evidenceId) not in seen]
    today = current_date()
    views = compute_views(
        requirement_set=requirement_set, role_family=role.role_family, profile=request.profile,
        evidence=request.evidence, links=links, confidence=compute_confidence(role, today),
    )
    explanation = await explain(views, role.title)
    return AnalyzeResponse(
        role=role_summary(role, requirement_set, today), links=links, views=views,
        explanation=explanation, ruleVersions=RuleVersions(requirementSet=requirement_set.version),
    )


@router.post("/api/score", response_model=ScoreResponse)
async def score(request: ScoreRequest) -> ScoreResponse:
    """Deterministic what-if. No AI call of any kind."""
    _require_signing_key("Readiness analysis")
    role, requirement_set = _resolve_role(load_role_catalogue(), request.roleId)
    try:
        verify_evidence(request.evidence)
        verify_links(request.links, request.roleId, requirement_set.version)
    except SignatureError:
        raise HTTPException(422, UNVERIFIED_EVIDENCE) from None
    scored_ids = {c.id for c in requirement_set.criteria if not c.mandatory}
    what_if: dict[str, str] = {}
    for entry in request.whatIf:
        # Mandatory or unknown criteria are ignored: what-if never touches eligibility.
        if entry.criterionId in scored_ids:
            current = what_if.get(entry.criterionId)
            if current is None or TRUST_RANK[entry.assumeTrustLevel] > TRUST_RANK[current]:
                what_if[entry.criterionId] = entry.assumeTrustLevel
    confidence = compute_confidence(role, current_date())
    common = dict(
        requirement_set=requirement_set, role_family=role.role_family, profile=request.profile,
        evidence=request.evidence, links=request.links, confidence=confidence,
    )
    baseline = compute_views(**common)
    views = compute_views(**common, what_if=what_if) if what_if else baseline
    return ScoreResponse(
        views=views,
        baseline=Baseline(fit=baseline.fit.score, readiness=baseline.readiness.score),
        whatIfApplied=bool(what_if),
    )
