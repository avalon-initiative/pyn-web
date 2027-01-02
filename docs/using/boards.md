---
title: 'Organization boards'
description: 'Creating, editing and deleting boards, moving issues between statuses, closing statuses and board settings.'
audience: user
---

# Organization boards

An organization has boards, each with its own statuses: **Boards** in the organization's sidebar. Members see every
board of their organization. The entry needs a server with boards.

## Creating a board

**Create Board** asks for a title, an optional description and, where there is a choice, the owning team. Organization
owners create any board; a team's lead creates boards for that team.

## Editing and deleting a board

Whoever manages a board changes its title and description, or deletes it, under **Edit Board**.

## Issues on a board

A board shows a column per status, after **No status**. **Add Issue** takes an issue of one of the organization's
repositories, written `repository#12`. Drag a card to another column, or move or remove it from the card's menu.
Changing what is on a board needs check-in access to the issue's repository; the server's refusal is shown on the page.

## Statuses

Organization owners, and the leads of the owning team, add, rename, reorder and remove statuses under **Manage
Statuses**. Removing one asks where its issues go.

A status can be set to close issues, with a close reason. Moving an issue into it closes the issue, and moving it out
reopens it.

## Board settings

Organization owners turn these automations off under **Board Settings**, for every board of the organization: closing and
reopening issues on a move, and returning a reopened issue to its earlier status.
