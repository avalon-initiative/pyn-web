import {
  type RepoRef,
  matchesPullQuery,
  parsePullQuery,
  pullCounts,
  type PullCommit,
  type PullEvent,
  type PullRequest,
  type PullRequestSummary,
  type PullThread,
} from '@avalon-initiative/pyn-common-ui'
import type {
  ServerPull,
  ServerRepoDiff,
  ServerPullCommit,
  ServerPullEvent,
  ServerPullSummary,
  ServerPullThread,
} from '../types/pull.types'
import { commitPath } from './commit.state'
import { canWrite } from './freeze.state'

export type PullStatus = 'open' | 'closed'
export const PULL_PAGE_SIZE = 25

// A list row carries no review state, and changes are counted only on the single pull request.
export const toPullSummary = (p: ServerPullSummary, href?: string): PullRequestSummary => ({
  number: p.number,
  title: p.title,
  state: p.state,
  draft: p.draft,
  author: p.author,
  base: p.base,
  head: p.head,
  opened_at: p.opened_at,
  closed_at: p.closed_at,
  merged_at: p.merged_at,
  merged_by: p.merged_by,
  comments: p.comments,
  review: 'none',
  additions: 0,
  deletions: 0,
  href,
})

export const toPull = (p: ServerPull): PullRequest => ({
  ...toPullSummary(p),
  head_commit: p.head_commit ?? undefined,
  additions: p.additions,
  deletions: p.deletions,
  body: p.body,
  commits: p.commits,
  changed_files: p.changed_files,
  outcome: p.outcome ?? undefined,
  conflicts: p.conflicts?.map((c) => ({ ...c, mode: c.mode ?? undefined })),
  locks: p.locks,
  participants: p.participants,
  reviews: p.review,
})

/** With `repo`, each row links to its commit page. */
export const toPullCommit = (c: ServerPullCommit, repo?: RepoRef): PullCommit => ({
  id: c.id,
  href: repo ? commitPath(repo, c.id) : undefined,
  message: c.message,
  author: c.author,
  committed_at: c.committed_at,
  verification: (c as ServerPullCommit & Pick<PullCommit, 'verification'>).verification,
})

type ShownEvent = ServerPullEvent & { kind: PullEvent['kind'] }

// Assignment events are only sent when asked for, and a newer server may add kinds.
const isShown = (e: ServerPullEvent): e is ShownEvent =>
  !['assigned', 'unassigned', 'unknown'].includes(e.kind)

export const toPullEvents = (batch: ServerPullEvent[]): PullEvent[] =>
  batch.filter(isShown).map(toPullEvent)

export const toPullEvent = (e: ShownEvent): PullEvent => ({
  id: e.id,
  kind: e.kind,
  actor: e.actor,
  at: e.at,
  body: e.body ?? undefined,
  review_state: e.review_state,
  review: e.review,
  subject: e.subject,
})

export const toThread = (t: ServerPullThread): PullThread => t

/** The list tab a search selects: `is:closed` and `is:merged` pick Closed, anything else Open. */
export function pullStatus(query: string): PullStatus {
  const is = parsePullQuery(query).is
  return is === 'closed' || is === 'merged' ? 'closed' : 'open'
}

const withoutStatus = (query: string) =>
  query
    .trim()
    .split(/\s+/)
    .filter((w) => w && !/^is:(open|closed|merged)$/i.test(w))
    .join(' ')

/** The search with its `is:` qualifier set to the tab. */
export const withPullStatus = (query: string, status: PullStatus): string =>
  `is:${status} ${withoutStatus(query)}`.trim()

/** The rows the search and tab show, and the tab counts for the search without its `is:`. */
export function pullListView(all: PullRequestSummary[], query: string) {
  const status = pullStatus(query)
  const bare = withoutStatus(query)
  const counts = pullCounts(all.filter((p) => matchesPullQuery(p, bare)))
  const rows = all.filter(
    (p) =>
      matchesPullQuery(p, query) && (status === 'open' ? p.state === 'open' : p.state !== 'open'),
  )
  return { status, counts, rows }
}

/** What the viewer may do; merge needs checkin, manage the author or checkin, comment a signed-in reader,
 * force unlock the force_unlock permission. */
export function pullAbilities(
  permissions: string[],
  me: string,
  author: string | undefined,
  frozen: boolean,
) {
  const checkin = permissions.includes('checkin')
  const isAuthor = !!me && me === author
  const canComment = canWrite(!!me && permissions.includes('read'), frozen)
  return {
    canMerge: canWrite(checkin, frozen),
    canManage: canWrite(checkin || isAuthor, frozen),
    canForceUnlock: canWrite(permissions.includes('force_unlock'), frozen),
    canComment,
    canApprove: canComment && checkin && !isAuthor,
    approveNote: isAuthor
      ? 'Authors cannot approve or request changes on their own pull request.'
      : checkin
        ? undefined
        : 'Approving or requesting changes needs the checkin permission.',
    canDismiss: canWrite(permissions.includes('manage_roles'), frozen),
    canRequestReviewers: canWrite(checkin || isAuthor, frozen),
    canResolveAny: canWrite(checkin || isAuthor, frozen),
  }
}

/** Who may be asked to review: members whose role grants checkin, other than the author. */
export function reviewerCandidates(
  members: { user: string; role: string }[],
  roles: { role: string; permissions: string[] }[],
  author: string,
): string[] {
  const reviewing = new Set(
    roles.filter((r) => r.permissions.includes('checkin')).map((r) => r.role),
  )
  return members
    .filter((m) => m.user !== author && reviewing.has(m.role))
    .map((m) => m.user)
    .sort()
}

/** The size of a comparison, for the summary above the create form. */
export const diffCounts = (d: ServerRepoDiff) => ({
  files: d.files.length,
  additions: d.files.reduce((n, f) => n + f.additions, 0),
  deletions: d.files.reduce((n, f) => n + f.deletions, 0),
  truncated: d.truncated,
})
