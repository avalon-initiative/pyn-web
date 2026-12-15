import type { Schemas } from './schema'

type Revision = Schemas['Revision']
type Subject = Schemas['CommitSubject']

/** A revision with the message and time its commit carries filled in, the form the library takes. */
export type ShownRevision = Omit<Revision, 'message' | 'created_at'> & {
  message: string
  created_at: string
}

/** Version 4 revisions carry no message or time: read them from the listed commit; older ones keep their own. */
export function shown(rev: Revision, commits: Subject[] | undefined): ShownRevision {
  const commit = commits?.find((c) => c.id === rev.commit)
  return {
    ...rev,
    message: rev.message ?? commit?.subject ?? '',
    created_at: rev.created_at ?? commit?.created_at ?? '',
  }
}

export const shownAll = (revs: Revision[], commits: Subject[] | undefined) =>
  revs.map((r) => shown(r, commits))

/** A commit with its revisions' message and time read from the commit itself. */
export const shownCommit = (c: Schemas['Commit']) => ({
  ...c,
  revisions: c.revisions.map((r) => ({
    ...r,
    message: r.message ?? c.message,
    created_at: r.created_at ?? c.created_at,
  })),
})
