---
title: 'Extending the app at build time'
description: 'Add routes, menu entries, signed-out pages, footer content and a banner to the standard web app from a separately built application.'
audience: operator
---

# Extending the app at build time

A separately built application can add routes, nav entries (shown in the account menu), account-menu entries, a
signed-out home page, signed-out pages at reserved top-level names, signed-out top-bar links, a signed-out footer,
links in the signed-in footer bar and under the sign-in and sign-up forms, a banner and an invite link to the standard app. There is
no runtime loading: nothing is fetched from an address, and the extras are compiled into the consumer's own web build
(decision pyn#816). With nothing registered the app is exactly the standard one.

While an administrator [acts as an account](using/settings.md#acting-as-an-account), added buttons and entries pointing
under the reserved prefix are left out and pages there do not open; the added banner shows below the session banner.

## Entry point

```ts
import { configureHost, createPynApp, EXTENSION_PREFIX } from '@avalon-initiative/pyn-web'
import '@avalon-initiative/pyn-common-ui/tokens.css'
import '@avalon-initiative/pyn-common-ui/fonts.css'
import '@avalon-initiative/pyn-common-ui/global.css'
import '@avalon-initiative/pyn-common-ui/style.css'

const app = createPynApp({
  routes: [{ path: `${EXTENSION_PREFIX}/reports`, name: 'reports', component: ReportsView }],
  navItems: [
    { id: 'reports', label: 'Reports', href: `${EXTENSION_PREFIX}/reports`, icon: 'settings' },
  ],
  accountMenuItems: [
    { id: 'usage', label: 'Usage report', href: `${EXTENSION_PREFIX}/usage` },
    { id: 'help', label: 'Get help', onSelect: () => openHelp() },
  ],
  home: { component: LandingView, flush: true },
  publicPages: { help: { component: HelpView, flush: true }, terms: TermsView },
  signedOutNav: [{ id: 'help', label: 'Help', href: '/help' }],
  footer: SiteFooter,
  footerLinks: [{ label: 'Status', href: 'https://status.example.org' }],
  banner: MaintenanceBanner,
  inviteAction: { label: 'Request an invite', href: '/contact' },
})
void configureHost(app).then(() => app.mount('#app'))
```

`createPynApp(extension?, history?)` returns the Vue app, not yet mounted. `src/main.ts` calls it with nothing.
`configureHost(app)` applies the host's font set, icon pack, support setting and built-in pictures setting from `/config.json` ([image.md](image.md)),
as the standard app does; skip it when the build is not served by the image. The sign-in pictures of the image's folder
([sign-in-pictures.md](sign-in-pictures.md)) are read by the app itself, and the setting only decides whether the built-in ones
join them.

## Entry shapes

| Field              | Type                                      | Notes                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------ | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `routes`           | `RouteRecordRaw[]`                        | Top-level records. `path` must be `EXTENSION_PREFIX` or below it; no `alias`.                                                                                                                                                                                                                                                                                                                           |
| `navItems`         | `NavItem[]`                               | `{ id, label, href, icon? }`, listed in the account menu after the built-in entries.                                                                                                                                                                                                                                                                                                                    |
| `accountMenuItems` | `AccountMenuItem[]`                       | `MenuItem` plus `onSelect`. With `href` the item is a link; without it a button that runs `onSelect`. Listed after the built-in entries.                                                                                                                                                                                                                                                                |
| `support`          | `boolean`                                 | `false` hides the footer's support button. Shown by default.                                                                                                                                                                                                                                                                                                                                            |
| `home`             | `Component \| PublicPage`                 | Shown at `/` to signed-out visitors, in the signed-out shell. Signed in, `/` stays the dashboard.                                                                                                                                                                                                                                                                                                       |
| `publicPages`      | `Record<string, Component \| PublicPage>` | Pages at `/<name>`, open signed out (on any server) and signed in. Each name must be in `PUBLIC_PAGE_NAMES`.                                                                                                                                                                                                                                                                                            |
| `signedOutNav`     | `NavItem[]`                               | Links in the top bar for signed-out visitors, after the built-in Platform link (About is in the site footer) and beside Sign in and Sign up. Internal hrefs or absolute `https://` addresses (for a documentation site; the link is an ordinary navigation, never handled in the app); ids must not be `home`, `explore`, `platform`, `about`, `sign-in`, `sign-up`, `request-invite` or a built-in id. |
| `footer`           | `Component`                               | The footer of every signed-out page in the shell. Signed-in pages do not use it, and a build with one has no support button.                                                                                                                                                                                                                                                                            |
| `footerLinks`      | `SiteFooterLink[]`                        | `{ label, href }`, after Documentation and Contact in the signed-in footer bar, and after Documentation under the sign-in, sign-up and password forms (where legal pages belong). Internal, `https:` or `mailto:` hrefs.                                                                                                                                                                                |
| `banner`           | `Component`                               | Rendered under the top bar, in flow, on every page in the shell, signed in and out.                                                                                                                                                                                                                                                                                                                     |
| `inviteAction`     | `InviteAction`                            | `{ label, href }`: a signed-out top-bar link shown only when the server takes sign-ups by invitation. Internal href.                                                                                                                                                                                                                                                                                    |
| `texts`            | `ExtensionTexts`                          | `{ namespace, languages }`: the extension's own texts, one tree per language, under a name space of its own. See [Texts of an extension](#texts-of-an-extension).                                                                                                                                                                                                                                       |

`PublicPage` is `{ component, flush? }`; a bare component is the same as `{ component }`. `flush: true` drops the page
column and padding (`PynShell`'s `flush`) so the page can lay out full-width sections, signed in and out.

`createPynApp` throws, naming the entry, when a route is outside the prefix, declares an alias or reuses a built-in
route name, when an entry id is already taken, when an `href` is not an internal path, when a public page's name is
not in `PUBLIC_PAGE_NAMES`, when `inviteAction` has a blank label, or when `texts` has an unknown field, a name space that is not camelCase or is already used by the app, a language that is not a language tag, a tree without `en`, or a message that is wrong (see below).

## Texts of an extension

The app has its own `vue-i18n` instance, and the library's components follow its language. An extension brings its texts
through `texts`, one tree per language, under a name space of its own (`cloud`, never one of the app's own file names
such as `errors`):

```ts
createPynApp({
  texts: {
    namespace: 'cloud',
    languages: { en: { reports: { title: 'Reports' } }, es: { reports: { title: 'Informes' } } },
  },
  routes,
})
```

A page reads them with `useExtensionT()`, which returns `{ text, n, locale }`: `text('cloud.reports.title')`. A text left
out of a language shows in English, so `en` is required. `texts` takes one name space, so an extension that wants two
groups of texts nests them inside it (`cloud.reports.title`, `cloud.billing.title`).

`createPynApp` checks every message when the app starts and names the one that is wrong (`texts "cloud.mail.note" (en)`):
a message that does not compile (`hi@pynlab.cloud`: write `hi{'@'}pynlab.cloud`), a `|` (it starts a plural form: write
`{'|'}`), and a value that is neither a text nor a group of texts. A placeholder such as `{user}` is filled from the
second argument of `text`; one left without a value shows as `{user}`. The characters `{ } @ | $` are written as in the
[library's guide](https://github.com/avalon-initiative/pyn-common-ui/blob/main/docs/development.md#placeholders-escapes-and-plurals).

The language is the one kept on the device, then the browser's, then English, worked out once when the app is created. Only
a language the app itself has messages for counts, so an extension's `es` is used when the app has Spanish
([how a language is added](texts-and-translations.md#adding-a-language)) and is otherwise never shown, with no effect on
the page's `lang` or dates. The check of this repository's keys does not run in the extension, which is why the function is
not called `t`; the extension keeps its keys in order the way the guide describes. The package depends on `vue-i18n`, so a
consumer installs it and keeps the message compiler.

## Sign-in and signed-out pages

`/login` is the sign-in page and `/signup` opens it on the register form where the server takes sign-ups (open or by
invitation); switching forms on the page switches the address, keeping `return_to`. Both forms link "What is PYN?" to
`/platform`. The signed-out top bar offers
Sign up only where anyone can sign up (`open`); on an invite-only server it shows the build's `inviteAction`, or
nothing, and `/signup` still takes an invitation code. The sign-in page shows the same `inviteAction` beside "I have an
invitation", and its logo links to `home` when the build has one. A closed server shows neither. A
signed-out visit to a page that needs an account goes to `/login?return_to=<path>` and comes back there after sign-in;
`return_to` is honoured only for a same-origin path (no `//host`, scheme, backslash or control character), else sign-in
lands on `/`. A signed-in visit to `/login` goes to `return_to` or `/`. `signInHref(path)` builds the address.

Signing out always lands on `/login`, not on `home`.
Without `home`, a signed-out visit to `/` goes to `/login`. Public repository, profile and explore pages stay open
signed out unless the server is private. `/platform` and `/about`, the pages about PYN itself, are open to everyone on any server
and make no API call.

`PUBLIC_PAGE_NAMES` is the core's reserved account names (no user or organization can take them) less those the app
or server serves itself (`about`, `login`, `signup`, `register`, `logout`, `v1`, `api`, `assets`, `healthz`, ...). A name the
core does not reserve could shadow an account, so it is refused; a new public name is reserved in the core first.

## Footer and banner

What is under a page depends on who is looking. These rules cover the pages in the shell; the full-screen sign-in,
setup and pending-deletion screens have no footer; under the sign-in, sign-up, password and setup forms the build's
`footerLinks` are listed after Documentation.

| Visitor    | Page             | Footer                                                       |
| ---------- | ---------------- | ------------------------------------------------------------ |
| Signed in  | Repository pages | None.                                                        |
| Signed in  | Any other page   | The one-line bar, public and administration pages included.  |
| Signed out | Any page         | The build's `footer`.                                        |
| Signed out | Any page         | No `footer`: the stock one on `/platform` and `/about` only. |

The bar is `PynSlimFooter`. It carries the Avalon Initiative copyright line, Documentation and Contact, the build's `footerLinks`, the
"Support PYN" button and the web and server versions, flagged when they disagree. Contact points at the project's
getting-help page, or at `/contact` when the build registers a `contact` public page, so do not repeat it in
`footerLinks`.

A build's `footer` can use `PynSiteFooter` from `pyn-common-ui`. The `banner` renders on every page in the shell,
signed in and out; use `PynBanner`. A banner that should show only signed out reads the session (`inject(sessionKey)`)
and the banner owns its own dismissal.

## Support button

The signed-in bar carries a "Support PYN" button that opens a dialog with the project's Ko-fi page (a link and a
bundled QR code; no third-party script is loaded), and the stock signed-out footer links to the same page. It always
points at the pyn project: a build can hide it with `support: false`, and a host with `PYN_SUPPORT=false`
([image.md](image.md)), but neither can change where it points. A build with its own `footer` has no support button.

## Reserved prefix

Extra routes live under `/_/x`. A user or organization name starts with a letter or digit, so `_` can never
be an owner: everything under `/_/` is outside `/:owner/:name`, the same convention the account pages use. `x` is
reserved for extensions; a built-in page never takes it.

## What a page can use

Pages render inside the shell, so they get the top bar and theme for free. A page reaches:

- the session: `inject(sessionKey)` gives `{ user, admin, expire }` (refs; call `expire()` when the server answers 401);
- the API: `api` (typed `openapi-fetch` client, adds the CSRF header) and `call(request)` (unwraps the body and throws
  `ApiError`); `describeError(e)` turns an error into text, by the server's error code, in the language in use (the server's own English where a code has no message yet); `Schemas` is the server's wire types.
- sign-in: `signInHref(path)` is the sign-in address that comes back to `path`; `LOGIN_PATH` and `SIGNUP_PATH` are
  `/login` and `/signup`.

All are exported from the package root. The server stays the only authority: a page decides what to show, and the server
re-checks every request ([trust-boundary.md](trust-boundary.md)).

## Consuming it

`@avalon-initiative/pyn-web` is published to GitHub Packages on every release tag (installing it is in the
[README](https://github.com/avalon-initiative/pyn-web/blob/main/README.md#use-it-as-a-package)). The package is a library build of `src/index.ts`: one ES module
(`lib/index.js`) with type declarations, plus `min-server.json`. `vue`, `vue-router` and `@avalon-initiative/pyn-common-ui`
are peer dependencies and stay imports in the bundle, so the consumer installs them and its build resolves one copy of
each (`resolve.dedupe: ['vue', 'vue-router']` in Vite). The consumer imports the library CSS itself, as `src/main.ts`
does, and needs `@vitejs/plugin-vue` only for its own `.vue` files.

The server-version warning is compiled in from the package's `min-server.json`; the file is also exported
(`@avalon-initiative/pyn-web/min-server.json`) so the consumer's own release can state the same minimum.

### From a commit

To try unreleased work, build the package from a git checkout of this repository at that commit instead of installing a
published version (Node 22, and the same registry token as for installing it):

```bash
npm ci
make pack    # writes avalon-initiative-pyn-web-<version>.tgz in the checkout root
```

Install that file in the composing application (`npm install <path>.tgz`, without committing the changed manifest or lock
file). `<version>` is still the one in `package.json`, the last release or the next, so it does not identify the build:
record the commit. The app's footer shows it, taken from the checkout. For a base image, use a
[release image](image.md) or, for unreleased work, run `npm ci`, `npm run build` and
`docker build .` in the same checkout.

Presentation still belongs in `pyn-common-ui`: extra pages use its components and tokens.

Whatever serves the composed build must send the required security headers ([headers.md](headers.md)); the build
itself carries none. `scripts/check-headers.sh` checks a served build.

`scripts/smoke-package.sh` (`make smoke-package`, part of CI and the release checks) packs the package and builds a
minimal composing app with one extension page against the tarball, offline; it is the reference setup.
