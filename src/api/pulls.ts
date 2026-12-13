import type { RepoRef } from '@avalon-initiative/pyn-common-ui'
import type {
  DiffQuery,
  FileLines,
  NewPull,
  NewThread,
  PullComment,
  PullListQuery,
  PullMerge,
  PullUpdate,
  ServerPullCommit,
  ServerPullEvent,
  ServerPullPage,
  ReviewRule,
  ServerPullReview,
  ServerPullThread,
  ServerReviewRequest,
  ServerReviewerCandidates,
  ServerThreadComment,
  SubmitReview,
} from '../types/pull.types'
import { callNamed } from './lock-agents'
import { api, call } from './http'
import type { Schemas } from './schema'

const at = (r: RepoRef, number: number) => ({ params: { path: { ...r, number } } })

export const listPulls = (r: RepoRef, query: PullListQuery = {}) =>
  call<ServerPullPage>(api.GET('/v1/repos/{owner}/{name}/pulls', { params: { path: r, query } }))

export const createPull = (r: RepoRef, body: NewPull) =>
  callNamed<Schemas['PullRequest']>(
    api.POST('/v1/repos/{owner}/{name}/pulls', { params: { path: r }, body }),
  )

export const getPull = (r: RepoRef, n: number) =>
  callNamed<Schemas['PullRequest']>(api.GET('/v1/repos/{owner}/{name}/pulls/{number}', at(r, n)))

export const updatePull = (r: RepoRef, n: number, body: PullUpdate) =>
  callNamed<Schemas['PullRequest']>(
    api.PATCH('/v1/repos/{owner}/{name}/pulls/{number}', { ...at(r, n), body }),
  )

export const pullCommits = (r: RepoRef, n: number) =>
  call<ServerPullCommit[]>(api.GET('/v1/repos/{owner}/{name}/pulls/{number}/commits', at(r, n)))

export const pullDiff = (r: RepoRef, n: number) =>
  callNamed<Schemas['RepoDiff']>(api.GET('/v1/repos/{owner}/{name}/pulls/{number}/diff', at(r, n)))

export const pullEvents = (r: RepoRef, n: number, after?: string, limit = 100) =>
  call<ServerPullEvent[]>(
    api.GET('/v1/repos/{owner}/{name}/pulls/{number}/events', {
      params: { path: { ...r, number: n }, query: { after, limit } },
    }),
  )

export const commentPull = (r: RepoRef, n: number, body: PullComment) =>
  call<ServerPullEvent>(
    api.POST('/v1/repos/{owner}/{name}/pulls/{number}/comments', { ...at(r, n), body }),
  )

export const closePull = (r: RepoRef, n: number) =>
  callNamed<Schemas['PullRequest']>(
    api.POST('/v1/repos/{owner}/{name}/pulls/{number}/close', at(r, n)),
  )

export const reopenPull = (r: RepoRef, n: number) =>
  callNamed<Schemas['PullRequest']>(
    api.POST('/v1/repos/{owner}/{name}/pulls/{number}/reopen', at(r, n)),
  )

export const mergePull = (r: RepoRef, n: number, body: PullMerge) =>
  callNamed<Schemas['PullRequest']>(
    api.POST('/v1/repos/{owner}/{name}/pulls/{number}/merge', { ...at(r, n), body }),
  )

export const compareDiff = (r: RepoRef, query: DiffQuery) =>
  callNamed<Schemas['RepoDiff']>(
    api.GET('/v1/repos/{owner}/{name}/diff', { params: { path: r, query } }),
  )

export const fileLines = (r: RepoRef, path: string, rev: string, start: number, end: number) =>
  call<FileLines>(
    api.GET('/v1/repos/{owner}/{name}/lines', {
      params: { path: r, query: { path, rev, start, end } },
    }),
  )

export const submitReview = (r: RepoRef, n: number, body: SubmitReview) =>
  call<ServerPullReview>(
    api.POST('/v1/repos/{owner}/{name}/pulls/{number}/reviews', { ...at(r, n), body }),
  )

export const dismissReview = (r: RepoRef, n: number, review: number, message: string) =>
  call<ServerPullReview>(
    api.POST('/v1/repos/{owner}/{name}/pulls/{number}/reviews/{review}/dismiss', {
      params: { path: { ...r, number: n, review } },
      body: { message },
    }),
  )

/** One page of the accounts that can be asked to review; a server before this route answers 404. */
export const findReviewers = (r: RepoRef, n: number, query: { q?: string; after?: string } = {}) =>
  call<ServerReviewerCandidates>(
    api.GET('/v1/repos/{owner}/{name}/pulls/{number}/reviewer-candidates', {
      params: { path: { ...r, number: n }, query },
    }),
  )

export const requestReviewers = (r: RepoRef, n: number, reviewers: string[]) =>
  call<ServerReviewRequest[]>(
    api.POST('/v1/repos/{owner}/{name}/pulls/{number}/reviewers', {
      ...at(r, n),
      body: { reviewers },
    }),
  )

export const removeReviewer = (r: RepoRef, n: number, reviewer: string) =>
  call<ServerReviewRequest[]>(
    api.DELETE('/v1/repos/{owner}/{name}/pulls/{number}/reviewers/{reviewer}', {
      params: { path: { ...r, number: n, reviewer } },
    }),
  )

export const listThreads = (r: RepoRef, n: number) =>
  call<ServerPullThread[]>(api.GET('/v1/repos/{owner}/{name}/pulls/{number}/threads', at(r, n)))

export const createThread = (r: RepoRef, n: number, body: NewThread) =>
  call<ServerPullThread>(
    api.POST('/v1/repos/{owner}/{name}/pulls/{number}/threads', { ...at(r, n), body }),
  )

const threadAt = (r: RepoRef, n: number, thread: number) => ({
  params: { path: { ...r, number: n, thread } },
})

export const replyThread = (r: RepoRef, n: number, thread: number, body: string) =>
  call<ServerThreadComment>(
    api.POST('/v1/repos/{owner}/{name}/pulls/{number}/threads/{thread}/replies', {
      ...threadAt(r, n, thread),
      body: { body },
    }),
  )

export const resolveThread = (r: RepoRef, n: number, thread: number) =>
  call<ServerPullThread>(
    api.POST(
      '/v1/repos/{owner}/{name}/pulls/{number}/threads/{thread}/resolve',
      threadAt(r, n, thread),
    ),
  )

export const unresolveThread = (r: RepoRef, n: number, thread: number) =>
  call<ServerPullThread>(
    api.POST(
      '/v1/repos/{owner}/{name}/pulls/{number}/threads/{thread}/unresolve',
      threadAt(r, n, thread),
    ),
  )

export const getReviewRule = (r: RepoRef) =>
  call<ReviewRule>(api.GET('/v1/repos/{owner}/{name}/review-rule', { params: { path: r } }))

export const setReviewRule = (r: RepoRef, body: ReviewRule) =>
  call<ReviewRule>(api.PUT('/v1/repos/{owner}/{name}/review-rule', { params: { path: r }, body }))
