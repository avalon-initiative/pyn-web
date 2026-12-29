---
title: 'Issues and labels'
description: 'Listing, opening, discussing and closing issues, and managing the labels of a repository.'
audience: user
---

# Issues and labels

Issues are written `#N` and pull requests `!N`, numbered apart from each other; text such as descriptions and commit
messages links both. The **Issues** tab, with the count of open ones, appears when the server supports issues; on an
older server the issue pages say so.

## The list

The list shows open issues; switch to closed ones above it, and filter by label, type or milestone. The filters and the search
text are kept in the address, so a filtered list can be shared as a link. The search looks at titles, authors and
numbers among the newest 1000 matching issues, and the page says when there are more.

## Milestones

**Milestones**, above the list, shows the repository's open or closed milestones with their due dates and progress.
People who can check in create, edit, close, reopen and delete them, and set an issue's milestone on its page; an issue
is in one milestone at most. Deleting a milestone keeps its issues. A milestone's own page lists its issues. Progress
counts only the issues you can see. On a server without milestones these controls are not shown.

The issue timeline does not show when an issue was added to or removed from a milestone.

## Opening and discussing

**New issue** asks for a title, a type and a description (Markdown). On a public repository anyone signed in may open
one and comment, unless the repository limits that to people with a role or turns it off; the server says so when it
refuses.

On the issue page its author and people who can check in may edit the title and description, close it as completed or
not planned, and reopen it. You can edit your own comments. People who can check in also set labels and assignees;
those who manage members can assign anyone with a role, others can assign themselves.

## Labels

**Settings, Labels** lists the repository's labels, each with a name, a colour and a description. Creating, editing and
deleting them needs permission to edit the policy. Deleting a label takes it off every issue.
