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

- A yellow strip under a repository's tabs: `1 exclusive file locked now by casey-nguyen`, with **View locks**.
- The **Locked files** panel beside the files on the Code tab (the five newest) and on the
  [Insights tab](repositories.md#insights), with the holder and the time left on each.
- The file itself: an exclusive file shows a lock badge with its holder and the time left above the content.
- A pull request lists the changed paths someone else has locked (see
  [merging with locks](pull-requests.md#merging-with-locks)).

## The Locks tab

![The Locks tab: the views All, Mine, Expiring soon and Stale on the left, and a table of three locked files under models/. The row of the signed-in person has Renew and Release; the rows held by blake-ortiz and casey-nguyen have Force release.](../images/repo-locks.png)

_A repository's Locks tab as an administrator sees it: one lock of their own and two held by other people._

Every lock in the repository, one row each: the path, the holder and the time left. A wide enough table also shows the
mode and when the lock was taken.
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

**Renew** on your own rows starts a fresh lease. Where the policy caps the total lease (`max_lease_hours`), a lock that
already ends at the cap is not renewed and its row reads "Held as long as the policy allows; commit or unlock." The
page shows how many locks you hold against the repository's per-person limit. When the server refuses a renewal (a lock
that is no longer yours, for instance), the reason shows on that lock's row, or in a notice above the list that you can
close when the lock is no longer listed. The list is read again either way.

## Taking and releasing a lock

Open an exclusive file that nobody holds: the file bar has **Lock**. It takes the lock on the branch you are viewing,
for the repository's lease length. Once you hold as many locks as the repository allows each person, **Lock** is
disabled with the reason and links to the locks you hold. Most locking happens from the command line (`pyn lock`);
the web button is there for a quick claim.
[Editing an exclusive file](repositories.md#editing-a-file) in the browser takes its lock for you.

If another branch changes the file and that change has not been merged into yours, taking the lock shows a warning
naming the branch, who made the change and when, for example `feature/sky-repaint has an unmerged change to this file
by dave (2 days ago).` The lock is still yours; merge or talk to that person before you edit. The warning needs server
0.4.4 or later.

On a file you hold the lock of, the file bar has **Release**, which gives the lock up. It needs a branch view (not a tag or a
commit) and a role that may lock, and it works while the owner is frozen.

## Your agents' locks

A lock taken by one of your coding agents shows the agent's name, to you only; other people see just you as the
holder. You cannot edit through it: release it, have the agent finish, or choose **Take over** (on the file, the locks
pages and the agent's page), which takes the lock from your own agent as a new lease. A lock held by anyone else cannot
be taken over. The server decides whose a lock is, so an agent's lock is not counted as one you took yourself until you
take it over.

## Your locks

**Your locks** (the lock count in the top bar, the account menu, or `g` `m`) lists every lock you hold across all
repositories, with the repository of each, the same search and the same release and renew buttons. The dashboard's **Locks held** and **Locks about to expire** cards show the same locks at a glance.
