# Extending the app at build time

A separately built application can add routes, nav entries (shown in the account menu) and account-menu entries to the standard app. There is
no runtime loading: nothing is fetched from an address, and the extras are compiled into the consumer's own web build
(decision pyn#816). With nothing registered the app is exactly the standard one.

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
})
void configureHost(app).then(() => app.mount('#app'))
```

`createPynApp(extension?, history?)` returns the Vue app, not yet mounted. `src/main.ts` calls it with nothing.
`configureHost(app)` applies the host's font set, icon pack and support setting from `/config.json` ([image.md](image.md)),
as the standard app does; skip it when the build is not served by the image.

## Entry shapes

| Field              | Type                | Notes                                                                                                                                    |
| ------------------ | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `routes`           | `RouteRecordRaw[]`  | Top-level records. `path` must be `EXTENSION_PREFIX` or below it; no `alias`.                                                            |
| `navItems`         | `NavItem[]`         | `{ id, label, href, icon? }`, listed after the built-in entries. The entry is marked current on `href` and below it.                     |
| `accountMenuItems` | `AccountMenuItem[]` | `MenuItem` plus `onSelect`. With `href` the item is a link; without it a button that runs `onSelect`. Listed after the built-in entries. |
| `support`          | `boolean`           | `false` hides the footer's support button. Shown by default.                                                                             |

`createPynApp` throws, naming the entry, when a route is outside the prefix, declares an alias or reuses a built-in
route name, when an entry id is already taken, or when an `href` is not an internal path.

## Support button

The footer carries a "Support pyn" button that opens a dialog with the project's Ko-fi page (a link and a bundled QR code;
no third-party script is loaded). It always points at the pyn project: a build can hide it with `support: false`, and a
host with `PYN_SUPPORT=false` ([image.md](image.md)), but neither can change where it points.

## Reserved prefix

Extra routes live under `/_/x`. A user, organization or repository name must match `[a-z0-9_-]{2,39}`, so `_` can never
be an owner: everything under `/_/` is outside `/:owner/:name`, the same convention the account pages use. `x` is
reserved for extensions; a built-in page never takes it.

## What a page can use

Pages render inside the shell, so they get the top bar and theme for free. A page reaches:

- the session: `inject(sessionKey)` gives `{ user, admin, expire }` (refs; call `expire()` when the server answers 401);
- the API: `api` (typed `openapi-fetch` client, adds the CSRF header) and `call(request)` (unwraps the body and throws
  `ApiError`); `describeError(e)` turns an error into text; `Schemas` is the server's wire types.

All are exported from the package root. The server stays the only authority: a page decides what to show, and the server
re-checks every request ([trust-boundary.md](trust-boundary.md)).

## Consuming it

`@avalon-initiative/pyn-web` is published to GitHub Packages on every release tag (installing it is in the
[README](../README.md#use-it-as-a-package)). The package is a library build of `src/index.ts`: one ES module
(`lib/index.js`) with type declarations, plus `min-server.json`. `vue`, `vue-router` and `@avalon-initiative/pyn-common-ui`
are peer dependencies and stay imports in the bundle, so the consumer installs them and its build resolves one copy of
each (`resolve.dedupe: ['vue', 'vue-router']` in Vite). The consumer imports the library CSS itself, as `src/main.ts`
does, and needs `@vitejs/plugin-vue` only for its own `.vue` files.

The server-version warning is compiled in from the package's `min-server.json`; the file is also exported
(`@avalon-initiative/pyn-web/min-server.json`) so the consumer's own release can state the same minimum.

Presentation still belongs in `pyn-common-ui`: extra pages use its components and tokens.

`scripts/smoke-package.sh` (`make smoke-package`, part of CI and the release checks) packs the package and builds a
minimal composing app with one extension page against the tarball, offline; it is the reference setup.
