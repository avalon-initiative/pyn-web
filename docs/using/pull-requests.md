---
title: 'Pull requests and reviews'
description: 'Opening a pull request, reviewing it, reading conflicts, and merging when other people hold locks.'
audience: user
---

# Pull requests and reviews

A pull request proposes merging one branch (the head) into another (the base, usually the default branch). What the
server checks, who may do what, and how review rules work:
[pull requests](https://docs.pynlab.cloud/server/latest/concepts/pull-requests). How a merge combines changes and
when it conflicts: [merging](https://docs.pynlab.cloud/server/latest/concepts/merging).

## The list

The **Pull requests** tab lists open pull requests; switch to closed ones above the list. The search box takes the
same query as the address bar (`is:open` by default), so a filtered list can be shared as a link.

## Opening one

**New pull request** (on the list, for people who can check in) opens the form:

1. Pick the base and the head branch. The form shows how many files the head changes and the lines added and
   removed, or says the branches have no changes between them. Below the form the same file tree and diff as
   **Files changed** (unified or split) show what you are proposing, with large files folded away; a slow or failed
   diff never stops you from filling in and creating the pull request.
2. Give it a title and, optionally, a description (Markdown).
3. Tick **Create as draft** if it is not ready for review yet.

If an open pull request already proposes the same branches, the form says so and links to it.

## The pull request page

The header shows the state, the author, `base ← head` and the size of the change. Four tabs:

- **Overview**: the merge box, reviews, the description and the conversation, with a comment box at the end. The
  conversation follows the comment order in profile settings; the description stays on top either way.
- **Commits**: the commits the pull request brings in.
- **Checks**: shown but not supported yet.
- **Files changed**: the diff, unified or split. Mark a file viewed to fold it away.

The side panel lists activity, reviewers and participants. The author, and people who can check in, can edit the
title and description, close or reopen the pull request, and mark a draft ready for review. On an open pull request
they can also request reviewers from the people who can check in: the gear beside Reviewers opens a list you can
search by name, with Load more for long ones. With a server before 0.4.4 there is no search, and picking new
reviewers needs permission to manage collaborators too.

## Reviewing

- **Line comments**: on **Files changed**, comment on a line. **Add single comment** posts it now; **Start a review**
  holds it as pending until you submit the review. Replies and resolving threads happen inline.
- **Review changes** (on the Overview and on Files changed) finishes a review: **Comment**, **Approve** or **Request
  changes**. Approving and requesting changes need the checkin permission, and an author cannot approve their own pull request.
- On the Overview, a review lists the line comments submitted with it, each with a few lines of the diff and a link
  to its thread on **Files changed**.
- People who manage roles can dismiss a review.

![The Overview of a pull request with changes requested: below the review, two line comments on scripts/player.gd, each with the lines of the diff it is about.](../images/pull-review.png)

_A review on the Overview, with the line comments submitted with it._

Below its status, the merge box tracks resolved comment threads and approvals.

## Conflicts

![A pull request whose merge box reads This branch has conflicts, Resolve them before merging into main, listing art/castle_wall.png as a binary conflict and levels/castle.tscn as a content conflict.](../images/pull-conflicts.png)

_A pull request with conflicts: each conflicted path is listed with the kind of conflict, and Merge is disabled._

When the head and the base changed the same thing, the merge box turns red, says **This branch has conflicts** and
lists each conflicted path with its kind (for example `content` for overlapping edits to a text file, `binary` for a
file that cannot be merged line by line). The web app does not resolve conflicts: resolve them on the head branch from
the command line and check in; the pull request then compares the new head.

A conflict on a binary file is the case exclusive paths exist to prevent: if two people need to edit the same file
and it cannot be merged, make the path exclusive in the [policy file](repositories.md#the-policy-file) so the second person finds it
locked instead.

## Merging with locks

If a changed path is locked by someone other than you, the merge box lists it under **Locked by others** with the
holder and time left, and the merge waits: **Locked paths block this merge**. Wait for the lock to be released, or talk
to whoever holds it.

Nobody merges over another person's lock. People with the force-unlock permission see **Force unlock** on each listed
path (and **Force unlock all** when there are several). It asks for a reason, which goes into the audit log; once the
locks are gone the merge can go ahead. The holders may still be editing those files, so talk to them first.

## Merging

When nothing blocks it, the box reads **Ready to merge**. The arrow next to the button picks the method:

- **Merge**: fast-forward when the branch allows it, else a merge commit.
- **Create a merge commit**: always write a merge commit.
- **Fast-forward only**: merge only when the base can fast-forward.

A draft cannot be merged until it is marked ready for review. If the base or head moved while the page was open, or a
lock or conflict appeared, the merge is refused and the page reloads to show why.
