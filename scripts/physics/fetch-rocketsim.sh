#!/usr/bin/env bash
# Fetch the pinned RocketSim revision and apply the tracked native overlay.

set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ROCKETSIM_DIR="$REPO_ROOT/native/rocketsim"
PINNED_COMMIT="c2baacb8f4b441dd8505e63c2aeb5a1679b60b02"

mkdir -p "$REPO_ROOT/native"

if [ -d "$ROCKETSIM_DIR/.git" ]; then
  echo "RocketSim already cloned at $ROCKETSIM_DIR — checking out pinned commit"
  git -C "$ROCKETSIM_DIR" fetch --quiet origin "$PINNED_COMMIT" || true
  git -C "$ROCKETSIM_DIR" checkout --quiet "$PINNED_COMMIT"
else
  echo "Cloning RocketSim into $ROCKETSIM_DIR"
  git clone --quiet https://github.com/ZealanL/RocketSim.git "$ROCKETSIM_DIR"
  git -C "$ROCKETSIM_DIR" checkout --quiet "$PINNED_COMMIT"
fi

ACTUAL_COMMIT="$(git -C "$ROCKETSIM_DIR" rev-parse HEAD)"
if [ "$ACTUAL_COMMIT" != "$PINNED_COMMIT" ]; then
  echo "ERROR: checked out $ACTUAL_COMMIT, expected pinned commit $PINNED_COMMIT" >&2
  exit 1
fi
echo "RocketSim pinned at $PINNED_COMMIT"

OVERLAY_DIR="$REPO_ROOT/scripts/physics/native-overlay"
if [ -d "$OVERLAY_DIR" ]; then
  # Guard: the overlay files are a whole-file snapshot diffed against ONE specific upstream commit
  # (BASE_COMMIT) — they do not merge. If PINNED_COMMIT above is ever changed without deliberately
  # re-diffing and updating every overlay file, silently copying them over a DIFFERENT upstream
  # revision could clobber unrelated upstream changes to those exact files with no warning. Fail
  # loudly instead of guessing.
  OVERLAY_BASE_COMMIT_FILE="$OVERLAY_DIR/BASE_COMMIT"
  if [ -f "$OVERLAY_BASE_COMMIT_FILE" ]; then
    OVERLAY_BASE_COMMIT="$(tr -d '[:space:]' < "$OVERLAY_BASE_COMMIT_FILE")"
    if [ "$OVERLAY_BASE_COMMIT" != "$PINNED_COMMIT" ]; then
      echo "ERROR: native overlay (scripts/physics/native-overlay/) was last verified against" >&2
      echo "  RocketSim commit $OVERLAY_BASE_COMMIT, but PINNED_COMMIT here is now $PINNED_COMMIT." >&2
      echo "  Re-diff every file in scripts/physics/native-overlay/ against the new pinned commit," >&2
      echo "  update them by hand, then update scripts/physics/native-overlay/BASE_COMMIT to match" >&2
      echo "  before re-running this script. Refusing to silently overlay a possibly-incompatible" >&2
      echo "  revision. See scripts/physics/native-overlay/README.md." >&2
      exit 1
    fi
  else
    echo "ERROR: scripts/physics/native-overlay/ exists but has no BASE_COMMIT file — cannot verify" >&2
    echo "  it is compatible with pinned commit $PINNED_COMMIT. Add one (see README.md)." >&2
    exit 1
  fi

  echo "Applying native overlay from $OVERLAY_DIR (verified against pinned commit $PINNED_COMMIT)"
  find "$OVERLAY_DIR" -type f ! -name 'README.md' ! -name 'BASE_COMMIT' | while read -r f; do
    rel="${f#"$OVERLAY_DIR"/}"
    dest="$ROCKETSIM_DIR/src/$rel"
    mkdir -p "$(dirname "$dest")"
    cp "$f" "$dest"
    echo "  overlaid src/$rel"
  done
fi
