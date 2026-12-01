---
title: 'The web app image'
description: 'Run the pyn web app container: settings, paths, running behind a proxy and health checks.'
audience: operator
---

# The image

`ghcr.io/avalon-initiative/pyn-web` is a small nginx (the unprivileged build) serving the built app. It speaks plain HTTP on
port 8080: HTTPS comes from a proxy in front of it. It serves the app with the `index.html` fallback for client routes,
caches the hashed files under `/assets/` for a year and never caches `index.html`, sends the required security headers
([headers.md](headers.md)), and forwards `/v1`, `/openapi.json`, `/healthz` and `/readyz` to the API, so the browser sees one
origin. Request bodies are not limited or buffered, responses are streamed, and the timeouts are 300 seconds.

## Running it

```bash
docker run --detach --publish 127.0.0.1:8080:8080 \
  --read-only --tmpfs /tmp --tmpfs /etc/nginx/conf.d:uid=101,gid=101 --cap-drop ALL \
  --env PYN_API_URL=http://pyn-core:7878 \
  --env PYN_FONT_SET=default \
  ghcr.io/avalon-initiative/pyn-web:v<X.Y.Z>
```

The process runs as a non-root user and needs no capability. The root filesystem can be read-only; the two tmpfs mounts are
what it writes to: `/tmp` for nginx's temporary files, and `/etc/nginx/conf.d` (owned by the container user, uid and gid 101) where the start-up script renders the configuration from the template.

## Settings

| Variable             | Default                | Meaning                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PYN_API_URL`        | `http://pyn-core:7878` | Address of the server (`scheme://host:port`, no path): one upstream. Resolved per request, so recreating the API container needs no restart.                                                                                                                                                                                                                                                    |
| `PYN_FONT_SET`       | `default`              | Optional. Font set of the app: `default` (Geist), `arcade` (Pixelify Sans headings) or `system` (no font download). Blank means the default; case is ignored. A malformed value falls back to the default with a start-up warning, an unknown id with a console warning in the browser.                                                                                                         |
| `PYN_ICON_PACK_FILE` | none                   | Optional. Path to a JSON file inside the container (mount it read-only) mapping icon names to SVG inner markup, Lucide-style element nodes or a Lucide icon object. Blank means the built-in icons, as does a file that is unreadable or not a JSON object (a start-up warning is printed). A name missing from the pack falls back to the bundled icons. Trusted input: it is drawn as markup. |
| `PYN_SUPPORT`        | `true`                 | Optional. `false` (or `off`, `no`, `0`) hides the footer's support button, which opens the pyn project's Ko-fi page. Blank means `true`; case is ignored; any other value keeps it shown with a start-up warning. The target is fixed.                                                                                                                                                          |
| `PYN_BEHIND_PROXY`   | `false`                | Optional. `true` (or `on`, `yes`, `1`) only when a trusted proxy sits in front of the container: its `X-Forwarded-Proto` and `X-Forwarded-Host` are then passed to the API. Otherwise the container is the edge and replaces both with the request's own scheme and `Host`. Blank means `false`; case is ignored; any other value keeps edge mode with a start-up warning.                      |
| `PYN_HSTS_MAX_AGE`   | `31536000`             | Optional. Seconds in the `Strict-Transport-Security` header, sent only when the request came over HTTPS, which the container learns only from a trusted proxy (`PYN_BEHIND_PROXY=true`). `0` tells browsers to drop an earlier policy. A value that is not a number falls back to the default with a start-up warning.                                                                          |

The font set, icon pack and support setting are read once when the container starts: change the variable or the file and restart the container, there is no server API for them. They reach the browser through `/config.json`, a small file the start-up script renders next to the configuration, and the app reads it before it mounts. A static host that serves `dist/` itself can place its own `config.json` at the web root:

```json
{
  "font_set": "arcade",
  "icon_pack": { "repo": "<rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"3\" />" },
  "support": false
}
```

Every key is optional (`support` is a boolean), and a missing, unreadable or invalid file leaves the defaults in place. The faces ship inside the app and are served from its own origin.

There is nothing else to set. Several servers are a load balancer's job, not this container's.

## Paths

| Path                  | Answered by                                                                                                              |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `/v1/...`             | The API, streamed (no request or response buffering).                                                                    |
| `/healthz`, `/readyz` | The API, unchanged status and body, `Cache-Control: no-store`, not buffered. The app's fallback page never answers them. |
| `/openapi.json`       | The API's description, which `pyn clone https://host/owner/name` reads to tell a pyn server from a git host.             |
| `/config.json`        | The host configuration rendered at start (`font_set`, `icon_pack`, `support`), never cached.                             |
| `/nginx-health`       | The container itself (`ok`), for its `HEALTHCHECK`. It does not depend on the API.                                       |
| anything else         | The app; unknown paths get `index.html` so client routes work.                                                           |

A load balancer or orchestrator that should take a container out of rotation when the server is not ready checks `/readyz`
through this container; `/nginx-health` only says the container is up.

## Behind a proxy and `PYN_TRUSTED_PROXIES`

The container passes `Host` unchanged and sends `X-Forwarded-For`, `X-Forwarded-Proto` and `X-Forwarded-Host` to the API.
By default the container is the edge: `X-Forwarded-Proto` is the scheme it was reached by and `X-Forwarded-Host` the request's
`Host`, whatever the client sent in those headers. Behind a TLS-terminating proxy set `PYN_BEHIND_PROXY=true`: the values the
proxy set are then kept (and taken from the request when it sets none), so the API learns the request came over HTTPS. Only
do that when every request reaches the container through that proxy, and the proxy overwrites both headers rather than
passing on the client's. `X-Forwarded-For` is the incoming value with the address the container saw the connection from appended
(`$proxy_add_x_forwarded_for`), so the container is one more hop that appends.

The server reads the client from the right of `X-Forwarded-For` (`PYN_TRUSTED_PROXIES` entries from the end, default 1) and
only when `PYN_TRUST_FORWARDED_FOR=true`. The value to set is therefore 1 plus the number of proxies in front of the web
container that append to the header:

| In front of the web container                                       | Server sees          | `PYN_TRUSTED_PROXIES` |
| ------------------------------------------------------------------- | -------------------- | --------------------- |
| Nothing (clients connect to the container directly)                 | `client`             | `1` (default)         |
| One TLS proxy or balancer that sets or appends the client's address | `client, proxy`      | `2`                   |
| A CDN and then such a proxy, both appending                         | `client, cdn, proxy` | `3`                   |

A proxy that does not touch the header adds no entry. Count only proxies you trust to append, and set the server's
`PYN_PUBLIC_URL` to the public `https://` address. No `PYN_ALLOWED_ORIGINS` entry is needed: the app and the API share one
origin.

## Checks

The `docker-build` job in `ci.yml` (manual dispatch only) builds the image and runs it read-only with no capabilities against
a stub API (`tests/docker/stub-api.py`): the app and its fallback, the headers, the proxy reaching the API by name,
`/healthz`, `/readyz` with 200 and 503 passed through and never answered by the app, the forwarded headers in both modes
(replaced at the edge, passed through with `PYN_BEHIND_PROXY=true`), the required security headers
(`scripts/check-headers.sh`), and HSTS sent only for a request a trusted proxy reports as HTTPS.
