"""Versioned selection criteria for checked roles, taken from each official posting.

Each role in ``data/opportunities.py`` links to one or more ``RequirementSet``
versions here. A new version is appended (never edited in place) whenever the
company's stated requirements change or the team records a real market signal
that changes the weights. Scoring, gaps and plans recompute from the latest
version and show a "what changed and why" diff against the previous one.

Rules (AGENTS.md sections 5 and 9):
- Criteria come from the role's official source or a recorded MarketSignal.
- Weights are positive and are normalised by code; they need not sum to 1.
- ``mandatory`` criteria feed Eligibility states only, never a numeric score.
- Do not add synthetic or guessed requirement sets.
"""

from datetime import date

from pydantic import BaseModel, Field, HttpUrl


class Criterion(BaseModel):
    """One selection criterion, phrased as an atomic, checkable statement."""

    id: str = Field(min_length=1, pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    label: str = Field(min_length=1)
    label_ar: str | None = None
    weight: float = Field(gt=0)
    mandatory: bool = False
    # Optional structured rule for mandatory criteria, using the grammar in
    # services/scoring.py::_requirement_met (e.g. "graduationYear <= 2027",
    # "location: Cairo"). Without a rule, eligibility comes from linked evidence.
    rule: str | None = None
    # Set only when the role's source explicitly says this requirement does not
    # apply (e.g. waived for a track). Eligibility then shows "not_applicable".
    not_applicable: bool = False
    skills: list[str] = Field(default_factory=list, description="Skill tags used to pick resources and mentors")


class MarketSignal(BaseModel):
    """A dated observation from a real recruiter, engineer, mentor or alumnus."""

    id: str = Field(min_length=1)
    role: str = Field(min_length=1)
    region: str = Field(min_length=1)
    observation: str = Field(min_length=1)
    contributor: str = Field(min_length=1, description="Role and organisation, not a private name unless consented")
    observed_on: date
    source: str = Field(min_length=1, description="How it was collected, e.g. 'interview, 2026-11-18'")
    # Structured tags (PROJECT_BRIEF.md "Market signals contract"). Only these can
    # support a requirement change; ``observation`` is context and is never parsed.
    skills: list[str] = Field(default_factory=list)
    criterion_ids: list[str] = Field(default_factory=list)


class RequirementSet(BaseModel):
    role_id: str = Field(min_length=1)
    version: int = Field(ge=1)
    changed_on: date
    change_note: str = Field(min_length=1)
    source_urls: list[HttpUrl] = Field(default_factory=list)
    market_signal_ids: list[str] = Field(default_factory=list)
    criteria: list[Criterion] = Field(min_length=1)


# Append real, human-checked versions here. Keep every past version for diffs.
#
# Version 1 of each set below was imported from the role's official posting and
# self-reviewed by the project owner on 2026-11-18. Criteria, labels, weights,
# mandatory flags and skill tags are kept exactly as checked.
_CHECKED_ON = date(2026, 11, 18)
_IMPORT_NOTE = "Imported from the official posting (opencode curation, project owner self-reviewed)."

REQUIREMENT_SETS: list[RequirementSet] = [
    RequirementSet(
        role_id='amazon-10605091', version=1, changed_on=_CHECKED_ON, change_note=_IMPORT_NOTE,
        source_urls=['https://www.amazon.jobs/en/jobs/10605091/pricing-strategy-manager-meatr-dsp'],
        criteria=[
            Criterion(id='sql', label='SQL', weight=2, skills=['sql']),
            Criterion(id='excel-pivot-tables', label='Excel Pivot Tables', weight=2, skills=['excel-pivot-tables']),
            Criterion(id='excel-vlookup', label='Excel VLOOKUP', weight=2, skills=['excel-vlookup']),
            Criterion(id='data-analysis', label='Data analysis', weight=2, skills=['data-analysis']),
            Criterion(id='process-improvement', label='Process improvement', weight=2, skills=['process-improvement']),
            Criterion(id='program-requirements-definition', label='Program requirements definition', weight=2, skills=['program-requirements-definition']),
            Criterion(id='english-fluent', label='English (fluent)', weight=2, mandatory=True, skills=['english-fluent']),
            Criterion(id='bachelor-s-degree-in-management-business-adminis', label="Bachelor's degree in management, business administration, economics, engineering, marketing", weight=2, mandatory=True, skills=['bachelor-s-degree-in-management-busines']),
            Criterion(id='5-years-of-defining-and-implementing-process-imp', label='5+ years of defining and implementing process improvement initiatives using data and metrics experience', weight=2, mandatory=True, skills=['5-years-of-defining-and-implementing-pr']),
            Criterion(id='knowledge-of-excel-pivot-tables-vlookups-at-an-a', label='Knowledge of Excel (Pivot Tables, VLookUps) at an advanced level and SQL', weight=2, skills=['knowledge-of-excel-pivot-tables-vlooku']),
            Criterion(id='experience-defining-program-requirements-and-usi', label='Experience defining program requirements and using data and metrics to determine improvements', weight=2, skills=['experience-defining-program-requirements']),
            Criterion(id='speak-write-and-read-fluently-in-english', label='Speak, write, and read fluently in English', weight=2, mandatory=True, skills=['speak-write-and-read-fluently-in-engli']),
        ],
    ),
    RequirementSet(
        role_id='amazon-10597471', version=1, changed_on=_CHECKED_ON, change_note=_IMPORT_NOTE,
        source_urls=['https://www.amazon.jobs/en/jobs/10597471/brand-specialist-e-commerce-strategic-account-management-avs-amazon-vendor-services'],
        criteria=[
            Criterion(id='microsoft-excel', label='Microsoft Excel', weight=2, skills=['microsoft-excel']),
            Criterion(id='business-english', label='Business English', weight=2, skills=['business-english']),
            Criterion(id='analytical-skills', label='Analytical skills', weight=2, skills=['analytical-skills']),
            Criterion(id='problem-solving', label='Problem solving', weight=2, skills=['problem-solving']),
            Criterion(id='negotiation', label='Negotiation', weight=2, skills=['negotiation']),
            Criterion(id='customer-support-stakeholder-management-or-accou', label='Customer support, stakeholder management, or account management', weight=2, skills=['customer-support-stakeholder-management']),
            Criterion(id='e-commerce-hi-tech-retail-or-management-consulti', label='E-commerce, hi-tech, retail, or management consulting', weight=2, skills=['e-commerce-hi-tech-retail-or-management']),
            Criterion(id='bachelor-s-degree-in-supply-chain-business-engin', label="Bachelor's degree in Supply Chain, Business, Engineering, or a related field", weight=2, mandatory=True, skills=['bachelor-s-degree-in-supply-chain-busin']),
            Criterion(id='1-years-of-customer-support-or-4-years-of-stakeh', label='1+ years of customer support, or 4+ years of stakeholder or account management experience', weight=2, mandatory=True, skills=['1-years-of-customer-support-or-4-year']),
            Criterion(id='knowledge-of-microsoft-office-products-and-appli', label='Knowledge of Microsoft Office products and applications (especially Excel) at an advanced level', weight=2, skills=['knowledge-of-microsoft-office-products-a']),
            Criterion(id='experience-in-e-commerce-hi-tech-retail-industry', label='Experience in e-commerce/Hi-tech/Retail industry or management consulting with focus on one of these industries', weight=2, skills=['experience-in-e-commerce-hi-tech-retail']),
            Criterion(id='experience-in-business-english-skills-both-verba', label='Experience in Business English skills, both verbal and written', weight=2, skills=['experience-in-business-english-skills-b']),
        ],
    ),
    RequirementSet(
        role_id='amazon-10575522', version=1, changed_on=_CHECKED_ON, change_note=_IMPORT_NOTE,
        source_urls=['https://www.amazon.jobs/en/jobs/10575522/supply-chain-analyst-supply-chain-execution'],
        criteria=[
            Criterion(id='sql-complex-queries', label='SQL complex queries', weight=2, skills=['sql-complex-queries']),
            Criterion(id='etl', label='ETL', weight=2, skills=['etl']),
            Criterion(id='data-warehousing', label='Data warehousing', weight=2, skills=['data-warehousing']),
            Criterion(id='excel-pivot-tables', label='Excel Pivot Tables', weight=2, skills=['excel-pivot-tables']),
            Criterion(id='excel-macros', label='Excel Macros', weight=2, skills=['excel-macros']),
            Criterion(id='excel-index-match', label='Excel INDEX/MATCH', weight=2, skills=['excel-index-match']),
            Criterion(id='excel-vlookup', label='Excel VLOOKUP', weight=2, skills=['excel-vlookup']),
            Criterion(id='excel-vba', label='Excel VBA', weight=2, skills=['excel-vba']),
            Criterion(id='excel-data-links', label='Excel data links', weight=2, skills=['excel-data-links']),
            Criterion(id='data-analysis', label='Data analysis', weight=2, skills=['data-analysis']),
            Criterion(id='bi-reporting-and-data-visualization-quicksight-t', label='BI reporting and data visualization (QuickSight, Tableau, Power BI, or similar)', weight=2, skills=['bi-reporting-and-data-visualization-quic']),
            Criterion(id='english-fluent', label='English (fluent)', weight=2, mandatory=True, skills=['english-fluent']),
        ],
    ),
    RequirementSet(
        role_id='amazon-3164498', version=1, changed_on=_CHECKED_ON, change_note=_IMPORT_NOTE,
        source_urls=['https://www.amazon.jobs/en/jobs/3164498/automation-engineer-reliability-maintenance-engineering'],
        criteria=[
            Criterion(id='plc-controlled-automation', label='PLC-controlled automation', weight=2, skills=['plc-controlled-automation']),
            Criterion(id='controls-fault-diagnosis', label='Controls fault diagnosis', weight=2, skills=['controls-fault-diagnosis']),
            Criterion(id='iec-61131-3', label='IEC 61131-3', weight=2, skills=['iec-61131-3']),
            Criterion(id='scada', label='SCADA', weight=2, skills=['scada']),
            Criterion(id='oee-systems', label='OEE systems', weight=2, skills=['oee-systems']),
            Criterion(id='mechanical-drawing-interpretation', label='Mechanical drawing interpretation', weight=2, skills=['mechanical-drawing-interpretation']),
            Criterion(id='electrical-drawing-interpretation', label='Electrical drawing interpretation', weight=2, skills=['electrical-drawing-interpretation']),
            Criterion(id='root-cause-analysis', label='Root cause analysis', weight=2, skills=['root-cause-analysis']),
            Criterion(id='experience-with-plc-controlled-automation-and-is', label='Experience with PLC controlled automation and issue diagnosis in a continuous process or production environment', weight=2, skills=['experience-with-plc-controlled-automatio']),
            Criterion(id='conveyor-systems', label='Conveyor systems', weight=1, skills=['conveyor-systems']),
            Criterion(id='sortation-systems', label='Sortation systems', weight=1, skills=['sortation-systems']),
            Criterion(id='experience-supporting-a-wide-range-of-different', label='Experience supporting a wide range of different conveyors and sortation systems', weight=1, skills=['experience-supporting-a-wide-range-of-di']),
        ],
    ),
    RequirementSet(
        role_id='amazon-10573699', version=1, changed_on=_CHECKED_ON, change_note=_IMPORT_NOTE,
        source_urls=['https://www.amazon.jobs/en/jobs/10573699/catalog-specialist-amazon-now'],
        criteria=[
            Criterion(id='microsoft-excel', label='Microsoft Excel', weight=2, skills=['microsoft-excel']),
            Criterion(id='sql', label='SQL', weight=2, skills=['sql']),
            Criterion(id='bachelor-s-degree', label="Bachelor's degree", weight=2, mandatory=True, skills=['bachelor-s-degree']),
            Criterion(id='experience-with-microsoft-office-especially-exce', label='Experience with Microsoft Office (especially Excel)', weight=2, skills=['experience-with-microsoft-office-especi']),
            Criterion(id='knowledge-of-sql', label='Knowledge of SQL', weight=2, skills=['knowledge-of-sql']),
            Criterion(id='1-years-of-work-experience', label='1+ years of work experience', weight=2, mandatory=True, skills=['1-years-of-work-experience']),
            Criterion(id='written-and-oral-communication', label='Written and oral communication', weight=1, skills=['written-and-oral-communication']),
            Criterion(id='general-ai-tools', label='General AI tools', weight=1, skills=['general-ai-tools']),
            Criterion(id='experience-in-written-and-oral-communication-inc', label='Experience in written and oral communication, including the ability to communicate with all levels in the organization (technical, business, executive)', weight=1, skills=['experience-in-written-and-oral-communica']),
            Criterion(id='knowledge-of-general-ai-tools', label='Knowledge of general AI tools', weight=1, skills=['knowledge-of-general-ai-tools']),
        ],
    ),
    RequirementSet(
        role_id='amazon-10507731', version=1, changed_on=_CHECKED_ON, change_note=_IMPORT_NOTE,
        source_urls=['https://www.amazon.jobs/en/jobs/10507731/vendor-operations-associate-amazon-now'],
        criteria=[
            Criterion(id='microsoft-excel', label='Microsoft Excel', weight=2, skills=['microsoft-excel']),
            Criterion(id='cross-functional-collaboration', label='Cross-functional collaboration', weight=2, skills=['cross-functional-collaboration']),
            Criterion(id='project-management', label='Project management', weight=2, skills=['project-management']),
            Criterion(id='prioritization', label='Prioritization', weight=2, skills=['prioritization']),
            Criterion(id='time-management', label='Time management', weight=2, skills=['time-management']),
            Criterion(id='bachelor-s-degree-in-business-operations-supply', label="Bachelor's degree in Business, Operations, Supply Chain Management, Engineering, or a related field", weight=2, mandatory=True, skills=['bachelor-s-degree-in-business-operation']),
            Criterion(id='3-years-of-vendor-management-or-2-years-of-relev', label='3+ years of vendor management, or 2+ years of relevant discipline work experience', weight=2, mandatory=True, skills=['3-years-of-vendor-management-or-2-yea']),
            Criterion(id='knowledge-of-excel-skills-to-be-able-to-refine-d', label='Knowledge of Excel skills to be able to refine data and prepare business reports', weight=2, skills=['knowledge-of-excel-skills-to-be-able-to']),
            Criterion(id='experience-working-effectively-across-cross-func', label='Experience working effectively across cross-functional teams and partnering well with people at all levels within an organization', weight=2, skills=['experience-working-effectively-across-cr']),
            Criterion(id='experience-managing-multiple-projects-prioritizi', label='Experience managing multiple projects, prioritizing, planning, and managing time', weight=2, skills=['experience-managing-multiple-projects-p']),
            Criterion(id='excel-vba', label='Excel VBA', weight=1, skills=['excel-vba']),
            Criterion(id='excel-pivot-tables', label='Excel Pivot Tables', weight=1, skills=['excel-pivot-tables']),
        ],
    ),
    RequirementSet(
        role_id='amazon-10574365', version=1, changed_on=_CHECKED_ON, change_note=_IMPORT_NOTE,
        source_urls=['https://www.amazon.jobs/en/jobs/10574365/2027-program-manager-intern-amazon-operations'],
        criteria=[
            Criterion(id='english-advanced', label='English (advanced)', weight=2, skills=['english-advanced']),
            Criterion(id='currently-enrolled-in-or-will-receive-a-bachelor', label='Currently enrolled in or will receive a Bachelor’s or Master’s Degree with a graduation date between December 2027 and June 2028', weight=2, mandatory=True, skills=['currently-enrolled-in-or-will-receive-a']),
            Criterion(id='advanced-proficiency-in-verbal-and-written-engli', label='Advanced proficiency in verbal and written English', weight=2, skills=['advanced-proficiency-in-verbal-and-writt']),
            Criterion(id='available-to-commence-an-internship-between-janu', label='Available to commence an internship between January and December 2027. Yes, our start dates are flexible! You should then be available for 3-6 months, full time (40h/week).', weight=2, skills=['available-to-commence-an-internship-betw']),
        ],
    ),
    RequirementSet(
        role_id='amazon-10555808', version=1, changed_on=_CHECKED_ON, change_note=_IMPORT_NOTE,
        source_urls=['https://www.amazon.jobs/en/jobs/10555808/2027-area-manager-intern-amazon-operations'],
        criteria=[
            Criterion(id='english-advanced', label='English (advanced)', weight=2, skills=['english-advanced']),
            Criterion(id='analytical-skills', label='Analytical skills', weight=2, skills=['analytical-skills']),
            Criterion(id='currently-enrolled-in-or-will-receive-a-bachelor', label='Currently enrolled in or will receive a Bachelor’s or Master’s Degree with a graduation date between December 2027 and June 2028', weight=2, mandatory=True, skills=['currently-enrolled-in-or-will-receive-a']),
            Criterion(id='advanced-proficiency-in-verbal-and-written-engli', label='Advanced proficiency in verbal and written English', weight=2, skills=['advanced-proficiency-in-verbal-and-writt']),
            Criterion(id='available-to-commence-an-internship-between-janu', label='Available to commence an internship between January and December 2027. Yes, our start dates are flexible! You should then be available for 3-6 months, full time (40h/week).', weight=2, skills=['available-to-commence-an-internship-betw']),
        ],
    ),
    RequirementSet(
        role_id='amazon-10575772', version=1, changed_on=_CHECKED_ON, change_note=_IMPORT_NOTE,
        source_urls=['https://www.amazon.jobs/en/jobs/10575772/2027-whs-intern'],
        criteria=[
            Criterion(id='english-advanced', label='English (advanced)', weight=2, skills=['english-advanced']),
            Criterion(id='analytical-skills', label='Analytical skills', weight=2, skills=['analytical-skills']),
            Criterion(id='organizational-skills', label='Organizational skills', weight=2, skills=['organizational-skills']),
            Criterion(id='interpersonal-skills', label='Interpersonal skills', weight=2, skills=['interpersonal-skills']),
            Criterion(id='written-and-verbal-communication', label='Written and verbal communication', weight=2, skills=['written-and-verbal-communication']),
            Criterion(id='cross-functional-collaboration', label='Cross-functional collaboration', weight=2, skills=['cross-functional-collaboration']),
            Criterion(id='currently-enrolled-in-or-will-receive-a-bachelor', label="Currently enrolled in or will receive a Bachelor's or Master's Degree with a graduation date between December 2027 and June 2028", weight=2, mandatory=True, skills=['currently-enrolled-in-or-will-receive-a']),
            Criterion(id='advanced-proficiency-in-verbal-and-written-engli', label='Advanced proficiency in verbal and written English', weight=2, skills=['advanced-proficiency-in-verbal-and-writt']),
            Criterion(id='available-to-commence-an-internship-between-janu', label='Available to commence an internship between January and December 2027. Yes, our start dates are flexible! You should then be available for 3-6 months, full time (40h/week).', weight=2, skills=['available-to-commence-an-internship-betw']),
            Criterion(id='right-to-work-in-the-country-of-employment-by-th', label='Right to work in the country of employment by the internship start date', weight=2, skills=['right-to-work-in-the-country-of-employme']),
        ],
    ),
    RequirementSet(
        role_id='jumia-4975134101', version=1, changed_on=_CHECKED_ON, change_note=_IMPORT_NOTE,
        source_urls=['https://job-boards.eu.greenhouse.io/jumia/jobs/4975134101'],
        criteria=[
            Criterion(id='key-account-management', label='Key account management', weight=2, skills=['key-account-management']),
            Criterion(id='strategic-planning', label='Strategic planning', weight=2, skills=['strategic-planning']),
            Criterion(id='negotiation', label='Negotiation', weight=2, skills=['negotiation']),
            Criterion(id='analytical-skills', label='Analytical skills', weight=2, skills=['analytical-skills']),
            Criterion(id='excel', label='Excel', weight=2, skills=['excel']),
            Criterion(id='crm-software', label='CRM software', weight=2, skills=['crm-software']),
            Criterion(id='sales-management-tools', label='Sales management tools', weight=2, skills=['sales-management-tools']),
            Criterion(id='written-and-verbal-communication', label='Written and verbal communication', weight=2, skills=['written-and-verbal-communication']),
            Criterion(id='interpersonal-skills', label='Interpersonal skills', weight=2, skills=['interpersonal-skills']),
            Criterion(id='problem-solving', label='Problem solving', weight=2, skills=['problem-solving']),
            Criterion(id='electronics-category-knowledge', label='Electronics category knowledge', weight=2, skills=['electronics-category-knowledge']),
            Criterion(id='market-dynamics', label='Market dynamics', weight=2, skills=['market-dynamics']),
        ],
    ),
    RequirementSet(
        role_id='anyone-ai-42b1c3db', version=1, changed_on=_CHECKED_ON, change_note=_IMPORT_NOTE,
        source_urls=['https://jobs.ashbyhq.com/anyone-ai/42b1c3db-7d03-4b38-9b07-9820235e93ba'],
        criteria=[
            Criterion(id='mathematical-modeling', label='Mathematical modeling', weight=2, skills=['mathematical-modeling']),
            Criterion(id='proof-based-reasoning', label='Proof-based reasoning', weight=2, skills=['proof-based-reasoning']),
            Criterion(id='applied-mathematics', label='Applied mathematics', weight=2, skills=['applied-mathematics']),
            Criterion(id='computational-mathematics', label='Computational mathematics', weight=2, skills=['computational-mathematics']),
            Criterion(id='python', label='Python', weight=2, skills=['python']),
            Criterion(id='numpy-scipy-pandas-or-similar-libraries', label='NumPy, SciPy, pandas, or similar libraries', weight=2, skills=['numpy-scipy-pandas-or-similar-libraries']),
            Criterion(id='algorithms', label='Algorithms', weight=2, skills=['algorithms']),
            Criterion(id='numerical-methods', label='Numerical methods', weight=2, skills=['numerical-methods']),
            Criterion(id='mathematical-problem-design', label='Mathematical problem design', weight=2, skills=['mathematical-problem-design']),
            Criterion(id='technical-writing-in-english', label='Technical writing in English', weight=2, skills=['technical-writing-in-english']),
            Criterion(id='attention-to-detail', label='Attention to detail', weight=2, skills=['attention-to-detail']),
            Criterion(id='master-s-or-phd-in-mathematics-or-a-closely-rela', label="Master's or PhD in Mathematics or a closely related field", weight=2, mandatory=True, skills=['master-s-or-phd-in-mathematics-or-a-clos']),
        ],
    ),
    RequirementSet(
        role_id='decima-4727913006', version=1, changed_on=_CHECKED_ON, change_note=_IMPORT_NOTE,
        source_urls=['https://job-boards.greenhouse.io/decimainternational/jobs/4727913006'],
        criteria=[
            Criterion(id='program-and-portfolio-planning', label='Program and portfolio planning', weight=2, skills=['program-and-portfolio-planning']),
            Criterion(id='primavera-p6', label='Primavera P6', weight=2, skills=['primavera-p6']),
            Criterion(id='scheduling', label='Scheduling', weight=2, skills=['scheduling']),
            Criterion(id='scenario-analysis', label='Scenario analysis', weight=2, skills=['scenario-analysis']),
            Criterion(id='executive-communication', label='Executive communication', weight=2, skills=['executive-communication']),
            Criterion(id='microsoft-powerpoint', label='Microsoft PowerPoint', weight=2, skills=['microsoft-powerpoint']),
            Criterion(id='microsoft-excel', label='Microsoft Excel', weight=2, skills=['microsoft-excel']),
            Criterion(id='english-spoken-and-written', label='English (spoken and written)', weight=2, skills=['english-spoken-and-written']),
            Criterion(id='experience-leading-program-or-portfolio-planning', label='Experience leading program or portfolio planning for complex capital projects, including early development and transition into execution', weight=2, skills=['experience-leading-program-or-portfolio']),
            Criterion(id='bachelor-s-degree-in-engineering-construction-ma', label="Bachelor's degree in engineering, construction management, project management, or a related technical field", weight=2, mandatory=True, skills=['bachelor-s-degree-in-engineering-constr']),
            Criterion(id='a-track-record-of-building-credible-plans-from-i', label='A track record of building credible plans from incomplete inputs and using them to inform business decisions', weight=2, skills=['a-track-record-of-building-credible-plan']),
            Criterion(id='availability-for-approximately-20-part-time-hour', label='Availability for approximately 20 part-time hours per week, with possible partial overlap with US time zones', weight=2, skills=['availability-for-approximately-20-part-t']),
        ],
    ),
]
MARKET_SIGNALS: list[MarketSignal] = []


# Approved market-signal versions loaded from the store (services/market_store.py).
# Process-local cache; ``data.opportunities.load_role_catalogue`` overlays them on top
# of the versions above. Never edited by hand.
_RUNTIME_REQUIREMENT_SETS: list[RequirementSet] = []


def set_runtime_requirement_sets(sets: list[RequirementSet]) -> None:
    """Replace the cached approved versions (called after each store load)."""
    _RUNTIME_REQUIREMENT_SETS[:] = [rs.model_copy(deep=True) for rs in sets]


def runtime_requirement_sets() -> list[RequirementSet]:
    return [rs.model_copy(deep=True) for rs in _RUNTIME_REQUIREMENT_SETS]


def clear_runtime_requirement_sets() -> None:
    _RUNTIME_REQUIREMENT_SETS.clear()


def overlay_requirement_sets(base: list[RequirementSet], role_ids: set[str]) -> list[RequirementSet]:
    """Base versions plus approved runtime versions that continue them without a gap.

    Only roles in ``role_ids`` get an overlay, and a runtime version is used only when
    it is exactly one above the role's latest version so far, so a hand-edited data
    file and an approved version can never both claim the same number.
    """
    result = [rs.model_copy(deep=True) for rs in base]
    latest = {}
    for rs in result:
        latest[rs.role_id] = max(latest.get(rs.role_id, 0), rs.version)
    blocked: set[str] = set()
    for rs in sorted(_RUNTIME_REQUIREMENT_SETS, key=lambda item: (item.role_id, item.version)):
        if rs.role_id not in role_ids or rs.role_id not in latest or rs.role_id in blocked:
            continue
        if rs.version == latest[rs.role_id] + 1:
            result.append(rs.model_copy(deep=True))
            latest[rs.role_id] = rs.version
        else:
            # A collision with a hand-edited version, or a gap: stop overlaying this role.
            blocked.add(rs.role_id)
    return result


def get_requirement_versions(role_id: str) -> list[RequirementSet]:
    """All versions for a role, oldest first (copies)."""
    versions = [rs for rs in REQUIREMENT_SETS if rs.role_id == role_id]
    return [rs.model_copy(deep=True) for rs in sorted(versions, key=lambda rs: rs.version)]


def get_latest_requirement_set(role_id: str) -> RequirementSet | None:
    versions = get_requirement_versions(role_id)
    return versions[-1] if versions else None
