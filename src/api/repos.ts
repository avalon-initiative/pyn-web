import type { FileRow, LockInfo } from '@avalon-initiative/pyn-common-ui'
import type { FileHead, FilePage, Me, RenewResponse } from '../types/lock.types'
import type { CheckinBody, CheckinResult, PolicyPreview } from '../types/policy.types'
import type { InviteInfo, Member, RoleGrant } from '@avalon-initiative/pyn-common-ui'
import type {
  AuditPage,
  BranchComparison,
  CommitDiff,
  HistoryPage,
  HistoryQuery,
  ServerCommit,
} from '../types/repo.types'
import {
  type AuditFilter,
  type FetchedContent,
  type NewUser,
  type RepoSettings,
  type RepoSummary,
} from '@avalon-initiative/pyn-common-ui'
import type { ActivePolicy, Branch, RepoDetails, UpdateRepoRequest } from '../types/repo.types'
import type { Registered } from '../types/auth.types'
import { ApiError } from './client'
import { api, binaryBody, call } from './http'
import { everyPage } from './paging'
import type { Schemas } from './schema'

type Role = Schemas['Role']

type Repo = { owner: string; name: string }

const at = (r: Repo) => ({ params: { path: r } })
const blank = (v: string | null | undefined) => v || undefined

type After = { after?: string; limit?: number }
type Before = { before?: string; limit?: number }

export const listRepos = (owner?: string, page: After = {}) =>
  call<Schemas['RepoPage']>(
    api.GET('/v1/repos', { params: { query: { owner: blank(owner), ...page } } }),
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

export const getRepo = (r: Repo) => call<RepoDetails>(api.GET('/v1/repos/{owner}/{name}', at(r)))

export const putStar = (r: Repo) =>
  call<Schemas['StarState']>(api.PUT('/v1/repos/{owner}/{name}/star', at(r)))

export const deleteStar = (r: Repo) =>
  call<Schemas['StarState']>(api.DELETE('/v1/repos/{owner}/{name}/star', at(r)))

export const putWatch = (r: Repo, level: Schemas['WatchLevel']) =>
  call<Schemas['WatchState']>(
    api.PUT('/v1/repos/{owner}/{name}/watch', { ...at(r), body: { level } }),
  )

export const deleteWatch = (r: Repo) =>
  call<Schemas['WatchState']>(api.DELETE('/v1/repos/{owner}/{name}/watch', at(r)))

export const listWatching = (query: Before = {}) =>
  call<Schemas['WatchedRepoPage']>(api.GET('/v1/me/watching', { params: { query } }))

export const listForks = (r: Repo, query: After = {}) =>
  call<Schemas['RepoPage']>(
    api.GET('/v1/repos/{owner}/{name}/forks', { params: { path: r, query } }),
  )

export const forkRepo = (r: Repo, body: Schemas['ForkRepoRequest']) =>
  call<RepoDetails>(api.POST('/v1/repos/{owner}/{name}/forks', { ...at(r), body }))

export const updateRepo = (r: Repo, s: UpdateRepoRequest) =>
  call<RepoDetails>(api.PATCH('/v1/repos/{owner}/{name}', { ...at(r), body: s }))

export const uploadRepoIcon = (r: Repo, file: File) =>
  call<RepoDetails>(
    api.PUT('/v1/repos/{owner}/{name}/icon', { ...at(r), ...binaryBody(file, file.type) }),
  )

export const removeRepoIcon = (r: Repo) =>
  call<RepoDetails>(api.DELETE('/v1/repos/{owner}/{name}/icon', at(r)))

export const deleteRepo = (r: Repo) => call<void>(api.DELETE('/v1/repos/{owner}/{name}', at(r)))

export const repoMe = (r: Repo) => call<Me>(api.GET('/v1/repos/{owner}/{name}/me', at(r)))

export const listBranches = (r: Repo, query: After & { filter?: string } = {}) =>
  call<Schemas['BranchPage']>(
    api.GET('/v1/repos/{owner}/{name}/branches', { params: { path: r, query } }),
  )

export const createBranch = (r: Repo, name: string, start?: string) =>
  call<Branch>(api.POST('/v1/repos/{owner}/{name}/branches', { ...at(r), body: { name, start } }))

export const renameBranch = (r: Repo, branch: string, name: string) =>
  call<Branch>(
    api.PATCH('/v1/repos/{owner}/{name}/branches/{branch}', {
      params: { path: { ...r, branch } },
      body: { name },
    }),
  )

export const deleteBranch = (r: Repo, branch: string, force = false) =>
  call<void>(
    api.DELETE('/v1/repos/{owner}/{name}/branches/{branch}', {
      params: { path: { ...r, branch }, query: { force: force || undefined } },
    }),
  )

export const fetchPolicy = (r: Repo, paths: string[] = []) =>
  call<ActivePolicy>(
    api.GET('/v1/repos/{owner}/{name}/policy', { params: { path: r, query: { path: paths } } }),
  )

export const fetchFiles = (r: Repo, on?: string): Promise<FileRow[]> =>
  everyPage(
    (after) =>
      call<FilePage>(
        api.GET('/v1/repos/{owner}/{name}/files', {
          params: { path: r, query: { after, ref: blank(on), limit: 1000 } },
        }),
      ),
    (p) => p.entries,
  )

export const fetchTree = (r: Repo, path = '', on?: string) =>
  call<Schemas['TreeListing']>(
    api.GET('/v1/repos/{owner}/{name}/tree', {
      params: { path: r, query: { path: blank(path), ref: blank(on) } },
    }),
  )

export const fetchSummary = (r: Repo, activity = 6, on?: string) =>
  call<RepoSummary>(
    api.GET('/v1/repos/{owner}/{name}/summary', {
      params: { path: r, query: { activity, ref: blank(on) } },
    }),
  )

/** A plain link to the ZIP of `on` (default branch when omitted); the server names the file. */
export function archiveHref(r: Repo, on?: string): string {
  const q = on ? `?ref=${encodeURIComponent(on)}` : ''
  return `/v1/repos/${encodeURIComponent(r.owner)}/${encodeURIComponent(r.name)}/archive${q}`
}

export const compareBranch = (r: Repo, head: string) =>
  call<BranchComparison>(
    api.GET('/v1/repos/{owner}/{name}/compare', { params: { path: r, query: { head } } }),
  )

/** Reads at most `limit` bytes of a file's head content, then stops the download. */
export async function fetchContent(
  r: Repo,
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

/** The head revision of one path and the commit it belongs to, or null when the branch has none. */
export async function fetchFileHead(r: Repo, path: string): Promise<FileHead | null> {
  const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
  try {
    const listing = await fetchTree(r, folder)
    const last = listing.entries.find((e) => e.path === path)?.last_change
    return last ? { revision: last.id, commit: last.commit } : null
  } catch (e) {
    if (e instanceof ApiError && e.code === 'path_not_found') return null
    throw e
  }
}

/** Uploads the text (as UTF-8) as an object and returns its blob id. */
export async function putObject(r: Repo, text: string): Promise<string> {
  const { content } = await call<{ content: string }>(
    api.PUT('/v1/repos/{owner}/{name}/objects', {
      ...at(r),
      ...binaryBody(new TextEncoder().encode(text), 'application/octet-stream'),
    }),
  )
  return content
}

export const checkin = (r: Repo, body: CheckinBody) =>
  call<CheckinResult>(api.POST('/v1/repos/{owner}/{name}/checkin', { ...at(r), body }))

export const previewPolicy = (r: Repo, content: string) =>
  call<PolicyPreview>(
    api.POST('/v1/repos/{owner}/{name}/policy/preview', { ...at(r), body: { content } }),
  )

export const listLocks = (r: Repo, query: After & { filter?: string; path?: string } = {}) =>
  call<Schemas['LockPage']>(
    api.GET('/v1/repos/{owner}/{name}/locks', { params: { path: r, query } }),
  )

export const listMyLocks = (query: After = {}) =>
  call<Schemas['MyLockPage']>(api.GET('/v1/me/locks', { params: { query } }))

export const myLockSummary = () => call<Schemas['MyLockSummary']>(api.GET('/v1/me/locks/summary'))

export const repoLockSummary = (r: Repo) =>
  call<Schemas['RepoLockSummary']>(api.GET('/v1/repos/{owner}/{name}/locks/summary', at(r)))

/** The live lock on `path`, or null when it is not locked. */
export const lockOn = async (r: Repo, path: string) =>
  (await listLocks(r, { path, limit: 1 })).locks[0] ?? null

/** Locks `path` on `branch` (the default when omitted) for a copy based on `baseCommit`, if any. */
export const checkout = (r: Repo, path: string, baseCommit?: string | null, branch?: string) =>
  call<LockInfo>(
    api.POST('/v1/repos/{owner}/{name}/checkout', {
      ...at(r),
      body: {
        path,
        ...(baseCommit ? { base_commit: baseCommit } : {}),
        ...(branch ? { branch } : {}),
      },
    }),
  )

export const releaseLock = (r: Repo, path: string) =>
  call<void>(api.POST('/v1/repos/{owner}/{name}/release', { ...at(r), body: { path } }))

/** Renews the caller's leases on `paths`; none renews every lock the caller holds in the repository. */
export const renewLocks = (r: Repo, paths: string[]) =>
  call<RenewResponse>(api.POST('/v1/repos/{owner}/{name}/renew', { ...at(r), body: { paths } }))

export const forceUnlock = (r: Repo, path: string, reason: string) =>
  call<LockInfo>(
    api.POST('/v1/repos/{owner}/{name}/force-unlock', { ...at(r), body: { path, reason } }),
  )

export const fetchHistory = (r: Repo, q: HistoryQuery = {}) =>
  call<HistoryPage>(
    api.GET('/v1/repos/{owner}/{name}/history', {
      params: {
        path: r,
        query: {
          path: blank(q.path),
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

export const historyAuthors = (r: Repo, on?: string) =>
  call<Schemas['HistoryAuthors']>(
    api.GET('/v1/repos/{owner}/{name}/history/authors', {
      params: { path: r, query: { ref: blank(on) } },
    }),
  )

const atCommit = (r: Repo, commit: string) => ({ params: { path: { ...r, commit } } })

export const getCommit = (r: Repo, commit: string) =>
  call<ServerCommit>(api.GET('/v1/repos/{owner}/{name}/commits/{commit}', atCommit(r, commit)))

export const commitDiff = (r: Repo, commit: string) =>
  call<CommitDiff>(api.GET('/v1/repos/{owner}/{name}/commits/{commit}/diff', atCommit(r, commit)))

export const listAudit = (r: Repo, f: Partial<AuditFilter>, before?: number) =>
  call<AuditPage>(
    api.GET('/v1/repos/{owner}/{name}/audit', {
      params: {
        path: r,
        query: { path: blank(f.path), actor: blank(f.actor), action: blank(f.action), before },
      },
    }),
  )

export const listMembers = (r: Repo, query: After = {}) =>
  call<Schemas['MemberPage']>(
    api.GET('/v1/repos/{owner}/{name}/members', { params: { path: r, query } }),
  )

export const allMembers = (r: Repo): Promise<Member[]> =>
  everyPage(
    (after) => listMembers(r, { after }),
    (p) => p.members,
  )

export const setMember = (r: Repo, user: string, role: string) =>
  call<void>(
    api.PUT('/v1/repos/{owner}/{name}/members/{user}', {
      params: { path: { ...r, user } },
      body: { role: role as Role },
    }),
  )

export const addUser = (r: Repo, u: NewUser) =>
  call<Registered>(
    api.POST('/v1/repos/{owner}/{name}/users', { ...at(r), body: { ...u, role: u.role as Role } }),
  )

/** The role every member of the owning organization holds; null for none. */
export const getBaseRole = async (r: Repo) =>
  (await call<Schemas['RepoBaseRole']>(api.GET('/v1/repos/{owner}/{name}/base-role', at(r))))
    .role ?? null

export const setBaseRole = async (r: Repo, role: string | null) =>
  (
    await call<Schemas['RepoBaseRole']>(
      api.PUT('/v1/repos/{owner}/{name}/base-role', {
        ...at(r),
        body: { role: role as Role | null },
      }),
    )
  ).role ?? null

export const listRoles = (r: Repo) =>
  call<RoleGrant[]>(api.GET('/v1/repos/{owner}/{name}/roles', at(r)))

export const setRole = (r: Repo, role: string, permissions: string[]) =>
  call<void>(
    api.PUT('/v1/repos/{owner}/{name}/roles/{role}', {
      params: { path: { ...r, role } },
      body: { permissions },
    }),
  )

export const listInvites = (r: Repo) =>
  call<InviteInfo[]>(api.GET('/v1/repos/{owner}/{name}/invites', at(r)))

export const createInvite = (r: Repo, role: string, hours: number) =>
  call<{ code: string; info: InviteInfo }>(
    api.POST('/v1/repos/{owner}/{name}/invites', { ...at(r), body: { role: role as Role, hours } }),
  )

export const revokeInvite = (r: Repo, id: string) =>
  call<void>(
    api.DELETE('/v1/repos/{owner}/{name}/invites/{id}', { params: { path: { ...r, id } } }),
  )
