#!/usr/bin/env bash
# Exercises scripts/release.sh, ci-green-for-tree.sh, release-meta.sh, release-latest.sh, release-body.sh, openapi-ref.sh, min-server.sh and verify-release-version.sh in a throwaway repo
# with a bare origin and a stub gh. No network, nothing real is pushed.
set -uo pipefail
unset YES VER TITLE HOTFIX SKIP_CHECKS FORCE_CHECKS GH_API_FAIL GH_REPO GITHUB_REPOSITORY GITHUB_SHA

src="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
fails=0

ok() { echo "ok   $1"; }
bad() { echo "FAIL $1"; fails=$((fails + 1)); }
expect() { # expect <name> <condition-exit-code>
  if [[ "$2" -eq 0 ]]; then ok "$1"; else bad "$1"; fi
}

mkdir "$tmp/bin"
cat >"$tmp/bin/gh" <<'STUB'
#!/usr/bin/env bash
if [[ "$1" == "api" ]]; then # answers from the JSON files in $GH_FIX through the real --jq filter
  ep="$2"; shift 2; q=.
  while [[ $# -gt 0 ]]; do [[ "$1" == "--jq" ]] && q="$2"; shift; done
  [[ -z "${GH_API_FAIL:-}" ]] || exit 1
  case "$ep" in
    */releases/generate-notes) f="$GH_FIX/notes.json" ;;
    */releases) f="$GH_FIX/releases.json" ;;
    */commits/main) f="$GH_FIX/main.json" ;;
    */compare/*) f="$GH_FIX/compare-${ep##*/}.json" ;;
    */contents/*) f="$GH_FIX/spec-${ep##*ref=}.json" ;;
    */pulls) f="$GH_FIX/pulls.json" ;;
    */git/commits/*) f="$GH_FIX/commit-${ep##*/}.json" ;;
    */actions/runs*) f="$GH_FIX/runs.json" ;;
    *) exit 1 ;;
  esac
  [[ -f "$f" ]] || exit 1
  exec jq -r "$q" "$f"
fi
echo "$*" >>"$GH_LOG"
[[ "$1 $2" == "release edit" ]] && cat "$5" >>"$GH_LOG"
[[ "${GH_AUTH_FAIL:-}" == "1" && "$1" == "auth" ]] && exit 1
[[ "$1 $2" == "pr create" ]] && echo "https://example.invalid/pull/1"
exit 0
STUB
chmod +x "$tmp/bin/gh"
export PATH="$tmp/bin:$PATH" GH_LOG="$tmp/gh.log" GH_FIX="$tmp/fix"

setup() { # fresh work repo + bare origin, on main with version 0.1.0
  rm -rf "$tmp/origin.git" "$tmp/work" "$GH_FIX"; mkdir -p "$GH_FIX"
  git init -q --bare -b main "$tmp/origin.git"
  git clone -q "$tmp/origin.git" "$tmp/work" 2>/dev/null
  cd "$tmp/work" || exit 1
  git config user.email t@example.invalid
  git config user.name t
  git config tag.gpgSign false
  git config commit.gpgSign false
  git switch -q -c main 2>/dev/null || true
  mkdir scripts
  cp "$src"/scripts/{release.sh,release-meta.sh,release-latest.sh,release-body.sh,release-repair.sh,openapi-ref.sh,min-server.sh,verify-release-version.sh,ci-green-for-tree.sh} scripts/
  printf '#!/usr/bin/env bash\necho gate-ran >>"$GATE_LOG"\n[[ "${GATE_FAIL:-}" != 1 ]]\n' >scripts/release-checks.sh
  printf '{\n  "name": "x",\n  "version": "0.1.0",\n  "lockfileVersion": 3,\n  "packages": {\n    "": { "name": "x", "version": "0.1.0" }\n  }\n}\n' >package-lock.json
  printf '{\n  "name": "x",\n  "version": "0.1.0"\n}\n' >package.json
  printf '{\n  "min_server": "0.1.5"\n}\n' >min-server.json
  git add -A && git commit -q -m init && git push -q -u origin main
  : >"$GH_LOG"
  : >"$tmp/gate.log"
  export GATE_LOG="$tmp/gate.log"
  unset GATE_FAIL GH_AUTH_FAIL
}

run() { bash scripts/release.sh "$@" </dev/null >"$tmp/out" 2>&1; local rc=$?; [[ -n "${DEBUG:-}" ]] && cat "$tmp/out"; return $rc; }
origin_has() { git --git-dir="$tmp/origin.git" rev-parse -q --verify "$1" >/dev/null; }

# happy path with a title
setup
VER=0.2.0 TITLE="First stable build!" YES=1 run release
expect "release succeeds" $?
[[ "$(git branch --show-current)" == "release-v0.2.0" ]]; expect "on release branch" $?
[[ "$(git log -1 --format=%s)" == "[RELEASE] - v0.2.0-First-stable-build" ]]; expect "commit subject" $?
files="$(git show --name-only --format= HEAD)"
[[ "$(wc -l <<<"$files")" -eq 2 ]] && grep -qx package.json <<<"$files" && grep -qx package-lock.json <<<"$files"; expect "only version files changed" $?
grep -q '"version": "0.2.0"' package.json && grep -q '"version": "0.2.0"' package-lock.json; expect "both files bumped" $?
origin_has refs/heads/release-v0.2.0; expect "branch pushed" $?
! origin_has refs/heads/main@{0} 2>/dev/null; [[ "$(git --git-dir="$tmp/origin.git" rev-parse main)" == "$(git rev-parse main)" ]]; expect "main untouched" $?
! git tag | grep -q .; expect "no local tag" $?
[[ -z "$(git --git-dir="$tmp/origin.git" tag)" ]]; expect "no remote tag" $?
grep -q '^pr create .*--title \[RELEASE\] - v0.2.0-First-stable-build' "$GH_LOG"; expect "gh pr create called" $?
[[ -s "$tmp/gate.log" ]]; expect "gate ran" $?
grep -qx '## TLDR' "$GH_LOG"; expect "release PR body ends with an empty TLDR heading" $?
grep -q "fill in the ## TLDR section" "$tmp/out"; expect "release prints the TLDR reminder" $?

# no title, answered no: nothing pushed
setup
VER=0.1.1 TITLE= run release
expect "non-tty without YES fails" $([[ $? -ne 0 ]] && echo 0 || echo 1)
setup
VER=0.1.1 TITLE= YES=1 SKIP_CHECKS=1 run release
[[ ! -s "$tmp/gate.log" ]]; expect "SKIP_CHECKS skips the gate" $?
[[ "$(git log -1 --format=%s)" == "[RELEASE] - v0.1.1" ]]; expect "untitled tag subject" $?

# refusals change nothing
refuse() { # refuse <name> <expected-text> [env...]
  local name="$1" text="$2"; shift 2
  env "$@" bash scripts/release.sh release </dev/null >"$tmp/out" 2>&1
  local rc=$?
  [[ $rc -ne 0 ]] && grep -q "$text" "$tmp/out" &&
    [[ -z "$(git branch --list 'release-*')" ]] && [[ ! -s "$GH_LOG" || "$(grep -c 'pr create' "$GH_LOG")" == 0 ]]
  expect "refuse: $name" $?
}
setup; echo x >dirty; refuse "dirty tree" "not clean" VER=0.2.0 TITLE= YES=1
setup; git switch -q -c other; refuse "not on main" "not on main" VER=0.2.0 TITLE= YES=1
setup; git clone -q "$tmp/origin.git" "$tmp/other" 2>/dev/null; (cd "$tmp/other" && git config user.email t@e.invalid && git config user.name t && git commit -q --allow-empty -m up && git push -q origin main); rm -rf "$tmp/other"
refuse "behind origin" "not up to date" VER=0.2.0 TITLE= YES=1
setup; git tag v0.2.0-old; refuse "other local tag, same version" "already exists" VER=0.2.0 TITLE= YES=1
setup; git tag v0.2.0-old && git push -q origin v0.2.0-old && git tag -d v0.2.0-old >/dev/null; refuse "other remote tag, same version" "already exists" VER=0.2.0 TITLE=new YES=1
setup; git tag v0.2.0; refuse "existing local tag" "already exists" VER=0.2.0 TITLE= YES=1
setup; git tag v0.2.0 && git push -q origin v0.2.0 && git tag -d v0.2.0 >/dev/null; refuse "existing remote tag" "already exists" VER=0.2.0 TITLE= YES=1
setup; refuse "bad version" "invalid version" VER=0.2 TITLE= YES=1
setup; refuse "version not greater" "not greater" VER=0.1.0 TITLE= YES=1
setup; refuse "lower version" "not greater" VER=0.0.9 TITLE= YES=1
setup; refuse "gh not authenticated" "gh is not authenticated" VER=0.2.0 TITLE= YES=1 GH_AUTH_FAIL=1
setup; refuse "gate fails" "checks failed" VER=0.2.0 TITLE= YES=1 GATE_FAIL=1
setup; refuse "no tty and no values" "not a terminal"
[[ -z "$(git status --porcelain)" ]]; expect "tree still clean" $?

# ci-green-for-tree.sh: a passing CI run on a PR head with the same tree, else non-zero with a reason
head=1111111111111111111111111111111111111111
fixtures() { # fixtures <pr-head-tree> <ci-conclusion>
  printf '[{"number":7,"head":{"sha":"%s"}}]\n' "$head" >"$GH_FIX/pulls.json"
  printf '{"tree":{"sha":"%s"}}\n' "$1" >"$GH_FIX/commit-$head.json"
  printf '{"workflow_runs":[{"name":"Other","conclusion":"failure","created_at":"2026-01-02T00:00:00Z","html_url":"x"},{"name":"CI","conclusion":%s,"status":"in_progress","created_at":"2026-01-01T00:00:00Z","html_url":"https://example.invalid/run/1"}]}\n' "$2" >"$GH_FIX/runs.json"
}
green() { bash scripts/ci-green-for-tree.sh "$@" </dev/null >"$tmp/out" 2>&1; }
green_refused() { # green_refused <name> <expected-text> [env...]
  local name="$1" text="$2"; shift 2
  env "$@" bash scripts/ci-green-for-tree.sh origin/main </dev/null >"$tmp/out" 2>&1
  local rc=$?
  [[ $rc -ne 0 ]] && grep -q "$text" "$tmp/out"; expect "tree check: $name" $?
}
setup
tree="$(git rev-parse 'origin/main^{tree}')"
other=2222222222222222222222222222222222222222
fixtures "$tree" '"success"'
green origin/main; expect "tree check passes on a matching tree with a green run" $?
grep -q "PR #7 (https://example.invalid/run/1)" "$tmp/out"; expect "tree check names the PR and run" $?
green; expect "tree check defaults to HEAD" $?
fixtures "$other" '"success"'; green_refused "refuses a different tree" "different tree"
fixtures "$tree" '"failure"'; green_refused "refuses a failing run" "is failure"
fixtures "$tree" null; green_refused "refuses a run still in progress" "is in_progress"
printf '{"workflow_runs":[{"name":"Other","conclusion":"success","created_at":"2026-01-01T00:00:00Z","html_url":"x"}]}\n' >"$GH_FIX/runs.json"
green_refused "refuses a head with no CI run" "is none"
printf '[]\n' >"$GH_FIX/pulls.json"; green_refused "refuses a commit with no pull request" "no pull request"
fixtures "$tree" '"success"'; green_refused "says why on an API error" "cannot decide" GH_API_FAIL=1
green nonexistent; expect "tree check fails on an unknown commit" $([[ $? -ne 0 ]] && echo 0 || echo 1)

# release.sh: the gate is skipped on a green tree; FORCE_CHECKS and a non-matching tree run it
setup
tree="$(git rev-parse 'origin/main^{tree}')"
fixtures "$tree" '"success"'
refuse "FORCE_CHECKS runs the gate despite a green tree" "checks failed" VER=0.2.0 TITLE= YES=1 FORCE_CHECKS=1 GATE_FAIL=1
refuse "SKIP_CHECKS with FORCE_CHECKS" "contradict" VER=0.2.0 TITLE= YES=1 SKIP_CHECKS=1 FORCE_CHECKS=1
VER=0.2.0 TITLE= YES=1 FORCE_CHECKS=1 run release; [[ -s "$tmp/gate.log" ]]; expect "FORCE_CHECKS runs the gate" $?
setup
tree="$(git rev-parse 'origin/main^{tree}')"
fixtures "$tree" '"success"'
VER=0.2.0 TITLE= YES=1 GATE_FAIL=1 run release; expect "a green tree skips the failing gate" $?
[[ ! -s "$tmp/gate.log" ]]; expect "the gate did not run on a green tree" $?
grep -q "skipping the local checks; ci-green-for-tree: tree .* passed CI on PR #7" "$tmp/out"; expect "the skip says why" $?
setup
fixtures "$other" '"success"'; refuse "a different tree still runs the gate" "checks failed" VER=0.2.0 TITLE= YES=1 GATE_FAIL=1
fixtures "$tree" '"failure"'; refuse "a failing CI run still runs the gate" "checks failed" VER=0.2.0 TITLE= YES=1 GATE_FAIL=1
VER=0.2.0 TITLE= YES=1 GATE_FAIL=1 SKIP_CHECKS=1 GH_API_FAIL=1 run release; expect "SKIP_CHECKS wins without any CI data" $?

# publish on a simulated squash merge
setup
VER=0.2.0 TITLE="Big one" YES=1 run release
git switch -q main
git merge -q --squash release-v0.2.0 >/dev/null && git commit -q -m "[RELEASE] - v0.2.0-Big-one (#12)" && git push -q origin main
YES=1 run publish
expect "publish succeeds" $?
origin_has refs/tags/v0.2.0-Big-one; expect "tag pushed" $?
[[ "$(git --git-dir="$tmp/origin.git" rev-parse 'v0.2.0-Big-one^{commit}')" == "$(git rev-parse HEAD)" ]]; expect "tag on merged commit" $?
[[ "$(git cat-file -t v0.2.0-Big-one)" == tag ]]; expect "tag is annotated" $?
[[ "$(git --git-dir="$tmp/origin.git" tag | wc -l)" -eq 1 ]]; expect "only the tag pushed" $?
YES=1 run publish
[[ $? -ne 0 ]] && grep -q "already exists" "$tmp/out"; expect "publish refuses existing tag" $?

# the earlier "[noissue] - Release" subject still publishes; lookalikes do not
setup
VER=0.2.0 TITLE="Old form" YES=1 run release
git switch -q main
git merge -q --squash release-v0.2.0 >/dev/null && git commit -q -m "[noissue] - Release v0.2.0-Old-form (#13)" && git push -q origin main
YES=1 run publish
expect "publish accepts the earlier subject form" $?
origin_has refs/tags/v0.2.0-Old-form; expect "earlier form tag pushed" $?
git commit -q --allow-empty -m "[RELEASE] - Release v0.2.0-Odd (#14)" && git push -q origin main
YES=1 run publish
[[ $? -ne 0 ]] && grep -q "not a squash-merged release commit" "$tmp/out"; expect "publish refuses the old word after the new prefix" $?

setup
YES=1 run publish
[[ $? -ne 0 ]] && grep -q "not a squash-merged release commit" "$tmp/out"; expect "publish refuses non-release HEAD" $?
git commit -q --allow-empty -m "[RELEASE] - v0.3.0 (#5)" && git push -q origin main
YES=1 run publish
[[ $? -ne 0 ]] && grep -q "package.json is 0.1.0" "$tmp/out"; expect "publish refuses version mismatch" $?
git switch -q -c other
YES=1 run publish
[[ $? -ne 0 ]] && grep -q "not on main" "$tmp/out"; expect "publish refuses off main" $?

# a hotfix keeps the number of the release it repairs; the next release goes on from that number
setup
refuse "hotfix of an unreleased version" "nothing to repair" HOTFIX=1 YES=1
git tag v0.1.0-First && git push -q origin v0.1.0-First
refuse "hotfix with a version" "leave VER and TITLE out" HOTFIX=1 VER=0.2.0 YES=1
refuse "hotfix without YES or a terminal" "not a terminal" HOTFIX=1
refuse "hotfix as a title" "use HOTFIX=1" VER=0.2.0 TITLE=hotfix YES=1
for want in 0.1.0-hotfix 0.1.0-hotfix.2; do
  HOTFIX=1 YES=1 run release; expect "hotfix $want is cut" $?
  [[ "$(git log -1 --format=%s)" == "[RELEASE] - v$want" ]] && grep -q "\"version\": \"$want\"" package.json; expect "hotfix $want in the subject and package.json" $?
  git switch -q main && git merge -q --squash "release-v$want" >/dev/null && git commit -q -m "[RELEASE] - v$want (#20)" && git push -q origin main
  bash scripts/verify-release-version.sh "v$want" >/dev/null; expect "verify accepts v$want" $?
  YES=1 run publish && origin_has "refs/tags/v$want"; expect "hotfix v$want is published" $?
done
! bash scripts/verify-release-version.sh v0.1.0 >/dev/null 2>&1; expect "verify rejects the plain tag for a hotfix" $?
VER=0.1.0 TITLE= YES=1 run release; expect "the repaired version is not released again" $([[ $? -ne 0 ]] && echo 0 || echo 1)
VER=0.1.1 TITLE= YES=1 run release; expect "the next patch follows a hotfix" $?
setup

# release-meta: image tags (the title changes nothing)
meta() { bash scripts/release-meta.sh "$1" img; }
for t in v1.0.0 v1.0.0-alpha v1.0.0-rc1 v1.0.0-first-stable; do
  ! meta $t | grep -q prerelease; expect "meta $t has no pre-release output" $?
done
out="$(meta v1.2.3)"
[[ "$(sed -n '/^image_tags<</,/^EOF$/p' <<<"$out" | grep -c '^img:')" == 1 ]] && grep -qx "img:v1.2.3" <<<"$out"; expect "meta plain tag pushes plain version only" $?
out="$(meta v1.2.3-first-stable)"
[[ "$(sed -n '/^image_tags<</,/^EOF$/p' <<<"$out" | grep -c '^img:')" == 1 ]] && grep -qx "img:v1.2.3" <<<"$out"; expect "meta titled tag pushes the plain version only" $?
for t in v1.2.3-hotfix v1.2.3-hotfix.2; do
  out="$(meta $t)"
  [[ "$(grep -c '^img:' <<<"$out")" == 1 ]] && grep -qx "img:v1.2.3" <<<"$out"; expect "meta $t overwrites the version and adds no tag" $?
done
bash scripts/release-meta.sh nonsense >/dev/null 2>&1; expect "meta rejects a bad tag" $([[ $? -ne 0 ]] && echo 0 || echo 1)
out="$(bash scripts/release-meta.sh v1.2.3 img --latest)"
[[ "$(sed -n '/^image_tags<</,/^EOF$/p' <<<"$out" | grep -c '^img:')" == 2 ]] && grep -qx "img:v1.2.3" <<<"$out" && grep -qx "img:latest" <<<"$out"; expect "meta --latest adds latest next to the version" $?
out="$(bash scripts/release-meta.sh v1.2.3-first-stable img --latest)"
grep -qx "img:v1.2.3" <<<"$out" && grep -qx "img:latest" <<<"$out" && ! grep -q "first-stable" <<<"$out"; expect "meta --latest on a titled tag keeps the title out of the image tags" $?
out="$(bash scripts/release-meta.sh v1.2.3 img --latest=false)"
[[ "$(sed -n '/^image_tags<</,/^EOF$/p' <<<"$out" | grep -c '^img:')" == 1 ]] && ! grep -qx "img:latest" <<<"$out"; expect "meta --latest=false (a backport) leaves latest alone" $?

# release-latest: --latest only for the highest X.Y.Z among existing release tags
latest() { GITHUB_REPOSITORY=o/r bash scripts/release-latest.sh "$1" 2>/dev/null; }
printf '%s\n' '[{"tag_name":"v0.1.9-alpha"},{"tag_name":"v0.1.10"},{"tag_name":"v0.2.0-Big-one"}]' >"$GH_FIX/releases.json"
[[ "$(latest v0.2.1)" == "--latest" ]]; expect "latest: higher version is Latest" $?
[[ "$(latest v0.2.1-some-title)" == "--latest" ]]; expect "latest: title slug is ignored" $?
[[ "$(latest v0.1.11)" == "--latest=false" ]]; expect "latest: backport is not Latest" $?
[[ "$(latest v0.10.0)" == "--latest" ]]; expect "latest: numeric not lexical order" $?
[[ "$(latest v0.2.0)" == "--latest" ]]; expect "latest: the tag itself already listed stays Latest" $?
printf '[]\n' >"$GH_FIX/releases.json"
[[ "$(latest v0.1.0)" == "--latest" ]]; expect "latest: first release is Latest" $?
GITHUB_REPOSITORY=o/r GH_API_FAIL=1 bash scripts/release-latest.sh v0.1.0 >/dev/null 2>&1; expect "latest: fails on an API error" $([[ $? -ne 0 ]] && echo 0 || echo 1)
GITHUB_REPOSITORY=o/r bash scripts/release-latest.sh nonsense >/dev/null 2>&1; expect "latest: rejects a bad tag" $([[ $? -ne 0 ]] && echo 0 || echo 1)

# release-repair: the repaired release offers the fixed files and links the hotfix; any other tag changes nothing
mkdir -p "$tmp/files" && echo fixed >"$tmp/files/pyn-web-v0.2.0-hotfix.2.tar.gz"
printf '%s\n' '[{"tag_name":"v0.2.0-hotfix","body":"h"},{"tag_name":"v0.2.0-Big-one","body":"> Repaired by [x](y)\n\nOld notes"},{"tag_name":"v0.2.01","body":"n"}]' >"$GH_FIX/releases.json"
: >"$GH_LOG"
GITHUB_REPOSITORY=o/r bash scripts/release-repair.sh v0.2.0-hotfix.2 "$tmp/files" >/dev/null; expect "repair succeeds" $?
grep -q '^release upload v0.2.0-Big-one .*/pyn-web-v0.2.0-Big-one.tar.gz .*/SHA256SUMS --clobber' "$GH_LOG"; expect "repair replaces the files of the original release" $?
grep -q '^release edit v0.2.0-Big-one --notes-file' "$GH_LOG"; expect "repair edits the notes of the original release" $?
[[ "$(grep -c 'Repaired by' "$GH_LOG")" == 1 ]] && grep -q 'tag/v0.2.0-hotfix.2)' "$GH_LOG" && grep -qx 'Old notes' "$GH_LOG"; expect "repair links the newest hotfix once and keeps the notes" $?
: >"$GH_LOG"
GITHUB_REPOSITORY=o/r bash scripts/release-repair.sh v0.2.0-Big-one "$tmp/files" && [[ ! -s "$GH_LOG" ]]; expect "repair leaves an ordinary release alone" $?
GITHUB_REPOSITORY=o/r bash scripts/release-repair.sh v0.9.0-hotfix "$tmp/files" >/dev/null 2>&1; expect "repair fails without an original release" $([[ $? -ne 0 ]] && echo 0 || echo 1)

# release-body: TLDR, blank line, generated notes; notes alone without a TLDR
body() { GITHUB_REPOSITORY=o/r GITHUB_SHA=abc bash scripts/release-body.sh v0.2.0; }
printf '%s\n' '{"body":"## What'"'"'s Changed\n* a by @LunarVagabond in #1\n"}' >"$GH_FIX/notes.json"
notes="$(jq -r .body "$GH_FIX/notes.json")"
printf '%s\n' '[{"number":7,"body":"Intro\n\n## TLDR\n\nFirst line.\n\nSecond line.\n\n\n## Other\nignored"}]' >"$GH_FIX/pulls.json"
min='**Minimum pyn server:** 0.1.5 (the app needs this server release or newer).'
[[ "$(body)" == "$(printf 'First line.\n\nSecond line.\n\n%s\n\n%s' "$min" "$notes")" ]]; expect "body: TLDR, blank line, notes" $?
printf '%s\n' '[{"number":7,"body":"## TLDR\r\nCRLF text\r\n"}]' >"$GH_FIX/pulls.json"
[[ "$(body)" == "$(printf 'CRLF text\n\n%s\n\n%s' "$min" "$notes")" ]]; expect "body: TLDR to the end of the description, CRLF" $?
printf '%s\n' '[{"number":7,"body":"x\n## TLDR\n\n   \n## Next\ny"}]' >"$GH_FIX/pulls.json"
[[ "$(body)" == "$(printf '%s\n\n%s' "$min" "$notes")" ]]; expect "body: empty TLDR gives the minimum server and the notes" $?
printf '%s\n' '[{"number":7,"body":"no section here"}]' >"$GH_FIX/pulls.json"
[[ "$(body)" == "$(printf '%s\n\n%s' "$min" "$notes")" ]]; expect "body: no TLDR gives the minimum server and the notes" $?
printf '%s\n' '[{"number":7,"body":null}]' >"$GH_FIX/pulls.json"
[[ "$(body)" == "$(printf '%s\n\n%s' "$min" "$notes")" ]]; expect "body: null description gives the minimum server and the notes" $?
printf '[]\n' >"$GH_FIX/pulls.json"
[[ "$(body)" == "$(printf '%s\n\n%s' "$min" "$notes")" ]]; expect "body: no pull request gives the minimum server and the notes" $?

# special thanks: outside authors and the Thanks section, between the minimum server and the notes
printf '%s\n' '[{"number":7,"body":"## TLDR\n\n## Thanks\n\n@tester for the report."}]' >"$GH_FIX/pulls.json"
cp "$GH_FIX/notes.json" "$GH_FIX/notes.keep"
printf '%s\n' '{"body":"## What'"'"'s Changed\n* a by @newdev in #1\n* b by @dependabot in #2\n"}' >"$GH_FIX/notes.json"
thanked="$(printf '## Special thanks\n\nThank you for contributing to this release: @newdev\n@tester for the report.')"
[[ "$(body)" == "$(printf '%s\n\n%s\n\n%s' "$min" "$thanked" "$(jq -r .body "$GH_FIX/notes.json")")" ]]; expect "body: thanks outside authors and the Thanks section" $?
mv "$GH_FIX/notes.keep" "$GH_FIX/notes.json"
printf '[]\n' >"$GH_FIX/pulls.json"

printf '{"min_server": "0.2.0"}\n' >min-server.json
[[ "$(body)" == "$(printf '**Minimum pyn server:** 0.2.0 (the app needs this server release or newer).\n\n%s' "$notes")" ]]; expect "body: follows min-server.json" $?
printf '{"min_server": "0.1.5"}\n' >min-server.json

# min-server and openapi-ref: the release of min_server, else the recorded pyn main commit
[[ "$(bash scripts/min-server.sh)" == "0.1.5" ]]; expect "min-server reads the file" $?
printf '{"min_server": "oops"}\n' >min-server.json
bash scripts/min-server.sh >/dev/null 2>&1; expect "min-server rejects a non X.Y.Z value" $([[ $? -ne 0 ]] && echo 0 || echo 1)

pin=3333333333333333333333333333333333333333
tip=4444444444444444444444444444444444444444
minfile() { # minfile [openapi_commit]
  jq -n --arg c "${1:-}" '{min_server: "0.1.5"} + (if $c == "" then {} else {openapi_commit: $c} end)' >min-server.json
}
recorded() { jq -r '.openapi_commit // "none"' min-server.json; }
releases() { jq -n '[$ARGS.positional[] | {tag_name: .}]' --args "$@" >"$GH_FIX/releases.json"; }
status() { printf '{"status":"%s"}\n' "$2" >"$GH_FIX/compare-$1.json"; } # status <base...head> <status>
blob() { printf '{"sha":"%s"}\n' "$2" >"$GH_FIX/spec-$1.json"; } # blob <ref> <sha>
ref() { bash scripts/openapi-ref.sh "$@" >"$tmp/out" 2>"$tmp/err"; }
gives() { [[ $? -eq 0 && "$(cat "$tmp/out")" == "$1" ]]; expect "openapi: $2" $?; }
refuses() { [[ $? -ne 0 ]] && grep -q "$1" "$tmp/err"; expect "openapi: $2" $?; }

# released min_server
minfile; releases v0.1.50 v0.1.5-first-cut v0.1.4
ref; gives v0.1.5-first-cut "a titled release of min_server is used"
releases v0.1.5 v0.1.5-first-cut
ref; gives v0.1.5 "the first matching release wins"
minfile "$pin"; status "$pin...v0.1.5" ahead
ref; gives "$pin" "a recorded commit inside the release still passes"
status "$pin...v0.1.5" diverged; blob "$pin" aaa; blob v0.1.5 aaa
ref; gives "$pin" "a commit outside the release with the same API passes"
blob v0.1.5 bbb
ref; refuses "lacks openapi_commit" "a commit outside the release with another API fails"
ref --update; gives v0.1.5 "update uses the release"
[[ "$(recorded)" == none ]]; expect "openapi: update drops the recorded commit" $?
printf '{"sha":"%s"}\n' "$tip" >"$GH_FIX/main.json"; blob "$tip" ccc
ref --main; refuses "raise min_server" "main is refused while min_server is released and main's API differs"
[[ "$(recorded)" == none ]]; expect "openapi: a refused --main records nothing" $?
blob "$tip" bbb
ref --main; gives v0.1.5 "main with the release's API gives the release"

# unreleased min_server
releases v0.1.50 v0.1.4 v10.1.5
minfile; ref; refuses "has no openapi_commit" "unreleased without a commit fails (no prefix or dot lookalikes)"
printf '[{"tag_name":"v0.1.5","draft":true}]\n' >"$GH_FIX/releases.json"
ref; refuses "has no openapi_commit" "a draft is not a release"
releases
ref --main; gives "$tip" "main gives main's head"
[[ "$(recorded)" == "$tip" ]]; expect "openapi: --main records the commit" $?
[[ "$(bash scripts/min-server.sh)" == "0.1.5" ]]; expect "openapi: --main keeps min_server" $?
status "$tip...main" identical
ref; gives "$tip" "unreleased uses the recorded commit"
status "$tip...main" ahead
ref --update; gives "$tip" "a later server merge keeps the recorded commit"
status "$tip...main" diverged
ref; refuses "is not on pyn main" "a commit off main fails"
minfile main; ref; refuses "not a full commit hash" "a branch name is not a commit"
minfile "$pin"; ref; expect "openapi: fails when the comparison fails" $([[ $? -ne 0 ]] && echo 0 || echo 1)
GH_API_FAIL=1 ref; expect "openapi: fails on an API error" $([[ $? -ne 0 ]] && echo 0 || echo 1)
ref --nonsense; refuses "unknown option" "rejects an unknown option"

# optional API ahead of a released min_server
flag() { jq -r '.openapi_optional // "none"' min-server.json; }
releases v0.1.5; blob v0.1.5 bbb; blob "$tip" ccc; minfile
ref --optional; gives "$tip" "optional records main's head although min_server is released"
[[ "$(recorded) $(flag)" == "$tip true" ]]; expect "openapi: optional marks the recorded commit" $?
[[ "$(bash scripts/min-server.sh)" == "0.1.5" ]]; expect "openapi: optional keeps min_server" $?
status "$tip...v0.1.5" diverged; status "$tip...main" ahead
ref; gives "$tip" "an optional commit outside the release passes"
ref --update; gives "$tip" "update keeps an optional commit the release lacks"
[[ "$(recorded)" == "$tip" ]]; expect "openapi: update leaves the optional commit recorded" $?
status "$tip...main" diverged
ref; refuses "is not on pyn main" "an optional commit off main fails"
status "$tip...v0.1.5" ahead
ref; gives "$tip" "a release that includes the optional commit still passes"
ref --update; gives v0.1.5 "update uses a release that includes the optional commit"
[[ "$(recorded) $(flag)" == "none none" ]]; expect "openapi: update drops the commit and the mark" $?
blob "$tip" bbb
ref --optional; gives v0.1.5 "optional with the release's API gives the release"
printf '{"min_server": "0.1.5"}\n' >min-server.json

# verify-release-version
verify() { bash scripts/verify-release-version.sh "$1" >/dev/null 2>&1; }
verify v0.1.0; expect "verify accepts matching tag" $?
verify v0.1.0-First-stable; expect "verify accepts titled tag" $?
verify v0.2.0; expect "verify rejects mismatch" $([[ $? -ne 0 ]] && echo 0 || echo 1)
verify nonsense; expect "verify rejects a bad tag" $([[ $? -ne 0 ]] && echo 0 || echo 1)

echo
if [[ $fails -ne 0 ]]; then echo "$fails failed"; exit 1; fi
echo "all passed"
