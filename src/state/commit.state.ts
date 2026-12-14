import { repoPath, type RepoRef } from '@avalon-initiative/pyn-common-ui'
import { ApiError } from '../api/client'
import { describeError } from './error.state'

/** The app route of one commit; a unique abbreviation of the id works too. */
export const commitPath = (r: RepoRef, commit: string) =>
  repoPath(r, `commit/${encodeURIComponent(commit)}`)

/** Error text for the commit page; lock actions keep the server's wording for the same code. */
export const describeCommitError = (e: unknown) =>
  e instanceof ApiError && e.code === 'ambiguous_commit'
    ? 'That short commit id matches more than one commit. Use more of the id.'
    : describeError(e)
