---
title: 'Account and organization settings'
description: 'Your profile, email, sign-in, keys, tokens and two-factor authentication; creating and running an organization.'
audience: user
---

# Account and organization settings

Roles, permissions, tokens and two-factor authentication are defined by the server:
[access](https://docs.pynlab.cloud/server/latest/concepts/access).

## Your account

**Settings** in the account menu (or `g` `s` outside a repository) opens your account settings. The pages down the
side:

- **Profile**: your display name, bio, links and avatar, and which profile details others can see; and the comment
  order, oldest or newest first, used in pull request conversations and line comment threads.
- **Email addresses**: add addresses, resend a verification, pick the primary one, and choose the commit email.
- **Username**: rename your account.
- **Password**: change it.
- **SSH keys**: add and remove public keys. A linked key does not sign you in yet; the command line uses `pyn login` or
  a token.
- **Access tokens**: tokens for scripts and automation. Each acts for one owner (you or an organization), on all or
  some of its repositories (picked from a searchable list), with only the permissions you pick, and can expire.
  Generate new token opens a page of its own, with a link back to the list; leaving it half filled asks first. The
  secret is shown once, at the top of the list, right after you create the token.
- **Agents**: one coding agent each, with a token and locks of its own, so agents never overwrite one another's
  locks. Choose any repository you can use, read only, read and write, custom permissions or full access, and an
  expiry; an agent never has more than you have. Add agent opens a page of its own, as for tokens. The secret is shown
  once at the top of the list, with the commands that set the agent up.
  You can revoke an agent, release its locks or take them over. The page and Access tokens link to each other. Agents are not listed under Access tokens. The section appears only
  when the server supports agent tokens.
- **Linked sign-in**: the outside accounts you sign in with. Shown only when the server offers one. If linking
  fails, you come back to this page with the reason.
- **Security**: two-factor authentication with an authenticator app, recovery codes, and passkeys, and the list of your
  web sessions. End one session or sign out everywhere; ending the one you are using returns you to the sign-in page.
  Changing your password or how you sign in ends your other sessions.
- **Delete account**: deletes your account after a recovery window; signing in before it ends lets you restore it.

With two-factor authentication on, sensitive actions (such as creating a token, linking an account or adding an email
address) ask for a code or passkey first, then carry on. Closing that dialog leaves everything unchanged.

Your profile page (**Profile** in the account menu) lists your repositories and stars, and your storage usage for
you alone.

## Acting as an account

A server administrator can look at the server as another account, for example to follow up a report. This needs PYN
server 0.4.0 or newer and a web sign-in. Open **Server administration**, **Access sessions**, search for the account,
choose a reason and start. The page reloads as that account, and so do your other tabs.

A banner names the account and the reason, counts down the hour the session lasts and has **End session**. Ending it,
or signing out, returns you to your own account. When the time runs out or another administrator ends the session, the
page says so and offers the way back.

Repositories work as they do for the account. Account settings, organization administration, server administration,
watching, starring, forking, creating repositories or organizations, and changing who can reach a repository are
closed during a session. The account is told about every session: the history is on its **Security** page.

## Organizations

**+ → New organization** creates one; you become its owner. **Organizations** in the account menu lists the ones
you belong to, and the owner switcher in the top bar moves between them.

An invitation to an organization arrives in the bell in the top bar, and on the notifications page (`g` `n`): accept
or decline it there.

An organization's pages are listed in the sidebar, depending on your role:

- **Overview** and **Repositories**: for everyone who can see the organization.
- **Teams** and **People**: for members.
- **Usage**, **Audit** and **Settings**: for owners.

## Teams

A team page lists the team leads first. Team leads and organization owners can add and remove members, make a member a
team lead (**Make Team Lead**) or a lead a member (**Make Member**), and change the team's name and description. A team
can have several leads. Adding someone gives them the team's access to its repositories. Only organization owners create
and delete teams or change their roles on repositories. A new team has no members.

A server without team leads shows no roles, and only owners can make changes.

## Organization settings

Owners see these settings pages:

- **General**: repository defaults (whether exclusive files are read-only in work trees until locked, and the base
  role every member gets on a new repository), whether agent tokens may be used on the organization's repositories
  (on unless turned off; refusing them releases the locks agents hold there; shown only when the server supports
  agent tokens), whether members must use two-factor authentication, and deleting the
  organization.
- **Members**: invite people, change their role, remove them, and cancel pending invitations.
- **Teams**: create teams and manage who is in them.
- **Repository policy**: who besides owners may create repositories in the organization.
- **Webhooks**: send the organization's events (its repositories and its own limits) to an address of yours. The flows
  are those of a [repository's webhooks](repositories.md#webhooks): create with the secret shown once, rotate and retire
  secrets, the delivery log with redelivery, and a test ping. Locks, commits and pull requests go to each repository's
  webhooks instead. The page needs a server newer than 0.4.5
  ([organization webhooks](https://docs.pynlab.cloud/server/latest/concepts/webhooks#organization-webhooks)).
- **Usage**: storage used by the organization's repositories.
- **Audit log**: what was changed, by whom.
