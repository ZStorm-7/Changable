#!/usr/bin/env python3
"""Screenshots of the user's page, before and after a change. Stdlib only.

Uses a Chrome, Chromium or Edge already on the computer. Everything stays in
<project>/.keep-my-ideas/shots/.
"""
import argparse
import filecmp
import html
import json
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

NAMES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "microsoft-edge", "chrome", "msedge"]
PLACES = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
]
KEPT = 10


def find_browser():
    chosen = os.environ.get("KMI_BROWSER")
    if chosen:
        return chosen
    for name in NAMES:
        found = shutil.which(name)
        if found:
            return found
    return next((p for p in PLACES if os.path.exists(p)), None)


def as_url(project, target):
    if target.startswith(("http://", "https://")):
        return target
    path = (project / target).resolve()
    if not path.is_file():
        raise ValueError(f"not a web address or a file: {target}")
    return path.as_uri()


def shots_dir(project):
    state = project / ".keep-my-ideas"
    out = state / "shots"
    out.mkdir(parents=True, exist_ok=True)
    ignore = state / ".gitignore"
    if not ignore.exists():
        ignore.write_text("*\n", encoding="utf-8")
    return out


def take(project, target, label):
    browser = find_browser()
    if not browser:
        raise ValueError("no Chrome, Chromium or Edge found; set KMI_BROWSER to its path")
    url = as_url(project, target)
    folder = shots_dir(project)
    out = folder / f"{label}-{int(time.time() * 1000)}.png"
    args = [browser, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--window-size=1280,800",
            "--virtual-time-budget=3000", f"--screenshot={out}"]
    if hasattr(os, "geteuid") and os.geteuid() == 0:
        args.append("--no-sandbox")  # Chrome will not start as root with its sandbox
    ran = subprocess.run(args + [url], capture_output=True, text=True, timeout=30)
    if not out.is_file():
        raise ValueError((ran.stderr.strip().splitlines() or ["the browser made no picture"])[-1])
    for old in sorted(folder.glob(f"{label}-*.png"))[:-KEPT]:
        old.unlink()
    return {"path": str(out)}


def compare(project, before, after):
    folder = shots_dir(project)
    same = filecmp.cmp(before, after, shallow=False)
    figure = lambda title, p: (f'<figure><figcaption>{title}</figcaption>'
                               f'<img src="{html.escape(Path(p).name)}" alt="{title}"></figure>')
    page = folder / "compare.html"
    page.write_text(
        '<!DOCTYPE html><meta charset="utf-8"><title>Before and after</title><style>'
        "body{font:14px system-ui;margin:16px;background:#111;color:#eee}main{display:flex;gap:16px;flex-wrap:wrap}"
        "figure{margin:0;flex:1 1 420px}img{width:100%;border:1px solid #555}</style>"
        f"<p>{'The two pictures are identical.' if same else 'The page looks different.'}</p>"
        f"<main>{figure('Before', before)}{figure('After', after)}</main>",
        encoding="utf-8")
    return {"page": str(page), "same": same}


def open_page(page):
    if sys.platform == "win32":
        os.startfile(page)
    else:
        subprocess.Popen(["open" if sys.platform == "darwin" else "xdg-open", page],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    return {}


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", default=".")
    parser.add_argument("action", choices=["take", "compare", "open"])
    parser.add_argument("values", nargs="+")
    args = parser.parse_args(argv)
    project = Path(args.project).resolve()
    try:
        if args.action == "take":
            result = take(project, args.values[0], args.values[1])
        elif args.action == "compare":
            result = compare(project, args.values[0], args.values[1])
        else:
            result = open_page(args.values[0])
    except (ValueError, OSError, IndexError, subprocess.TimeoutExpired) as error:
        print(error, file=sys.stderr)
        return 1
    print(json.dumps(result))
    return 0


if __name__ == "__main__":
    sys.exit(main())
