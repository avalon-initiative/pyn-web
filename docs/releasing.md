---
title: 'Releasing'
description: 'How a pyn-web release is tagged, built and published.'
audience: maintainer
---

# Releasing

A release is a `v<X.Y.Z>[-title]` tag on a commit on `main`. The title is a free-text slug (`v1.0.0-first-stable`); it
names the release and changes no flag. Pushing the tag runs `.github/workflows/release.yml`, which builds
the app, publishes the container image `ghcr.io/avalon-initiative/pyn-web`, publishes the npm package
`@avalon-initiative/pyn-web` to GitHub Packages (the app as a library for build-time composition, [extending.md](extending.md))
and creates a GitHub Release with the tarball. [Image tags](#latest-the-release-text-and-image-tags) are described below.

The web release is versioned independently of the server: its tag need not match any `pyn` server tag, and no release
requires a specific server version. What the app needs is stated as `min_server`, below.

## The minimum server version

`min-server.json` holds `min_server`, the oldest `pyn` server release this app needs. It is used three ways:

- at load the app compares it with `version` from `GET /v1/capabilities` and shows a non-blocking warning when the server
  is older. A newer server never triggers it, nor does a server that reports no version, nor a pre-release of an equal or
  newer `X.Y.Z` (only `X.Y.Z` is compared, numerically; `src/state/server-compat.state.ts`);
- the release notes state it (`scripts/release-body.sh`);
- it decides which server spec the API client is checked against, [below](#the-server-spec-behind-the-api-client).

Bump `min_server` in the same pull request that starts using an API an older server lacks (a new endpoint or field the
app depends on), setting it to the first server release that has it, or to the next planned one while that is unreleased.
Leave it alone otherwise: a UI-only change needs no bump, nor does [optional API](#optional-api-ahead-of-min_server), and a server that is ahead is always fine because the API only
grows within `/v1`.

## The server spec behind the API client

`src/api/schema.gen.ts` must match one fixed `docs/generated/openapi.json` of `pyn`. Pull request CI, `make release` and
the release job all run `npm run api:check`, which takes it from `scripts/openapi-ref.sh`:

| `min-server.json`                     | Spec used                                          |
| ------------------------------------- | -------------------------------------------------- |
| `min_server` released, no commit      | that `pyn` release                                 |
| `min_server` unreleased               | `openapi_commit`, a full commit hash on `main`     |
| `min_server` released, commit present | the commit, if the release includes it (see below) |
| `openapi_optional` set                | `openapi_commit`, a full commit hash on `main`     |

Neither a release tag nor a commit moves, so a server merge does not fail unrelated web pull requests and the tag build
checks what the pull request checked.

- `npm run api:generate` regenerates from that spec, and drops `openapi_commit` once `min_server` is released.
- For a feature that needs an unreleased server, set `min_server` to the next server release and run
  `npm run api:generate -- --main`: it records the head of `pyn` `main` and regenerates from it. Commit both files. The
  same command picks up later server changes. It is refused while `min_server` is released and `main`'s API differs.
- `PYN_OPENAPI=<path or URL> npm run api:generate` generates from a local spec while the server change is not merged.
  `api:check` ignores it, so regenerate with `--main` before merging.

### Optional API ahead of `min_server`

For server API the app can do without (a parameter an older server ignores, an endpoint with a fallback), run
`npm run api:generate -- --optional`: it records the head of `pyn` `main` with `openapi_optional` in `min-server.json`,
regenerates from it and leaves `min_server` alone. Use it only when every use works against a `min_server` server. Plain
`api:generate` keeps that commit until a `min_server` release includes it, then drops both entries.

When the server release appears, nothing needs to change. The one failure it can cause is a release that does not include
`openapi_commit` and has another API: the app would claim a server that lacks what it was built against, so raise
`min_server`.

`api:check` and `api:generate` need an authenticated `gh`.

## Cut a release

`main` is protected, so the version bump lands by PR and the tag goes on the merged commit.

1. From a clean, current `main`, start the release:

   ```bash
   export NODE_AUTH_TOKEN=$(gh auth token)
   make release                                   # prompts for the version and an optional title
   make release VER=0.2.0 TITLE="Some title"      # tag v0.2.0-Some-title; TITLE is optional (tag v0.2.0)
   ```

   It refuses unless you are on `main`, the tree is clean, `main` matches `origin/main` and `gh` is authenticated. It runs
   `scripts/release-checks.sh` (format, lint, typecheck, tests, build, package build and smoke, API drift, public boundary) unless
   [CI already passed on this tree](#when-the-checks-are-skipped), then creates
   `release-v<ver>`, bumps `package.json` and `package-lock.json`, commits `[RELEASE] - <tag>` and, on `y`, pushes
   the branch and opens the PR. `make release-skip-tests` (or `SKIP_CHECKS=1`) skips the checks and `FORCE_CHECKS=1` always runs them. The version must be greater
   than the current one and the tag must not exist locally or on origin. Nothing is deleted if a step fails; the message
   says how to clean up.

2. Squash-merge the PR (the commit subject becomes `[RELEASE] - <tag> (#N)`; the earlier `[noissue] - Release <tag> (#N)` form is still accepted by `make release-publish`).

3. Tag the merged commit and push only the tag. This push is what releases:

   ```bash
   git switch main && git pull
   make release-publish
   ```

   It checks that `main` is current, that HEAD is the squash-merged release commit and that `package.json` at HEAD matches,
   then asks before creating the annotated tag and pushing it. `YES=1` answers the prompts for scripted use; without a
   terminal and without `YES=1` (or `VER`/`TITLE` for `make release`) the scripts fail instead of waiting.

The scripts are `scripts/release.sh` and are tested against a throwaway repo, bare origin and stub `gh` by
`make release-test` (also part of `scripts/release-checks.sh`).

The workflow refuses a tag whose commit is not on `main`, or whose `X.Y.Z` differs from `package.json`
(`scripts/verify-release-version.sh`).

## Hotfix

A hotfix repairs the newest release and keeps its number ([decision](https://github.com/avalon-initiative/pyn/issues/2372)). `main` must hold
nothing but the fix since that release.

```bash
make release HOTFIX=1      # the current release 0.4.9 gives v0.4.9-hotfix, a second time v0.4.9-hotfix.2
```

The rest is as for any release: fill in `## TLDR`, squash-merge, `make release-publish`. What differs:

| Place                              | Result                                                                                                                                                                        |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `package.json` and the npm package | `0.4.9-hotfix`, because the registry takes a version once. `^0.4.9` does not select it: name it exactly                                                                       |
| Image                              | `:v0.4.9` (and `:latest`) is overwritten; there is no image tag for the hotfix. Who pins a digest has to move it                                                              |
| GitHub Release                     | A release of its own, titled "v0.4.9 hotfix", marked Latest. The files of v0.4.9 are replaced by the fixed build, and its notes link the hotfix (`scripts/release-repair.sh`) |

The next release goes on from the plain number: 0.4.10 after 0.4.9-hotfix.

## When the checks are skipped

The checks would repeat what CI already ran on the release pull request. [`scripts/ci-green-for-tree.sh`](https://github.com/avalon-initiative/pyn-web/blob/main/scripts/ci-green-for-tree.sh)
`[<commit>]` exits 0 only when the commit came from a pull request whose head has the same git tree and whose latest `CI`
run concluded `success`. It prints one line saying which pull request and run satisfied it, or why not; any error is non-zero.

`make release` runs it on `origin/main`, the commit the release branch is cut from, and skips the local checks with a message
when it passes. `FORCE_CHECKS=1` runs them regardless; `SKIP_CHECKS=1` skips them without looking; both together is refused.
It fails safe: when the check cannot decide (another pull request merged in between so the tree differs, a failed or missing
CI run, an API error), the checks simply run. A squash merge of an unchanged release branch keeps the pull request's tree,
which is the normal case. The tag workflow is unaffected: it always runs its checks, because they share a build with the packaging.

## Latest, the release text and image tags

There is no pre-release. A broken release is repaired with a [hotfix](#hotfix). The workflow creates the GitHub Release with
`--latest` when the tag's `X.Y.Z` is the highest among the existing release tags (`scripts/release-latest.sh`, title ignored)
and with `--latest=false` otherwise, so a backport to an older line never takes Latest.

The release body is the `## TLDR` section of the release pull request (the pull request of the tagged commit, from that
heading to the next `## ` heading) followed by GitHub's generated "What's Changed"; with no TLDR text it is the generated
notes alone (`scripts/release-body.sh`). `make release` opens the pull request with an empty `## TLDR` section: fill it in
before merging.

Between the TLDR and the generated list, a "Special thanks" section names every outside author in that list. To also thank
people who reported, tested or reviewed, write a line under `## Thanks` in the release pull request. The section is left out
when there is nobody to name.

`scripts/release-meta.sh` derives the image tag from the tag: `v1.0.0` and `v1.0.0-first-stable` both give `v1.0.0`. The
image carries the plain `:v<X.Y.Z>` (never the title), and the moving `:latest` when the release is the newest by version (`scripts/release-latest.sh`, the same rule as the GitHub Release; a backport leaves `latest` alone). Only a [hotfix](#hotfix) moves a version tag. The title lives in the git tag and the GitHub Release.
Because the image tag would be overwritten, `make release` refuses a version for which any `v<X.Y.Z>` or `v<X.Y.Z>-*` tag
exists, locally or on origin.

## Announcement

Once the GitHub Release is out, the last job posts it to the Discord releases channel: the product and version, a short
summary and the link. The summary is the text that opens the `## TLDR`, so start it with one or two sentences for people who
use PYN and put the list below them. A TLDR that starts with the list is announced by its first three points. A post that
fails is a warning and never fails the release.

## What the workflow does

1. Checks the tagged commit is on `main` and the tag matches `package.json`.
2. Runs `scripts/release-checks.sh`, which includes `npm run build`, `npm run build:lib` and the package smoke check
   (`scripts/smoke-package.sh`). The API drift check uses [the same spec as CI](#the-server-spec-behind-the-api-client).
3. Packs `dist/` as `pyn-web-<tag>.tar.gz` and writes `SHA256SUMS`, and packs the npm package (`npm pack`, `lib/` and
   `min-server.json`); these, and `dist/` itself, are handed to the later jobs.
4. Builds the image from that same `dist/` for linux/amd64 and linux/arm64 and pushes `ghcr.io/avalon-initiative/pyn-web:v<X.Y.Z>`.
   The Dockerfile only copies files (no Node, no registry token in the build), so the multi-platform build needs no
   emulation.
5. Publishes the packed npm package to GitHub Packages with the dist-tag `latest` when its version is the highest
   (`scripts/release-latest.sh`), else `backport`, so `latest` never moves back.
6. Creates the GitHub Release with the tarball, `SHA256SUMS` and the body described above, once the image and the package
   are published. It is Latest only when its version is the highest.

If a run fails after the image or package push, fix forward with a new patch version rather than re-tagging; a
published package version cannot be published again. After the first push the
org owner must set the `pyn-web` package on ghcr.io to public (GitHub Packages settings); it starts private.

`docker-build` in `ci.yml` (manual `workflow_dispatch` only, never on pull requests) builds the image from a fresh build and
smoke-tests it read-only against a stub API (`tests/docker/stub-api.py`), including `/readyz` through the proxy; run it before a release that touches `Dockerfile` or `docker/`.

## Running the image

The container is nginx (unprivileged, plain HTTP on port 8080, optional TLS 1.3 on 8443, non-root). The run command, the settings and the
proxy notes are in [image.md](image.md).

## Deploying the tarball

The tarball and `SHA256SUMS` stay on every release for hosts that serve static files themselves.

```bash
sha256sum -c SHA256SUMS
mkdir -p /srv/pyn-web && tar -xzf pyn-web-<tag>.tar.gz -C /srv/pyn-web
```

The app is static files. It calls the API at `location.origin` (`src/api/http.ts`), with paths under `/v1`, so the web
root and the API must share one origin. Serve `/srv/pyn-web` with a web server or reverse proxy that:

- proxies `/v1`, `/openapi.json`, `/healthz` and `/readyz` to `pyn-server`;
- falls back to `index.html` for every other path (client-side routing, history mode);
- sends the required security headers, HSTS included, on every response ([headers.md](headers.md)).

There is no build-time or runtime setting for a separate API origin.
