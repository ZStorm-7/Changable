import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "shot.py"


class ShotTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.project = Path(self.tmp.name)
        # A stand-in browser that "screenshots" by copying the page's bytes.
        self.browser = self.project / "browser"
        self.browser.write_text(
            f"#!{sys.executable}\nimport sys, urllib.request\n"
            "out = [a for a in sys.argv if a.startswith('--screenshot=')][0].split('=', 1)[1]\n"
            "open(out, 'wb').write(urllib.request.urlopen(sys.argv[-1]).read())\n")
        self.browser.chmod(0o755)
        self.page = self.project / "index.html"
        self.page.write_text("one")

    def tearDown(self):
        self.tmp.cleanup()

    def run_shot(self, *args):
        ran = subprocess.run([sys.executable, str(SCRIPT), "--project", str(self.project), *args],
                             capture_output=True, text=True, env={**os.environ, "KMI_BROWSER": str(self.browser)})
        return ran.returncode, json.loads(ran.stdout) if ran.returncode == 0 else ran.stderr

    def test_before_and_after(self):
        before = self.run_shot("take", "index.html", "before")[1]["path"]
        self.page.write_text("two")
        after = self.run_shot("take", "index.html", "after")[1]["path"]
        result = self.run_shot("compare", before, after)[1]
        self.assertFalse(result["same"])
        self.assertIn(Path(after).name, Path(result["page"]).read_text())
        self.assertTrue((self.project / ".keep-my-ideas" / ".gitignore").exists())

    def test_missing_target_is_an_error(self):
        code, message = self.run_shot("take", "nope.html", "before")
        self.assertEqual(code, 1)
        self.assertIn("not a web address or a file", message)


if __name__ == "__main__":
    unittest.main()
