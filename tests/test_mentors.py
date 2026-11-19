"""GET /api/mentors (PROJECT_BRIEF.md "Storage and sharing contract").

The real data file is empty until mentors consent; other tests patch in synthetic mentors.
Run from the repo root: python -m unittest discover -s tests -v
"""

import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from data import mentors as mentor_data
from routes import analyze_readiness as app_module
from services import usage
from test_shares import fixture_mentor


LINKED = "00000000-0000-0000-0000-00000000abcd"


class MentorListTests(unittest.TestCase):
    def setUp(self) -> None:
        patcher = patch.dict(os.environ, {}, clear=True)   # no sign-in or store configuration needed
        patcher.start()
        self.addCleanup(patcher.stop)
        usage.reset_usage()
        self.addCleanup(usage.reset_usage)
        self.client = TestClient(app_module.app)
        self.addCleanup(self.client.close)

    def test_real_data_file_is_empty(self) -> None:
        self.assertEqual(mentor_data.MENTORS, [])
        response = self.client.get("/api/mentors")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"mentors": []})

    def test_lists_public_fields_and_never_the_account_id(self) -> None:
        mentors = [fixture_mentor("linked-mentor", LINKED), fixture_mentor("unlinked-mentor", None)]
        with patch.object(mentor_data, "MENTORS", mentors):
            response = self.client.get("/api/mentors")
        self.assertEqual(response.status_code, 200)
        self.assertNotIn(LINKED, response.text)
        self.assertNotIn("account", response.text.lower())
        cards = response.json()["mentors"]
        self.assertEqual([(c["id"], c["canReceiveShares"]) for c in cards],
                         [("linked-mentor", True), ("unlinked-mentor", False)])
        self.assertEqual(set(cards[0]), {"id", "displayName", "label", "roles", "languages", "styles", "bookingUrl",
                                         "companyDisclosure", "expertise", "canReceiveShares"})
        self.assertEqual(cards[0]["expertise"],
                         [{"skill": "rest-apis", "evidenceSummary": "Synthetic summary", "trustLevel": "supported"}])
        self.assertNotIn("basedInEgypt", response.text)


if __name__ == "__main__":
    unittest.main()
