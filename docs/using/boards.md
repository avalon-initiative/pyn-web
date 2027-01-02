---
title: 'Organization boards'
description: 'Listing and creating boards, moving issues between statuses and managing the statuses of a board.'
audience: user
---

# Organization boards

An organization has boards, each with its own statuses: **Boards** in the organization's sidebar. Members see every
board of their organization. The entry needs a server with boards.

## Creating a board

**Create Board** asks for a title, an optional description and, where there is a choice, the owning team. Organization
owners create any board; a team's lead creates boards for that team. Titles and descriptions cannot be edited in the
web app yet, and boards cannot be deleted there.

## Issues on a board

A board shows a column per status, after **No status**. **Add Issue** takes an issue of one of the organization's
repositories, written `repository#12`. Drag a card to another column, or move or remove it from the card's menu.
Changing what is on a board needs check-in access to the issue's repository; the server's refusal is shown on the page.

## Statuses

Organization owners, and the leads of the owning team, add, rename, reorder and remove statuses under **Manage
Statuses**. Removing one asks where its issues go.
