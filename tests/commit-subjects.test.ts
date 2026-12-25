import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchHistory, fetchTree, getCommit } from '../src/api/repos'
import { json, stubFetch } from './helpers/http'

const r = { owner: 'acme', name: 'game' }
const A = 'a'.repeat(40)
const B = 'b'.repeat(40)
const person = { name: 'Bob', email: 'bob@example.com', offset_minutes: 0 }
const ref = { kind: 'branch', name: 'main', commit: A }

const oldRevision = {
  id: 1,
  path: 'a.txt',
  author: 'bob',
  commit: A,
  message: 'Old message',
  created_at: '2026-10-01T09:00:00Z',
  hash_version: 3,
}
const newRevision = {
  id: null,
  path: 'b.txt',
  author: 'bob',
  commit: B,
  hash: null,
  hash_version: null,
}
const subjects = [
  {
    id: B,
    subject: 'New subject',
    subject_truncated: false,
    has_body: true,
    author: person,
    created_at: '2026-12-01T10:00:00Z',
  },
]

afterEach(() => vi.unstubAllGlobals())

describe('revisions read their commit', () => {
  it('fills a history row without its own message and time from commits', async () => {
    stubFetch(() => json({ revisions: [newRevision], commits: subjects, next_cursor: null, ref }))
    const [row] = (await fetchHistory(r)).revisions
    expect(row.message).toBe('New subject')
    expect(row.created_at).toBe('2026-12-01T10:00:00Z')
    expect(row.author).toBe('bob')
  })

  it('keeps the own fields of an older server and revision', async () => {
    stubFetch(() => json({ revisions: [oldRevision], next_cursor: null, ref }))
    const [row] = (await fetchHistory(r)).revisions
    expect(row.message).toBe('Old message')
    expect(row.created_at).toBe('2026-10-01T09:00:00Z')
  })

  it('mixes both shapes in one page', async () => {
    stubFetch(() =>
      json({ revisions: [newRevision, oldRevision], commits: subjects, next_cursor: null, ref }),
    )
    const rows = (await fetchHistory(r)).revisions
    expect(rows.map((x) => x.message)).toEqual(['New subject', 'Old message'])
  })

  it('fills the last change of tree entries', async () => {
    const entry = (name: string, last_change: object) => ({
      name,
      path: name,
      kind: 'file',
      mode: 'shared',
      last_change,
    })
    stubFetch(() =>
      json({
        path: '',
        ref,
        commits: subjects,
        entries: [entry('b.txt', newRevision), entry('a.txt', oldRevision)],
      }),
    )
    const { entries } = await fetchTree(r)
    expect(entries.map((e) => e.last_change?.message)).toEqual(['New subject', 'Old message'])
    expect(entries[0].last_change?.created_at).toBe('2026-12-01T10:00:00Z')
  })

  it('shows a tree entry`s last commit, keeping the revision number', async () => {
    const entry = (name: string, last_commit?: string | null, last_change?: object) => ({
      name,
      path: name,
      kind: 'file',
      mode: 'exclusive',
      last_commit,
      last_change,
    })
    const signed = { ...oldRevision, verification: { state: 'verified' } }
    stubFetch(() =>
      json({
        path: '',
        ref,
        commits: subjects,
        entries: [
          entry('later', B, signed),
          entry('same', A, signed),
          entry('unindexed', null, signed),
          entry('unrevised', B),
          entry('locked', null),
        ],
      }),
    )
    const [later, same, unindexed, unrevised, locked] = (await fetchTree(r)).entries.map(
      (e) => e.last_change,
    )
    expect(later).toMatchObject({ id: 1, commit: A, message: 'New subject', author: 'Bob' })
    expect(later?.created_at).toBe('2026-12-01T10:00:00Z')
    expect(later?.verification).toBeUndefined()
    expect(same).toEqual(signed)
    expect(unindexed).toEqual(signed)
    expect(unrevised).toMatchObject({ id: null, path: 'unrevised', commit: B, author: 'Bob' })
    expect(locked).toBeUndefined()
  })

  it('keeps the revision`s commit as the base after a check-in of unchanged content', async () => {
    const last_change = { ...newRevision, id: 3 }
    const entry = { name: 'b.txt', path: 'b.txt', kind: 'file', last_commit: A, last_change }
    const older = { ...subjects[0], id: A, subject: 'Older subject' }
    stubFetch(() => json({ path: '', ref, commits: [...subjects, older], entries: [entry] }))
    const [row] = (await fetchTree(r)).entries
    expect(row.last_change).toMatchObject({ id: 3, commit: B, message: 'Older subject' })
  })

  it('reads a commit answer`s revisions from the commit', async () => {
    stubFetch(() =>
      json({
        id: B,
        message: 'Whole message\n\nBody',
        created_at: '2026-12-01T10:00:00Z',
        author: person,
        committer: person,
        parents: [],
        tree: A,
        revisions: [newRevision],
      }),
    )
    const c = await getCommit(r, B)
    expect(c.revisions[0].message).toBe('Whole message\n\nBody')
    expect(c.revisions[0].created_at).toBe('2026-12-01T10:00:00Z')
  })
})
