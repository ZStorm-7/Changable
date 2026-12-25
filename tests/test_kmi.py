import json
import os
import subprocess
import sys
import tempfile
import unittest

SCRIPT = os.path.join(os.path.dirname(__file__), "..", "scripts", "kmi.py")
sys.path.insert(0, os.path.dirname(SCRIPT))
import kmi  # noqa: E402

IDEAS = """# Social ideas

## Videos
- Film my desk setup every Monday
  with no talking
- Post a failed build story

## Notes

Short clips do better than long ones.

```
- not an idea, just code
```

- Ask followers to pick the next project
"""


class KeepMyIdeas(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = self.temp.name
        self.file = os.path.join(self.root, "ideas.md")
        self.write(IDEAS)
        self.run_cli("protect", "ideas.md")

    def tearDown(self):
        self.temp.cleanup()

    def write(self, text):
        with open(self.file, "w", encoding="utf-8", newline="") as handle:
            handle.write(text)

    def read(self):
        with open(self.file, encoding="utf-8", newline="") as handle:
            return handle.read()

    def run_cli(self, *args, event=None):
        env = {k: v for k, v in os.environ.items() if k != "CLAUDE_PROJECT_DIR"}
        return subprocess.run(
            [sys.executable, SCRIPT, "--project", self.root, *args],
            input=json.dumps(event or {}), capture_output=True, text=True, cwd=self.root, env=env, check=True,
        ).stdout

    def stop(self, session="s1"):
        out = self.run_cli("hook-stop", event={"session_id": session})
        return json.loads(out)["reason"] if out else ""

    def ids(self):
        return [line.split()[1] for line in self.run_cli("status").splitlines() if line.startswith("id ")]

    def test_split_is_lossless(self):
        for text in (IDEAS, "", "a\r\n\r\nb", "- x\n- y", "```\nunclosed"):
            self.assertEqual("".join(kmi.split_ideas(text)), text)

    def test_unchanged_is_silent(self):
        self.assertEqual(self.stop(), "")

    def test_adding_and_moving_are_silent(self):
        self.write(IDEAS + "- A brand new idea\n")
        self.assertEqual(self.stop(), "")
        self.run_cli("unprotect", "ideas.md")
        self.write(IDEAS)
        self.run_cli("protect", "ideas.md")
        moved = IDEAS.replace("- Post a failed build story\n", "") + "- Post a failed build story\n"
        self.write(moved)
        self.assertNotIn("BEFORE", self.stop())

    def test_edit_delete_and_rewrite_are_reported_and_restored_exactly(self):
        cases = {
            "edit": IDEAS.replace("every Monday", "every Friday"),
            "delete": IDEAS.replace("- Post a failed build story\n", ""),
            "delete_last": IDEAS.replace("- Ask followers to pick the next project\n", ""),
            "rewrite": IDEAS.replace("- Post a failed build story", "- Unbox gadgets"),
            "paragraph": IDEAS.replace("Short clips do better", "Long videos do better"),
        }
        for name, changed in cases.items():
            with self.subTest(name):
                self.write(changed)
                self.assertIn("BEFORE", self.stop(session=name))
                (ident,) = self.ids()
                self.run_cli("restore", ident)
                self.assertEqual(self.read(), IDEAS)

    def test_restore_leaves_other_edits_alone(self):
        self.write(IDEAS.replace("Monday", "Friday").replace("failed build", "shipped build"))
        first = next(i for i, k, c in kmi.Store(self.root).pending() if "Monday" in c["old"])
        self.run_cli("restore", first)
        self.assertIn("Monday", self.read())
        self.assertIn("shipped build", self.read())

    def test_keep_accepts_the_new_text(self):
        self.write(IDEAS.replace("Monday", "Friday"))
        self.run_cli("keep", *self.ids())
        self.assertEqual(self.ids(), [])
        self.assertIn("Friday", self.read())
        self.assertEqual(self.stop(), "")

    def test_reports_once_per_session_and_never_forgets(self):
        self.write(IDEAS.replace("Monday", "Friday"))
        self.assertIn("BEFORE", self.stop("a"))
        self.assertEqual(self.stop("a"), "")
        self.assertIn("BEFORE", self.stop("b"))
        self.assertEqual(len(self.ids()), 1)

    def test_says_when_the_change_happened(self):
        self.write(IDEAS.replace("Monday", "Friday"))
        self.run_cli("hook-prompt")
        self.write(self.read().replace("failed build", "shipped build"))
        reason = self.stop()
        self.assertEqual(reason.count("before this reply"), 1)
        self.assertEqual(reason.count("during this reply"), 1)

    def test_deleted_file_is_reported(self):
        os.remove(self.file)
        self.assertIn("(removed)", self.stop())

    def test_json_status_for_the_panel(self):
        self.write(IDEAS.replace("Monday", "Friday"))
        data = json.loads(self.run_cli("status", "--json"))
        self.assertEqual(data["protected"], ["ideas.md"])
        self.assertIn("Friday", data["changes"][0]["after"])

    def test_unreadable_file_warns_without_blocking(self):
        with open(self.file, "wb") as handle:
            handle.write(b"\xff\xfe broken")
        out = json.loads(self.run_cli("hook-stop"))
        self.assertIn("could not check", out["systemMessage"])
        self.assertNotIn("decision", out)


if __name__ == "__main__":
    unittest.main()
