---
title: 'Required response headers'
description: 'The security headers every host serving the web app must send: the image, the release tarball and builds composed with createPynApp.'
audience: operator
---

# Required response headers

The app relies on its host for a set of security headers. The image sends them all ([image.md](image.md)); any other
way of serving the app must send them too: the release tarball on a static host, CDN or object store
([releasing.md](releasing.md#deploying-the-tarball)), or a build composed with `createPynApp` ([extending.md](extending.md)).
Without them the app can be framed (clickjacking), and injected styles or remote media in rendered Markdown are no
longer blocked. The reference is `docker/nginx/security-headers.conf`.

Send these on every response from the web root, including `index.html`, the files under `/assets/` and error pages:

| Header                       | Value                                                                                                                                                                                                                      |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Content-Security-Policy`    | `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'` |
| `X-Frame-Options`            | `DENY` (for browsers without `frame-ancestors`)                                                                                                                                                                            |
| `X-Content-Type-Options`     | `nosniff`                                                                                                                                                                                                                  |
| `Referrer-Policy`            | `same-origin`                                                                                                                                                                                                              |
| `Cross-Origin-Opener-Policy` | `same-origin`                                                                                                                                                                                                              |
| `Permissions-Policy`         | `camera=(), microphone=(), geolocation=()` (recommended)                                                                                                                                                                   |
| `Strict-Transport-Security`  | `max-age=31536000` or longer, over HTTPS only                                                                                                                                                                              |

A composed build that adds its own pages may widen the policy for what those pages need (another `img-src` origin, for
example), but keeps `script-src 'self'` with no `'unsafe-eval'` or `'unsafe-inline'`, `object-src 'none'` and
`frame-ancestors 'none'`. The policy must be a response header: a `<meta>` policy cannot carry `frame-ancestors`, so
the app ships none.

## HSTS

`Strict-Transport-Security` belongs to whatever terminates TLS, and is never sent over plain HTTP. The image speaks plain
HTTP, so it sends the header only when it runs with `PYN_BEHIND_PROXY=true` and the proxy in front reports
`X-Forwarded-Proto: https`; the age comes from `PYN_HSTS_MAX_AGE` ([image.md](image.md#settings)). A proxy may set
the header itself instead; with `PYN_BEHIND_PROXY=true` match `PYN_HSTS_MAX_AGE` to it so the two copies agree. Add `includeSubDomains` or `preload` only when every subdomain of the host serves HTTPS.

## Checking a host

`scripts/check-headers.sh <url>` fetches the page and fails, naming each one, when a required header is missing; over
`https://` it also requires HSTS. Extra arguments go to `curl`. The image smoke test in CI runs it, and a composing
build can run it in its own CI against the served app:

```bash
scripts/check-headers.sh https://pyn.example.com/
```
