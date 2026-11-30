import { PynAnnouncement } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { RouterView, createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { sessionKey } from '../src/state/context.state'
import AnnouncementView from '../src/views/AnnouncementView.vue'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const note = (id: number) => ({
  id,
  title: `Note ${id}`,
  link: null,
  created_by: 'root',
  created_at: '2026-11-28T09:00:00Z',
  body: `# Note ${id}\n\nThe whole body.`,
  excerpt: `Note ${id} The whole body.`,
  expires_at: null,
  expired: false,
})

const calls: string[] = []
function stub(answers: Record<string, () => Response>) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${url}`
      calls.push(key)
      return Promise.resolve(answers[key]?.() ?? json([]))
    }),
  )
}

const Shell = defineComponent({ render: () => h(RouterView) })
const mountAt = async (path: string, from?: string) => {
  const router = makeRouter(createMemoryHistory())
  if (from) await router.push(from)
  await router.push(path)
  await router.isReady()
  const w = mount(Shell, {
    global: {
      plugins: [router],
      provide: {
        [sessionKey as symbol]: { user: ref('dave'), admin: ref(false), expire: vi.fn() },
      },
      stubs: { RouterView: false },
    },
  })
  await flushPromises()
  return { w, router, page: w.findComponent(PynAnnouncement) }
}

afterEach(() => {
  vi.unstubAllGlobals()
  calls.length = 0
})

describe('announcement page', () => {
  it('is a signed-in route of its own', () => {
    const router = makeRouter(createMemoryHistory())
    const to = router.resolve('/_/announcements/7')
    expect(to.name).toBe('announcement')
    expect(to.matched[0].components?.default).toBe(AnnouncementView)
    expect(to.meta.public).toBeFalsy()
    expect(router.resolve({ name: 'announcement', params: { id: 7 } }).path).toBe(
      '/_/announcements/7',
    )
  })

  it('reads the announcement by id and shows its body', async () => {
    stub({ 'GET /v1/announcements/7': () => json(note(7)) })
    const { page } = await mountAt('/_/announcements/7')
    expect(calls).toEqual(['GET /v1/announcements/7'])
    expect(page.props('announcement')).toEqual(note(7))
    expect(page.props('loading')).toBe(false)
    expect(page.props('error')).toBeFalsy()
  })

  it('says a missing or expired announcement is gone', async () => {
    stub({
      'GET /v1/announcements/7': () =>
        json({ code: 'announcement_not_found', message: 'not found' }, 404),
    })
    const { page } = await mountAt('/_/announcements/7')
    expect(page.props('announcement')).toBeNull()
    expect(page.props('loading')).toBe(false)
    expect(page.props('error')).toBe('That announcement does not exist or has expired.')
  })

  it('reads the next announcement when the id changes', async () => {
    stub({
      'GET /v1/announcements/7': () => json(note(7)),
      'GET /v1/announcements/8': () => json(note(8)),
    })
    const { router, w } = await mountAt('/_/announcements/7')
    await router.push('/_/announcements/8')
    await flushPromises()
    expect(w.findComponent(PynAnnouncement).props('announcement')).toEqual(note(8))
  })

  it('leads back to the dashboard on a fresh load', async () => {
    stub({ 'GET /v1/announcements/7': () => json(note(7)) })
    const { page, router } = await mountAt('/_/announcements/7')
    expect(page.props('backHref')).toBe('/')
    expect(page.props('backLabel')).toBe('Dashboard')
    const push = vi.spyOn(router, 'push')
    const click = new MouseEvent('click', { button: 0, cancelable: true })
    page.vm.$emit('back', click)
    expect(click.defaultPrevented).toBe(true)
    expect(push).toHaveBeenCalledWith('/')
  })

  it('leads back to the page it was opened from', async () => {
    stub({ 'GET /v1/announcements/7': () => json(note(7)) })
    const { page } = await mountAt('/_/announcements/7', '/_/admin/announcements')
    expect(page.props('backHref')).toBe('/_/admin/announcements')
    expect(page.props('backLabel')).toBe('Back')
  })
})
