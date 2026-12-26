"""Exercise the read-only backup analyzer with temporary JSON files."""

import contextlib
import io
import json
import pathlib
import runpy
import tempfile
import unittest
from unittest.mock import patch


SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "analyze_campaigns.py"


class CampaignAnalysisTests(unittest.TestCase):
    def test_malformed_backup_rows_do_not_enter_summary(self):
        with tempfile.TemporaryDirectory() as folder:
            backups = pathlib.Path(folder)
            fixtures = {
                "CTR campaigns(1725).json": {"Type": "wrong-top-level"},
                "VPS Campaign 1 (575).json": [{"Type": "partial-fixture"}, None],
                "VPS Campaign 2 (575).json": [
                    {"Type": "Valid fixture", "id": 1, "ProjectName": "Synthetic"}
                ],
                "VPS Campaign 3 (575).json": [],
            }
            for name, value in fixtures.items():
                (backups / name).write_text(json.dumps(value), encoding="utf-8")

            output = io.StringIO()
            with patch.object(pathlib, "Path", return_value=backups), contextlib.redirect_stdout(output):
                runpy.run_path(str(SCRIPT), run_name="__main__")

        report = output.getvalue()
        summary = report.split("SUMMARY ACROSS ALL FILES", 1)[1]
        self.assertIn("Total Campaigns: 1", summary, "malformed backup rows must not enter campaign totals")
        self.assertIn("Valid fixture: 1 (100.0%)", summary)
        self.assertNotIn("partial-fixture", summary)
        self.assertEqual(report.count("Expected a JSON list of campaign objects"), 2)


if __name__ == "__main__":
    unittest.main()
