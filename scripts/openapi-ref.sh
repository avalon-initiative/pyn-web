#!/usr/bin/env bash
# Prints the pyn ref the API client is generated from: the release of min_server, or openapi_commit in min-server.json.
# --update (api:generate) drops the commit once released, --main records pyn main's head. Env: PYN_REPO.
# --optional records main's head for API the app can do without, leaving min_server alone (openapi_optional).
set -euo pipefail

mode="${1:-}"
dir="$(dirname "$0")"
file="$dir/../min-server.json"
repo="${PYN_REPO:-avalon-initiative/pyn}"
die() { echo "openapi-ref: $*" >&2; exit 1; }

record() { # record <commit|""> [optional]
  local json
  json="$(jq --arg c "$1" --arg o "${2:-}" 'del(.openapi_optional)
    | if $c == "" then del(.openapi_commit) else .openapi_commit = $c end
    | if $o == "" then . else .openapi_optional = true end' "$file")"
  printf '%s\n' "$json" >"$file"
}
spec_blob() { gh api "repos/$repo/contents/docs/generated/openapi.json?ref=$1" --jq .sha; }
compare() { gh api "repos/$repo/compare/$1...$2" --jq .status; } # "ahead" or "identical": $2 contains $1

[[ -z "$mode" || "$mode" == --update || "$mode" == --main || "$mode" == --optional ]] || die "unknown option $mode"
min="$(bash "$dir/min-server.sh")"
commit="$(jq -r '.openapi_commit // ""' "$file")"
optional="$(jq -r '.openapi_optional // false' "$file")"
tags="$(gh api "repos/$repo/releases" --paginate --jq '.[] | select(.draft | not) | .tag_name')"
tag="$(grep -E "^v${min//./\\.}(-.*)?\$" <<<"$tags" | head -n 1 || true)"

if [[ "$mode" == --main ]]; then
  head="$(gh api "repos/$repo/commits/main" --jq .sha)"
  if [[ -z "$tag" ]]; then
    record "$head"
    echo "$head"
    exit
  fi
  head_blob="$(spec_blob "$head")"
  tag_blob="$(spec_blob "$tag")"
  [[ "$head_blob" == "$tag_blob" ]] ||
    die "pyn $tag is released and main's API differs: raise min_server to the next server release first"
  mode=--update
fi

if [[ "$mode" == --optional ]]; then
  head="$(gh api "repos/$repo/commits/main" --jq .sha)"
  head_blob="$(spec_blob "$head")"
  if [[ -n "$tag" ]]; then tag_blob="$(spec_blob "$tag")"; else tag_blob=""; fi
  if [[ "$head_blob" != "$tag_blob" ]]; then
    record "$head" optional
    echo "$head"
    exit
  fi
  mode=--update
fi

# An optional commit the release lacks is kept and checked against main instead.
released="$tag"
if [[ "$optional" == true && -n "$tag" && -n "$commit" ]]; then
  status="$(compare "$commit" "$tag")"
  [[ "$status" == ahead || "$status" == identical ]] || released=""
fi

if [[ -n "$released" && ("$mode" == --update || -z "$commit") ]]; then
  [[ -z "$commit" ]] || record ""
  echo "$tag"
  exit
fi

[[ -n "$commit" ]] || die "pyn $min is not released and min-server.json has no openapi_commit: run npm run api:generate -- --main"
[[ "$commit" =~ ^[0-9a-f]{40}$ ]] || die "openapi_commit '$commit' is not a full commit hash"

if [[ -n "$released" ]]; then
  status="$(compare "$commit" "$tag")"
  if [[ "$status" != ahead && "$status" != identical ]]; then
    commit_blob="$(spec_blob "$commit")"
    tag_blob="$(spec_blob "$tag")"
    [[ "$commit_blob" == "$tag_blob" ]] ||
      die "pyn $tag lacks openapi_commit $commit and its API differs: raise min_server, or run npm run api:generate to use the release"
  fi
else
  status="$(compare "$commit" main)"
  [[ "$status" == ahead || "$status" == identical ]] || die "openapi_commit $commit is not on pyn main"
fi
echo "$commit"
