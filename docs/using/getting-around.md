---
title: 'Getting around'
description: 'The top bar, the dashboard, search, the command palette and keyboard shortcuts.'
audience: user
---

# Getting around

Sign in and the app opens on your dashboard. The top bar stays at the top of every page.

![The top bar above the dashboard: owner switcher, search, Explore, the create menu, notifications and the account menu, with the Locks held, Locks about to expire and Latest from this instance cards below.](../images/dashboard.png)

_The top bar and the dashboard._

## The top bar

From left to right:

- **Menu button**: opens a drawer with the dashboard, your repositories, your locks, Explore, People,
  Organizations, the create links and the owner switcher. On a narrow screen it is the main way around.
- **PYN**: back to the dashboard.
- **Owner switcher**: the account or organization you are looking at. Open it to switch between yourself and the
  organizations you belong to. Inside a repository it reads `owner / repository`.
- **Search** (press `/`): type to match your repositories, your organizations and people on the server. Pick a result
  to open it. Enter opens the matching repository, or the command palette when nothing matches.
- **Explore**: public repositories on the server.
- **+ (Create)**: New repository and New organization.
- **Lock count**: shows only while you hold locks, and links to [your locks](locks.md#your-locks). It is highlighted
  when one of them has less than an hour left.
- **Bell**: security notices and organization invitations. Accept or decline an invitation, or dismiss a notice,
  right from the list.
- **Avatar**: the account menu: your profile, repositories, stars, the repositories you watch, organizations,
  People, Settings, Your locks, keyboard shortcuts, the theme (light, dark or system) and Sign out. Server
  administrators also see Server administration.

## The dashboard

- **Locks held**: every lock you hold, across repositories, with the time left on each.
- **Locks about to expire**: the ones running out soon. Both cards link to [your locks](locks.md#your-locks).
- **Recent repository activity**: check-ins, locks, new branches and merges, newest first. **Load more** reads
  further back.
- **Latest from this instance**: announcements from the server's administrators.
- **Side rail**: your top repositories (with a filter) and your organizations.

An account with no repositories and no organizations sees a page that starts with creating the first repository.

## Command palette and shortcuts

`Ctrl+K` (`Cmd+K` on a Mac) opens the command palette: pages, your repositories, your organizations, recently visited
places and people, all in one fuzzy search. Press `?` for the list of keyboard shortcuts. The `g` chords jump
straight to a page:

| Keys    | Goes to                                           |
| ------- | ------------------------------------------------- |
| `g` `d` | Dashboard                                         |
| `g` `m` | Your locks                                        |
| `g` `n` | Notifications (invitations)                       |
| `g` `s` | Settings: the repository's inside one, else yours |
| `g` `c` | Code (in a repository)                            |
| `g` `l` | Locks (in a repository)                           |
| `g` `h` | History (in a repository)                         |
| `g` `p` | The policy settings page (in a repository)        |
