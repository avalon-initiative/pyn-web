# pyn-web

The web UI for [pyn](https://github.com/avalon-initiative/pyn), version control for code and the files
that cannot be merged. It shows a repository's files with each path's mode (`shared` or `exclusive`) and lock holder,
and covers the day-to-day work around them: locks, history, the audit log, members, roles, invitations, organizations
and teams, and account settings (SSH keys, fine-grained API tokens, linked identities). Vue 3, Vite and TypeScript.

The server is the only authority: this app is a client of its API and enforces nothing itself.

![The Code tab of a demo game repository: three exclusive files locked, the file list and README, and a side column with the description, locked files, contributors and languages.](docs/images/code.png)

![The Insights tab of the same repository: headline counts, commits per week over 12 weeks, commits by contributor, locked files, recent activity and storage.](docs/images/insights.png)

Documentation for the web app, with a version per release: [docs.pynlab.cloud/web](https://docs.pynlab.cloud/web/). The pages live in [`docs/`](https://docs.pynlab.cloud/web/latest/).

## Run it

You need Node 22.22.2 or later (`.nvmrc` selects 22; 24.15 and 26 also work).

Start a pyn server first (`make dev` in the `pyn` repo brings one up with a seeded demo; it needs Rust, see that README), then:

```bash
npm ci
npm run dev        # http://localhost:5173, sign in as alice or bob (alice-password, bob-password)
```

The dev server proxies `/v1` to `http://127.0.0.1:7878`, or to `PYN_API` if set. On a server that is not set up yet the
app shows only the setup wizard, which needs the setup token from the server's log (or `PYN_SETUP_TOKEN`).

Before opening a pull request, run `make check` (format, lint, types, public boundary and tests; needs `python3`) and read the
[contributing guide](https://github.com/avalon-initiative/.github/blob/main/CONTRIBUTING.md).

## Scripts

| Command                                                                 | What it does                                                       |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `npm run dev`                                                           | Dev server                                                         |
| `npm run build`                                                         | Production build into `dist/`                                      |
| `npm run build:lib`                                                     | Package build into `lib/` (ES module and type declarations)        |
| `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test` | Checks run in CI                                                   |
| `npm run api:generate`                                                  | Regenerate the API client types from the server's OpenAPI document |
| `npm run api:check`                                                     | Fail when the generated types are out of date                      |

## Releasing

Tag-driven: `make release` opens a version-bump PR, `make release-publish` tags the merged commit, and the `v*` tag publishes the image `ghcr.io/avalon-initiative/pyn-web:v<X.Y.Z>`, the npm package `@avalon-initiative/pyn-web` and a GitHub Release with the built app. See [docs/releasing.md](docs/releasing.md).

## Deployment

Run the image next to `pyn-core`; it serves the app and proxies `/v1`, `/healthz` and `/readyz` to the API at `PYN_API_URL` (default `http://pyn-core:7878`; an `https://` address has its certificate checked, with `PYN_API_CA_FILE` for a private authority):

```bash
docker run -d -p 127.0.0.1:8080:8080 --read-only --tmpfs /tmp --tmpfs /etc/nginx/conf.d:uid=101,gid=101 \
  -e PYN_API_URL=http://pyn-core:7878 ghcr.io/avalon-initiative/pyn-web:v<X.Y.Z>
```

It speaks plain HTTP on 8080; put a TLS-terminating proxy in front for HTTPS and set `PYN_BEHIND_PROXY=true` so the forwarded scheme and host it sets reach the API. Settings, health checks and the trusted-proxy setting for the server are in [docs/image.md](https://docs.pynlab.cloud/web/latest/image).

The release also carries `pyn-web-<tag>.tar.gz` and `SHA256SUMS` for hosts that serve static files themselves. Details: [docs/releasing.md](docs/releasing.md); such a host must send the security headers in [docs/headers.md](https://docs.pynlab.cloud/web/latest/headers).

## API client

`src/api/schema.gen.ts` is generated from the server's OpenAPI document (`pyn/docs/generated/openapi.json`) and typed
calls go through `openapi-fetch` in `src/api/http.ts`. `min-server.json` decides which server version's document is used;
[docs/releasing.md](docs/releasing.md#the-server-spec-behind-the-api-client) says how to move to an unreleased one.

## Trust boundary

See [docs/trust-boundary.md](https://docs.pynlab.cloud/web/latest/trust-boundary) for what the client sends and what it can change.

## Routes

| Route                                                                                  | Page                                                                                                     |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `/`                                                                                    | dashboard: locks, recent repository activity and the instance's announcements                            |
| `/login`, `/signup`                                                                    | sign in and create an account; `/signin` redirects to `/login`                                           |
| `/verify-email`                                                                        | email verification landing page                                                                          |
| `/forgot-password`, `/reset-password?token=`, `/trouble-signing-in`                    | password reset request, the emailed link (token removed from the address), and the help page             |
| `/platform`, `/about`                                                                  | public pages about the platform and the project                                                          |
| `/_/explore`, `/_/people`                                                              | repositories and people to discover, also for signed-out visitors                                        |
| `/_/repos`, `/_/orgs`                                                                  | repositories and organizations you belong to                                                             |
| `/_/invitations`                                                                       | invitations from organizations                                                                           |
| `/_/new`, `/_/new-org`                                                                 | create a repository or an organization                                                                   |
| `/_/locks`                                                                             | locks you hold, across repositories                                                                      |
| `/_/watching`                                                                          | repositories you watch                                                                                   |
| `/_/announcements/:id`                                                                 | one announcement with its whole body; missing or expired ones are not found                              |
| `/_/settings/{profile,emails,username,password,security}`                              | account settings (`/_/settings` opens Profile)                                                           |
| `/_/settings/{keys,tokens,tokens/new,agents,agents/new,identities,delete}`             | SSH keys, access tokens, agents, linked sign-in and account deletion                                     |
| `/_/admin/{accounts,invitations,access,two-factor,access-sessions,owners,audit}`       | server administration (`/_/admin` opens Accounts)                                                        |
| `/_/admin/announcements`                                                               | publish, edit and remove announcements every signed-in user sees, expired ones included (administrators) |
| `/_/admin/webhooks`                                                                    | server webhook subscriptions: create, edit, secrets and deliveries in a drawer (administrators)          |
| `/:owner`, `/:owner/-/{repositories,stars,usage}`                                      | an owner's repositories, stars and usage                                                                 |
| `/:owner/-/{members,teams,teams/:team,audit}`                                          | an organization's people, teams and audit log                                                            |
| `/:owner/-/settings`, `/:owner/-/settings/{members,teams,policy,usage,audit}`          | an organization's settings                                                                               |
| `/:owner/-/settings/webhooks`                                                          | an organization's webhooks (owners)                                                                      |
| `/:owner/:name`                                                                        | files and lock state; `tree/<path>` for a folder, `blob/<path>` for a file, `edit/<path>` to edit it     |
| `/:owner/:name/{locks,history,insights,branches,tags,fork}`                            | repository pages; tabs follow the caller's permissions from `GET /v1/repos/{owner}/{name}/me`            |
| `/:owner/:name/commit/:hash`                                                           | one commit                                                                                               |
| `/:owner/:name/issues`, `/:owner/:name/issues/new`                                     | issues, and a new one                                                                                    |
| `/:owner/:name/issues/:number`                                                         | one issue                                                                                                |
| `/:owner/:name/settings/labels`                                                        | the repository's issue labels (those who edit the policy)                                                |
| `/:owner/:name/pulls`, `/:owner/:name/pulls/new`                                       | pull requests, and a new one                                                                             |
| `/:owner/:name/pulls/:number`                                                          | one pull request; `/commits`, `/checks` and `/files` for its tabs                                        |
| `/:owner/:name/settings`, `/:owner/:name/settings/{members,roles,rules,storage,audit}` | the repository's settings                                                                                |
| `/:owner/:name/settings/webhooks`                                                      | the repository's webhooks, with a test ping (those who manage roles)                                     |
| `/:owner/:name/{members,roles,audit,invites}`                                          | redirects to the matching `settings/` page (`invites` to `settings/members`)                             |
| `/:owner/:name/policy`, `/:owner/:name/settings/policy`                                | redirect to the repository's policy file                                                                 |

An account with no role in a repository, or any outsider to a private one, sees "Page not found".

## Extending

A separately built application can add routes, nav and account-menu entries, a signed-out home page, signed-out pages at
reserved top-level names, signed-out top-bar links, a footer, a banner and an invite link at build time through
`createPynApp`. See [docs/extending.md](https://docs.pynlab.cloud/web/latest/extending).

## Use it as a package

Each release also publishes `@avalon-initiative/pyn-web` to GitHub Packages: the app as a library, for a build that
composes it with its own pages at build time. Nothing is loaded at runtime. Map the scope to the registry in the
consuming project's `.npmrc` (a token with `read:packages` is needed even for public packages):

```ini
@avalon-initiative:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

```bash
export NODE_AUTH_TOKEN=$(gh auth token)
npm install @avalon-initiative/pyn-web @avalon-initiative/pyn-common-ui vue vue-router
npm install -D vite @vitejs/plugin-vue
```

`vue`, `vue-router` and `@avalon-initiative/pyn-common-ui` are peer dependencies: install them next to the package and
dedupe `vue` and `vue-router` in the build. The package exports `createPynApp`, `EXTENSION_PREFIX`, `PUBLIC_PAGE_NAMES`, `configureHost`,
the sign-in addresses (`LOGIN_PATH`, `SIGNUP_PATH`, `signInHref`), the session key, the API client (`api`, `call`, `ApiError`, `describeError`) and their types, and ships `min-server.json`
(also importable as `@avalon-initiative/pyn-web/min-server.json`). The entry shapes, the reserved `/_/x` prefix and a
full example are in [docs/extending.md](https://docs.pynlab.cloud/web/latest/extending).

From a checkout, `make pack` builds `lib/` and produces the tarball without publishing, and `make smoke-package` builds a
minimal composing app against it.

## Contributing

Not sure where to start? The [PYN Contributor Board](https://github.com/orgs/avalon-initiative/projects/4) lists the open work across all public PYN
repositories. Begin with its [good first issues](https://github.com/orgs/avalon-initiative/projects/4/views/1), and comment `/claim` to reserve an issue in its Ready column (`status: ready`); only those can be claimed.
Ask questions in [Discussions](https://github.com/orgs/avalon-initiative/discussions) or on [Discord](https://discord.gg/FFDsFw9F4g).

## License

Apache-2.0.

## Support the project

[![Support the effort on Ko-fi](https://img.shields.io/badge/Support_the_effort-on_Ko--fi-FF5E5B?style=for-the-badge&logo=kofi&logoColor=white)](https://ko-fi.com/pynlab)
