import { flushPromises } from '@vue/test-utils'
import {
  PynContactCard,
  PynContactForm,
  PynDirectory,
  PynDirectoryTeam,
} from '@avalon-initiative/pyn-common-ui'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountApp } from './helpers/app'
import { json, refuse, stubFetch } from './helpers/http'

const DIRECTORY = '/v1/orgs/acme/directory'
const ENTRY = 'a[href="/acme/-/directory"]'
const person = (user: string) => ({ user, display_name: user.toUpperCase() })
const card = (user: string) => ({ identity: person(user), teams: [], contact: {} })

type Override = (url: string, method: string, body: unknown) => Response | Promise<Response> | null

/** An organization `acme` with one page of people; `override` answers first. */
function stubServer(role: string | null = 'member', override: Override = () => null) {
  const calls: { url: string; method: string; body: unknown }[] = []
  stubFetch(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(init.body as string) : undefined
    calls.push({ url, method, body })
    const answer = override(url, method, body)
    if (answer) return answer
    if (url === '/v1/session') return json({ user: 'bob', server_admin: false })
    if (url === '/v1/orgs/acme')
      return json({ id: 'o1', name: 'acme', role, created_at: '2026-10-01T09:00:00Z' })
    if (url.startsWith(`${DIRECTORY}/people?`)) return json({ people: [person('ann')] })
    if (url.startsWith(`${DIRECTORY}/teams?`)) return json({ teams: [] })
    return refuse(404, 'not_found')
  })
  return calls
}

/** A response held back until `send`. */
function held() {
  let send!: (r: Response) => void
  const answer = new Promise<Response>((resolve) => (send = resolve))
  return { answer, send }
}

afterEach(() => vi.unstubAllGlobals())

describe('organization directory', () => {
  it('is in the sidebar for members only', async () => {
    stubServer()
    const member = await mountApp('/acme')
    expect(member.w.find(ENTRY).exists()).toBe(true)
    member.w.unmount()
    stubServer(null)
    const outsider = await mountApp('/acme')
    expect(outsider.w.find(ENTRY).exists()).toBe(false)
  })

  it('shows not found when the server refuses a non-member', async () => {
    stubServer(null, (url) =>
      url.startsWith(`${DIRECTORY}/`) ? refuse(404, 'org_not_found') : null,
    )
    const { w } = await mountApp('/acme/-/directory')
    expect(w.findComponent(PynDirectory).exists()).toBe(false)
  })

  it('never applies the answer of a search since replaced', async () => {
    const slow = held()
    stubServer('member', (url) => {
      if (url.includes('q=a&')) return slow.answer
      if (url.includes('q=ab&')) return json({ people: [person('abe')] })
      return null
    })
    const { w } = await mountApp('/acme/-/directory')
    const list = w.findComponent(PynDirectory)
    list.vm.$emit('search', 'a', 'people')
    list.vm.$emit('search', 'ab', 'people')
    await flushPromises()
    slow.send(json({ people: [person('old')], next_after: 'old' }))
    await flushPromises()
    expect(list.props('people')).toEqual([person('abe')])
    expect(list.props('hasMore')).toBe(false)
  })

  it('never applies a card since closed or replaced', async () => {
    const slow = held()
    stubServer('member', (url) => {
      if (url === `${DIRECTORY}/people/ann`) return slow.answer
      if (url === `${DIRECTORY}/people/cat`) return json(card('cat'))
      return null
    })
    const { w } = await mountApp('/acme/-/directory')
    w.findComponent(PynDirectory).vm.$emit('person', 'ann')
    w.findComponent(PynDirectory).vm.$emit('person', 'cat')
    await flushPromises()
    slow.send(json(card('ann')))
    await flushPromises()
    const dialog = w.findComponent(PynContactCard)
    expect(dialog.props('card')).toEqual(card('cat'))
    dialog.vm.$emit('close')
    await flushPromises()
    expect(dialog.props('open')).toBe(false)
  })

  it('opens a team page and a card from it', async () => {
    const team = { slug: 'art', name: 'Art', description: '', members: [] }
    stubServer('member', (url) => {
      if (url === `${DIRECTORY}/teams/art`) return json(team)
      if (url === `${DIRECTORY}/people/ann`) return json(card('ann'))
      return null
    })
    const { w } = await mountApp('/acme/-/directory/teams/art')
    const page = w.findComponent(PynDirectoryTeam)
    expect(page.props('team')).toEqual(team)
    page.vm.$emit('person', 'ann')
    await flushPromises()
    expect(w.findComponent(PynContactCard).props('card')).toEqual(card('ann'))
  })
})

describe('contact details', () => {
  const stored = { email: 'bob@example.com', phone: null, chat: null }

  it('saves every field from the profile settings', async () => {
    const calls = stubServer('member', (url, method, body) =>
      url === '/v1/me/contact' ? json(method === 'PUT' ? body : stored) : null,
    )
    const { w } = await mountApp('/_/settings/profile')
    const form = w.findComponent(PynContactForm)
    expect(form.props('contact')).toEqual(stored)
    const next = { email: null, phone: '+1 555 0100', chat: null }
    form.vm.$emit('save', next)
    await flushPromises()
    expect(calls.find((c) => c.method === 'PUT' && c.url === '/v1/me/contact')?.body).toEqual(next)
    expect(form.props('contact')).toEqual(next)
  })

  it('offers no form when the details cannot be read', async () => {
    stubServer('member', (url) => (url === '/v1/me/contact' ? refuse(500, 'internal') : null))
    const { w } = await mountApp('/_/settings/profile')
    expect(w.findComponent(PynContactForm).exists()).toBe(false)
  })
})
