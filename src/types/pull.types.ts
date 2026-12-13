import type { AgentNamed } from '../api/lock-agents'
import type { Schemas } from '../api/schema'

export type ServerPullSummary = Schemas['PullRequestSummary']
export type ServerPull = AgentNamed<Schemas['PullRequest']>
export type ServerPullPage = Schemas['PullRequestPage']
export type ServerPullCommit = Schemas['PullCommit']
export type ServerPullEvent = Schemas['PullEvent']
export type ServerRepoDiff = AgentNamed<Schemas['RepoDiff']>
export type ServerDiffFile = AgentNamed<Schemas['DiffFile']>
export type ServerDiffHunk = Schemas['DiffHunk']
export type ServerDiffLine = Schemas['DiffLine']
export type FileLines = Schemas['FileLines']
export type NewPull = Schemas['CreatePullRequest']
export type PullUpdate = Schemas['UpdatePullRequest']
export type PullMerge = Schemas['MergePullRequest']
export type PullComment = Schemas['CommentPullRequest']
export type ServerPullReview = Schemas['PullReview']
export type ServerReviewRequest = Schemas['PullReviewRequest']
export type ServerReviewerCandidates = Schemas['PullReviewerCandidates']
export type ServerPullThread = Schemas['PullThread']
export type ServerThreadComment = Schemas['PullThreadComment']
export type ReviewRule = Schemas['PullReviewRule']
export type SubmitReview = Schemas['SubmitPullReview']
export type NewThread = Schemas['CreatePullThread']

export interface PullListQuery {
  state?: Schemas['PullRequestState']
  base?: string
  head?: string
  author?: string
  before?: number
  limit?: number
}

export interface DiffQuery {
  base?: string
  head: string
  merge_base?: boolean
}
