import { PynAudit, auditTimeLabel, formatDateTime } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { ref } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { repoKey, sessionKey } from '../src/state/context.state'
import RepoAuditView from '../src/views/RepoAuditView.vue'
import RepoHistoryView from '../src/views/RepoHistoryView.vue'
import RepoLocksView from '../src/views/RepoLocksView.vue'
import RepoMembersView from '../src/views/RepoMembersView.vue'

const reply = (body: unknown) => new Response(JSON.stringify(body))
const identity = {
  user: 'alicia',
  display_name: 'Alicia Rivera',
  avatar_url: '/v1/users/alicia/avatar?v=3',
}

async function view(component: object, body: unknown, url: string) {
  vi.stubGlobal(
    'fetch',
    vi.fn((u: string) => Promise.resolve(reply(/\/(invites|roles)$/.test(String(u)) ? [] : body))),
  )
  const router = makeRouter(createMemoryHistory())
  await router.push(url)
  const w = mount(component, {
    global: {
      plugins: [router],
      provide: {
        [sessionKey as symbol]: { user: ref('bob') },
        [repoKey as symbol]: {
          target: ref({ owner: 'alice', name: 'game' }),
          permissions: ref(['read', 'view_audit']),
          org: ref(null),
          frozen: ref(false),
          locks: ref(null),
          branches: ref([]),
        },
      },
    },
  })
  await flushPromises()
  return w
}

afterEach(() => vi.unstubAllGlobals())

describe('current author names', () => {
  it('history shows the current name and the written one', async () => {
    const w = await view(
      RepoHistoryView,
      {
        revisions: [
          {
            id: 1,
            path: 'a.ts',
            author: 'alice',
            author_current: 'alicia',
            content: '0'.repeat(64),
            message: 'm1',
            created_at: '2026-10-08T11:00:00Z',
          },
        ],
        next_cursor: null,
      },
      '/alice/game/history',
    )
    expect(w.text()).toContain('alicia')
    expect(w.text()).toContain('written as alice')
  })

  it('history shows the display name from the public identity', async () => {
    const w = await view(
      RepoHistoryView,
      {
        revisions: [
          {
            id: 1,
            path: 'a.ts',
            author: 'alice',
            author_current: 'alicia',
            author_public: identity,
            content: '0'.repeat(64),
            message: 'm1',
            created_at: '2026-10-08T11:00:00Z',
          },
        ],
        next_cursor: null,
      },
      '/alice/game/history',
    )
    expect(w.text()).toContain('Alicia Rivera')
    expect(w.find('img').attributes('src')).toBe('/v1/users/alicia/avatar?v=3')
  })

  it('audit shows the current actor name', async () => {
    const w = await view(
      RepoAuditView,
      {
        entries: [
          {
            id: 1,
            at: '2026-10-08T11:00:00Z',
            actor: 'alice',
            actor_current: 'alicia',
            hash: 'a'.repeat(64),
            action: 'repo_created',
            detail: 'alice/game',
          },
        ],
        next_before: null,
      },
      '/alice/game/audit',
    )
    expect(w.text()).toContain('alicia')
    expect(w.text()).toContain('written as alice')
  })

  it('audit shows and filters base role changes', async () => {
    const w = await view(
      RepoAuditView,
      {
        entries: [
          {
            id: 1,
            at: '2026-11-29T11:00:00Z',
            actor: 'alice',
            hash: 'a'.repeat(64),
            action: 'base_role_changed',
            detail: 'base role: none -> reader',
          },
        ],
        next_before: null,
      },
      '/alice/game/audit',
    )
    expect(w.text()).toContain('Base role changed')
    expect(w.text()).toContain('base role: none -> reader')
    await w.find('select[aria-label=Action]').setValue('base_role_changed')
    await w.find('form').trigger('submit')
    await flushPromises()
    const urls = vi.mocked(fetch).mock.calls.map((c) => String(c[0]))
    expect(urls.at(-1)).toContain('action=base_role_changed')
  })

  it('audit passes the entry times to the log', async () => {
    const times = { expires_at: '2026-10-08T19:00:00Z' }
    const w = await view(
      RepoAuditView,
      {
        entries: [
          {
            id: 1,
            at: '2026-10-08T11:00:00Z',
            actor: 'alice',
            hash: 'a'.repeat(64),
            action: 'checkout',
            detail: 'a.umap',
            path: 'a.umap',
            times,
          },
        ],
        next_before: null,
      },
      '/alice/game/audit',
    )
    expect(w.findComponent(PynAudit).props('entries')[0].times).toEqual(times)
    expect(w.text()).toContain(auditTimeLabel('expires_at'))
    expect(w.text()).toContain(formatDateTime(times.expires_at))
  })

  it('locks and members show the holder identity', async () => {
    const locks = await view(
      RepoLocksView,
      {
        locks: [
          {
            path: 'a.umap',
            owner: 'alice',
            identity,
            acquired_at: '2026-10-08T10:00:00Z',
            expires_at: '2026-10-08T18:00:00Z',
          },
        ],
        next_after: null,
      },
      '/alice/game/locks',
    )
    expect(locks.text()).toContain('Alicia Rivera')
    const members = await view(
      RepoMembersView,
      {
        members: [{ user: 'alice', role: 'writer', source: 'direct', identity }],
        next_after: null,
      },
      '/alice/game/settings/members',
    )
    expect(members.text()).toContain('Alicia Rivera')
  })
})
