import type { Schemas } from './schema'

type Revision = Schemas['Revision']
type Subject = Schemas['CommitSubject']

/** A revision with the message and time its commit carries filled in, the form the library takes. */
export type ShownRevision = Omit<Revision, 'message' | 'created_at'> & {
  message: string
  created_at: string
}

/** Version 4 revisions carry no message or time: read them from the listed commit; older ones keep their own. */
export function shown(rev: Revision, commits: Map<string, Subject>): ShownRevision {
  const commit = commits.get(rev.commit)
  return {
    ...rev,
    message: rev.message ?? commit?.subject ?? '',
    created_at: rev.created_at ?? commit?.created_at ?? '',
  }
}

/** A tree entry's last change. A commit that made no revision has no `file_mode`. */
export type LastChange = Pick<ShownRevision, 'id' | 'path' | 'author' | 'message' | 'created_at'> &
  Partial<ShownRevision>

/** The revision when it is the last commit's or none is named; else that commit's text, with the `rN` and no signature.
 *  `commit` stays the revision's: it is the base a lock starts from. */
export function lastChange(
  entry: Pick<Schemas['TreeEntry'], 'path' | 'last_change' | 'last_commit'>,
  commits: Map<string, Subject>,
): LastChange | null | undefined {
  const rev = entry.last_change
  const commit = entry.last_commit ? commits.get(entry.last_commit) : undefined
  if (!commit || rev?.commit === commit.id) return rev && shown(rev, commits)
  return {
    id: rev?.id ?? null,
    path: rev?.path ?? entry.path,
    mode: rev?.mode,
    file_mode: rev?.file_mode,
    commit: rev?.commit ?? commit.id,
    author: commit.author.name,
    message: commit.subject,
    created_at: commit.created_at,
  }
}

type Changed = { last_change?: { commit?: string | null } | null; last_commit?: string | null }

/** The commit a copy of a file is based on: a shared one's last commit, an exclusive one's revision. */
export function baseCommitOf(entry: Changed & { mode: Schemas['TreeMode'] }): string | null {
  const revision = entry.last_change?.commit
  const last = entry.last_commit
  return (entry.mode === 'exclusive' ? (revision ?? last) : (last ?? revision)) ?? null
}

/** Changes when either the revision or the last commit does: what a shown file is cached under. */
export const versionOf = (entry: Changed): string | null =>
  entry.last_change || entry.last_commit
    ? `${entry.last_change?.commit ?? ''}:${entry.last_commit ?? ''}`
    : null

export const subjectsById = (commits: Subject[] | undefined) =>
  new Map((commits ?? []).map((c) => [c.id, c]))

export const shownAll = (revs: Revision[], commits: Subject[] | undefined) => {
  const byId = subjectsById(commits)
  return revs.map((r) => shown(r, byId))
}

/** A commit with its revisions' message and time read from the commit itself. */
export const shownCommit = (c: Schemas['Commit']) => ({
  ...c,
  revisions: c.revisions.map((r) => ({
    ...r,
    message: r.message ?? c.message,
    created_at: r.created_at ?? c.created_at,
  })),
})
