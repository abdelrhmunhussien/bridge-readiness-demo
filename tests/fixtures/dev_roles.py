"""SYNTHETIC dev fixtures for the Day 1 role flow. NOT real roles or companies.

Loaded by data/opportunities.py only when BRIDGE_DEV_FIXTURES is exactly "true";
the API then returns ``fixtures: true`` and the UI must show a visible banner.
Every title starts with "DEMO FIXTURE —", the company is "Demo Company (fixture)",
and no source is claimed, so confidence is always "unverified". Never copy these
into data/opportunities.py or data/requirement_sets.py.
"""

from datetime import date

from data.opportunities import RoleSeed
from data.requirement_sets import Criterion, RequirementSet


_COMPANY = "Demo Company (fixture)"
_CHANGED_ON = date(2026, 11, 17)
_NOTE = "Synthetic fixture for local development; not taken from any real posting."

DEV_ROLES: list[RoleSeed] = [
    RoleSeed(
        id="fixture-backend-intern", title="DEMO FIXTURE — Backend engineering intern",
        title_ar="بيانات تجريبية — متدرب هندسة الخلفية", company=_COMPANY, type="internship",
        role_family="backend", location="Cairo (fixture)",
    ),
    RoleSeed(
        id="fixture-frontend-junior", title="DEMO FIXTURE — Junior frontend developer",
        title_ar="بيانات تجريبية — مطور واجهات مبتدئ", company=_COMPANY, type="entry_level_job",
        role_family="frontend", location="Alexandria (fixture)",
    ),
    RoleSeed(
        id="fixture-data-intern", title="DEMO FIXTURE — Data analysis intern",
        title_ar="بيانات تجريبية — متدرب تحليل بيانات", company=_COMPANY, type="internship",
        role_family="data", location="Remote, Egypt (fixture)",
    ),
]

DEV_REQUIREMENT_SETS: list[RequirementSet] = [
    RequirementSet(
        role_id="fixture-backend-intern", version=1, changed_on=_CHANGED_ON, change_note=_NOTE,
        criteria=[
            Criterion(id="graduation-window", label="Graduating in 2027 or earlier",
                      weight=1, mandatory=True, rule="graduationYear <= 2027"),
            Criterion(id="enrolled-cs-related", label="Studying computer science, engineering or a related field",
                      weight=1, mandatory=True),
            Criterion(id="python", label="Python programming", weight=3, skills=["python"]),
            Criterion(id="rest-apis", label="Building REST APIs", weight=3, skills=["rest-apis", "fastapi"]),
            Criterion(id="sql", label="SQL and relational databases", weight=2, skills=["sql", "postgresql"]),
            Criterion(id="git", label="Version control with Git", weight=1, skills=["git"]),
            Criterion(id="testing", label="Writing automated tests", weight=1, skills=["testing"]),
            Criterion(id="team-project", label="A shipped team project", weight=2, skills=["teamwork", "projects"]),
        ],
    ),
    RequirementSet(
        role_id="fixture-frontend-junior", version=1, changed_on=_CHANGED_ON, change_note=_NOTE,
        criteria=[
            Criterion(id="english-level", label="English at intermediate level or above",
                      weight=1, mandatory=True, rule="english: intermediate"),
            Criterion(id="javascript", label="JavaScript or TypeScript", weight=3, skills=["javascript", "typescript"]),
            Criterion(id="react", label="React", weight=3, skills=["react"]),
            Criterion(id="css", label="Responsive CSS layouts", weight=2, skills=["css"]),
            Criterion(id="git", label="Version control with Git", weight=1, skills=["git"]),
            Criterion(id="portfolio", label="A public portfolio project", weight=2, skills=["projects"]),
        ],
    ),
    RequirementSet(
        role_id="fixture-data-intern", version=1, changed_on=_CHANGED_ON, change_note=_NOTE,
        criteria=[
            Criterion(id="graduation-from", label="Graduating in 2026 or later",
                      weight=1, mandatory=True, rule="graduationYear >= 2026"),
            Criterion(id="python", label="Python for data analysis", weight=3, skills=["python", "pandas"]),
            Criterion(id="sql", label="SQL queries", weight=3, skills=["sql"]),
            Criterion(id="statistics", label="Basic statistics", weight=2, skills=["statistics"]),
            Criterion(id="visualisation", label="Data visualisation", weight=2, skills=["data-visualisation"]),
            Criterion(id="communication", label="Presenting findings clearly", weight=1, skills=["communication"]),
        ],
    ),
]
