"""linking-v2: the deterministic term pre-pass of services/criterion_linking.py.

No key and no network: the AI step is a fake. Run from the repo root:
python -m unittest discover -s tests -v
"""

import asyncio
import os
import unittest
from datetime import date
from unittest.mock import AsyncMock, patch

from data.requirement_sets import Criterion, RequirementSet
from models.evidence import EvidenceItem
from services import criterion_linking
from services.criterion_linking import LINK_RULE_VERSION, _Link, _Links, propose_links, term_links
from services.quote_check import quote_found, substantial


def item(item_id: str, quote: str, claim: str | None = None, category: str = "skill") -> EvidenceItem:
    return EvidenceItem(id=item_id, claim=claim or quote, category=category, sourceType="cv",
                        sourceRef="cv.pdf", quote=quote, trustLevel="claimed", userApproved=True)


def criterion(criterion_id: str, label: str, skills: list[str] | None = None) -> Criterion:
    return Criterion(id=criterion_id, label=label, weight=1, skills=skills or [])


def pairs(links) -> set[tuple[str, str]]:
    return {(c, e) for c, e, _ in links}


EXCEL = item("e1", "Proficient in Excel (pivot tables, VLOOKUP)")


class TermLinkTests(unittest.TestCase):
    def test_vlookup_in_the_quote_links_the_excel_vlookup_criterion(self) -> None:
        links = term_links([criterion("excel-vlookup", "Excel VLOOKUP", ["excel-vlookup"])], [EXCEL])
        self.assertEqual(pairs(links), {("excel-vlookup", "e1")})
        quote = links[0][2]
        self.assertTrue(quote_found(quote, EXCEL.quote))
        self.assertTrue(substantial(quote))
        self.assertIn("VLOOKUP", quote)

    def test_skill_tag_alone_can_trigger_and_terms_need_not_be_adjacent(self) -> None:
        links = term_links([criterion("pivots", "Pivots", ["excel-pivot-tables"])], [EXCEL])
        self.assertEqual(pairs(links), {("pivots", "e1")})

    def test_every_distinctive_term_must_appear(self) -> None:
        self.assertEqual(term_links([criterion("macros", "Excel Macros")], [EXCEL]), [])
        self.assertEqual(term_links([criterion("eng", "English (fluent)")], [item("e2", "English (intermediate)")]), [])

    def test_java_does_not_link_javascript(self) -> None:
        evidence = [item("e1", "JavaScript, React, HTML"), item("e2", "Built a Java service with Spring")]
        self.assertEqual(pairs(term_links([criterion("java", "Java")], evidence)), {("java", "e2")})
        self.assertEqual(pairs(term_links([criterion("js", "JavaScript")], evidence)), {("js", "e1")})

    def test_known_synonyms_follow_the_missing_from_cv_tags(self) -> None:
        self.assertEqual(pairs(term_links([criterion("js", "JavaScript")], [item("e1", "JS and Node")])),
                         {("js", "e1")})

    def test_generic_words_alone_never_link(self) -> None:
        evidence = [item("e1", "Performed data analysis of weekly sales data", category="experience"),
                    item("e2", "Strong problem solving and communication skills")]
        criteria = [criterion("data-analysis", "Data analysis", ["data-analysis"]),
                    criterion("problem-solving", "Problem solving"), criterion("comms", "Communication skills")]
        self.assertEqual(term_links(criteria, evidence), [])

    def test_short_ambiguous_tokens_and_long_criteria_never_link(self) -> None:
        evidence = [item("e1", "Go to person for R and D reports"),
                    item("e2", "Excel (pivot tables, VLOOKUP) at an advanced level and SQL")]
        criteria = [criterion("go", "Go"), criterion("r", "R"),
                    criterion("long", "Knowledge of Excel (Pivot Tables, VLookUps) at an advanced level and SQL")]
        self.assertEqual(term_links(criteria, evidence), [])

    def test_short_token_counts_beside_a_longer_one(self) -> None:
        evidence = [item("e1", "Power BI dashboards"), item("e2", "Power tools")]
        self.assertEqual(pairs(term_links([criterion("pbi", "Power BI")], evidence)), {("pbi", "e1")})

    def test_terms_far_apart_do_not_link(self) -> None:
        far = item("e1", "Excel was used in a long project that ran over many months before we also tried VLOOKUP")
        self.assertEqual(term_links([criterion("excel-vlookup", "Excel VLOOKUP")], [far]), [])

    def test_arabic_label_and_quote(self) -> None:
        links = term_links([criterion("excel", "إكسل")], [item("e1", "أجيد برنامج اكسل")])
        self.assertEqual(pairs(links), {("excel", "e1")})
        self.assertTrue(quote_found(links[0][2], "أجيد برنامج اكسل"))


class ProposeLinksTests(unittest.TestCase):
    def setUp(self) -> None:
        patcher = patch.dict(os.environ, {"EVIDENCE_SIGNING_KEY": "test-signing-key-0123456789abcdef-0123"})
        patcher.start()
        self.addCleanup(patcher.stop)
        criterion_linking.clear_link_cache()
        self.addCleanup(criterion_linking.clear_link_cache)

    def test_pre_pass_and_ai_links_are_merged_without_duplicates(self) -> None:
        requirement_set = RequirementSet(
            role_id="test-role", version=1, changed_on=date(2026, 11, 19), change_note="test",
            criteria=[criterion("excel-vlookup", "Excel VLOOKUP"), criterion("data-analysis", "Data analysis")],
        )
        ai_links = _Links(links=[
            _Link(criterionId="excel-vlookup", evidenceId="e1", quote="pivot tables, VLOOKUP"),  # duplicate pair
            _Link(criterionId="data-analysis", evidenceId="e1", quote="Excel (pivot tables"),
        ])
        with patch.object(criterion_linking, "call_structured", new=AsyncMock(return_value=ai_links)):
            links = asyncio.run(propose_links(requirement_set, [EXCEL]))
        self.assertEqual([(l.criterionId, l.evidenceId) for l in links],
                         [("excel-vlookup", "e1"), ("data-analysis", "e1")])
        self.assertTrue(all(quote_found(l.quote, EXCEL.quote) for l in links))
        self.assertEqual(LINK_RULE_VERSION, "linking-v2")


if __name__ == "__main__":
    unittest.main()
