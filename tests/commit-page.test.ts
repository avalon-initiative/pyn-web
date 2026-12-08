import {
  PynCommitHeader,
  PynDiffView,
  PynPageNotFound,
  PynViewNotice,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { commitPath } from '../src/state/commit.state'
import { repoKey } from '../src/state/context.state'
import RepoCommitView from '../src/views/RepoCommitView.vue'
import { stubFetch } from './helpers/http'

const id = 'a1b2c3d4e5'.repeat(4)
const parent = 'p'.repeat(40)
const person = { name: 'alice', email: 'alice@example.com', offset_minutes: 0 }
const commit = (extra: object = {}) => ({
  id,
  parents: [parent],
  tree: 't'.repeat(40),
  author: person,
  committer: person,
  created_at: '2026-11-30T10:00:00Z',
  message: 'Fix the loader\n\nLonger explanation.',
  revisions: [],
  ...extra,
})
const diffFile = {
  path: 'src/a.rs',
  status: 'modified',
  additions: 1,
  deletions: 0,
  binary: false,
  too_large: false,
  mode: 'shared',
  file_mode: '100644',
  hunks: [
    {
      header: '@@ -1,1 +1,2 @@',
      old_start: 1,
      old_lines: 1,
      new_start: 1,
      new_lines: 2,
      lines: [
        { kind: 'context', old_no: 1, new_no: 1, text: 'a' },
        { kind: 'add', new_no: 2, text: 'b' },
      ],
      hidden_before: 0,
      hidden_after: 3,
    },
  ],
}
const diff = (extra: object = {}) => ({
  commit: id,
  parent,
  files: [diffFile],
  truncated: false,
  ...extra,
})

type Reply = (url: string) => { status?: number; body: unknown }

async function mountAt(url: string, reply: Reply) {
  const calls: string[] = []
  stubFetch((u: string) => {
    calls.push(u)
    const { status = 200, body } = reply(u)
    return Promise.resolve(new Response(JSON.stringify(body), { status }))
  })
  const router = makeRouter(createMemoryHistory())
  await router.push(url)
  const w = mount(RepoCommitView, {
    global: {
      plugins: [router],
      provide: { [repoKey as symbol]: { target: ref({ owner: 'acme', name: 'game' }) } },
    },
  })
  await flushPromises()
  return { w, calls, router }
}

const ok: Reply = (u) => ({
  body: u.includes('/diff')
    ? diff()
    : u.includes('/lines?')
      ? { path: 'src/a.rs', commit: id, revision: 1, total: 5, start: 3, lines: ['c', 'd', 'e'] }
      : commit(),
})

afterEach(() => vi.unstubAllGlobals())

describe('commit page', () => {
  it('routes a full or short hash and rejects other text', async () => {
    const router = makeRouter(createMemoryHistory())
    expect(commitPath({ owner: 'acme', name: 'game' }, id)).toBe(`/acme/game/commit/${id}`)
    expect(router.resolve('/acme/game/commit/a1b2c3d').name).toBe('commit')
    expect(router.resolve(`/acme/game/commit/${id}`).name).toBe('commit')
    expect(router.resolve('/acme/game/commit/main').name).toBe('not-found')
  })

  it('shows the header and the diff against the parent', async () => {
    const { w, calls } = await mountAt('/acme/game/commit/a1b2c3d', ok)
    expect(calls).toEqual([
      '/v1/repos/acme/game/commits/a1b2c3d',
      `/v1/repos/acme/game/commits/${id}/diff`,
    ])
    const header = w.findComponent(PynCommitHeader)
    expect(header.props('commit').id).toBe(id)
    expect(header.props('parentHref')!(parent)).toBe(`/acme/game/commit/${parent}`)
    expect(header.props('browseHref')).toBe(`/acme/game?branch=${id}`)
    const view = w.findComponent(PynDiffView)
    expect(view.props('files')).toHaveLength(1)
    expect(view.props('files')[0]).toMatchObject({ path: 'src/a.rs', status: 'modified' })
    expect(w.findComponent(PynViewNotice).exists()).toBe(false)
  })

  it('loads hidden lines at the commit on expand', async () => {
    const { w, calls } = await mountAt(`/acme/game/commit/${id}`, ok)
    w.findComponent(PynDiffView).vm.$emit('expand', {
      path: 'src/a.rs',
      hunk: 0,
      position: 'after',
    })
    await flushPromises()
    expect(calls.at(-1)).toBe(`/v1/repos/acme/game/lines?path=src%2Fa.rs&rev=${id}&start=3&end=5`)
    const lines = w.findComponent(PynDiffView).props('files')[0]!.hunks[0]!.lines
    expect(lines.map((l) => l.text)).toEqual(['a', 'b', 'c', 'd', 'e'])
  })

  it('warns when the server listed only some of the files', async () => {
    const { w } = await mountAt(`/acme/game/commit/${id}`, (u) => ({
      body: u.includes('/diff') ? diff({ truncated: true }) : commit(),
    }))
    expect(w.findComponent(PynViewNotice).text()).toContain('More files changed')
  })

  it('shows not found for an unknown commit', async () => {
    const { w, calls } = await mountAt('/acme/game/commit/abcd', () => ({
      status: 404,
      body: { code: 'commit_not_found', message: 'no such commit' },
    }))
    expect(w.findComponent(PynPageNotFound).props('backHref')).toBe('/acme/game/history')
    expect(calls).toHaveLength(1)
  })

  it('explains an ambiguous short id', async () => {
    const { w } = await mountAt('/acme/game/commit/abcd', () => ({
      status: 400,
      body: { code: 'ambiguous_commit', message: 'ambiguous' },
    }))
    expect(w.text()).toContain('matches more than one commit')
    expect(w.findComponent(PynCommitHeader).exists()).toBe(false)
  })

  it('keeps the header when the diff fails', async () => {
    const { w } = await mountAt(`/acme/game/commit/${id}`, (u) =>
      u.includes('/diff')
        ? { status: 500, body: { code: 'internal', message: 'boom' } }
        : { body: commit() },
    )
    expect(w.findComponent(PynCommitHeader).exists()).toBe(true)
    expect(w.findComponent(PynDiffView).props('error')).toBe('boom')
  })
})
