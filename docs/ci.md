---
title: 'CI and dev images'
description: 'The dev images of unreleased web work and how they are named and removed.'
audience: maintainer
---

# CI and dev images

## Dev images

[`dev-image.yml`](https://github.com/avalon-initiative/pyn-web/blob/main/.github/workflows/dev-image.yml) publishes a web image for trying a change before it is released: `ghcr.io/avalon-initiative/pyn-web:<contributor>-dev` (linux/amd64 only), for example `ann-dev`. The contributor is the GitHub login of whoever started the run, in lowercase; there is no name input, and the tag is overwritten by each build. Images carry a description label saying that tags ending `-dev` are developer builds, not for use; the registry holds only releases (`vX.Y.Z`) and these. It runs like the [release image](image.md). Every dev image is described on its registry page as "Development image for <login>. Not for hosting; use a vX.Y.Z release." (an image label and a manifest annotation set by the dev-image workflow).

It runs only by hand, on any branch (Actions, "Dev image", "Run workflow", or `gh workflow run dev-image.yml --ref <branch>`). Opening or pushing to a pull request builds nothing.

Each contributor has exactly one dev image: after a successful build and push, the image that held the tag before, and any older `<contributor>-dev-<hash>` image, is deleted together with the untagged platform images it lists. A failed build deletes nothing, and closing or merging a pull request deletes nothing. One contributor's runs go one at a time, across branches; if several are waiting, GitHub runs only the latest of them. Only package versions whose every tag is a dev tag are ever deleted, so release images, `latest` and untagged versions are untouched. A dev image never moves `latest` or a version tag, carries no provenance attestation, and publishes no npm package. Release images carry none either, and no CI run publishes an image per commit. The run summary names the image with its digest (`<contributor>-dev@sha256:<digest>`); pin that reference to deploy it, so the tag moving is seen as a change. The naming and deletion rules are in [`scripts/dev_image.py`](https://github.com/avalon-initiative/pyn-web/blob/main/scripts/dev_image.py) (`make dev-image-test`).

Nothing is deployed. The run summary names the image; deploying it means updating the versions file in the release repository.

To compose another application with the same commit, see [extending.md](extending.md#from-a-commit).
