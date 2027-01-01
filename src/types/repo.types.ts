import type { AgentNamed } from '../api/lock-agents'
import type { LastChange, ShownRevision } from '../api/commit-subjects'
import type { Schemas } from '../api/schema'

/** A repository as the server reports it, with the About and listing fields the library type leaves out. */
export type RepoDetails = Schemas['RepoInfo']
export type WatchedRepo = Schemas['WatchedRepo']
export type LanguageShare = Schemas['LanguageShare']
export type UpdateRepoRequest = Schemas['UpdateRepoRequest']
export type Branch = Schemas['Branch']
export type ActivePolicy = Schemas['ActivePolicy']
export type BranchComparison = Schemas['BranchComparison']
export type HistoryPage = Omit<Schemas['HistoryPage'], 'revisions'> & { revisions: ShownRevision[] }
export type TreeEntry = AgentNamed<
  Omit<Schemas['TreeEntry'], 'last_change'> & { last_change?: LastChange | null }
>
export type TreeListing = Omit<AgentNamed<Schemas['TreeListing']>, 'entries'> & {
  entries: TreeEntry[]
}
export type ServerCommit = Omit<Schemas['Commit'], 'revisions'> & { revisions: ShownRevision[] }
export type CommitPage = Omit<Schemas['CommitPage'], 'commits'> & { commits: ServerCommit[] }
export type CommitDiff = AgentNamed<Schemas['CommitDiff']>
export type Tag = Schemas['Tag']
export type ReadRef = Schemas['ReadRef']
export type CreateTagRequest = Schemas['CreateTagRequest']

export interface HistoryQuery {
  path?: string
  filter?: string
  before?: string | null
  /** A branch, tag or commit id. */
  ref?: string
  limit?: number
  author?: string
  since?: string
  /** What `limit` counts; omitted is revisions. */
  unit?: 'commit'
}

export type AuditPage = Schemas['AuditPage']
