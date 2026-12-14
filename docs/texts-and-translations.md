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
  library follows it (`followPynLocale`), so library components and the date and number helpers (`formatDate`,
  `formatDateTime`, `n`) use the language of the app. Keys are typed from `src/locales/en.json`.
- **Files.** `src/locales/en/<name>.json`, one per view or part, put together by `npm run locales` into
  `src/locales/en.json` (not committed; lint, typecheck, test, build and the dev server run it). The script
  `scripts/locales.mjs` and the rule `scripts/texts-rule.mjs` are copies of the library's. Sharing them would need the
  library to publish them in its package (they are not exported today); until then a change to one is made in both.
- **Moved so far.** `ExploreView`, `SecurityView` and the server errors (`errors.json`). Every other view carries the
  disable line until it is moved: delete the line when you move it (lint fails on a stale one). Texts in `src/state/`
  (constants, maps) are not seen by the check; move them with the view that shows them.
- **Language.** The choice kept on this device (`localStorage`, key `pyn.language`), then the browser's languages, then
  English; worked out once when the app is created, and `<html lang>` follows it. There is one language today, so no
  setting is shown; `languages()` and `setLanguage()` in `i18n.state.ts` are what a setting will use.
- **Server errors.** `describeError(e)` shows the message of the error's code (`src/api/client.ts`, one `t('errors.<code>')`
  per code, texts in `errors.json`), and the server's own English text for a code with no message yet. A new code needs
  a message in `errors.json` and a line in the map; the server's text stays the fallback until then.
- **Extensions.** Build-time extensions bring texts of their own through `texts` ([extending.md](extending.md)).

The browser build needs no `unsafe-eval`: the messages are interpreted, not compiled with `new Function`, so the policy
in `docker/nginx/security-headers.conf` is unchanged.
