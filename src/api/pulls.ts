import type {
  DiffQuery,
  FileLines,
  NewPull,
  NewThread,
  PullComment,
  PullListQuery,
  PullMerge,
  PullUpdate,
  ServerPull,
  ServerPullCommit,
  ServerPullEvent,
  ServerPullPage,
  ServerRepoDiff,
  ReviewRule,
  ServerPullReview,
  ServerPullThread,
  ServerReviewRequest,
  ServerThreadComment,
  SubmitReview,
} from '../types/pull.types'
import { api, call } from './http'

type Repo = { owner: string; name: string }

const at = (r: Repo, number: number) => ({ params: { path: { ...r, number } } })

export const listPulls = (r: Repo, query: PullListQuery = {}) =>
  call<ServerPullPage>(api.GET('/v1/repos/{owner}/{name}/pulls', { params: { path: r, query } }))

export const createPull = (r: Repo, body: NewPull) =>
  call<ServerPull>(api.POST('/v1/repos/{owner}/{name}/pulls', { params: { path: r }, body }))

export const getPull = (r: Repo, n: number) =>
  call<ServerPull>(api.GET('/v1/repos/{owner}/{name}/pulls/{number}', at(r, n)))

export const updatePull = (r: Repo, n: number, body: PullUpdate) =>
  call<ServerPull>(api.PATCH('/v1/repos/{owner}/{name}/pulls/{number}', { ...at(r, n), body }))

export const pullCommits = (r: Repo, n: number) =>
  call<ServerPullCommit[]>(api.GET('/v1/repos/{owner}/{name}/pulls/{number}/commits', at(r, n)))

export const pullDiff = (r: Repo, n: number) =>
  call<ServerRepoDiff>(api.GET('/v1/repos/{owner}/{name}/pulls/{number}/diff', at(r, n)))

export const pullEvents = (r: Repo, n: number, after?: string, limit = 100) =>
  call<ServerPullEvent[]>(
    api.GET('/v1/repos/{owner}/{name}/pulls/{number}/events', {
      params: { path: { ...r, number: n }, query: { after, limit } },
    }),
  )

export const commentPull = (r: Repo, n: number, body: PullComment) =>
  call<ServerPullEvent>(
    api.POST('/v1/repos/{owner}/{name}/pulls/{number}/comments', { ...at(r, n), body }),
  )

export const closePull = (r: Repo, n: number) =>
  call<ServerPull>(api.POST('/v1/repos/{owner}/{name}/pulls/{number}/close', at(r, n)))

export const reopenPull = (r: Repo, n: number) =>
  call<ServerPull>(api.POST('/v1/repos/{owner}/{name}/pulls/{number}/reopen', at(r, n)))

export const mergePull = (r: Repo, n: number, body: PullMerge) =>
  call<ServerPull>(api.POST('/v1/repos/{owner}/{name}/pulls/{number}/merge', { ...at(r, n), body }))

export const compareDiff = (r: Repo, query: DiffQuery) =>
  call<ServerRepoDiff>(api.GET('/v1/repos/{owner}/{name}/diff', { params: { path: r, query } }))

export const fileLines = (r: Repo, path: string, rev: string, start: number, end: number) =>
  call<FileLines>(
    api.GET('/v1/repos/{owner}/{name}/lines', {
      params: { path: r, query: { path, rev, start, end } },
    }),
  )

export const submitReview = (r: Repo, n: number, body: SubmitReview) =>
  call<ServerPullReview>(
    api.POST('/v1/repos/{owner}/{name}/pulls/{number}/reviews', { ...at(r, n), body }),
  )

export const dismissReview = (r: Repo, n: number, review: number, message: string) =>
  call<ServerPullReview>(
    api.POST('/v1/repos/{owner}/{name}/pulls/{number}/reviews/{review}/dismiss', {
      params: { path: { ...r, number: n, review } },
      body: { message },
    }),
  )

export const requestReviewers = (r: Repo, n: number, reviewers: string[]) =>
  call<ServerReviewRequest[]>(
    api.POST('/v1/repos/{owner}/{name}/pulls/{number}/reviewers', {
      ...at(r, n),
      body: { reviewers },
    }),
  )

export const removeReviewer = (r: Repo, n: number, reviewer: string) =>
  call<ServerReviewRequest[]>(
    api.DELETE('/v1/repos/{owner}/{name}/pulls/{number}/reviewers/{reviewer}', {
      params: { path: { ...r, number: n, reviewer } },
    }),
  )

export const listThreads = (r: Repo, n: number) =>
  call<ServerPullThread[]>(api.GET('/v1/repos/{owner}/{name}/pulls/{number}/threads', at(r, n)))

export const createThread = (r: Repo, n: number, body: NewThread) =>
  call<ServerPullThread>(
    api.POST('/v1/repos/{owner}/{name}/pulls/{number}/threads', { ...at(r, n), body }),
  )

const threadAt = (r: Repo, n: number, thread: number) => ({
  params: { path: { ...r, number: n, thread } },
})

export const replyThread = (r: Repo, n: number, thread: number, body: string) =>
  call<ServerThreadComment>(
    api.POST('/v1/repos/{owner}/{name}/pulls/{number}/threads/{thread}/replies', {
      ...threadAt(r, n, thread),
      body: { body },
    }),
  )

export const resolveThread = (r: Repo, n: number, thread: number) =>
  call<ServerPullThread>(
    api.POST(
      '/v1/repos/{owner}/{name}/pulls/{number}/threads/{thread}/resolve',
      threadAt(r, n, thread),
    ),
  )

export const unresolveThread = (r: Repo, n: number, thread: number) =>
  call<ServerPullThread>(
    api.POST(
      '/v1/repos/{owner}/{name}/pulls/{number}/threads/{thread}/unresolve',
      threadAt(r, n, thread),
    ),
  )

export const getReviewRule = (r: Repo) =>
  call<ReviewRule>(api.GET('/v1/repos/{owner}/{name}/review-rule', { params: { path: r } }))

export const setReviewRule = (r: Repo, body: ReviewRule) =>
  call<ReviewRule>(api.PUT('/v1/repos/{owner}/{name}/review-rule', { params: { path: r }, body }))
