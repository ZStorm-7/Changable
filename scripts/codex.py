#!/usr/bin/env python3
"""Codex usage from the logs Codex keeps on this computer. Stdlib only.

Reads only the token counts and limits, never the conversations' text.
"""
import json
import os
import sys
import time
from pathlib import Path

WEEK = 7 * 24 * 3600


def last_count(path):
    """The last token_count entry of one session log, and its model."""
    count, model = None, ""
    with path.open(encoding="utf-8", errors="replace") as log:
        for line in log:
            if '"token_count"' not in line and '"turn_context"' not in line:
                continue
            try:
                entry = json.loads(line)
                payload = entry.get("payload") or {}
                if entry.get("type") == "turn_context":
                    model = str(payload.get("model") or model)
                elif payload.get("type") == "token_count":
                    count = payload
            except (ValueError, AttributeError):
                continue
    return count, model


def read(home, now):
    models, limits, sessions = {}, None, 0
    folder = home / "sessions"
    files = [p for p in folder.glob("**/rollout-*.jsonl") if now - p.stat().st_mtime < WEEK] if folder.is_dir() else []
    for path in sorted(files, key=lambda p: p.stat().st_mtime):
        count, model = last_count(path)
        if not count:
            continue
        sessions += 1
        used = (count.get("info") or {}).get("total_token_usage")
        if used:
            was = models.setdefault(model or "codex", {"input": 0, "output": 0, "cacheRead": 0, "cacheWrite": 0})
            cached = used.get("cached_input_tokens") or 0
            was["input"] += max(0, (used.get("input_tokens") or 0) - cached)
            was["output"] += used.get("output_tokens") or 0
            was["cacheRead"] += cached
        limits = count.get("rate_limits") or limits  # newest file wins
    shown = []
    for window in ((limits or {}).get("primary"), (limits or {}).get("secondary")):
        if not window:
            continue
        resets = window.get("resets_at")
        if resets and resets < now:
            continue  # that window has ended, so its percentage is stale
        minutes = window.get("window_minutes")
        kind = "five_hour" if minutes == 300 else "seven_day" if minutes == 10080 else "current"
        shown.append({"kind": kind, "percent": window.get("used_percent") or 0,
                      "resetsAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(resets)) if resets else None})
    return {"sessions": sessions, "models": models, "limits": shown}


def main():
    home = Path(os.environ.get("CODEX_HOME") or Path.home() / ".codex")
    try:
        print(json.dumps(read(home, time.time())))
    except OSError as error:
        print(error, file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
