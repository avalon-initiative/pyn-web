import { afterEach, describe, expect, it, vi } from 'vitest'
import { everyPage } from '../src/api/paging'
import { listStarred } from '../src/api/profile'
import { listBranches } from '../src/api/repos'

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })

afterEach(() => vi.unstubAllGlobals())

describe('everyPage', () => {
  it('follows next_after to the end and joins the items in order', async () => {
    const page = vi.fn(async (after?: string) =>
      after === 'b' ? { items: [3], next_after: null } : { items: [1, 2], next_after: 'b' },
    )
    expect(await everyPage(page, (p) => p.items)).toEqual([1, 2, 3])
    expect(page.mock.calls).toEqual([[undefined], ['b']])
  })

  it('follows next_before the same way', async () => {
    const page = vi.fn(async (before?: string) =>
      before ? { items: ['old'], next_before: null } : { items: ['new'], next_before: 'c1' },
    )
    expect(await everyPage(page, (p) => p.items)).toEqual(['new', 'old'])
  })

  it('stops when the server repeats a cursor', async () => {
    const page = vi.fn(async (after?: string) =>
      after === 'b' ? { items: [3], next_after: 'b' } : { items: [1], next_after: 'b' },
    )
    expect(await everyPage(page, (p) => p.items)).toEqual([1, 3])
    expect(page).toHaveBeenCalledTimes(2)
  })

  it('stops when the cursors cycle', async () => {
    const page = vi.fn(async (after?: string) => ({
      items: [after ?? '-'],
      next_after: after === 'a' ? 'b' : 'a',
    }))
    expect(await everyPage(page, (p) => p.items)).toEqual(['-', 'a', 'b'])
  })

  it('sends the cursor of each page to the server', async () => {
    const pages = [
      { branches: [{ name: 'main' }], next_after: 'main' },
      { branches: [{ name: 'topic' }], next_after: null },
    ]
    const f = vi.fn(async (_url: string, _init?: RequestInit) => json(pages.shift()))
    vi.stubGlobal('fetch', f)
    const r = { owner: 'acme', name: 'game' }
    const all = await everyPage(
      (after) => listBranches(r, { after }),
      (p) => p.branches,
    )
    expect(all.map((b) => b.name)).toEqual(['main', 'topic'])
    expect(f.mock.calls.map(([url]) => url)).toEqual([
      '/v1/repos/acme/game/branches',
      '/v1/repos/acme/game/branches?after=main',
    ])
  })

  it('passes the before cursor of the starred list', async () => {
    const f = vi.fn(async (_url: string, _init?: RequestInit) =>
      json({ repos: [], next_before: null }),
    )
    vi.stubGlobal('fetch', f)
    await listStarred('alice', { before: 'x', limit: 5 })
    expect(f.mock.calls[0]![0]).toBe('/v1/users/alice/starred?before=x&limit=5')
  })
})
