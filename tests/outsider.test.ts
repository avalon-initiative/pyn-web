import {
  PynFileView,
  PynLocksPage,
  PynRepoLanding,
  PynRepoShell,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { fileEntry } from './fixtures/file-data'
import { onMain, rootEntries } from './fixtures/landing-data'

// What pyn#1643 sends a caller with no role in a public repository: no holder, no times, no actor.
const bare = (path: string) => ({ path })
const locked = { ...fileEntry, mode: 'exclusive' as const, lock: bare(fileEntry.path) }
const repo = {
  id: 'ann-a',
  owner_id: 'ann',
  owner: 'ann',
  name: 'a',
  visibility: 'public',
  lease_hours: 8,
  max_locks_per_user: 10,
  max_locks_set_by_policy: false,
  created_at: '2026-10-01T09:00:00Z',
  links: [],
}
const summary = {
  ref: onMain,
  default_branch: 'main',
  branch_count: 1,
  files: 2,
  exclusive_files: 1,
  shared_files: 1,
  updated_at: '2026-10-08T10:00:00Z',
  locks: [bare(fileEntry.path)],
  activity: [{ id: 9, at: '2026-10-08T10:00:00Z', action: 'checkout', path: fileEntry.path }],
}
const refuse = (status: number, code: string) =>
  Response.json({ code, message: 'x' }, { status, headers: {} })

function stub() {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const path = url.split('?')[0]
      if (path === '/v1/setup') return Response.json({ initialised: true, access_mode: 'public' })
      if (path === '/v1/session') return refuse(401, 'unauthenticated')
      if (path === '/v1/repos/ann/a') return Response.json(repo)
      if (path.endsWith('/locks'))
        return Response.json({ locks: [bare(fileEntry.path), bare('b.umap')], next_after: null })
      if (path.endsWith('/branches')) return Response.json({ branches: [], next_after: null })
      if (path.endsWith('/summary')) return Response.json(summary)
      if (path.endsWith('/tree')) {
        const folder = new URL(url, 'http://x').searchParams.get('path') ?? ''
        const entries = folder ? [locked] : [...rootEntries, locked]
        return Response.json({ path: folder, entries, ref: onMain })
      }
      if (path.endsWith('/content')) return new Response('export {}\n')
      if (path.endsWith('/policy')) return Response.json({ paths: [] })
      return refuse(401, 'unauthenticated')
    }),
  )
}

afterEach(() => vi.unstubAllGlobals())

async function open(path: string) {
  stub()
  const router = makeRouter(createMemoryHistory())
  await router.push(path)
  await router.isReady()
  const { default: App } = await import('../src/App.vue')
  const w = mount(App, { global: { plugins: [router] } })
  await flushPromises()
  await flushPromises()
  return w
}

const noBrokenValues = (text: string) => {
  expect(text).not.toMatch(/NaN|Invalid Date|undefined|null|Locked by\s*,/)
  expect(text).not.toMatch(/expired|left\b/i)
}

describe('a public repository seen by an outsider', () => {
  it('lists locks without holders or lease times', async () => {
    const w = await open('/ann/a/locks')
    const page = w.findComponent(PynLocksPage)
    expect(page.props('locks')).toEqual([bare(fileEntry.path), bare('b.umap')])
    expect(w.findComponent(PynRepoShell).props('lockHolders')).toEqual([])
    expect(page.text()).toContain('b.umap')
    expect(page.text()).toContain('Locked')
    noBrokenValues(page.text())
  })

  it('shows the summary and its activity without names or times', async () => {
    const w = await open('/ann/a')
    const landing = w.findComponent(PynRepoLanding)
    expect(landing.props('summary')).toMatchObject({ locks: summary.locks })
    expect(landing.text()).toContain(`Locked ${fileEntry.path}`)
    noBrokenValues(landing.text())
  })

  it('shows a locked file without a holder or a lease', async () => {
    const w = await open(`/ann/a/blob/${fileEntry.path}`)
    const view = w.findComponent(PynFileView)
    expect(view.props('entry')?.lock).toEqual(bare(fileEntry.path))
    expect(view.text()).toContain('Locked')
    noBrokenValues(view.text())
  })
})
