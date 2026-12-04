---
title: 'CI and dev images'
description: 'The dev images of unreleased web work and how they are named and removed.'
audience: maintainer
---

# CI and dev images

## Dev images

[`dev-image.yml`](https://github.com/avalon-initiative/pyn-web/blob/main/.github/workflows/dev-image.yml) publishes a web image for trying a change before it is released: `ghcr.io/avalon-initiative/pyn-web:<contributor>-dev-<hash>` (linux/amd64 only), for example `ann-dev-a1b2c3d`. The contributor is the pull request's author, or whoever started the run, in lowercase; the hash is the first 7 characters of the commit built. It runs like the [release image](image.md).

It runs when a pull request into `main` is opened from a branch of this repository, and by hand on any branch (Actions, "Dev image", "Run workflow", or `gh workflow run dev-image.yml --ref <branch>`). Later pushes build nothing, so start it by hand for a newer commit. Pull requests from forks and from Dependabot never publish. A commit already published under the same tag is not rebuilt.

Each contributor keeps two dev images: after a successful build and push, anything older than the new one and the one before it is deleted. A failed build deletes nothing, and closing or merging a pull request deletes nothing. One contributor's runs go one at a time, across branches; if several are waiting, GitHub runs only the latest of them. Only package versions whose every tag is a dev tag are ever deleted, so release images, `latest` and untagged versions are untouched. A dev image never moves `latest` or a version tag, carries no provenance attestation, and publishes no npm package. The naming and deletion rules are in [`scripts/dev_image.py`](https://github.com/avalon-initiative/pyn-web/blob/main/scripts/dev_image.py) (`make dev-image-test`).

Nothing is deployed. The run summary names the image; deploying it means updating the versions file in the release repository.

To compose another application with the same commit, see [extending.md](extending.md#from-a-commit).
