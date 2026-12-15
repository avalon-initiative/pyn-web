import type { FileRow, RepoRef } from '@avalon-initiative/pyn-common-ui'
import type { FilePage, Me, RenewResponse } from '../types/lock.types'
import type { CheckinBody } from '../types/policy.types'
import type { InviteInfo, Member, RoleGrant } from '@avalon-initiative/pyn-common-ui'
import type {
  AuditPage,
  BranchComparison,
  CommitPage,
  HistoryPage,
  HistoryQuery,
  ServerCommit,
  TreeListing,
} from '../types/repo.types'
import {
  type AuditFilter,
  type FetchedContent,
  type NewUser,
  type RepoSettings,
} from '@avalon-initiative/pyn-common-ui'
import type { ActivePolicy, Branch, RepoDetails, UpdateRepoRequest } from '../types/repo.types'
import type { Registered } from '../types/auth.types'
import { entryAt, parentOf } from '@avalon-initiative/pyn-common-ui'
import { ApiError } from './client'
import { shown, shownAll, shownCommit } from './commit-subjects'
import { api, binaryBody, call, postOnUnload } from './http'
import { agentNames, callNamed } from './lock-agents'
import { everyPage } from './paging'
import type { Schemas } from './schema'

type Role = Schemas['Role']

const at = (r: RepoRef) => ({ params: { path: r } })
const blank = (v: string | null | undefined) => v || undefined

type After = { after?: string; limit?: number; include?: 'public' }
type Before = { before?: string; limit?: number }

export const listRepos = (owner?: string, page: After = {}) =>
  call<Schemas['RepoPage']>(
    api.GET('/v1/repos', { params: { query: { owner: blank(owner), ...page } } }),
  )

export const allRepos = () =>
  everyPage(
    (after) => listRepos(undefined, { after }),
    (p) => p.repos,
  )

export const exploreRepos = (query: After = {}) =>
  call<Schemas['RepoPage']>(api.GET('/v1/explore/repos', { params: { query } }))

export const createRepo = (owner: string, s: RepoSettings, starterPolicy?: boolean) =>
  call<RepoDetails>(
    api.POST('/v1/repos', {
      body: {
        owner,
        ...s,
        max_locks_per_user: s.max_locks_per_user ?? undefined,
        starter_policy: starterPolicy,
      },
    }),
  )

export const getRepo = (r: RepoRef) => call<RepoDetails>(api.GET('/v1/repos/{owner}/{name}', at(r)))

export const putStar = (r: RepoRef) =>
  call<Schemas['StarState']>(api.PUT('/v1/repos/{owner}/{name}/star', at(r)))

export const deleteStar = (r: RepoRef) =>
  call<Schemas['StarState']>(api.DELETE('/v1/repos/{owner}/{name}/star', at(r)))

export const putWatch = (r: RepoRef, level: Schemas['WatchLevel']) =>
  call<Schemas['WatchState']>(
    api.PUT('/v1/repos/{owner}/{name}/watch', { ...at(r), body: { level } }),
  )

export const deleteWatch = (r: RepoRef) =>
  call<Schemas['WatchState']>(api.DELETE('/v1/repos/{owner}/{name}/watch', at(r)))

export const listWatching = (query: Before = {}) =>
  call<Schemas['WatchedRepoPage']>(api.GET('/v1/me/watching', { params: { query } }))

export const listForks = (r: RepoRef, query: After = {}) =>
  call<Schemas['RepoPage']>(
    api.GET('/v1/repos/{owner}/{name}/forks', { params: { path: r, query } }),
  )

export const forkRepo = (r: RepoRef, body: Schemas['ForkRepoRequest']) =>
  call<RepoDetails>(api.POST('/v1/repos/{owner}/{name}/forks', { ...at(r), body }))

export const updateRepo = (r: RepoRef, s: UpdateRepoRequest) =>
  call<RepoDetails>(api.PATCH('/v1/repos/{owner}/{name}', { ...at(r), body: s }))

export const uploadRepoIcon = (r: RepoRef, file: File) =>
  call<RepoDetails>(
    api.PUT('/v1/repos/{owner}/{name}/icon', { ...at(r), ...binaryBody(file, file.type) }),
  )

export const removeRepoIcon = (r: RepoRef) =>
  call<RepoDetails>(api.DELETE('/v1/repos/{owner}/{name}/icon', at(r)))

export const deleteRepo = (r: RepoRef) => call<void>(api.DELETE('/v1/repos/{owner}/{name}', at(r)))

export const repoMe = (r: RepoRef) => call<Me>(api.GET('/v1/repos/{owner}/{name}/me', at(r)))

export const listBranches = (r: RepoRef, query: After & { filter?: string } = {}) =>
  call<Schemas['BranchPage']>(
    api.GET('/v1/repos/{owner}/{name}/branches', { params: { path: r, query } }),
  )

export const createBranch = (r: RepoRef, name: string, start?: string) =>
  call<Branch>(api.POST('/v1/repos/{owner}/{name}/branches', { ...at(r), body: { name, start } }))

export const fetchBranch = (r: RepoRef, branch: string) =>
  call<Branch>(
    api.GET('/v1/repos/{owner}/{name}/branches/{branch}', { params: { path: { ...r, branch } } }),
  )

export const renameBranch = (r: RepoRef, branch: string, name: string) =>
  call<Branch>(
    api.PATCH('/v1/repos/{owner}/{name}/branches/{branch}', {
      params: { path: { ...r, branch } },
      body: { name },
    }),
  )

export const deleteBranch = (r: RepoRef, branch: string, force = false) =>
  call<void>(
    api.DELETE('/v1/repos/{owner}/{name}/branches/{branch}', {
      params: { path: { ...r, branch }, query: { force: force || undefined } },
    }),
  )

export const fetchPolicy = (r: RepoRef, paths: string[] = []) =>
  call<ActivePolicy>(
    api.GET('/v1/repos/{owner}/{name}/policy', { params: { path: r, query: { path: paths } } }),
  )

export const fetchFiles = (r: RepoRef, on?: string): Promise<FileRow[]> =>
  everyPage(
    async (after) =>
      agentNames(
        await call<FilePage>(
          api.GET('/v1/repos/{owner}/{name}/files', {
            params: { path: r, query: { after, ref: blank(on), limit: 1000 } },
          }),
        ),
      ),
    (p) => p.entries,
  )

export const fetchTree = async (r: RepoRef, path = '', on?: string): Promise<TreeListing> => {
  const listing = agentNames(
    await call<Schemas['TreeListing']>(
      api.GET('/v1/repos/{owner}/{name}/tree', {
        params: { path: r, query: { path: blank(path), ref: blank(on) } },
      }),
    ),
  )
  return {
    ...listing,
    entries: listing.entries.map((e) => ({
      ...e,
      last_change: e.last_change ? shown(e.last_change, listing.commits) : e.last_change,
    })),
  }
}

export const fetchSummary = async (r: RepoRef, activity = 6, on?: string) =>
  agentNames(
    await call<Schemas['RepoSummary']>(
      api.GET('/v1/repos/{owner}/{name}/summary', {
        params: { path: r, query: { activity, ref: blank(on) } },
      }),
    ),
  )

/** A plain link to the ZIP of `on` (default branch when omitted); the server names the file. */
export function archiveHref(r: RepoRef, on?: string): string {
  const q = on ? `?ref=${encodeURIComponent(on)}` : ''
  return `/v1/repos/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.name)}/archive${q}`
}

export const compareBranch = (r: RepoRef, head: string) =>
  call<BranchComparison>(
    api.GET('/v1/repos/{owner}/{name}/compare', { params: { path: r, query: { head } } }),
  )

/** Reads at most `limit` bytes of a file's head content, then stops the download. */
export async function fetchContent(
  r: RepoRef,
  path: string,
  limit: number,
  revision?: number,
  on?: string,
): Promise<FetchedContent> {
  const { data } = await api.GET('/v1/repos/{owner}/{name}/content', {
    params: { path: r, query: { path, revision, ref: blank(on) } },
    parseAs: 'stream',
  })
  const reader = data?.getReader()
  if (!reader) return { bytes: new Uint8Array(), truncated: false }
  const chunks: Uint8Array[] = []
  let size = 0
  while (size <= limit) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    size += value.length
  }
  const truncated = size > limit
  if (truncated) await reader.cancel()
  const bytes = new Uint8Array(Math.min(size, limit))
  let at = 0
  for (const c of chunks) {
    const part = c.subarray(0, bytes.length - at)
    bytes.set(part, at)
    at += part.length
  }
  return { bytes, truncated }
}

/** Uploads the text (as UTF-8) as an object and returns its blob id. */
export async function putObject(r: RepoRef, text: string): Promise<string> {
  const { content } = await call<{ content: string }>(
    api.PUT('/v1/repos/{owner}/{name}/objects', {
      ...at(r),
      ...binaryBody(new TextEncoder().encode(text), 'application/octet-stream'),
    }),
  )
  return content
}

export const checkin = async (r: RepoRef, body: CheckinBody) =>
  agentNames(
    await call<Schemas['Revision']>(
      api.POST('/v1/repos/{owner}/{name}/checkin', { ...at(r), body }),
    ),
  )

export const previewPolicy = (r: RepoRef, content: string) =>
  callNamed<Schemas['PolicyPreview']>(
    api.POST('/v1/repos/{owner}/{name}/policy/preview', { ...at(r), body: { content } }),
  )

export const listLocks = async (
  r: RepoRef,
  query: After & { filter?: string; path?: string } = {},
) =>
  agentNames(
    await call<Schemas['LockPage']>(
      api.GET('/v1/repos/{owner}/{name}/locks', { params: { path: r, query } }),
    ),
  )

export const listMyLocks = async (query: After = {}) =>
  agentNames(await call<Schemas['MyLockPage']>(api.GET('/v1/me/locks', { params: { query } })))

export const myLockSummary = () => call<Schemas['MyLockSummary']>(api.GET('/v1/me/locks/summary'))

export const repoLockSummary = (r: RepoRef) =>
  call<Schemas['RepoLockSummary']>(api.GET('/v1/repos/{owner}/{name}/locks/summary', at(r)))

/** The live lock on `path`, or null when it is not locked. */
export const lockOn = async (r: RepoRef, path: string) =>
  (await listLocks(r, { path, limit: 1 })).locks[0] ?? null

/** Locks `path` on `branch` (the default when omitted) for a copy based on `baseCommit`, if any; `takeOver` also takes it from the caller's own agent. */
export const checkout = async (
  r: RepoRef,
  path: string,
  baseCommit?: string | null,
  branch?: string,
  takeOver = false,
) =>
  agentNames(
    await call<Schemas['Lock']>(
      api.POST('/v1/repos/{owner}/{name}/checkout', {
        ...at(r),
        body: {
          path,
          ...(baseCommit ? { base_commit: baseCommit } : {}),
          ...(branch ? { branch } : {}),
          ...(takeOver ? { take_over: true } : {}),
        },
      }),
    ),
  )

/** The newest commit that changed `path` on `branch`, or null when the path does not exist there. */
async function newestCommit(r: RepoRef, path: string, branch?: string) {
  try {
    const listing = await fetchTree(r, parentOf(path), branch)
    const hit = entryAt(listing.entries, path)
    return hit?.kind === 'folder' ? null : (hit?.last_change?.commit ?? null)
  } catch (e) {
    if (e instanceof ApiError && e.code === 'path_not_found') return null
    throw e
  }
}

/**
 * Takes `path` from one of the caller's own agents that holds it. The base is `base` when given (null for
 * a path that does not exist yet), else the path's newest commit on `branch`.
 */
export const takeOver = async (
  r: RepoRef,
  path: string,
  { base, branch }: { base?: string | null; branch?: string } = {},
) =>
  checkout(r, path, base === undefined ? await newestCommit(r, path, branch) : base, branch, true)

export const releaseLock = (r: RepoRef, path: string) =>
  call<void>(api.POST('/v1/repos/{owner}/{name}/release', { ...at(r), body: { path } }))

/** `releaseLock` for a page that is going away. */
export const releaseLockOnUnload = (r: RepoRef, path: string) => {
  const repo = `${encodeURIComponent(r.owner)}/${encodeURIComponent(r.name)}`
  return postOnUnload(`/v1/repos/${repo}/release`, { path })
}

/** Renews the caller's leases on `paths`; none renews every lock the caller holds in the repository. */
export const renewLocks = (r: RepoRef, paths: string[]) =>
  call<RenewResponse>(api.POST('/v1/repos/{owner}/{name}/renew', { ...at(r), body: { paths } }))

export const forceUnlock = async (r: RepoRef, path: string, reason: string) =>
  agentNames(
    await call<Schemas['Lock']>(
      api.POST('/v1/repos/{owner}/{name}/force-unlock', { ...at(r), body: { path, reason } }),
    ),
  )

export const fetchHistory = async (r: RepoRef, q: HistoryQuery = {}): Promise<HistoryPage> => {
  const page = await call<Schemas['HistoryPage']>(
    api.GET('/v1/repos/{owner}/{name}/history', {
      params: {
        path: r,
        query: {
          path: blank(q.path),
          order: q.path ? 'newest' : undefined,
          filter: blank(q.filter),
          before: blank(q.before),
          ref: blank(q.ref),
          limit: q.limit,
          author: q.author ? [q.author] : undefined,
          since: blank(q.since),
        },
      },
    }),
  )
  return { ...page, revisions: shownAll(page.revisions, page.commits) }
}

/** Whole messages of commits (the listings carry subjects only), 100 ids to a request. */
export const fetchCommitMessages = async (r: RepoRef, ids: string[]) => {
  const unique = [...new Set(ids)]
  const out = new Map<string, string>()
  for (let at = 0; at < unique.length; at += 100) {
    const rows = await call<Schemas['CommitMessage'][]>(
      api.GET('/v1/repos/{owner}/{name}/commits/messages', {
        params: { path: r, query: { ids: unique.slice(at, at + 100).join(',') } },
      }),
    )
    for (const row of rows) out.set(row.id, row.message)
  }
  return out
}

export const historyAuthors = (r: RepoRef, on?: string) =>
  call<Schemas['HistoryAuthors']>(
    api.GET('/v1/repos/{owner}/{name}/history/authors', {
      params: { path: r, query: { ref: blank(on) } },
    }),
  )

/** The default branch's commits, newest first. */
export const listCommits = async (
  r: RepoRef,
  query: Before & { since?: string } = {},
): Promise<CommitPage> => {
  const page = await call<Schemas['CommitPage']>(
    api.GET('/v1/repos/{owner}/{name}/commits', { params: { path: r, query } }),
  )
  return { ...page, commits: page.commits.map(shownCommit) }
}

const atCommit = (r: RepoRef, commit: string) => ({ params: { path: { ...r, commit } } })

export const getCommit = async (r: RepoRef, commit: string): Promise<ServerCommit> =>
  shownCommit(
    await call<Schemas['Commit']>(
      api.GET('/v1/repos/{owner}/{name}/commits/{commit}', atCommit(r, commit)),
    ),
  )

export const commitDiff = (r: RepoRef, commit: string) =>
  callNamed<Schemas['CommitDiff']>(
    api.GET('/v1/repos/{owner}/{name}/commits/{commit}/diff', atCommit(r, commit)),
  )

export const listAudit = (r: RepoRef, f: Partial<AuditFilter>, before?: number) =>
  call<AuditPage>(
    api.GET('/v1/repos/{owner}/{name}/audit', {
      params: {
        path: r,
        query: { path: blank(f.path), actor: blank(f.actor), action: blank(f.action), before },
      },
    }),
  )

export const listMembers = (r: RepoRef, query: After = {}) =>
  call<Schemas['MemberPage']>(
    api.GET('/v1/repos/{owner}/{name}/members', { params: { path: r, query } }),
  )

export const allMembers = (r: RepoRef): Promise<Member[]> =>
  everyPage(
    (after) => listMembers(r, { after }),
    (p) => p.members,
  )

export const setMember = (r: RepoRef, user: string, role: string) =>
  call<void>(
    api.PUT('/v1/repos/{owner}/{name}/members/{user}', {
      params: { path: { ...r, user } },
      body: { role: role as Role },
    }),
  )

export const addUser = (r: RepoRef, u: NewUser) =>
  call<Registered>(
    api.POST('/v1/repos/{owner}/{name}/users', { ...at(r), body: { ...u, role: u.role as Role } }),
  )

/** The role every member of the owning organization holds; null for none. */
export const getBaseRole = async (r: RepoRef) =>
  (await call<Schemas['RepoBaseRole']>(api.GET('/v1/repos/{owner}/{name}/base-role', at(r))))
    .role ?? null

export const setBaseRole = async (r: RepoRef, role: string | null) =>
  (
    await call<Schemas['RepoBaseRole']>(
      api.PUT('/v1/repos/{owner}/{name}/base-role', {
        ...at(r),
        body: { role: role as Role | null },
      }),
    )
  ).role ?? null

export const listRoles = (r: RepoRef) =>
  call<RoleGrant[]>(api.GET('/v1/repos/{owner}/{name}/roles', at(r)))

export const setRole = (r: RepoRef, role: string, permissions: string[]) =>
  call<void>(
    api.PUT('/v1/repos/{owner}/{name}/roles/{role}', {
      params: { path: { ...r, role } },
      body: { permissions },
    }),
  )

export const listInvites = (r: RepoRef) =>
  call<InviteInfo[]>(api.GET('/v1/repos/{owner}/{name}/invites', at(r)))

export const createInvite = (r: RepoRef, role: string, hours: number) =>
  call<{ code: string; info: InviteInfo }>(
    api.POST('/v1/repos/{owner}/{name}/invites', { ...at(r), body: { role: role as Role, hours } }),
  )

export const revokeInvite = (r: RepoRef, id: string) =>
  call<void>(
    api.DELETE('/v1/repos/{owner}/{name}/invites/{id}', { params: { path: { ...r, id } } }),
  )

/** Makes the content of an earlier revision the new head of `path` on `branch` (the default when omitted). */
export const restoreRevision = (
  r: RepoRef,
  req: { path: string; revision: number; head: number; branch?: string },
) =>
  call<Schemas['Revision']>(
    api.POST('/v1/repos/{owner}/{name}/restore', {
      ...at(r),
      body: {
        path: req.path,
        revision: req.revision,
        base_revision: req.head,
        confirm: `${req.path}@r${req.head}`,
        ...(req.branch ? { branch: req.branch } : {}),
      },
    }),
  )
