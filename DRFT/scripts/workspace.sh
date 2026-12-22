#!/usr/bin/env bash
# Editable, gitignored copy of the pinned Firefox source for writing DRFT patches.
# The build never reads it: patches exported from here land in patches/<bucket>/.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=lib/common.sh
source "${SCRIPT_DIR}/lib/common.sh"
drft_load_config

WS_DIR="${DRFT_WORKSPACE_DIR:-${DRFT_REPO_ROOT}/workspace}/firefox"
BASE_TAG=drft-base
WORK_BRANCH=drft-work
# Sparse paths: the trees DRFT patches. Add more later with
#   git -C workspace/firefox sparse-checkout add <path>
SPARSE_PATHS=("$FOCUS_MODULE_PATH" mobile/android/android-components)

usage() {
  cat <<EOF
Usage: $0 <command>

  init [--force]                 Create the workspace at the pinned FIREFOX_REV and
                                 replay the current patches/ set as one commit.
  status                         Show revision, branch, and uncommitted changes.
  export <bucket> <name> [why]   Turn uncommitted changes under one bucket into
                                 patches/<bucket>/NNNN-<name>.patch, then commit them.
                                 Buckets: focus-android | components | tree

Workspace: $WS_DIR (override the parent with DRFT_WORKSPACE_DIR)
EOF
}

bucket_target() {
  case "$1" in
    focus-android) printf '%s' "$FOCUS_MODULE_PATH" ;;
    components) printf 'mobile/android/android-components' ;;
    tree) printf '.' ;;
    *) drft_die "unknown bucket: $1 (expected focus-android, components, or tree)" ;;
  esac
}

ws_git() { git -C "$WS_DIR" -c user.name=DRFT -c user.email=drft@localhost "$@"; }

require_ws() {
  [ -d "$WS_DIR/.git" ] || drft_die "no workspace at $WS_DIR; run scripts/workspace.sh init"
  local base
  base="$(ws_git rev-parse "${BASE_TAG}^{commit}" 2>/dev/null)" || drft_die "workspace is missing tag $BASE_TAG; run init --force"
  [ "$base" = "$FIREFOX_REV" ] || drft_die "workspace is at $base but FIREFOX_REV is $FIREFOX_REV; run init --force"
}

replay_patches() {
  local bucket target f count=0
  for bucket in tree components focus-android; do
    target="$(bucket_target "$bucket")"
    while IFS= read -r -d '' f; do
      drft_log "Replaying ${f#"${DRFT_PATCHES_DIR}"/}"
      ws_git apply -p1 --directory="$target" --whitespace=nowarn "$f" || drft_die "patch does not apply to the workspace: $f"
      count=$((count + 1))
    done < <(find "$DRFT_PATCHES_DIR/$bucket" -maxdepth 1 -type f -name '*.patch' -print0 2>/dev/null | sort -z)
  done
  if [ "$count" -gt 0 ]; then
    ws_git add -A
    ws_git commit --quiet -m "DRFT: replay $count existing patch(es)"
  fi
  drft_log "Replayed $count patch(es)"
}

cmd_init() {
  local force=0
  [ "${1:-}" = --force ] && force=1
  drft_require_cmd git
  if [ -e "$WS_DIR" ]; then
    [ "$force" -eq 1 ] || drft_die "workspace already exists at $WS_DIR; use init --force to recreate it (uncommitted work is lost)"
    rm -rf "$WS_DIR"
  fi
  mkdir -p "$WS_DIR"
  drft_section "Creating sparse workspace for $FIREFOX_REPO@$FIREFOX_REV"
  ws_git init --quiet --initial-branch="$WORK_BRANCH"
  ws_git remote add origin "https://github.com/${FIREFOX_REPO}.git"
  ws_git config core.longpaths true
  ws_git sparse-checkout set --cone "${SPARSE_PATHS[@]}"
  ws_git fetch --filter=blob:none --depth=1 --no-tags origin "$FIREFOX_REV"
  ws_git checkout --quiet -B "$WORK_BRANCH" FETCH_HEAD
  ws_git tag -f "$BASE_TAG" FETCH_HEAD >/dev/null
  replay_patches
  drft_log "Workspace ready at $WS_DIR (pristine upstream: tag $BASE_TAG)"
}

cmd_status() {
  require_ws
  printf 'Workspace: %s\nRevision:  %s (%s)\nHEAD:      %s\n' "$WS_DIR" "$FIREFOX_REV" "$FIREFOX_VERSION" "$(ws_git log -1 --format='%h %s')"
  ws_git status --short
}

cmd_export() {
  local bucket="${1:-}" name="${2:-}" why="${3:-}" target dir next out tmp
  [ -n "$bucket" ] && [ -n "$name" ] || { usage; exit 1; }
  [[ "$name" =~ ^[a-z0-9][a-z0-9-]*$ ]] || drft_die "patch name must be lowercase kebab-case: $name"
  require_ws
  target="$(bucket_target "$bucket")"
  ws_git add -A -- "$target"
  ws_git diff --cached --quiet -- "$target" && drft_die "no changes under $target to export"
  dir="$DRFT_PATCHES_DIR/$bucket"
  mkdir -p "$dir"
  next="$(find "$dir" -maxdepth 1 -name '[0-9][0-9][0-9][0-9]-*.patch' -exec basename {} \; | sort | tail -1 | cut -c1-4)"
  next="$(printf '%04d' $((10#${next:-0} + 1)))"
  out="$dir/${next}-${name}.patch"
  tmp="${out}.tmp.$$"
  {
    printf 'DRFT patch: %s\n' "$name"
    [ -n "$why" ] && printf 'Why: %s\n' "$why"
    printf 'Base: %s@%s\n\n' "$FIREFOX_REPO" "$FIREFOX_REV"
    if [ "$target" = . ]; then ws_git diff --cached --binary;
    else ws_git diff --cached --binary --relative="$target" -- "$target"; fi
  } > "$tmp"
  mv "$tmp" "$out"
  ws_git commit --quiet -m "DRFT: ${next}-${name}"
  drft_log "Wrote ${out#"${DRFT_REPO_ROOT}"/}"
}

case "${1:-}" in
  init) shift; cmd_init "$@" ;;
  status) cmd_status ;;
  export) shift; cmd_export "$@" ;;
  -h|--help|'') usage ;;
  *) drft_die "unknown command: $1" ;;
esac
