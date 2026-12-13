#!/usr/bin/env bash
# Prints the release facts derived from a tag as key=value lines: version, image_tags.
# The tag is v<X.Y.Z>[-title]; the title changes nothing. The image gets the plain version tag, and `latest` as well when
# the third argument is --latest (the output of scripts/release-latest.sh for the newest release).
# A hotfix overwrites the plain version tag and gets its own tag too, so the build can be told apart.
# Usage: scripts/release-meta.sh v1.0.0[-title] [image-repo] [--latest]
set -euo pipefail

tag="${1:?usage: release-meta.sh <tag> [image-repo]}"
image="${2:-ghcr.io/avalon-initiative/pyn-web}"
latest="${3:-}"

if [[ ! "$tag" =~ ^v([0-9]+\.[0-9]+\.[0-9]+)(-(.+))?$ ]]; then
  echo "release-meta: cannot derive X.Y.Z from tag '$tag'" >&2
  exit 1
fi
version="${BASH_REMATCH[1]}"

echo "version=$version"
echo "image_tags<<EOF"
echo "$image:v$version"
if [[ "$tag" =~ ^v[0-9.]+-hotfix(\.[0-9]+)?$ ]]; then echo "$image:$tag"; fi
if [[ "$latest" == "--latest" ]]; then echo "$image:latest"; fi
echo "EOF"
