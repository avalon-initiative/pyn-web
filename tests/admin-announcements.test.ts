import { PynAdminAnnouncements, PynAdminLayout } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { sessionKey } from '../src/state/context.state'
import AdminAnnouncementsView from '../src/views/AdminAnnouncementsView.vue'
import AdminView from '../src/views/AdminView.vue'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const fail = (status: number, code: string, message = code) => json({ code, message }, status)
const note = (id: number) => ({
  id,
  title: `Note ${id}`,
  link: null,
  created_by: 'root',
  created_at: '2026-11-28T09:00:00Z',
})

type Answer = (init?: RequestInit) => Response
const calls: { key: string; body?: unknown }[] = []
function stub(answers: Record<string, Answer>) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${url}`
      calls.push({ key, body: init?.body ? JSON.parse(String(init.body)) : undefined })
      return Promise.resolve(answers[key]?.(init) ?? json({}, 404))
    }),
  )
}

const session = { [sessionKey as symbol]: { user: ref('root'), admin: ref(true), expire: vi.fn() } }
const mountView = async () => {
  const w = mount(AdminAnnouncementsView, { global: { provide: session } })
  await flushPromises()
  return w.findComponent(PynAdminAnnouncements)
}

const FIRST = 'GET /v1/admin/announcements?limit=25'

afterEach(() => {
  vi.unstubAllGlobals()
  calls.length = 0
})

describe('admin announcements', () => {
  it('is a page of the admin area', async () => {
    stub({ [FIRST]: () => json({ announcements: [], next_before: null }) })
    const router = makeRouter(createMemoryHistory())
    await router.push('/_/admin/announcements')
    await router.isReady()
    const w = mount(AdminView, {
      global: { plugins: [router], provide: session, stubs: { RouterView: false } },
    })
    await flushPromises()
    const layout = w.findComponent(PynAdminLayout)
    expect(layout.props('current')).toBe('announcements')
    expect(layout.props('items')).toContainEqual(
      expect.objectContaining({ id: 'announcements', href: '/_/admin/announcements' }),
    )
    expect(w.findComponent(PynAdminAnnouncements).exists()).toBe(true)
  })

  it('lists announcements and pages older ones onto the list', async () => {
    stub({
      [FIRST]: () => json({ announcements: [note(9), note(8)], next_before: 8 }),
      'GET /v1/admin/announcements?limit=25&before=8': () =>
        json({ announcements: [note(3)], next_before: null }),
    })
    const panel = await mountView()
    expect(panel.props('hasMore')).toBe(true)
    panel.vm.$emit('more')
    await flushPromises()
    expect(panel.props('announcements').map((a: { id: number }) => a.id)).toEqual([9, 8, 3])
    expect(panel.props('hasMore')).toBe(false)
  })

  it('publishes an announcement, puts it first and closes the form', async () => {
    stub({
      [FIRST]: () => json({ announcements: [note(8)], next_before: null }),
      'POST /v1/admin/announcements': () => json(note(9), 201),
    })
    const panel = await mountView()
    panel.vm.$emit('update:adding', true)
    await flushPromises()
    expect(panel.props('adding')).toBe(true)
    panel.vm.$emit('add', { title: 'Note 9', link: null })
    await flushPromises()
    expect(calls.find((c) => c.key === 'POST /v1/admin/announcements')?.body).toEqual({
      title: 'Note 9',
      link: null,
    })
    expect(panel.props('announcements').map((a: { id: number }) => a.id)).toEqual([9, 8])
    expect(panel.props('adding')).toBe(false)
  })

  it('lists expired announcements too and links each title to its page', async () => {
    const old = { ...note(4), expired: true, expires_at: '2026-11-01T00:00:00Z' }
    stub({ [FIRST]: () => json({ announcements: [note(9), old], next_before: null }) })
    const panel = await mountView()
    expect(panel.props('announcements')).toContainEqual(old)
    expect(panel.props('announcementHref')!(old)).toBe('/_/announcements/4')
  })

  it('sends a new announcement exactly as the form shaped it', async () => {
    stub({
      [FIRST]: () => json({ announcements: [], next_before: null }),
      'POST /v1/admin/announcements': () => json(note(9), 201),
    })
    const panel = await mountView()
    const shaped = [
      { title: 'Forever', body: '# Hi', expires_in_hours: null },
      { title: 'Default expiry' },
      { title: 'Two days', link: 'https://x.test', expires_in_hours: 48 },
    ]
    for (const body of shaped) panel.vm.$emit('add', body)
    await flushPromises()
    expect(
      calls.filter((c) => c.key === 'POST /v1/admin/announcements').map((c) => c.body),
    ).toEqual(shaped)
  })

  it('reads an announcement by id before editing it', async () => {
    const full = { ...note(9), body: '# Whole body', excerpt: 'Whole body' }
    stub({
      [FIRST]: () => json({ announcements: [{ ...note(9), body: null }], next_before: null }),
      'GET /v1/announcements/9': () => json(full),
    })
    const panel = await mountView()
    panel.vm.$emit('edit', note(9))
    await flushPromises()
    expect(panel.props('editing')).toEqual(full)
  })

  it('saves an edit as given, closes the form and refreshes the list', async () => {
    let saved = false
    stub({
      [FIRST]: () =>
        json({
          announcements: [saved ? { ...note(9), title: 'Renamed' } : note(9)],
          next_before: null,
        }),
      'GET /v1/announcements/9': () => json(note(9)),
      'PATCH /v1/admin/announcements/9': () => {
        saved = true
        return json({ ...note(9), title: 'Renamed' })
      },
    })
    const panel = await mountView()
    panel.vm.$emit('edit', note(9))
    await flushPromises()
    const changes = { title: 'Renamed', body: null, expires_in_hours: null }
    panel.vm.$emit('update', note(9), changes)
    await flushPromises()
    expect(calls.find((c) => c.key === 'PATCH /v1/admin/announcements/9')?.body).toEqual(changes)
    expect(panel.props('editing')).toBeNull()
    expect(panel.props('announcements')[0].title).toBe('Renamed')
    expect(calls.filter((c) => c.key === FIRST)).toHaveLength(2)
  })

  it('keeps the edit open and explains a refused change', async () => {
    stub({
      [FIRST]: () => json({ announcements: [note(9)], next_before: null }),
      'GET /v1/announcements/9': () => json(note(9)),
      'PATCH /v1/admin/announcements/9': () => fail(400, 'invalid_request', 'title is blank'),
    })
    const panel = await mountView()
    panel.vm.$emit('edit', note(9))
    await flushPromises()
    panel.vm.$emit('update', note(9), { title: ' ' })
    await flushPromises()
    expect(panel.props('editing')).toEqual(note(9))
    expect(panel.props('error')).toContain('did not accept this announcement: title is blank')
  })

  it('keeps the form open and explains a refused announcement', async () => {
    stub({
      [FIRST]: () => json({ announcements: [], next_before: null }),
      'POST /v1/admin/announcements': () => fail(400, 'invalid_request', 'link is not http'),
    })
    const panel = await mountView()
    panel.vm.$emit('update:adding', true)
    panel.vm.$emit('add', { title: 'x', link: 'ftp://x' })
    await flushPromises()
    expect(panel.props('adding')).toBe(true)
    expect(panel.props('error')).toContain('did not accept this announcement: link is not http')
  })

  it('removes an announcement', async () => {
    stub({
      [FIRST]: () => json({ announcements: [note(9), note(8)], next_before: null }),
      'DELETE /v1/admin/announcements/9': () => new Response(null, { status: 204 }),
    })
    const panel = await mountView()
    panel.vm.$emit('remove', note(9))
    await flushPromises()
    expect(panel.props('announcements').map((a: { id: number }) => a.id)).toEqual([8])
    expect(panel.props('error')).toBeFalsy()
  })

  it('drops an announcement already removed elsewhere and says so', async () => {
    stub({
      [FIRST]: () => json({ announcements: [note(9)], next_before: null }),
      'DELETE /v1/admin/announcements/9': () => fail(404, 'announcement_not_found'),
    })
    const panel = await mountView()
    panel.vm.$emit('remove', note(9))
    await flushPromises()
    expect(panel.props('announcements')).toEqual([])
    expect(panel.props('error')).toBe('That announcement was already removed.')
  })

  it('words a missing admin role', async () => {
    stub({ [FIRST]: () => fail(403, 'server_admin_required') })
    const panel = await mountView()
    expect(panel.props('error')).toBe('Only a server administrator can do that.')
  })
})
