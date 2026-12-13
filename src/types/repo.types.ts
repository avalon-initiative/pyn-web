import type { AgentNamed } from '../api/lock-agents'
import type { Schemas } from '../api/schema'

/** A repository as the server reports it, with the About and listing fields the library type leaves out. */
export type RepoDetails = Schemas['RepoInfo']
export type WatchedRepo = Schemas['WatchedRepo']
export type LanguageShare = Schemas['LanguageShare']
export type UpdateRepoRequest = Schemas['UpdateRepoRequest']
export type Branch = Schemas['Branch']
export type ActivePolicy = Schemas['ActivePolicy']
export type BranchComparison = Schemas['BranchComparison']
export type HistoryPage = Schemas['HistoryPage']
export type ServerCommit = Schemas['Commit']
export type CommitPage = Schemas['CommitPage']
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
}

export type AuditPage = Schemas['AuditPage']
