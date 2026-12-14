#!/usr/bin/env bash
# Create the two community-feedback GitHub issues for Traceback v1.2.0.
#
# Blocker note (2026-12-14): `gh` CLI is not authenticated on this machine
# (no login, no GH_TOKEN), so the issues could not be created automatically.
# These drafts are complete and ready to publish. Once authenticated
# (`gh auth login`), run this script from the repository root:
#
#   bash implementationStructure/github-issues/create-issues.sh
#
# It is idempotent-ish: it checks for existing open issues with the same
# title before creating, and only creates labels that are missing.
set -euo pipefail

REPO="ShervinBabaei2007/Traceback"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

command -v gh >/dev/null || { echo "gh CLI not found" >&2; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "gh is not authenticated; run: gh auth login" >&2; exit 1; }

# --- Labels (create only if missing) ---------------------------------------
existing_labels="$(gh label list --repo "$REPO" --limit 100 --json name --jq '.[].name')"
ensure_label() {
  local name="$1" color="$2" desc="$3"
  if ! grep -Fxq "$name" <<<"$existing_labels"; then
    gh label create "$name" --repo "$REPO" --color "$color" --description "$desc"
    echo "created label: $name"
  else
    echo "label exists: $name"
  fi
}
ensure_label "enhancement"        "a1c2f5" "New feature or request"
ensure_label "community-feedback" "0e8a16" "Requested via community feedback (Reddit)"
ensure_label "UX"                 "d4c5f9" "User experience"
ensure_label "testing"            "bfd4f2" "Testing and test infrastructure"
ensure_label "benchmarks"         "f9d0c4" "Benchmark suite and performance measurement"

# --- Issues -----------------------------------------------------------------
create_issue() {
  local title="$1" file="$2" labels="$3"
  if gh issue list --repo "$REPO" --state all --search "in:title ${title// / }" --json title --jq ".[].title" | grep -Fxq "$title"; then
    echo "issue already exists: $title"
    return
  fi
  gh issue create --repo "$REPO" --title "$title" --body-file "$file" --label "$labels"
}

create_issue \
  "Introduce optional guided learning mode" \
  "$DIR/issue-1-guided-learning-mode.md" \
  "enhancement,community-feedback,UX"

create_issue \
  "Expand benchmarks and publish reproducible results" \
  "$DIR/issue-2-benchmark-expansion.md" \
  "enhancement,community-feedback,testing,benchmarks"

echo "Done. Record the printed issue URLs in DEVELOPMENT_PROGRESS.md and reference"
echo "them in commits (e.g. 'Refs #<n>') and CHANGELOG entries."