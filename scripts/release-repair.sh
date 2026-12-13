#!/usr/bin/env bash
# For a hotfix tag, makes the release it repairs offer the fixed build too: replaces its files and links the hotfix in its
# notes. Does nothing for any other tag. Env: GITHUB_REPOSITORY, GH_TOKEN.
# Usage: scripts/release-repair.sh v1.0.0-hotfix[.N] <directory with pyn-web-<tag>.tar.gz>
set -euo pipefail

tag="${1:?usage: release-repair.sh <tag> <directory>}"
dir="${2:?usage: release-repair.sh <tag> <directory>}"
[[ "$tag" =~ ^(v[0-9]+\.[0-9]+\.[0-9]+)-hotfix(\.[0-9]+)?$ ]] || exit 0
version="${BASH_REMATCH[1]}"

original="$(gh api "repos/$GITHUB_REPOSITORY/releases" --paginate --jq '.[].tag_name' |
  grep -E "^${version//./\\.}(-.+)?$" | grep -vE -- '-hotfix(\.[0-9]+)?$' | head -n 1 || true)"
[[ -n "$original" ]] || { echo "release-repair: no release of $version to repair" >&2; exit 1; }

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cp "$dir/pyn-web-$tag.tar.gz" "$work/pyn-web-$original.tar.gz"
(cd "$work" && sha256sum "pyn-web-$original.tar.gz" >SHA256SUMS)
gh release upload "$original" "$work/pyn-web-$original.tar.gz" "$work/SHA256SUMS" --clobber --repo "$GITHUB_REPOSITORY"

{
  echo "> Repaired by [${tag/-hotfix/ hotfix}](https://github.com/$GITHUB_REPOSITORY/releases/tag/$tag): the image and the files of this release are the fixed build."
  echo
  gh api "repos/$GITHUB_REPOSITORY/releases" --paginate --jq ".[] | select(.tag_name == \"$original\") | .body" |
    sed '/^> Repaired by /{N;d;}'
} >"$work/notes.md"
gh release edit "$original" --notes-file "$work/notes.md" --repo "$GITHUB_REPOSITORY"
echo "release-repair: $original offers the build of $tag"
