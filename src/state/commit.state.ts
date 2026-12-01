import { repoPath } from '@avalon-initiative/pyn-common-ui'
import { ApiError, describeError } from '../api/client'

/** The app route of one commit; a unique abbreviation of the id works too. */
export const commitPath = (r: { owner: string; name: string }, commit: string) =>
  repoPath(r, `commit/${encodeURIComponent(commit)}`)

/** Error text for the commit page; lock actions keep the server's wording for the same code. */
export const describeCommitError = (e: unknown) =>
  e instanceof ApiError && e.code === 'ambiguous_commit'
    ? 'That short commit id matches more than one commit. Use more of the id.'
    : describeError(e)
