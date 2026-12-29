import type { ComputedRef, InjectionKey, Ref } from 'vue'
import type { AccountDeletionStatus } from '../api/account-deletion'
import type { PynBranchCompare, RepoRef } from '@avalon-initiative/pyn-common-ui'
import type {
  BranchSummary,
  CommandItem,
  LockInfo,
  OrgInfo,
  RepoSummary,
} from '@avalon-initiative/pyn-common-ui'
import type { RefKind, TagOption } from '@avalon-initiative/pyn-common-ui'
import type { ReadRef, RepoDetails } from '../types/repo.types'
import type { useContributorCommits } from './contributors.state'
import type { summaryCache } from './summary-cache.state'

export interface SessionContext {
  user: Ref<string>
  /** Whether `GET /v1/me` reports a server administrator. */
  admin: Ref<boolean>
  /** Called when the server says the session is gone. */
  expire: () => void
  /** Called when the person ended this browser's session; loads the sign-in page afresh. */
  signedOut?: () => void
  /** Asks a signed-out visitor to sign in; absent where there is no sign-in page. */
  requestSignIn?: () => void
  /** The effective deletion recovery window in days, once the shell has read it. */
  recoveryDays?: Ref<number | undefined>
  /** Called when the account's deletion has just been scheduled. */
  scheduled?: (status: AccountDeletionStatus) => void
}

export interface RepoContext {
  /** The summary of a branch, kept while the repository stays open. */
  summaries?: ReturnType<typeof summaryCache<RepoSummary>>
  target: ComputedRef<RepoRef>
  repo: Ref<RepoDetails | null>
  permissions: Ref<string[]>
  /** The owning organization; null for a user-owned repository. */
  org: Ref<OrgInfo | null>
  /** Whether the owner is frozen: writes are refused. */
  frozen: Ref<boolean>
  /** Some of the live locks, for the strip and the viewer's usage; null until first read. */
  locks: Ref<LockInfo[] | null>
  /** How many live locks the repository has, undefined until it is read. */
  lockCount: Ref<number | undefined>
  /** Rereads the lock count and the strip's locks after one was taken or released. */
  reloadLocks?: () => Promise<void>
  /** Every branch, newest first; ahead and behind only for the branch being compared. */
  branches: ComputedRef<BranchSummary[]>
  branchesLoading?: Ref<boolean>
  branchesError?: Ref<string>
  /** Switches the page to a branch or a tag through the address. */
  selectBranch?: (name: string, kind?: RefKind) => unknown
  /** What the file views read at, from their last response; a tag or commit is read-only. */
  viewing?: {
    kind: ComputedRef<RefKind | undefined>
    onBranch: ComputedRef<boolean>
    see: (r: ReadRef | undefined) => void
    /** Reports `ref_not_found` to the repository page; false for any other error. */
    fail: (e: unknown) => boolean
  }
  /** Rereads the branch list, e.g. after one was created, renamed or deleted. */
  reloadBranches?: () => Promise<void>
  tags?: ComputedRef<TagOption[]>
  tagsLoading?: Ref<boolean>
  tagsError?: Ref<string>
  /** The tags page. */
  tagsHref?: ComputedRef<string>
  reloadTags?: () => Promise<void>
  /** False on a server without issues; undefined until the open count is read. */
  issuesSupported?: Ref<boolean | undefined>
  /** Rereads the open issue count after an issue was opened, closed or reopened. */
  reloadIssues?: () => Promise<void>
  /** Rereads the open pull request count after a pull request opened, merged, closed or reopened. */
  reloadPulls?: () => Promise<void>
  /** The branch comparison; the landing page places it under its toolbar, other pages above their content. */
  compare?: {
    props: ComputedRef<Omit<InstanceType<typeof PynBranchCompare>['$props'], 'onSelect'>>
    show: ComputedRef<boolean>
    open: (path: string) => void
  }
  /** The repository's star count, undefined until it is read. */
  starCount?: ComputedRef<number | undefined>
  /** How many accounts watch the repository, undefined until it is read. */
  watcherCount?: ComputedRef<number | undefined>
  /** The owner's picture, which stands in for a missing icon; null until read or without one. */
  ownerAvatar?: Readonly<Ref<string | null>>
  reload: () => Promise<void>
  /** The default branch's recent commits, for the Code page's Contributors. */
  contributors?: ReturnType<typeof useContributorCommits>
}

/** Opens the command palette, optionally with text typed in, or as a finder over loaded files. */
export const paletteKey: InjectionKey<{
  show: (initial?: string) => void
  showFiles: (load: () => Promise<CommandItem[]>) => unknown
}> = Symbol('palette')
export const sessionKey: InjectionKey<SessionContext> = Symbol('session')
export const repoKey: InjectionKey<RepoContext> = Symbol('repo')

export interface OrgContext {
  name: ComputedRef<string>
  /** Null while loading, and when the name is not an organization. */
  org: Ref<OrgInfo | null>
  frozen: Ref<boolean>
  reload: () => Promise<void>
}

export const orgKey: InjectionKey<OrgContext> = Symbol('org')
