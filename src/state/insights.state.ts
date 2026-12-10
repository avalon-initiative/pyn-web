import type { CommitPage, ServerCommit } from '../types/repo.types'

export const COMMIT_PAGES = 10

/** Follows `next_before` for at most `COMMIT_PAGES` pages; `truncated` says older commits were left out. */
export async function readCommitWindow(page: (before?: string) => Promise<CommitPage>) {
  const commits: ServerCommit[] = []
  let before: string | undefined
  for (let n = 0; n < COMMIT_PAGES; n++) {
    const p = await page(before)
    commits.push(...p.commits)
    before = p.next_before ?? undefined
    if (!before) break
  }
  return { commits, truncated: !!before }
}
