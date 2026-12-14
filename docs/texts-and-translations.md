---
title: 'Texts and translations'
description: 'Where the web app keeps the texts people read, how a view is moved to a message file, and how the language is chosen.'
audience: maintainer
---

# Texts and translations

The way of working is the library's: read
[Texts and translations](https://github.com/avalon-initiative/pyn-common-ui/blob/main/docs/development.md#texts-and-translations)
in `pyn-common-ui` first. File names, keys, placeholders, plurals, markup in a sentence, the rule `pyn-texts/no-raw-text`
and the `eslint-disable` line at the top of a view that is not moved yet are the same here. Only the differences follow.

## What is different here

- **Own instance.** The app has its own `vue-i18n` instance (`src/state/i18n.state.ts`), apart from the library's. The
  library follows it (`followPynLocale`), so library components and the date and number helpers use the language of the
  app. `useT()` returns `{ t, n, locale }` as the library's does. Keys are typed from `src/locales/en.json`. A message with
  `<` in it (`pyn lock <path>`) is shown as text and logs nothing: the app never puts a message in as HTML (`v-html` is
  refused by lint and a test).
- **Files.** `src/locales/en/<name>.json`, one per view or part, put together into `src/locales/en.json` (not committed) by
  the `pyn-locales` plugin in `vite.config.ts` (at the start of vitest, build and the dev server, and again when a file
  changes, so a new file is seen during `npm run dev`) and by `npm run locales` (run by lint and typecheck). The script
  `scripts/locales.mjs` and the rule `scripts/texts-rule.mjs` are copies of the library's. Sharing them would need the
  library to publish them in its package (they are not exported today); until then a change to one is made in both.
- **Markup in a sentence.** `import { I18nT } from '../state/i18n-text.state'` and use it as the library's `PynI18nT`
  (`<I18nT keypath="x.y"><template #user>...</template></I18nT>`): it is bound to the app's own instance, which the library's
  and vue-i18n's `<i18n-t>` are not.
- **Moved so far.** `ExploreView`, `SecurityView`, `MyLocksView` and the server errors (`errors.json`). Every other view
  carries the disable line until it is moved: delete the line when you move it (lint fails on a stale one). Texts in
  `src/state/` (constants, maps) are not seen by the check; move them with the view that shows them.
- **Language.** The choice kept on this device (`localStorage`, key `pyn.language`), then the browser's languages, then
  English; worked out once when the app is created, and `<html lang>` follows it. A kept or browser tag finds the
  language of the same base (`es-MX` finds `es`, `pt` finds `pt-BR`). There is one language today, so no setting is
  shown; `languages()` and `setLanguage()` in `i18n.state.ts` are what a setting will use.
- **Server errors.** `describeError(e)` (`src/state/error.state.ts`) shows the message of the error's code (one
  `t('errors.<code>')` per code, texts in `errors.json`), and the server's own English text for a code with no message yet.
  A new code needs a message in `errors.json` and a line in the map; the server's text stays the fallback until then. Errors
  the app makes itself (`restore.state.ts`, the name rules) take their words from `errors.json` too.
- **Extensions.** Build-time extensions bring texts of their own through `texts` ([extending.md](extending.md)).

### Adding a language

A translation is one file, `src/locales/<language>.json`, such as `es.json` or `pt-BR.json`, with the same shape as the
merged `en.json` (translators get that file). Any key may be left out and shows in English. The app finds the file at
build time (`import.meta.glob`), so nothing else is registered, and lint reads it beside `en.json`: a key that `en.json`
does not have is refused. The file name must be a language tag. A language an extension has but the app has not is never
used.

The browser build needs no `unsafe-eval`: the messages are interpreted, not compiled with `new Function`, so the policy
in `docker/nginx/security-headers.conf` is unchanged.
