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
        return json.loads(out).get("reason", "") if out else ""

    def note(self, session="s1"):
        out = self.run_cli("hook-stop", event={"session_id": session})
        return json.loads(out).get("systemMessage", "") if out else ""

    def guard(self, **tool_input):
        return "ask" in self.run_cli("hook-guard", event={"tool_input": tool_input})

    def fresh(self, text):
        self.run_cli("unprotect", "ideas.md")
        self.write(text)
        self.run_cli("protect", "ideas.md")

    def ids(self):
        return [line.split()[1] for line in self.run_cli("status").splitlines() if line.startswith("id ")]

    def test_split_is_lossless(self):
        for text in (IDEAS, "", "a\r\n\r\nb", "- x\n- y", "```\nunclosed"):
            self.assertEqual("".join(kmi.split_ideas(text)), text)

    def test_unchanged_is_silent(self):
        self.assertEqual(self.stop(), "")

    def test_adding_and_reordering_do_not_block(self):
        self.write(IDEAS + "- A brand new idea\n")
        self.assertEqual(self.stop(), "")
        self.fresh(IDEAS)
        swapped = IDEAS.replace("- Film my desk setup every Monday\n  with no talking\n- Post a failed build story\n",
                                "- Post a failed build story\n- Film my desk setup every Monday\n  with no talking\n")
        self.write(swapped)
        self.assertEqual(self.stop(), "")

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
        out = json.loads(self.run_cli("hook-stop", event={"session_id": "s1"}))
        self.assertEqual(out["reason"].count("during this reply"), 1)
        self.assertNotIn("Friday", out["reason"])  # the user's own edit is noted, not questioned
        self.assertIn("changed since the last reply", out["systemMessage"])

    def test_change_left_by_an_interrupted_reply_is_questioned(self):
        self.run_cli("hook-prompt")
        self.write(IDEAS.replace("Monday", "Friday"))
        self.run_cli("hook-prompt")
        self.assertIn("interrupted", self.stop())

    def test_moving_between_headings_is_reported_and_undone(self):
        text = "# Do\n- Offline\n- Sync\n\n# Never\n- Accounts\n- Ads\n"
        self.fresh(text)
        self.write("# Do\n- Ads\n- Sync\n\n# Never\n- Accounts\n- Offline\n")
        self.assertEqual(self.stop().count("(under: "), 4)
        while self.ids():
            self.run_cli("restore", self.ids()[0])
        self.assertEqual(self.read(), text)
        self.write("# Do\n- Offline\n- Sync\n- Accounts\n\n# Never\n- Ads\n")
        self.run_cli("keep", *self.ids())
        self.assertEqual(self.ids(), [])
        self.assertEqual(self.stop("s2"), "")

    def test_renaming_a_heading_flags_only_the_heading(self):
        self.write(IDEAS.replace("## Videos", "## Video ideas"))
        self.stop()
        self.assertEqual(len(self.ids()), 1)

    def test_formatting_changes_are_silent(self):
        self.fresh("1. One\n2. Two\n\nA long idea that sits on one line.\n\n- Three\n")
        self.write("1. Zero\n2. One\n3. Two\n\nA long idea that\nsits on one line.\n\n* Three\n")
        self.assertEqual(self.stop(), "")

    def test_each_sub_bullet_is_its_own_idea(self):
        self.fresh("- Videos\n  - Monday build\n  - Friday review\n")
        self.write(self.read().replace("Monday", "Sunday"))
        self.assertNotIn("Friday review", self.stop())
        self.run_cli("restore", *self.ids())
        self.assertIn("  - Monday build\n", self.read())

    def test_new_lines_are_noted_once(self):
        self.run_cli("hook-prompt")
        self.write(IDEAS + "- Show ads to free users\n")
        self.assertIn("Show ads to free users", self.note())
        self.run_cli("hook-prompt")
        self.assertEqual(self.note(), "")

    def test_unanswered_change_is_remembered(self):
        self.write(IDEAS.replace("Monday", "Friday"))
        self.stop("a")
        self.assertIn("1 change(s) still waiting", self.note("a"))

    def test_reminds_only_once(self):
        self.write(IDEAS.replace("Monday", "Friday"))
        self.stop("a")
        self.assertIn("still waiting", self.note("a"))
        self.assertEqual(self.note("a"), "")
        self.assertEqual(len(self.ids()), 1)

    def test_guard_covers_variables_split_lines_and_deletion(self):
        for command in ('k=/p/scripts/kmi.py; python3 "$k" restore abc', 'python3 "$k" keep abc',
                        'python3 /p/scripts/kmi.py \\\n  restore abc', "cd /p/scripts && python3 kmi.py\\\n keep abc",
                        "rm -rf .keep-my-ideas", "mv .keep-my-ideas /tmp/x", "rm -rf .keep*", "git clean -fdx",
                        "echo {} > .keep-my-ideas/state.json"):
            self.assertTrue(self.guard(command=command), command)
        for command in ("ls .keep-my-ideas", "git clean -n", "cat ideas.md > copy.md"):
            self.assertFalse(self.guard(command=command), command)

    def test_other_agents_are_refused_not_asked(self):
        event = {"tool_input": {"command": "python3 kmi.py restore abc"}}
        gemini = json.loads(self.run_cli("--agent", "gemini", "hook-guard", event=event))
        codex = json.loads(self.run_cli("--agent", "codex", "hook-guard", event=event))
        self.assertEqual(gemini["decision"], "deny")
        self.assertEqual(codex["hookSpecificOutput"]["permissionDecision"], "deny")
        self.write(IDEAS.replace("Monday", "Friday"))
        out = json.loads(self.run_cli("--agent", "codex", "hook-stop", event={"session_id": "c"}))
        self.assertIn("in their own terminal", out["reason"])

    def test_setup_keeps_existing_settings_and_can_run_twice(self):
        path = os.path.join(self.root, ".gemini", "settings.json")
        os.makedirs(os.path.dirname(path))
        with open(path, "w") as handle:
            json.dump({"theme": "x", "hooks": {"AfterAgent": [{"hooks": [{"command": "mine"}]}]}}, handle)
        for _ in range(2):
            self.run_cli("setup", "gemini")
        with open(path) as handle:
            settings = json.load(handle)
        self.assertEqual(settings["theme"], "x")
        self.assertEqual(len(settings["hooks"]["AfterAgent"]), 2)
        self.assertEqual(len(settings["hooks"]["BeforeTool"]), 1)
        self.assertTrue(os.path.exists(os.path.join(self.root, ".agents", "skills", "keep-my-ideas", "SKILL.md")))

    def test_check_and_answering_everything(self):
        self.run_cli("check")
        self.write(IDEAS.replace("Monday", "Friday").replace("failed build", "shipped build"))
        with self.assertRaises(subprocess.CalledProcessError):
            self.run_cli("check")
        self.run_cli("restore", "all")
        self.assertEqual(self.read(), IDEAS)

    def test_guard_has_fewer_false_alarms(self):
        for command in ('git commit -m "kmi: restore button"', "git commit -am 'keep kmi tidy'",
                        "cat .keep-my-ideas/state.json > /tmp/copy.json", "cp .keep-my-ideas/state.json /tmp/x"):
            self.assertFalse(self.guard(command=command), command)
        for command in ('git commit -m "$(python3 kmi.py keep all)"', "cp /tmp/x .keep-my-ideas/state.json",
                        "cd .keep-my-ideas && rm state.json", "find . -name state.json -delete",
                        "sed -i s/a/b/ .keep-my-ideas/state.json", "kmi restore all"):
            self.assertTrue(self.guard(command=command), command)

    def test_setup_git_twice_is_fine(self):
        subprocess.run(["git", "init", "-q", self.root], check=True)
        self.run_cli("setup", "git")
        self.assertIn("already set up", self.run_cli("setup", "git"))

    def test_diff_against_a_git_revision(self):
        git = ["git", "-C", self.root, "-c", "user.name=t", "-c", "user.email=t@example.invalid"]
        subprocess.run([*git, "init", "-q"], check=True)
        subprocess.run([*git, "add", "ideas.md"], check=True)
        subprocess.run([*git, "commit", "-qm", "a"], check=True)
        self.assertIn("0 changed", self.run_cli("--base", "HEAD", "diff"))
        self.write(IDEAS.replace("Monday", "Friday"))
        with self.assertRaises(subprocess.CalledProcessError) as caught:
            self.run_cli("--base", "HEAD", "diff", "ideas.md")
        self.assertIn("Friday", caught.exception.stdout)
        with self.assertRaises(subprocess.CalledProcessError):
            self.run_cli("--base", "no-such-branch", "diff")

    def test_init_finds_protects_and_never_resaves(self):
        with open(os.path.join(self.root, "CLAUDE.md"), "w", encoding="utf-8") as handle:
            handle.write("- Never add ads\n")
        os.mkdir(os.path.join(self.root, ".gemini"))
        self.assertIn("Nothing changed", self.run_cli("init"))
        out = self.run_cli("--yes", "init")
        self.assertIn("Protected CLAUDE.md", out)
        self.assertTrue(os.path.isfile(os.path.join(self.root, ".gemini", "settings.json")))
        with open(os.path.join(self.root, "CLAUDE.md"), "w", encoding="utf-8") as handle:
            handle.write("- Add ads\n")
        self.run_cli("--yes", "init")
        self.assertIn("Add ads", self.run_cli("status").split("AFTER:")[1])

    def test_skill_folder_has_the_same_checker(self):
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(root, "scripts", "kmi.py"), encoding="utf-8") as a, \
             open(os.path.join(root, "skills", "keep-my-ideas", "kmi.py"), encoding="utf-8") as b:
            self.assertEqual(a.read(), b.read(), "run: cp scripts/kmi.py skills/keep-my-ideas/kmi.py")

    def test_demo_restores_and_touches_nothing(self):
        out = self.run_cli("demo")
        self.assertIn("exactly as you wrote it", out)
        self.assertEqual(self.read(), IDEAS)

    def test_agent_must_ask_before_answering_for_the_user(self):
        run = 'python3 "/p/keep-my-ideas/scripts/kmi.py" --project "/w" '
        for action in ("keep abc", "restore abc", "unprotect ideas.md"):
            self.assertTrue(self.guard(command=run + action), action)
        self.assertTrue(self.guard(file_path="/w/.keep-my-ideas/state.json"))
        self.assertFalse(self.guard(command=run + "status"))
        self.assertFalse(self.guard(command=run + "protect keep.md"))
        self.assertFalse(self.guard(command="git restore ."))

    def test_missing_file_is_one_event_and_can_be_restored(self):
        os.remove(self.file)
        self.assertIn("file missing", self.stop())
        self.assertEqual(len(self.ids()), 1)
        self.run_cli("restore", *self.ids())
        self.assertEqual(self.read(), IDEAS)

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
