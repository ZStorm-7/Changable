import json
import os
import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parent.parent / "scripts" / "codex.py"


class CodexTest(unittest.TestCase):
    def read(self, home):
        ran = subprocess.run([sys.executable, str(SCRIPT)], capture_output=True, text=True,
                             env={**os.environ, "CODEX_HOME": str(home)}, check=True)
        return json.loads(ran.stdout)

    def test_no_codex(self):
        with tempfile.TemporaryDirectory() as home:
            self.assertEqual(self.read(home), {"sessions": 0, "models": {}, "limits": []})

    def test_totals_and_limits(self):
        def count(total):
            return {"type": "event_msg", "payload": {"type": "token_count", "info": {"total_token_usage": {
                "input_tokens": total, "cached_input_tokens": 100, "output_tokens": 10}}, "rate_limits": {
                "primary": {"used_percent": 40.0, "window_minutes": 300, "resets_at": int(time.time()) + 600},
                "secondary": {"used_percent": 90.0, "window_minutes": 10080, "resets_at": 1}}}}

        with tempfile.TemporaryDirectory() as home:
            folder = Path(home, "sessions", "2026", "12", "25")
            folder.mkdir(parents=True)
            lines = [{"type": "turn_context", "payload": {"model": "model-x"}}, count(500), count(1500)]
            (folder / "rollout-a.jsonl").write_text("\n".join(map(json.dumps, lines)) + "\nnot json token_count\"\n")
            data = self.read(home)
        self.assertEqual(data["models"]["model-x"], {"input": 1400, "output": 10, "cacheRead": 100, "cacheWrite": 0})
        # The weekly window already reset, so only the 5-hour one is shown.
        self.assertEqual([(w["kind"], w["percent"]) for w in data["limits"]], [("five_hour", 40.0)])


if __name__ == "__main__":
    unittest.main()
