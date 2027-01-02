---
title: 'Organization boards'
description: 'Creating, editing and deleting boards, moving issues between statuses, sprints, closing statuses and board settings.'
audience: user
---

# Organization boards

An organization has boards, each with its own statuses: **Boards** in the organization's sidebar. Members see every
board of their organization. The entry needs a server with boards.

A team's page, and its page in the directory, list the boards the team owns, each with its running sprint.

## Creating a board

**Create Board** asks for a title, an optional description and, where there is a choice, the owning team. Organization
owners create any board; a team's lead creates boards for that team.

## Editing and deleting a board

Whoever manages a board changes its title and description, or deletes it, under **Edit Board**.

## Layouts and filtering

A board opens as a table, one row per issue. **View** switches to the board or roadmap layout and sets grouping, sorting
and the shown fields; column headers do the same and drag into order. The filter bar takes `key:value` words, `-` to
exclude and free text; `@current`, `@next` and `@previous` name sprints and `@me` is you. Layout and filter are kept in
the page's address, so it can be shared and reloaded.

Cells and titles are edited in the table, and a title opens the issue in a side panel. The row at the bottom adds an
existing issue, written `repository#12`. The roadmap places each issue on its sprint's dates.

## Issues on a board

The board layout shows a column per status, after **No status**; a status the filter rules out has no column. **Add Issue** takes an issue of one of the organization's
repositories, written `repository#12`. Drag a card to another column, or move or remove it from the card's menu. While
no sort is chosen, a card can also be dragged, or moved up and down from its menu, to a place in its column. A card's
title opens the issue in a side panel.
Changing what is on a board needs check-in access to the issue's repository; the server's refusal is shown on the page.

## Statuses

Organization owners, and the leads of the owning team, add, rename, reorder and remove statuses under **Manage
Statuses**. Removing one asks where its issues go.

A status can be set to close issues, with a close reason. Moving an issue into it closes the issue, and moving it out
reopens it.

## Sprints

Whoever manages a board creates a sprint (title, first and last day), starts it, completes it, edits or deletes it. One
sprint runs on a board at a time, and only starting it by hand starts it. Completing a sprint, or deleting one that is not
completed, asks where its open issues go: another sprint or the backlog. Completing can also create a new sprint for
them, with a suggested name and dates; it is created and the issues moved together, or not at all.

A completed sprint shows how it ended: each issue with the state and status it had then, under the status's name at the
time, even if that status was renamed or removed since. Its statuses cannot be changed there, issues cannot be added to the board from its columns, and its table rows are not
edited in place; open an issue to change it as it is now.

The sprint list above the columns shows all issues, the running sprint, the backlog (issues in no planned or running
sprint) or one sprint; the choice is kept in the page's address. A card's menu puts an issue in a sprint or takes it out,
and **Add Issue** can choose a sprint for a new one. A completed sprint lists what it held and marks the issues carried
over. Sprints need a server that has them.

## Board settings

Organization owners turn these automations off under **Board Settings**, for every board of the organization: closing and
reopening issues on a move, and returning a reopened issue to its earlier status.
