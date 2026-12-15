---
title: 'Server administration'
description: 'The pages for server administrators: accounts, invitations, server access and registration, the audit log, webhooks, two-factor, access sessions, announcements and owners.'
audience: user
---

# Server administration

Server administrators find **Server administration** in the account menu (it is also in the command palette). Nobody
else sees it, and its addresses show a "not found" page to everyone else. The first administrator is the account
created when the server is set up.

Being an administrator gives no role in anyone's repository. What the flag does and does not give:
[what a server administrator can see and override](https://docs.pynlab.cloud/server/latest/guides/administer-a-server).

Some actions ask an administrator with a second factor to confirm it again with a code or passkey: granting or removing
the administrator role, resetting two-factor, changing the server access mode, the registration mode or the two-factor
requirement, creating an invitation, starting an access session, and creating a webhook, editing it or changing its
secrets.

When the server's operator has turned on the release check (`PYN_UPDATE_CHECK`) and a newer release exists, these pages
say so, with a link to the release notes.

## Accounts

Lists the accounts on the server with their state, address and join date. **Show** narrows the list to those waiting for
approval or for email verification, active ones or disabled ones.

- **Add account** creates an active account from a user name and a one-time password of at least ten characters. The
  person chooses their own password when they first sign in. The account has no role anywhere yet.
- **Approve** lets in an account waiting for approval. Accounts wait only when the server is set to require approval.
- **Resend confirmation** sends a new verification link to an account that has not confirmed its address.
- **Disable**, with an optional reason, ends the account's sessions at once and stops its tokens and SSH keys. It also
  revokes the unused server invitations the account created and turns off its webhooks. **Enable** lets the account in
  again, but does not bring back the invitations or turn the webhooks on.
- **Delete** is offered on a disabled account and needs a reason. The account is removed after a recovery window, during
  which **Enable** cancels the deletion, or at once with **Delete immediately**. The server refuses while the account
  owns repositories or is the only owner of an organization. A note above the list says how long the window is, and
  whether disabled accounts are also deleted automatically.
- **Make administrator** and **Remove administrator** change who administers the server. You cannot disable yourself or
  remove your own role here.
- **Reset two-factor** removes another account's second factors and recovery codes and signs it out of the web. It is
  refused for an administrator, whose factors are reset on the server's host.

With a single administrator the page warns you: if that sign-in is lost, only someone with access to the host can
[recover it](https://docs.pynlab.cloud/server/latest/deployment/recovery#lost-administrator). Grant a second account the
role.

## Invitations

**New invitation** creates a one-time code that lets one person create an account:

- **Email** (optional): the server emails the code there if it can send mail, and the address labels the invitation in
  the list.
- **Valid for**: 1 to 90 days, 7 unless you change it.
- **Grant access to** (optional): a role in one of your organizations (member or owner) or in a repository from your
  repository list (reader, writer, maintainer or admin). For a repository that an organization of yours owns, grant a
  role in the organization instead.

The code is shown once, with **Copy sign-up link** for an address that opens the sign-up form with the code filled in.
The code travels after the `#` of that address, so it does not reach web server or proxy logs. The person can also enter
it in the form or run `pyn register <name> --invite <code>`; the account is active at once. Codes work only while registration is `invite`. The list shows each invitation as pending,
used, expired or revoked; **Revoke** stops a code that has not been used.

## Server access

A **private** server shows nothing to a signed-out visitor beyond signing in and signing up. A **public** one also shows
public repositories, profiles and the people directory. The page says what switching means and asks you to type the new
mode to confirm. Before going public it also checks the public address and the sign-up protections.

The **Email** panel shows how the server sends mail, whether sign-up verifies addresses, and the last connection check,
failure and send. **Send a test email** sends one to your primary verified address. Mail is configured on the server,
not here.

## Registration

The **Server access** page also sets who can create an account, separately from whether the server is public or private:
**open**, **invite only** or **closed**. A public server that is invite only is a valid combination. Opening
registration asks you to confirm.

The page shows whether sign-up has email verification and administrator approval, in every mode, so they can be checked
before registration is opened, and warns when sign-up has neither. A server that predates this reports them only while
registration is open. Both are settings of the server itself, not changed here. See
[joining a server](https://docs.pynlab.cloud/server/latest/concepts/access/joining#joining-a-server).

## Audit log

Server-wide events, newest first, with **Load older events** for earlier ones: accounts, administrator changes, server
settings, invitations, announcements, webhooks, access sessions and more. Repositories and organizations have their own
logs. See [audit logs](https://docs.pynlab.cloud/server/latest/concepts/access/audit).

## Webhooks

A webhook sends server events (accounts, organizations, repositories and limits) to an address of yours. Locks, commits,
branches and pull requests go to the [repository's own webhooks](repositories.md#webhooks). **Create webhook** takes a name, an `https` address, the event
types (none chosen means all of them) and whether it is enabled. The signing secret is shown once. The server needs a
secret key (`PYN_SECRET_KEY`) to create or rotate secrets.

Select a webhook to:

- turn it on or off, **Edit** it or **Delete** it, which also removes its delivery history;
- **Rotate secret**, which adds a second one so the receiver can switch over, then **Retire** the old one;
- read its deliveries, filtered by status, and **Redeliver** one.

How deliveries are signed and retried:
[webhooks](https://docs.pynlab.cloud/server/latest/concepts/webhooks).

## Two-factor

**Require a second factor** applies to every account on the server. During the grace period (0 to 90 days, 7 unless you
change it) accounts without one keep full access; after it they can only set one up. A new account gets the full period,
and changing the number of days starts the clock again. The server needs a secret key (`PYN_SECRET_KEY`) before the
requirement can be turned on.

An organization can require it of its members as well, from its own settings.

## Access sessions

Search for an account to act as it for up to an hour, with a stated reason. The account is told. The page lists every
session, and any administrator can **End** an active one. What a session shows and what stays closed:
[acting as an account](settings.md#acting-as-an-account).

## Announcements

**New announcement** publishes to every signed-in user: a title, an optional Markdown body, an optional link and an
expiry (7 days unless you change it, or never). The newest ones appear on the dashboard under **Latest from this
instance**. An expired announcement leaves the dashboard but stays in this list, where **Edit** can give it a new
expiry. **Remove** deletes one at once, without asking.

## Owners

Search for a user or organization by name to see its limits and whether it is frozen. A limit shows the value in force and
whether it is the owner's own or the server default; **Edit** sets a new value and **Use the default** returns it to the
default. Lowering a limit below current use deletes nothing, it only stops growth. **Freeze** takes a reason that the
owner's members see: while frozen, the owner can be viewed but not changed. **Unfreeze** lifts it. Every change is read
back from the server.

## What is not in the web app

Restricting a repository and managing service credentials are done with `pyn admin`
on the command line. See
[the server administrator guide](https://docs.pynlab.cloud/server/latest/guides/administer-a-server).
