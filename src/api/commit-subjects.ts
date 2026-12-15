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
