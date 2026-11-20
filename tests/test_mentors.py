import re
"""GET /api/mentors and POST /api/mentors/match (PROJECT_BRIEF.md "Mentor list and matching").

The real directory (data/mentors_directory.json) holds the 36 consenting mentors; behaviour
tests that need specific values patch in synthetic mentors. No AI or network call.
Run from the repo root: python -m unittest discover -s tests -v
"""

import json
import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from data import mentors as mentor_data
from routes import analyze_readiness as app_module
from services import usage
from test_shares import fixture_mentor


LINKED = "00000000-0000-0000-0000-00000000abcd"
CARD_FIELDS = {
    "id", "displayName", "label", "roles", "experience", "topics", "languages", "styles", "bookingUrl",
    "linkedinUrl", "photoPath", "companyDisclosure", "expertise", "acceptingRequests", "verificationStatus",
    "verificationNote", "profileSource", "featured", "canReceiveShares",
}
EXPECTED_FEATURED = (
    "bitroot-e62b4c00f6c1", "bitroot-79df1adfbe44", "bitroot-1e2466d270a7",
    "bitroot-7a982cbceb7b", "bitroot-b5e1d15b6f06", "bitroot-26b86769201b",
)


def topic_mentor(slug, name, topics, *, languages=(), styles=(), accepting=True, account_id=None):
    """A synthetic mentor with the given (id, label, keywords) topics; tests only."""
    return mentor_data.Mentor(
        id=slug, display_name=name, label="expert", roles=["Synthetic role"],
        expertise=[mentor_data.MentorExpertise(skill=t[0], evidence_summary="Synthetic", trust_level="claimed")
                   for t in topics],
        topics=[mentor_data.MentorTopic(id=t[0], label=t[1], keywords=list(t[2])) for t in topics],
        languages=list(languages), styles=list(styles), accepting_requests=accepting,
        consent_to_list=True, account_id=account_id,
    )


class Base(unittest.TestCase):
    def setUp(self) -> None:
        patcher = patch.dict(os.environ, {}, clear=True)   # no sign-in or store configuration needed
        patcher.start()
        self.addCleanup(patcher.stop)
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        self.client = TestClient(app_module.app)
        self.addCleanup(self.client.close)

    def match(self, **body):
        return self.client.post("/api/mentors/match", json=body)


class DirectoryTests(Base):
    def test_loads_the_36_consenting_mentors(self) -> None:
        self.assertEqual(len(mentor_data.MENTORS), 36)
        self.assertEqual(len({m.id for m in mentor_data.MENTORS}), 36)
        response = self.client.get("/api/mentors")
        self.assertEqual(response.status_code, 200)
        cards = response.json()["mentors"]
        self.assertEqual(len(cards), 36)
        self.assertEqual(set(cards[0]), CARD_FIELDS)

    def test_profiles_stay_unverified_claimed_and_unguessed(self) -> None:
        for mentor in mentor_data.MENTORS:
            self.assertEqual(mentor.verification_status, "unverified")
            self.assertIn("consent confirmed by the BRIDGE admin on 2026-11-19", mentor.verification_note)
            self.assertTrue(all(e.trust_level == "claimed" for e in mentor.expertise))
            self.assertEqual((mentor.languages, mentor.styles, mentor.booking_url, mentor.based_in_egypt),
                             ([], [], None, None))
            self.assertIsNone(mentor.account_id)

    def test_no_photo_url_anywhere(self) -> None:
        raw = mentor_data._DIRECTORY_PATH.read_text(encoding="utf-8")
        self.assertNotIn("photo_url", raw)
        self.assertNotIn("supabase.co", raw)
        self.assertFalse(hasattr(mentor_data.MENTORS[0], "photo_url"))
        listed = self.client.get("/api/mentors").text
        matched = self.match(skills=["fundraising", "ai", "gtm"]).text
        for text in (listed, matched):
            self.assertNotIn("photo_url", text)
            self.assertNotIn("supabase.co", text)
            self.assertNotIn("http", "".join(re.findall(r'"photoPath":"([^"]*)"', text)))

    def test_photos_are_same_origin_files(self) -> None:
        cards = self.client.get("/api/mentors").json()["mentors"]
        with_photo = [c for c in cards if c.get("photoPath")]
        self.assertEqual(len(with_photo), 22)
        root = mentor_data._PHOTO_DIR
        for card in with_photo:
            self.assertRegex(card["photoPath"], r"^/mentors/[a-z0-9-]+\.(webp|jpg)$")
            self.assertTrue((root / card["photoPath"].removeprefix("/mentors/")).is_file())

    def test_photo_url_in_a_row_is_ignored(self) -> None:
        row = json.loads(mentor_data._DIRECTORY_PATH.read_text(encoding="utf-8"))[0]
        row["photo_url"] = "https://elsewhere.example/avatar.webp"
        with patch.object(mentor_data._DIRECTORY_PATH.__class__, "read_text", return_value=json.dumps([row])), \
             patch.object(mentor_data._DIRECTORY_PATH.__class__, "exists", return_value=True):
            mentors = mentor_data._load_directory()
        self.assertNotIn("elsewhere.example", mentors[0].model_dump_json())

    def test_account_id_is_never_returned(self) -> None:
        mentors = [fixture_mentor("linked-mentor", LINKED), fixture_mentor("unlinked-mentor", None),
                   topic_mentor("linked-topic", "Synthetic Linked", [("fundraising", "Fundraising", ["fundraising"])],
                                account_id=LINKED)]
        with patch.object(mentor_data, "MENTORS", mentors):
            listed = self.client.get("/api/mentors")
            matched = self.match(skills=["fundraising", "rest apis"])
        for response in (listed, matched):
            self.assertEqual(response.status_code, 200)
            self.assertNotIn(LINKED, response.text)
            self.assertNotIn("account_id", response.text)
            self.assertNotIn("accountId", response.text)
        cards = listed.json()["mentors"]
        self.assertEqual([(c["id"], c["canReceiveShares"]) for c in cards],
                         [("linked-mentor", True), ("unlinked-mentor", False), ("linked-topic", True)])
        self.assertEqual(cards[0]["expertise"],
                         [{"skill": "rest-apis", "evidenceSummary": "Synthetic summary", "trustLevel": "supported"}])
        self.assertNotIn("basedInEgypt", listed.text)
        self.assertEqual(len(matched.json()["matches"]), 3)

    def test_featured_list_is_stable(self) -> None:
        self.assertEqual(mentor_data.FEATURED_MENTOR_IDS, EXPECTED_FEATURED)
        by_id = {m.id: m for m in mentor_data.MENTORS}
        for slug in EXPECTED_FEATURED:
            self.assertTrue(by_id[slug].accepting_requests)
        cards = self.client.get("/api/mentors").json()["mentors"]
        self.assertEqual({c["id"] for c in cards if c["featured"]}, set(EXPECTED_FEATURED))
        # Topics differ: no topic id is shared by two featured mentors.
        topic_ids = [t.id for slug in EXPECTED_FEATURED for t in by_id[slug].topics]
        self.assertEqual(len(topic_ids), len(set(topic_ids)))

    def test_featured_ids_that_are_not_listed_are_ignored(self) -> None:
        with patch.object(mentor_data, "MENTORS", [fixture_mentor("other-mentor", None)]):
            cards = self.client.get("/api/mentors").json()["mentors"]
        self.assertEqual([c["featured"] for c in cards], [False])


class MatchTests(Base):
    def test_fundraising_returns_three_with_reasons(self) -> None:
        response = self.match(skills=["fundraising"])
        self.assertEqual(response.status_code, 200)
        matches = response.json()["matches"]
        self.assertEqual(len(matches), 3)
        for m in matches:
            self.assertTrue(m["reasons"])
            self.assertEqual(m["matchedKeywords"], ["fundraising"])
            self.assertTrue(m["mentor"]["acceptingRequests"])
            self.assertTrue(any("fundraising" in t["id"] for t in m["mentor"]["topics"]))
        self.assertNotIn("score", response.text)
        # Deterministic: same request, same answer.
        self.assertEqual(self.match(skills=["fundraising"]).json(), response.json())

    def test_several_skills_are_each_covered_before_any_gets_a_second(self) -> None:
        matches = self.match(skills=["fundraising", "software architecture"]).json()["matches"]
        names = [m["mentor"]["displayName"] for m in matches]
        self.assertEqual(len(names), 3)
        self.assertIn("Khaled Fakharany", names)
        self.assertTrue(any("fundraising" in m["matchedKeywords"] for m in matches))
        self.assertEqual(self.match(skills=["fundraising", "software architecture"]).json()["matches"], matches)

    def test_more_distinct_matches_rank_first_then_coverage(self) -> None:
        mentors = [topic_mentor("a-sql", "Alpha SQL", [("sql", "SQL", ["sql"])]),
                   topic_mentor("b-sql", "Beta SQL", [("sql", "SQL", ["sql"])]),
                   topic_mentor("c-sql", "Gamma SQL", [("sql", "SQL", ["sql"])]),
                   topic_mentor("z-both", "Zed Both", [("sql", "SQL", ["sql"]), ("react", "React", ["react"])]),
                   topic_mentor("y-ai", "Yara AI", [("ai", "AI", ["ai"])])]
        with patch.object(mentor_data, "MENTORS", mentors):
            matches = self.match(skills=["sql", "react", "ai"]).json()["matches"]
        self.assertEqual([m["mentor"]["id"] for m in matches], ["z-both", "a-sql", "y-ai"])

    def test_mentors_not_accepting_requests_are_never_matched(self) -> None:
        self.assertTrue(all(m.accepting_requests for m in mentor_data.MENTORS))
        topic = [("sql", "SQL", ["sql"])]
        mentors = [topic_mentor("open", "Synthetic Open", topic),
                   topic_mentor("closed", "Synthetic Closed", topic, accepting=False)]
        with patch.object(mentor_data, "MENTORS", mentors):
            matches = self.match(skills=["sql"]).json()["matches"]
            listed = self.client.get("/api/mentors").json()["mentors"]
        self.assertEqual([m["mentor"]["id"] for m in matches], ["open"])
        self.assertEqual([(c["id"], c["acceptingRequests"]) for c in listed], [("open", True), ("closed", False)])

    def test_whole_words_only_and_generic_fragments_never_match(self) -> None:
        mentors = [topic_mentor("js", "Synthetic JS", [("javascript", "JavaScript", ["javascript"])]),
                   topic_mentor("gtm", "Synthetic GTM", [("gtm", "Go-to-market", ["gtm", "go-to-market", "go", "market"])])]
        with patch.object(mentor_data, "MENTORS", mentors):
            self.assertEqual(self.match(skills=["java"]).json()["matches"], [])
            self.assertEqual(self.match(skills=["go"]).json()["matches"], [])
            self.assertEqual(self.match(skills=["market"]).json()["matches"], [])
            names = [m["mentor"]["id"] for m in self.match(skills=["go to market"]).json()["matches"]]
            self.assertEqual(names, ["gtm"])
            names = [m["mentor"]["id"] for m in self.match(skills=["JavaScript"]).json()["matches"]]
            self.assertEqual(names, ["js"])

    def test_unknown_language_or_style_never_excludes(self) -> None:
        topic = [("sql", "SQL", ["sql"])]
        mentors = [topic_mentor("a-unknown", "Alpha Unknown", topic),
                   topic_mentor("b-arabic", "Beta Arabic", topic, languages=["ar"], styles=["direct"]),
                   topic_mentor("c-english", "Gamma English", topic, languages=["en"])]
        with patch.object(mentor_data, "MENTORS", mentors):
            matches = self.match(skills=["sql"], language="ar", style="direct").json()["matches"]
        self.assertEqual([m["mentor"]["id"] for m in matches], ["b-arabic", "a-unknown"])
        self.assertIn("Mentors in Arabic.", matches[0]["reasons"])
        self.assertIn("Gives direct critique.", matches[0]["reasons"])
        self.assertFalse(any("Arabic" in r for r in matches[1]["reasons"]))

    def test_criteria_rank_before_skills_then_name(self) -> None:
        mentors = [topic_mentor("z-crit", "Zed Criterion", [("rest-apis", "REST APIs", ["rest"])]),
                   topic_mentor("a-skill", "Ann Skill", [("sql", "SQL", ["sql"])])]
        with patch.object(mentor_data, "MENTORS", mentors):
            matches = self.match(skills=["sql"], criterionIds=["rest-apis"]).json()["matches"]
        self.assertEqual([m["mentor"]["id"] for m in matches], ["z-crit", "a-skill"])
        self.assertEqual(matches[0]["matchedCriterionIds"], ["rest-apis"])

    def test_limit_and_validation(self) -> None:
        self.assertEqual(len(self.match(skills=["strategy"], limit=1).json()["matches"]), 1)
        self.assertEqual(self.match(skills=["strategy"], limit=4).status_code, 422)
        empty = self.match(skills=["  "])
        self.assertEqual((empty.status_code, empty.json()["detail"]), (422, "Provide at least one skill or criterion."))
        unknown = self.match(skills=["sql"], roleId="no-such-role")
        self.assertEqual((unknown.status_code, unknown.json()["detail"]),
                         (422, "Unknown role. Choose a role from the role list."))
        self.assertEqual(self.match(skills=["x" * 101]).status_code, 422)
        self.assertEqual(self.match(skills=["quantum basket weaving"]).json(), {"matches": []})


if __name__ == "__main__":
    unittest.main()
