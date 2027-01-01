---
title: 'Getting around'
description: 'The top bar, the sidebars, the dashboard, search, the command palette and keyboard shortcuts.'
audience: user
---

# Getting around

Sign in and the app opens on your dashboard. The top bar stays at the top of every page.

![The dashboard: a side column listing repositories; cards for Locks held, Locks about to expire and Recent repository activity; an announcement under Latest Updates; and the footer bar.](../images/dashboard.png)

_The dashboard after signing in._

## The top bar

From left to right:

- **Menu button**: on a narrow screen, opens the sidebar of the page in a drawer. Pages without a
  sidebar have the button at every width.
- **PYN**: back to the dashboard.
- **Owner switcher**: the account or organization you are looking at. Open it to switch between yourself and the
  organizations you belong to. Inside a repository it reads `owner / repository`.
- **Search** (press `/`): type to match your repositories, your organizations and people on the server. Pick a result
  to open it. Enter opens the matching repository, or the command palette when nothing matches.
- **Explore**: public repositories on the server.
- **+ (Create)**: New repository and New organization.
- **Lock count**: shows only while you hold locks, and links to [your locks](locks.md#locks). It is highlighted
  when one of them has less than an hour left.
- **Bell**: security notices and organization invitations. Accept or decline an invitation, or dismiss a notice,
  right from the list.
- **Avatar**: the account menu: your profile, repositories, stars, the repositories you watch, organizations,
  People, Settings, Locks, keyboard shortcuts, the theme (light, dark or system) and Sign out. Server
  administrators also see [Server administration](server-administration.md). Signing out takes you, and every other
  open tab that was signed in, to the sign-in page.

Names of people across the app open their profile. The name written on a commit stays plain text when the server has
not matched it to an account.

## The sidebar

There is one sidebar. Its pages are about where you are, and your own (Home, Issues, Pull requests and Locks, each
with your count) are a row of icons above **Collapse sidebar**; point at one, or focus it, to see its name. Signed
out, there is no such row.

- On **Home** and the pages about the whole server, your own pages are the list itself, followed by Repositories,
  Organizations and Explore, then your recent repositories and a search over all of them.
- In a **repository**: Code, Planning (Issues, Epics, Milestones and Labels) and Boards; under Build, Pipelines; under
  Understand, Insights and Policy; under Manage, Settings. Boards and Pipelines are marked **Later** until they exist.
- In an **organization**: the organization's pages.
- In **settings**: the settings pages, with a link back at the top.

An item with more pages shows an arrow; point at it, or press the right arrow key, to open them. **Collapse sidebar**
folds the same sidebar into icons, and the browser remembers the choice on every page.

## The dashboard

Pending organization invitations are listed at the top, each with **Accept** and **Decline**.

Right after signing up with an invitation, the dashboard says which organization or repositories you joined and links
to them and to the getting-started guide.

- **Assigned to you**: open issues assigned to you, open pull requests assigned to you or waiting for your review, and
  the locks you hold. **View all** opens the full list.
- **Locks about to expire**: the ones running out soon. It links to [your locks](locks.md#locks).

With a server too old to list your issues and pull requests, the sidebar leaves those two entries out and a
**Locks held** card takes the place of Assigned to you.

- **Recent repository activity**: check-ins, locks, new branches and merges, newest first. **Load more** reads
  further back.
- **Latest Updates**: announcements from the server's administrators.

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
| `g` `m` | Locks                                             |
| `g` `n` | Notifications (invitations)                       |
| `g` `s` | Settings: the repository's inside one, else yours |
| `g` `c` | Code (in a repository)                            |
| `g` `l` | Locks (in a repository)                           |
| `g` `h` | History (in a repository)                         |
| `g` `p` | The policy file (in a repository)                 |
