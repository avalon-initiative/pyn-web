---
title: 'Issues and labels'
description: 'Listing, opening, discussing and closing issues, and managing the labels of a repository.'
audience: user
---

# Issues and labels

Issues are written `#N` and pull requests `!N`, numbered apart from each other; text such as descriptions and commit
messages links both. **Planning** in the repository's sidebar holds **Issues**, with the count of open ones, **Epics**,
**Milestones** and **Labels**. They appear when the server supports issues; on an older server the issue pages say so.

## The list

The list shows open issues; switch to closed ones above it, and filter by label, type or milestone. The filters and the search
text are kept in the address, so a filtered list can be shared as a link. The search looks at titles, authors and
numbers among the newest 1000 matching issues, and the page says when there are more.

## Epics

**Epics**, under Planning, lists the open or closed issues of the type epic. **New epic** opens an issue with that type
already chosen.

## Milestones

**Milestones**, above the list, shows the repository's open or closed milestones with their due dates and progress.
People who can check in create, edit, close, reopen and delete them, and set an issue's milestone on its page; an issue
is in one milestone at most. Deleting a milestone keeps its issues. A milestone's own page lists its issues. Progress
counts only the issues you can see. On a server without milestones these controls are not shown.

A milestone's own page shows its due date and progress; there too it is edited, closed and reopened.

### Organization milestones

An organization has milestones of its own, shared by its repositories: **Milestones** in the organization's sidebar.
Owners create, edit, close, reopen and delete them; members see them all, and anyone else signed in those that hold an
issue they can read. A milestone's page lists its issues across repositories, open and closed, and its progress counts
only the issues you can see. In a repository of the organization, people who can check in put an issue in one on the
issue's page or when opening it, beside the repository's milestones, and the issue list filters by it.

## Opening and discussing

**New issue** asks for a title and a description (Markdown, with a preview), and a type from the side column. People who
can check in can also set assignees, labels and a milestone there. **Create more** keeps you on the page for the next
issue with the same choices, and Ctrl+Enter creates. On a public repository anyone signed in may open an issue and
comment, unless the repository limits that to people with a role or turns it off; the server says so when it refuses.

On the issue page its author and people who can check in may edit the title and description, close it as completed or
not planned or a duplicate, and reopen it. You can edit your own comments, and people who can check in delete any. People who can check in also set labels and assignees;
type in the assignee menu to find anyone with a role.

In a repository an organization owns, the menu also offers the organization's teams that have a role there. Members of
the organization see the assigned teams on the issue and in its timeline, and the issues list of your own work (**Issues**
in the sidebar) has an **Assigned to My Teams** group for open issues assigned to a team you are in and not to you.

### Templates and forms

A repository can keep issue templates and forms in `.pyn/issues/templates/`, or else `.github/ISSUE_TEMPLATE/`, on its
default branch. **New issue** then first offers them, its contact links, and **Blank issue** unless the repository turned
that off. The choice is kept in the address. A template's labels and assignees are applied to the new issue; only people
who can check in may change them. A form cannot take file uploads here: such a field takes a link as text. People who can
check in also see which template files could not be used.

## Team-only

An issue or a comment can be team-only: seen only by people with a role in the repository. They can mark a new issue or
comment team-only, and people who can check in can change an issue either way. Comments on a team-only issue are
team-only. On a public repository, someone whose role only lets them read is not offered the switch.

## Labels

**Labels**, under Planning, lists the repository's labels, each with a name, a colour and a description. Everyone who can
see the repository can read them; creating, editing and deleting them needs permission to edit the policy. Deleting a label takes it off every issue.
