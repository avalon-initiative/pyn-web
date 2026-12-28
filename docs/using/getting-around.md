---
title: 'Getting around'
description: 'The top bar, the dashboard, search, the command palette and keyboard shortcuts.'
audience: user
---

# Getting around

Sign in and the app opens on your dashboard. The top bar stays at the top of every page.

![The dashboard: a side rail with the account switcher and top repositories; cards for Locks held, Locks about to expire and Recent repository activity; an announcement under Latest Updates; and the footer bar.](../images/dashboard.png)

_The dashboard after signing in._

## The top bar

From left to right:

- **Menu button**: opens a drawer with the dashboard, your repositories, your locks, Explore, People,
  Organizations, the create links, the owner switcher and your top repositories, on every page. Keyboard shortcuts
  stays at the bottom. On a narrow screen it is the main way around.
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
  administrators also see [Server administration](server-administration.md). Signing out takes you, and every other
  open tab that was signed in, to the sign-in page.

Names of people across the app open their profile. The name written on a commit stays plain text when the server has
not matched it to an account.

## The dashboard

Pending organization invitations are listed at the top, each with **Accept** and **Decline**.

Right after signing up with an invitation, the dashboard says which organization or repositories you joined and links
to them and to the getting-started guide.

- **Locks held**: every lock you hold, across repositories, with the time left on each.
- **Locks about to expire**: the ones running out soon. Both cards link to [your locks](locks.md#your-locks).
- **Recent repository activity**: check-ins, locks, new branches and merges, newest first. **Load more** reads
  further back.
- **Latest Updates**: announcements from the server's administrators.
- **Side rail**: your top repositories (with a filter) and your organizations.

An account with no repositories and no organizations sees a card for creating the first repository in place of the
lock and activity cards, with the announcements beside it.

## When the server fails

An error caused by a fault on the server (not one about what you asked for) ends with a **Reference ID**. Copy it into
your report: the administrator can find the request with it in the server's logs.

## The footer

Outside a repository, a one-line bar at the bottom of the page links to the documentation and the contact page, and
shows the web app and server versions. It also has the **Support PYN** link, unless the host of the server has turned
it off.

## Command palette and shortcuts

`Ctrl+K` (`Cmd+K` on a Mac) opens the command palette: pages, your repositories, your organizations, recently visited
places and people, all in one fuzzy search. The recently visited list and the files marked viewed in pull requests are
kept in this browser and removed when you sign out, when your session ends, or when the app opens signed out; the theme,
the diff layout and a remembered user name stay. Press `?` for the list of keyboard shortcuts. The `g` chords jump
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
| `g` `p` | The policy file (in a repository)                 |
