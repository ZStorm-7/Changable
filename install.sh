#!/bin/sh
# Installs Keep My Ideas: a `kmi` command, and the Claude Code plugin if Claude Code is here.
set -eu
dir="${KMI_HOME:-$HOME/.keep-my-ideas-app}"
bin="${KMI_BIN:-$HOME/.local/bin}"
command -v git >/dev/null || { echo "git is needed"; exit 1; }
command -v python3 >/dev/null || { echo "python3 is needed"; exit 1; }

if [ -d "$dir/.git" ]; then
  git -C "$dir" pull -q --ff-only
else
  git clone -q --depth 1 https://github.com/ZStorm-7/keep-my-ideas "$dir"
fi

mkdir -p "$bin"
printf '#!/bin/sh\nexec python3 "%s/scripts/kmi.py" "$@"\n' "$dir" > "$bin/kmi"
chmod +x "$bin/kmi"

if command -v claude >/dev/null; then
  claude plugin marketplace add ZStorm-7/keep-my-ideas </dev/null || true
  claude plugin install keep-my-ideas@keep-my-ideas </dev/null || true
fi

echo
echo "Installed. Try it:  kmi demo"
case ":$PATH:" in *":$bin:"*) ;; *) echo "First add $bin to your PATH.";; esac
echo "Then, in your project:  kmi protect CLAUDE.md   and   kmi setup gemini|codex|git"
