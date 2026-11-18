"""Local-only catalogue of imported real postings (BRIDGE_DEV_FIXTURES=candidates)."""

import os
import unittest
from unittest.mock import patch

from data.opportunities import load_role_catalogue


class CandidateRolesTests(unittest.TestCase):
    def test_candidates_load_with_matching_requirement_sets(self) -> None:
        with patch.dict(os.environ, {"BRIDGE_DEV_FIXTURES": "candidates"}):
            catalogue = load_role_catalogue()
        self.assertFalse(catalogue.fixtures)
        self.assertTrue(catalogue.roles)
        role_ids = {role.id for role in catalogue.roles}
        self.assertEqual(role_ids, {rs.role_id for rs in catalogue.requirement_sets})
        for role in catalogue.roles:
            self.assertTrue(role.source_urls, role.id)
            self.assertIsNotNone(role.checked_on, role.id)

    def test_default_catalogue_is_unchanged(self) -> None:
        with patch.dict(os.environ, {}, clear=True):
            catalogue = load_role_catalogue()
        self.assertFalse(any(role.id.startswith("amazon-") for role in catalogue.roles))


if __name__ == "__main__":
    unittest.main()
