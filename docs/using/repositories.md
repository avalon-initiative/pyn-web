---
title: 'A repository'
description: 'Browsing files, branches, tags and history, the Policy tab, and the Insights tab.'
audience: user
---

# A repository

A repository page opens on its files. The header shows the name, its visibility, the lease length (`8h leases`: how
long a lock lasts), your role, and Watch, Fork and Star buttons. Watch has three levels: all activity, locks only, or
ignore.

The tabs below are **Code**, **Pull requests**, **Locks**, **Branches**, **History**, **Policy** and
**Insights**, plus **Settings** when you may manage the repository. Pull requests and Locks show how many are open or held. When
someone holds a lock, a yellow strip under the tabs names them, with a link to the [Locks tab](locks.md).

## Code: files

![The Code tab of moonlight-game: a strip naming who holds three locked files, the file list with a lock count on the models folder, the README below it, and a side column with About, Locked files, Contributors and Languages.](../images/code.png)

_The Code tab, with the side column on the right._

- **Branch picker** at the top left switches branch or tag; next to it, links to all branches and tags.
- **Go to file** searches every file on the branch or tag in view by name or path, and opens the one you pick.
- **Code** gives the address to clone with (`pyn clone …`) and a ZIP download of the branch.
- The listing shows each file or folder with its last change. The page refreshes itself every 15 seconds while its tab is showing, pauses in a background tab, refreshes once when you come back, and waits longer after a failed refresh.
- The side column has the description, links, topics and star, watch and fork counts, then the five newest locks,
  the contributors and the languages. People who may change the repository's general settings can edit the
  description, links and topics there. Contributors are those of the default branch over the last 12 weeks, counted
  from its newest 200 commits of that time; the page says when some are left out.
- A `README` in the folder is rendered below the listing.

Open a file to read it: text with line numbers (click a number to link to a line or a range), images shown inline,
and a folder tree on the side. A line above the file names the policy rule that applies to it. On an exclusive file
that nobody has locked, **Lock** takes the lock for you, if your role allows it; on one you hold, **Release** gives it
up. A tag or a commit is read-only: no locking, releasing or new branches from there.

On a branch other than the default, the page also shows how far the branch is ahead of and behind the default branch,
with the files it changes.

See [browsing a repository](https://docs.pynlab.cloud/server/latest/concepts/browsing) for what the listing and
summary contain.

## Branches and tags

The **Branches** tab lists branches by view: yours, active, stale and all. With write access you can create, rename
and delete branches here; a new branch can also be started from a file or from History. Deleting a branch that is not
merged needs an extra confirmation. Tags are listed on their own page (the tag count next to the branch picker),
where you can create and delete them.

Branches and how exclusive paths behave across them:
[branches](https://docs.pynlab.cloud/server/latest/concepts/branches).

A repository has one default branch: requests that name no branch use it, and its `.pyn/pyn.toml` is the policy.
It is `main` unless another name is entered under **Default branch** when the repository is created. The owner can
change it later, as below under [Settings](#settings).

## History

**History** lists the commits on the branch, newest first. Filter by a path pattern (such as `*.ts`; a trailing `/`
matches a folder), by author, or by a time range; open a file's history from the file's History link and the list
narrows to that path. A commit's hash opens the commit with its changes, and each entry also links to the repository,
or the file, as it was at that commit.

## Policy

The **Policy** tab shows which paths are shared and which are exclusive: the default mode and each rule's pattern,
mode and comment, read from `.pyn/pyn.toml` on the default branch. It names the commit that set the current policy,
with a link to the history of the policy file. Anyone who can read the repository can see it; people allowed to edit
the policy get an edit link to the policy settings page.

![The Policy tab: default mode Shared, and two rules making models/ and audio/ exclusive.](../images/repo-policy.png)

_The Policy tab: everything is shared except the paths the rules make exclusive._

What the modes mean and what the server enforces:
[shared and exclusive paths](https://docs.pynlab.cloud/server/latest/concepts/shared-and-exclusive). The file format:
[pyn.toml](https://docs.pynlab.cloud/server/latest/concepts/pyn-toml).

## Insights

The **Insights** tab is an overview of the default branch:

![The Insights tab: counts of commits, contributors, files, active locks and stored bytes; a chart of commits per week over 12 weeks; commits by contributor; and cards for locked files, recent activity, storage and repository details.](../images/insights.png)

_The Insights tab._

- The headline numbers of the repository.
- **Commits** per week over the last 12 weeks, and who made them. Only the newest 2000 commits of that time are
  counted; the page says when some are left out.
- **Storage**: what the repository stores, LFS included, against its cap.
- **Locked files** with who holds each one.
- The repository details: counts of exclusive and shared files, the lease length and the lock limit.
- The five newest entries of the recent activity.

## Settings

People who manage the repository see **Settings**: the general settings, collaborators and teams (with invitations),
roles, the policy editor, rules, storage, and the audit log. Which pages appear depends on your role; see
[access](https://docs.pynlab.cloud/server/latest/concepts/access).

The general settings page has **Default branch** under **Branches**, for the owner. Another branch can take over only
while it holds the same revision of `.pyn/pyn.toml` as the current default; otherwise the server refuses and the page
shows why. In a repository with no commits any valid name can be typed. No branch is renamed or deleted by the change.
