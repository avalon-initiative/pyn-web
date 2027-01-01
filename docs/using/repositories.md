---
title: 'A repository'
description: 'Browsing and editing files, branches, tags and history, the policy file, and the Insights page.'
audience: user
---

# A repository

A repository page opens on its files. The header shows the name, its visibility, the lease length (`8h leases`: how
long a lock lasts), your role, and Watch, Fork and Star buttons. Watch has three levels: all activity, locks only, or
ignore.

The code pages have the tabs **Code**, **Pull requests**, **Locks**, **Branches** and **History**. Pull requests and Locks
show how many are open or held. The rest is in the [sidebar](getting-around.md#the-sidebar): [issues](issues.md) (where
the server has them), **Insights**, the policy file and, when you may manage the repository, **Settings**. When someone
holds a lock, a yellow strip names them, with a link to the [Locks tab](locks.md).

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

## Editing a file

On a branch, a text file of up to 1 MiB has a pencil in its file bar if your role may commit. Change the text, choose
**Commit changes**, enter a message and commit to the branch, or to a new branch with a pull request. Images, other
binary files, larger files and symbolic links have no pencil.

- An exclusive file is locked for you when the editor opens, and committing releases the lock. Cancelling, leaving the
  page and closing or reloading the browser tab release a lock the editor took; one you already held is left alone. If
  the browser goes away without telling the server (a crash, a lost connection), release the lock from the file, or let
  the lease run out.
- A file someone else has locked cannot be edited, and the pencil says who holds it.
- Where the default branch needs an approving review, only a new branch and pull request are offered.
- If someone commits the file while you edit it, your commit is refused and you can reload the latest version, which
  replaces your edits.

## Branches and tags

The **Branches** tab lists branches by view: yours, active, stale and all. With write access you can create, rename
and delete branches here; a new branch can also be started from a file or from History. Deleting a branch that is not
merged needs an extra confirmation. Each branch shows its newest pull request (open, merged or closed, with its
number), read from the repository's most recent pull requests; Delete is offered on a merged branch. Tags are listed on their own page (the tag count next to the branch picker),
where you can create and delete them.

Branches and how exclusive paths behave across them:
[branches](https://docs.pynlab.cloud/server/latest/concepts/branches).

A repository has one default branch: requests that name no branch use it, and its `.pyn/pyn.toml` is the policy.
It is `main` unless another name is entered under **Default branch** when the repository is created. The owner can
change it later, as below under [Settings](#settings).

## History

**History** lists the commits on the branch, newest first, with the changed files of each in a dialog. Filter by a path pattern (such as `*.ts`; a trailing `/`
matches a folder), by author, or by a time range; open a file's history from the file's History link and the list
narrows to that path. A commit's hash opens the commit with its changes, and each entry also links to the repository,
or the file, as it was at that commit.

**Load more** adds the next 30 commits; a server that cannot page by commit counts file revisions instead, so the number
of commits added varies. A commit with more than 100 files lists the first 100. While one is in view, **Restore this
version** is not offered on files first listed in older commits; open the file's own history to restore it.

## The policy file

Which paths are shared and which are exclusive is set in `.pyn/pyn.toml` on the default branch. Open it under `.pyn/`
to read it; a warning above the file says when the server cannot use it. People who may edit the policy change it like
any other file, and the **Preview** tab shows what the change would do before it can be committed. A repository without
the file offers **Create the policy file** at that address; **Policy** in the repository's settings and `g` `p` lead
there.

What the modes mean and what the server enforces:
[shared and exclusive paths](https://docs.pynlab.cloud/server/latest/concepts/shared-and-exclusive). The file format:
[pyn.toml](https://docs.pynlab.cloud/server/latest/concepts/pyn-toml).

## Insights

The **Insights** page is an overview of the default branch:

![The Insights tab: counts of commits, contributors, files, active locks and stored bytes; a chart of commits per week over 12 weeks; commits by contributor; and cards for locked files, recent activity, storage and repository details.](../images/insights.png)

_The Insights page._

- The headline numbers of the repository.
- **Commits** per week over the last 12 weeks, and who made them. Only the newest 2000 commits of that time are
  counted; the page says when some are left out.
- **Storage**: what the repository stores, LFS included, against its cap.
- **Locked files** with who holds each one.
- The repository details: counts of exclusive and shared files, the lease length and the lock limit.
- The five newest entries of the recent activity.

## Settings

People who manage the repository see **Settings**: the general settings, collaborators and teams (with invitations),
roles, a link to the policy file, rules, webhooks, storage, and the audit log. Which pages appear depends on your role; see
[access](https://docs.pynlab.cloud/server/latest/concepts/access).

The general settings page has **Default branch** under **Branches**, for the owner. Another branch can take over only
while it holds the same revision of `.pyn/pyn.toml` as the current default; otherwise the server refuses and the page
shows why. In a repository with no commits any valid name can be typed. No branch is renamed or deleted by the change.

## Webhooks

**Settings, Webhooks** is for those who may manage roles. A webhook sends the repository's events (locks, commits, policy
and member changes, branches and pull requests) to an address of yours. **Create webhook** takes a name, an `https`
address, the event types (none chosen means all of them) and whether it is enabled. The signing secret is shown once.
Creating and changing webhooks can ask for your second factor again.

Select a webhook to:

- turn it on or off, **Edit** it or **Delete** it;
- **Rotate secret**, then **Retire** the old one once the receiver uses the new one;
- **Send test ping**, which queues a `ping` delivery for that webhook alone (it must be enabled);
- read its deliveries, filtered by status, and **Redeliver** one.

The page needs server 0.4.4 or later. How deliveries are signed and retried:
[webhooks](https://docs.pynlab.cloud/server/latest/concepts/webhooks).
