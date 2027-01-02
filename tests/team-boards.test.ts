import { flushPromises } from '@vue/test-utils'
import { PynTeamBoards } from '@avalon-initiative/pyn-common-ui'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountApp } from './helpers/app'
import { json, refuse, stubFetch } from './helpers/http'

const BOARDS = '/v1/orgs/acme/boards'
const PAGES = ['/acme/-/teams/art', '/acme/-/directory/teams/art']

const board = (number: number, team: string | null) => ({
  number,
  title: `Board ${number}`,
  description: '',
  scope: team ? 'team' : 'organization',
  team,
  statuses: [],
})
const team = (slug: string) => ({
  id: slug,
  slug,
  name: slug,
  description: '',
  members: [],
  member_roles: [],
  repos: [],
  created_at: '2026-10-01T09:00:00Z',
})

/** `acme` with teams `art` and `qa`; `override` answers first. */
function stubServer(override: (url: string) => Response | Promise<Response> | null = () => null) {
  stubFetch(async (url: string) => {
    const answer = override(url)
    if (answer) return answer
    if (url === '/v1/session') return json({ user: 'bob', server_admin: false })
    if (url === '/v1/orgs/acme')
      return json({ id: 'o1', name: 'acme', role: 'member', created_at: '2026-10-01T09:00:00Z' })
    const one = url.match(/\/(?:directory\/)?teams\/(art|qa)$/)
    if (one) return json(team(one[1]!))
    if (url === BOARDS)
      return json({ boards: [board(1, 'art'), board(2, null), board(3, 'art'), board(4, 'qa')] })
    if (url === `${BOARDS}/1/sprints`)
      return json({
        sprints: [
          { number: 1, title: 'Done', state: 'completed' },
          { number: 2, title: 'Now', state: 'running' },
        ],
      })
    return refuse(404, 'not_found')
  })
}

afterEach(() => vi.unstubAllGlobals())

describe.each(PAGES)('the boards of a team on %s', (page) => {
  it('lists the boards the team owns, with the running sprint', async () => {
    stubServer()
    const { w } = await mountApp(page)
    expect(w.findComponent(PynTeamBoards).props('boards')).toMatchObject([
      { number: 1, href: '/acme/-/boards/1', runningSprint: { number: 2, title: 'Now' } },
      { number: 3, href: '/acme/-/boards/3', runningSprint: null },
    ])
  })

  it('is left out on a server without boards', async () => {
    stubServer((url) => (url === BOARDS ? refuse(404, 'not_found') : null))
    const { w } = await mountApp(page)
    expect(w.findComponent(PynTeamBoards).exists()).toBe(false)
  })

  it('says why the boards could not be read', async () => {
    stubServer((url) => (url === BOARDS ? refuse(500, 'internal', 'broke') : null))
    const { w } = await mountApp(page)
    expect(w.findComponent(PynTeamBoards).props('error')).toBeTruthy()
  })

  it('never shows the boards of the team left behind', async () => {
    let send!: (r: Response) => void
    const slow = new Promise<Response>((resolve) => (send = resolve))
    let held = false
    stubServer((url) => {
      if (url !== `${BOARDS}/1/sprints` || held) return null
      held = true
      return slow
    })
    const { w, router } = await mountApp(page)
    await router.push(page.replace(/art$/, 'qa'))
    await flushPromises()
    send(json({ sprints: [] }))
    await flushPromises()
    expect(w.findComponent(PynTeamBoards).props('boards')).toMatchObject([{ number: 4 }])
  })
})
