---
title: 'Locks from the web'
description: 'Who holds which file, the Locks tab, the time left on a lease, and your own locks across repositories.'
audience: user
---

# Locks from the web

An exclusive file can be edited by one person at a time: whoever holds its lock. The web app shows who holds what and
for how long, lets you take a lock on a file, and release locks you hold. The rules themselves (who may lock, what a
lease is, what happens when one runs out) are the server's:
[shared and exclusive paths](https://docs.pynlab.cloud/server/latest/concepts/shared-and-exclusive).

## Seeing who holds what

Locks show up in several places:

- A yellow strip under a repository's tabs: `1 exclusive file locked now by qa-erin`, with **View locks**.
- The **Locked files** panel on the Code tab, with the holder and the time left on each.
- The file itself: an exclusive file shows a lock badge with its holder and the time left above the content.
- A pull request lists the changed paths someone else has locked (see
  [merging with locks](pull-requests.md#merging-with-locks)).

## The Locks tab

![The Locks tab: the views All, Mine, Expiring soon and Stale on the left, and a table with locked/castle.blend held by qa-erin, Exclusive, taken 4 hours ago, Locked with 3h 51m left.](../images/repo-locks.png)

_A repository's Locks tab: one file locked by another person, with the time left on its lease._

Every lock in the repository, one row each: the path, the holder, the mode, when it was taken, and the time left.
The views on the left narrow the list:

- **All**: every lock.
- **Mine**: the locks you hold.
- **Expiring soon**: less than 30 minutes left.
- **Stale**: the lease has run out.

The search box filters by path or holder. The **Expires** column reads `Yours`, `Locked`, `Expiring` or `Stale`, then
the time left; hover it for the exact time. The lease length for the repository is in its header (`8h leases`).

Your own rows have **Release** and a checkbox: tick several and use **Release selected**, or **Release all**. A lock
that fails to release says why on its row. People with the force-unlock permission see **Force release** on other
people's locks; it asks for a reason, which goes into the audit log.

## Taking a lock

Open an exclusive file that nobody holds: the file bar has **Lock**. It takes the lock on the branch you are viewing,
for the repository's lease length. Most locking happens from the command line (`pyn lock`);
the web button is there for a quick claim.

## Your locks

**Your locks** (the lock count in the top bar, the account menu, or `g` `m`) lists every lock you hold across all
repositories, with the repository of each, the same search and the same release buttons. The dashboard's **Locks held** and **Locks about to expire** cards show the same locks at a glance.

Renewing a lease is not available from the web app; `pyn lock --renew` does it from the command line.
