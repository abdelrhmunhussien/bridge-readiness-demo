"""Never-inflate claim guard and stated-degree fallback (services/evidence_extraction.py).

The AI step is a fake; no key and no network. Run from the repo root:
python -m unittest discover -s tests -v
"""

import asyncio
import os
import unittest
from unittest.mock import AsyncMock, patch

from services import evidence_extraction as ex
from services.evidence_extraction import deflate_claim, stated_degree


SKILLS_LINE = "SQL, Python, Excel (pivot tables, VLOOKUP), Power BI dashboards"


def extraction(claims, education=None):
    return ex._Extraction.model_validate({
        "profile": {"educationLevel": education, "major": None, "graduationYear": None,
                    "location": None, "englishLevel": None},
        "claims": claims,
    })


class DeflateClaimTests(unittest.TestCase):
    def test_proficiency_words_absent_from_the_quote_are_removed(self) -> None:
        self.assertEqual(deflate_claim("Proficient in SQL", SKILLS_LINE), "SQL")
        self.assertEqual(deflate_claim("Proficient in Python", SKILLS_LINE), "Python")
        self.assertEqual(deflate_claim("Highly skilled Python developer", SKILLS_LINE), "Python developer")
        self.assertEqual(deflate_claim("Strong and excellent Excel", SKILLS_LINE), "Excel")
        self.assertEqual(deflate_claim("Expert in Power BI", SKILLS_LINE), "Power BI")
        self.assertEqual(deflate_claim("Advanced SQL with mastery of Excel", SKILLS_LINE), "SQL with Excel")

    def test_words_the_quote_contains_are_kept(self) -> None:
        quote = "Proficient in Excel (pivot tables, VLOOKUP)"
        self.assertEqual(deflate_claim("Proficient in Excel (pivot tables, VLOOKUP)", quote), quote)
        self.assertEqual(deflate_claim("Fluent English", "English (fluency: C2)"), "Fluent English")
        self.assertEqual(deflate_claim("Advanced Excel", "Excel (ADVANCED)"), "Advanced Excel")
        self.assertEqual(deflate_claim("Lists SQL as a skill", SKILLS_LINE), "Lists SQL as a skill")

    def test_a_claim_left_empty_falls_back_to_the_quote(self) -> None:
        self.assertEqual(deflate_claim("Expert", SKILLS_LINE), SKILLS_LINE)
        self.assertEqual(deflate_claim("Very strong", "python"), "Python")

    def test_arabic_proficiency_words(self) -> None:
        self.assertEqual(deflate_claim("محترف في Excel", "Excel، SQL"), "Excel")
        self.assertEqual(deflate_claim("متمكن من Python", "Python و SQL"), "Python")
        self.assertEqual(deflate_claim("خبيرة في تحليل البيانات", "تحليل البيانات باستخدام Python"), "تحليل البيانات")
        self.assertEqual(deflate_claim("SQL متقدم", "SQL"), "SQL")
        self.assertEqual(deflate_claim("يستخدم Excel بإتقان", "Excel"), "يستخدم Excel")
        # Kept when the document says it, with or without hamza or prefixes.
        self.assertEqual(deflate_claim("خبير في SQL", "خبير في SQL"), "خبير في SQL")
        self.assertEqual(deflate_claim("يتحدث الإنجليزية بطلاقة", "الإنجليزية: طلاقة"), "يتحدث الإنجليزية بطلاقة")


class StatedDegreeTests(unittest.TestCase):
    def test_english_degrees_are_read_as_written(self) -> None:
        cases = {
            "BSc Computer Engineering, Cairo University, expected graduation 2027": "BSc",
            "B.Sc. in CS": "B.Sc.", "BS Computer Science": "BS", "BA in Economics": "BA",
            "BEng Mechanical": "BEng", "Bachelor of Engineering, Ain Shams": "Bachelor of Engineering",
            "MSc AI": "MSc", "Master's in Data Science, AUC": "Master's in Data Science",
            "Master of Business Administration": "Master of Business Administration",
            "PhD candidate": "PhD", "MBA, 2024": "MBA",
        }
        for text, degree in cases.items():
            with self.subTest(text=text):
                self.assertEqual(stated_degree(text), degree)

    def test_arabic_degrees(self) -> None:
        self.assertEqual(stated_degree("بكالوريوس هندسة الحاسبات، جامعة القاهرة، ٢٠٢٧"), "بكالوريوس")
        self.assertEqual(stated_degree("ليسانس آداب، جامعة عين شمس"), "ليسانس")
        self.assertEqual(stated_degree("ماجستير إدارة أعمال"), "ماجستير")

    def test_never_from_a_university_name_or_ordinary_words(self) -> None:
        for text in ["Cairo University, 2027", "جامعة القاهرة ٢٠٢٧", "Scrum Master in an agile team",
                     "Pushed to the master branch", "Mastercard", "Basic English", "Team BAse"]:
            with self.subTest(text=text):
                self.assertIsNone(stated_degree(text))


class ExtractCvTests(unittest.TestCase):
    def setUp(self) -> None:
        patcher = patch.dict(os.environ, {"EVIDENCE_SIGNING_KEY": "test-signing-key-0123456789abcdef-0123"})
        patcher.start()
        self.addCleanup(patcher.stop)

    def run_extraction(self, text, proposal):
        with patch.object(ex, "call_structured", new=AsyncMock(return_value=proposal)):
            return asyncio.run(ex.extract_cv_evidence(text, "cv.pdf"))

    def test_inflated_claims_are_deflated_not_dropped(self) -> None:
        text = f"Skills\n{SKILLS_LINE}"
        result = self.run_extraction(text, extraction([
            {"claim": "Proficient in SQL", "category": "skill", "quote": "SQL"},
            {"claim": "Proficient in Python", "category": "skill", "quote": "Python"},
            {"claim": "Skilled in data analysis", "category": "skill", "quote": SKILLS_LINE},
        ]))
        self.assertEqual(result.droppedClaims, 0)
        self.assertEqual([item.claim for item in result.evidence], ["SQL", "Python", "Data analysis"])
        self.assertEqual([item.quote for item in result.evidence], ["SQL", "Python", SKILLS_LINE])

    def test_stated_degree_fills_a_null_education_level(self) -> None:
        text = "Education\nBSc Computer Engineering, Cairo University, expected graduation 2027"
        self.assertEqual(self.run_extraction(text, extraction([])).profileDraft.educationLevel, "BSc")
        arabic = "التعليم\nبكالوريوس هندسة الحاسبات، جامعة القاهرة"
        self.assertEqual(self.run_extraction(arabic, extraction([])).profileDraft.educationLevel, "بكالوريوس")
        # The AI's value wins when the document states it; a university alone gives nothing.
        self.assertEqual(self.run_extraction(text, extraction([], "BSc Computer Engineering"))
                         .profileDraft.educationLevel, "BSc Computer Engineering")
        self.assertIsNone(self.run_extraction("Cairo University, 2027", extraction([], "Bachelor"))
                          .profileDraft.educationLevel)


if __name__ == "__main__":
    unittest.main()
