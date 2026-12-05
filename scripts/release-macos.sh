#!/usr/bin/env bash
# Builds the macOS download of a release on this Mac and uploads it to the GitHub release of its tag. The Release
# workflow builds Windows and Linux only.
#
#   git checkout v1.2.3 && npm ci && scripts/release-macos.sh
#
# Run it from a clean checkout of the version tag. It runs the tests, builds VibeBasic.app with scripts/build-app.sh
# (signed with APPLE_SIGNING_IDENTITY from .env.local when it is set, otherwise ad hoc), zips it as
# VibeBasic-<version>-macos-arm64.zip (x64 on an Intel Mac) and uploads it with gh, replacing a zip of the same name. The release must exist:
# pushing the tag makes the Release workflow create it, so wait for that run, or pass --create to make the release
# here with the tag's CHANGELOG section as its notes.
set -euo pipefail
cd "$(dirname "$0")/.."

[[ "$(uname -s)" == Darwin ]] || { echo "Run this on a Mac." >&2; exit 1; }
create=0
[[ "${1:-}" == --create ]] && create=1

v="$(node -p "require('./package.json').version")"
tag="v$v"
if [[ "$(git rev-parse HEAD)" != "$(git rev-parse "$tag^{commit}" 2>/dev/null)" ]]; then
  echo "HEAD is not the tag $tag (package.json says $v): git checkout $tag" >&2
  exit 1
fi
if [[ -n "$(git status --porcelain --untracked-files=no)" ]]; then
  echo "The checkout has local changes; the download must be built from the tag as committed." >&2
  exit 1
fi

if ! gh release view "$tag" >/dev/null 2>&1; then
  if [[ $create == 1 ]]; then
    awk -v v="$v" '/^## \[/ { if (on) exit; on = index($0, "## [" v "]") == 1; next } on' CHANGELOG.md \
      | sed -e '/./,$!d' > /tmp/vibebasic-notes.md
    [[ -s /tmp/vibebasic-notes.md ]] || echo "See [CHANGELOG.md](CHANGELOG.md)." > /tmp/vibebasic-notes.md
    gh release create "$tag" --verify-tag --title "VibeBasic $v" --notes-file /tmp/vibebasic-notes.md
  else
    echo "There is no GitHub release $tag yet. Wait for the Release workflow, or pass --create." >&2
    exit 1
  fi
fi

npm test
cargo test --manifest-path src-tauri/Cargo.toml
scripts/build-app.sh --bundles app

app=src-tauri/target/release/bundle/macos/VibeBasic.app
if ! codesign --verify --deep --strict "$app" 2>/dev/null; then
  echo "The app is not signed: signing it ad hoc"
  codesign --force --deep --sign - "$app"
  codesign --verify --deep --strict "$app"
fi

out="$(mktemp -d)"
arch="$(uname -m)"; [[ "$arch" == x86_64 ]] && arch=x64
zip="$out/VibeBasic-$v-macos-$arch.zip"
ditto -c -k --keepParent "$app" "$zip"
gh release upload "$tag" "$zip" --clobber
echo "Uploaded $(basename "$zip") to the release $tag."
