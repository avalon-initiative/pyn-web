#!/usr/bin/env bash
# Fails unless the version embedded in a release tag matches package.json. A hotfix keeps its suffix in the version, as
# the npm registry takes a version once. Usage: scripts/verify-release-version.sh v0.1.0[-optional-title | -hotfix[.N]]
set -euo pipefail

tag="${1:?usage: verify-release-version.sh <tag>}"
cd "$(git rev-parse --show-toplevel)"

if [[ ! "${tag#v}" =~ ^([0-9]+\.[0-9]+\.[0-9]+) ]]; then
  echo "verify-release-version: cannot derive X.Y.Z from tag '${tag}'"
  exit 1
fi
tag_version="${BASH_REMATCH[1]}"
[[ ! "${tag}" =~ -hotfix(\.[0-9]+)?$ || "${tag#v"${tag_version}"}" != -hotfix* ]] || tag_version="${tag#v}"
pkg_version="$(node -p 'require("./package.json").version')"

if [[ "${tag_version}" != "${pkg_version}" ]]; then
  echo "verify-release-version: tag ${tag} is ${tag_version} but package.json is ${pkg_version}"
  exit 1
fi
echo "verify-release-version: ${tag} matches package.json (${pkg_version})"
