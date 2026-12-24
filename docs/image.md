---
title: 'The web app image'
description: 'Run the pyn web app container: settings, paths, running behind a proxy and health checks.'
audience: operator
---

# The image

`ghcr.io/avalon-initiative/pyn-web` is a small nginx (the unprivileged build) serving the built app. It speaks plain HTTP on
port 8080, and TLS 1.3 on port 8443 when a certificate is mounted ([below](#serving-tls-from-a-mounted-certificate)); public HTTPS
otherwise comes from a proxy in front of it. It serves the app with the `index.html` fallback for client routes,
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

| Variable                   | Default                | Meaning                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PYN_API_URL`              | `http://pyn-core:7878` | Address of the server (`scheme://host:port`, no path): one upstream. Resolved per request, so recreating the API container needs no restart.                                                                                                                                                                                                                                                    |
| `PYN_TLS_CERT_FILE`        | none                   | Optional. Absolute path inside the container to a PEM certificate (with its chain) to serve on port 8443. Set together with `PYN_TLS_KEY_FILE`; one without the other, or a file that cannot be read, stops the container from starting.                                                                                                                                                        |
| `PYN_TLS_KEY_FILE`         | none                   | Optional. Absolute path inside the container to the PEM private key of that certificate. It must be readable by uid 101.                                                                                                                                                                                                                                                                        |
| `PYN_API_CA_FILE`          | the public authorities | Optional, for an `https://` server. Absolute path inside the container to a PEM file of the authorities that may sign the server's certificate. It replaces the public ones. A file that cannot be read stops the container from starting.                                                                                                                                                      |
| `PYN_API_ALLOW_TLS12`      | `false`                | Optional. `true` (or `on`, `yes`, `1`) also accepts TLS 1.2 from the server. Any other value keeps TLS 1.3 only, with a start-up warning unless it is blank, `false`, `off`, `no` or `0`.                                                                                                                                                                                                       |
| `PYN_API_ALLOW_UNVERIFIED` | `false`                | Optional. `true` (or `on`, `yes`, `1`) stops checking the server's certificate, so anyone on the path to the server can read and change the traffic, passwords and tokens included. Other values as for `PYN_API_ALLOW_TLS12`.                                                                                                                                                                  |
| `PYN_FONT_SET`             | `default`              | Optional. Font set of the app: `default` (Geist), `arcade` (Pixelify Sans headings) or `system` (no font download). Blank means the default; case is ignored. A malformed value falls back to the default with a start-up warning, an unknown id with a console warning in the browser.                                                                                                         |
| `PYN_ICON_PACK_FILE`       | none                   | Optional. Path to a JSON file inside the container (mount it read-only) mapping icon names to SVG inner markup, Lucide-style element nodes or a Lucide icon object. Blank means the built-in icons, as does a file that is unreadable or not a JSON object (a start-up warning is printed). A name missing from the pack falls back to the bundled icons. Trusted input: it is drawn as markup. |
| `PYN_LOG_FORMAT`           | `text`                 | Optional. `json` writes the access log as one JSON object per line on standard output ([Logs](#logs)); `text` or blank keeps a text log without query strings and referrers. Case is ignored; any other value keeps `text` with a start-up warning.                                                                                                                                             |
| `PYN_SUPPORT`              | `true`                 | Optional. `false` (or `off`, `no`, `0`) hides the footer's support button, which opens the pyn project's Ko-fi page. Blank means `true`; case is ignored; any other value keeps it shown with a start-up warning. The target is fixed.                                                                                                                                                          |
| `PYN_BUILT_IN_PICTURES`    | `true`                 | Optional. `false` (or `off`, `no`, `0`) leaves the built-in sign-in pictures out, so only the ones in the picture folder are chosen from ([Your own sign-in pictures](sign-in-pictures.md)). Blank means `true`; case is ignored; any other value keeps them with a start-up warning.                                                                                                           |
| `PYN_BEHIND_PROXY`         | `false`                | Optional. `true` (or `on`, `yes`, `1`) only when a trusted proxy sits in front of the container: its `X-Forwarded-Proto` and `X-Forwarded-Host` are then passed to the API. Otherwise the container is the edge and replaces both with the request's own scheme and `Host`. Blank means `false`; case is ignored; any other value keeps edge mode with a start-up warning.                      |
| `PYN_HSTS_MAX_AGE`         | `31536000`             | Optional. Seconds in the `Strict-Transport-Security` header, sent only when the request came over HTTPS, which the container learns only from a trusted proxy (`PYN_BEHIND_PROXY=true`). `0` tells browsers to drop an earlier policy. A value that is not a number falls back to the default with a start-up warning.                                                                          |

The font set, icon pack, support setting and built-in pictures setting are read once when the container starts: change the variable or the file and restart the container, there is no server API for them. They reach the browser through `/config.json`, a small file the start-up script renders next to the configuration, and the app reads it before it mounts. A static host that serves `dist/` itself can place its own `config.json` at the web root:

```json
{
  "font_set": "arcade",
  "icon_pack": { "repo": "<rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"3\" />" },
  "support": false,
  "built_in_pictures": true
}
```

Every key is optional (`support` and `built_in_pictures` are booleans), and a missing, unreadable or invalid file leaves the defaults in place. The faces ship inside the app and are served from its own origin.

There is nothing else to set. Several servers are a load balancer's job, not this container's.

## Logs

By default the container writes a text access log in nginx's combined shape: the client address, time, method, path,
status, size, user agent and `X-Forwarded-For`. Sign-in, password reset, email verification and invitation links and
requests can carry secrets in the query string, the referrer and the basic-auth user name, so none of them is written:
the path is cut at the first `?`, encoded (`%3F`) or not, with nothing to mark it, and `-` stands in place of the
referrer and the user name. nginx's error lines, on standard error, have the referrer removed and each query string
replaced by `?-`. They keep the client address and path. A proxy or load balancer in front of the container keeps its
own logs, and logs written by earlier releases may hold these secrets. Set `PYN_LOG_FORMAT=json` to collect the logs: each request is then one line, with
the same field names as the server's [JSON logs](https://docs.pynlab.cloud/server/latest/configuration#log-fields).

```json
{
  "timestamp": "2026-01-02T10:00:00+00:00",
  "level": "INFO",
  "target": "access",
  "message": "request",
  "request_id": "4f0c2f0f8a1e4d3b9c6a7e5d2b1f0a98",
  "method": "GET",
  "route": "/v1/",
  "status": 200,
  "latency_ms": 12,
  "response_bytes": 512
}
```

| Field            | Meaning                                                                                                                                                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `request_id`     | The id of the request (below)                                                                                                                                                                                                                    |
| `method`         | HTTP method                                                                                                                                                                                                                                      |
| `route`          | The part of the site that answered: `/v1/`, `/openapi.json`, `/healthz`, `/readyz`, `/config.json`, `/sign-in-pictures/`, `/assets/` or `/` (the app). Never the path or query; the server's line with the same `request_id` names the API route |
| `status`         | HTTP status code                                                                                                                                                                                                                                 |
| `latency_ms`     | Milliseconds until the last byte was sent, so longer than the server's for a streamed or slow download                                                                                                                                           |
| `response_bytes` | Response body bytes sent                                                                                                                                                                                                                         |

The JSON lines hold no client address, user agent, referrer, credentials, path or query, and `/healthz` and `/readyz` are
not logged. In `json` mode nginx's own error lines on standard error are also limited to critical ones, because they are
plain text with the client address and path. The reason for a 502 (an unreachable server, a rejected certificate)
is then not written: switch to `text` to see it. The start-up messages stay plain text.

### Request ids

In both formats the container sends `X-Request-Id` to the API. A client's own value is used when it is 1 to 128 visible
ASCII characters (no spaces or control characters), as the server requires; otherwise the container generates a 32
character hex id. The server logs it and returns it in the response header.

## Serving TLS from a mounted certificate

With `PYN_TLS_CERT_FILE` and `PYN_TLS_KEY_FILE` set, the container also listens on port 8443 with TLS 1.3 only (HTTP/2
included), serving the same app and API paths as port 8080. Port 8080 stays plain HTTP either way, so the health check,
proxies and existing installs are unchanged. The container issues no certificates: mount a certificate and key made
elsewhere (a Kubernetes Secret, cert-manager, or files from your own authority).

```bash
docker run ... \
  --publish 127.0.0.1:8443:8443 \
  --volume /etc/pyn/tls:/etc/pyn/tls:ro \
  --env PYN_TLS_CERT_FILE=/etc/pyn/tls/tls.crt \
  --env PYN_TLS_KEY_FILE=/etc/pyn/tls/tls.key \
  ghcr.io/avalon-initiative/pyn-web:v<X.Y.Z>
```

- The certificate must name the host that clients or the proxy in front connect to.
- The files are read when the container starts: after the certificate is renewed, restart the container.
- A request over port 8443 is reported to the API as `https`, and the `Strict-Transport-Security` header is sent (see
  `PYN_HSTS_MAX_AGE`), unless `PYN_BEHIND_PROXY=true` makes the proxy's headers decide.
- The `HEALTHCHECK` keeps using plain port 8080.

## An `https://` server address

When `PYN_API_URL` is `https://`, the container sends the host name from it (SNI), requires TLS 1.3 and checks that the
server's certificate is signed by a public authority and names that host (an IP address must be listed in the certificate
as an IP address). Otherwise `/v1`, `/openapi.json`, `/healthz` and `/readyz` answer 502, and the container log names a
rejected certificate (in the default `text` [log format](#logs)). `/nginx-health` still answers, so the container stays healthy. A plain `http://` address, as in the
released full-stack Compose file and the Helm chart's default, is not affected.

### Upgrading an install with a private authority

Web releases before v0.4.3 did not check the certificate. Before upgrading from one, an install whose server uses a
private or self-signed certificate must give the container that authority (for a self-signed certificate, the certificate itself):

```bash
docker run ... \
  --env PYN_API_URL=https://pyn.internal.example:8443 \
  --volume /etc/pyn/ca.pem:/etc/pyn/ca.pem:ro \
  --env PYN_API_CA_FILE=/etc/pyn/ca.pem \
  ghcr.io/avalon-initiative/pyn-web:v<X.Y.Z>
```

- The file must be readable by uid 101.
- The certificate must name the host in `PYN_API_URL`. If it names another, change the address or reissue the certificate:
  a CA file does not excuse a wrong name.
- With the web-only Compose file released with server v0.4.2 or later, set `PYN_API_CA_FILE` in `.env` to the file's
  path on the host: the file mounts it and points the container at it
  ([Compose](https://docs.pynlab.cloud/server/latest/deployment/compose#web-app-only-and-the-server-connection)). With
  an older file, add the variable and the volume to the `web` service in an override file.
- With the Helm chart and an `https://` `web.apiUrl`, mount the file with `web.extraVolumes` and
  `web.extraVolumeMounts` and set `web.env.PYN_API_CA_FILE` to its path.
- A server or proxy that offers only TLS 1.2 also needs `PYN_API_ALLOW_TLS12=true`.

## Paths

| Path                  | Answered by                                                                                                                                                |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/v1/...`             | The API, streamed (no request or response buffering).                                                                                                      |
| `/healthz`, `/readyz` | The API, unchanged status and body, `Cache-Control: no-store`, not buffered. The app's fallback page never answers them.                                   |
| `/openapi.json`       | The API's description, which `pyn clone https://host/owner/name` reads to tell a pyn server from a git host.                                               |
| `/config.json`        | The host configuration rendered at start (`font_set`, `icon_pack`, `support`, `built_in_pictures`), never cached.                                          |
| `/sign-in-pictures/`  | The folder of the host's own sign-in pictures: a JSON list at the folder, the four image types by name ([Your own sign-in pictures](sign-in-pictures.md)). |
| `/nginx-health`       | The container itself (`ok`), for its `HEALTHCHECK`. It does not depend on the API.                                                                         |
| anything else         | The app; unknown paths get `index.html` so client routes work.                                                                                             |

A load balancer or orchestrator that should take a container out of rotation when the server is not ready checks `/readyz`
through this container; `/nginx-health` only says the container is up.

## Behind a proxy and `PYN_TRUSTED_PROXY_ADDRESSES`

The container passes `Host` unchanged and sends `X-Forwarded-For`, `X-Forwarded-Proto` and `X-Forwarded-Host` to the API.
By default the container is the edge: `X-Forwarded-Proto` is the scheme it was reached by and `X-Forwarded-Host` the request's
`Host`, whatever the client sent in those headers. Behind a TLS-terminating proxy set `PYN_BEHIND_PROXY=true`: the values the
proxy set are then kept (and taken from the request when it sets none), so the API learns the request came over HTTPS. Only
do that when every request reaches the container through that proxy, and the proxy overwrites both headers rather than
passing on the client's. `X-Forwarded-For` is the incoming value with the address the container saw the connection from appended
(`$proxy_add_x_forwarded_for`), so the container is one more hop that appends.

The server reads `X-Forwarded-For` only when the connection comes from an address listed in its
`PYN_TRUSTED_PROXY_ADDRESSES` (comma-separated IP addresses and CIDR blocks, default none). It walks the entries from
the right past every listed address and takes the first other one as the client. The list must therefore hold this
container and every proxy in front of it, each by the address the next hop sees, and nothing else:

| In front of the web container      | `PYN_TRUSTED_PROXY_ADDRESSES`                   |
| ---------------------------------- | ----------------------------------------------- |
| Nothing (clients connect directly) | the web container                               |
| One TLS proxy or balancer          | the web container and the proxy                 |
| A CDN and then such a proxy        | the web container, the proxy and the CDN ranges |

With the setting unset, every client looks like the web container to the server's rate limits. A proxy listed there
must set or append the client's address. The released Compose files set the value, and the addresses for each layout are
in [HTTPS](https://docs.pynlab.cloud/server/latest/deployment/https#public-address-and-client-addresses-per-layout).
Set the server's `PYN_PUBLIC_URL` to the public `https://` address. No `PYN_ALLOWED_ORIGINS` entry is needed: the app
and the API share one origin.

## Checks

The `docker-build` job in `ci.yml` (manual dispatch only) builds the image and runs it read-only with no capabilities against
a stub API (`tests/docker/stub-api.py`): the app and its fallback, the headers, the proxy reaching the API by name,
`/healthz`, `/readyz` with 200 and 503 passed through and never answered by the app, the forwarded headers in both modes
(replaced at the edge, passed through with `PYN_BEHIND_PROXY=true`), the required security headers
(`scripts/check-headers.sh`), and HSTS sent only for a request a trusted proxy reports as HTTPS. The same job then runs
`tests/docker/smoke-upstream-tls.sh` against TLS stubs: an unknown authority, a wrong name and TLS 1.2 are refused, the CA
file and the opt-outs work, and the name is sent as SNI. `tests/docker/smoke-pictures.sh` mounts a folder of pictures and checks the listing (no dot files, no paths), the type, `nosniff` and policy of a picture, and that other files and links out of the folder are not served. `tests/docker/smoke-listen-tls.sh` mounts a certificate and checks TLS 1.3 on 8443
(TLS 1.2 refused), plain 8080 unchanged, no listener without a certificate, and a stop on an unreadable key. `tests/docker/smoke-logs.sh` checks the JSON access log, the request id reaching the API, that hostile ids and query strings stay out of the logs, that the text access and error lines hold no query, referrer or user name, and that nginx still reloads and quits after the error line filter is killed.
