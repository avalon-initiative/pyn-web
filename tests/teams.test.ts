import {
  PynTeamDelete,
  PynTeamDetail,
  PynTeamForm,
  PynTeamGrant,
  PynRepoCollaborators,
  PynTeamList,
  isEditable,
  personGrantees,
  splitRepo,
  teamCandidates,
  teamGrantees,
  teamPath,
  ungrantedTeams,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { ApiError } from '../src/api/client'
import { describeError } from '../src/state/error.state'
import { setRepoTeam } from '../src/api/teams'
import { makeRouter } from '../src/router'
import { orgKey, repoKey, sessionKey } from '../src/state/context.state'
import { orgs, repoTeams, teams } from './fixtures/org-data'
import OrgTeamsView from '../src/views/OrgTeamsView.vue'
import OrgTeamView from '../src/views/OrgTeamView.vue'
import RepoMembersView from '../src/views/RepoMembersView.vue'
import { jsonLater as json, stubFetch } from './helpers/http'

describe('team state', () => {
  it('builds team paths under /-/teams', () => {
    expect(teamPath('studio')).toBe('/studio/-/teams')
    expect(teamPath('studio', 'art team')).toBe('/studio/-/teams/art%20team')
  })

  it('lists who can be added and which teams can be granted', () => {
    expect(teamCandidates(['carol', 'alice', 'bob'], ['bob'])).toEqual(['alice', 'carol'])
    expect(ungrantedTeams(teams, repoTeams)).toEqual(['qa'])
  })

  it('maps members and teams to grantees, editable only when direct', () => {
    const people = personGrantees([
      { user: 'a', role: 'admin', source: 'org_owner' },
      { user: 'b', role: 'reader', source: 'direct' },
    ])
    expect(people.map(isEditable)).toEqual([false, true])
    expect(teamGrantees('studio', repoTeams)[0].href).toBe('/studio/-/teams/artists')
    expect(splitRepo('studio/game')).toEqual({ owner: 'studio', name: 'game' })
  })

  it('explains the team error codes', () => {
    const taken = 'studio already has a team with the slug qa'
    expect(describeError(new ApiError(409, 'team_exists', taken))).toBe(taken)
    expect(describeError(new ApiError(400, 'not_org_repo', 'x'))).toContain('organization')
  })
})

describe('PynTeamList', () => {
  it('links each team with counts and the created date', () => {
    const w = mount(PynTeamList, { props: { org: 'studio', teams } })
    expect(w.find('a').attributes('href')).toBe('/studio/-/teams/artists')
    expect(w.find('[data-members]').text()).toBe('2 members')
    expect(w.find('[data-repos]').text()).toBe('2 repositories')
    expect(w.text()).toContain('Sep 10 2026')
  })

  it('has an empty state', () => {
    expect(mount(PynTeamList, { props: { org: 'studio', teams: [] } }).text()).toContain('no teams')
  })
})

const newTeam = (w: ReturnType<typeof mount>) =>
  w
    .findAll('button')
    .find((b) => b.text() === 'New Team')!
    .trigger('click')

describe('PynTeamForm', () => {
  it('opens from New Team and emits the name and description', async () => {
    const w = mount(PynTeamForm, { props: { error: 'taken' } })
    expect(w.find('form').exists()).toBe(false)
    await newTeam(w)
    await w.find('input').setValue('QA team')
    await w.find('textarea').setValue('testers')
    await w.find('form').trigger('submit')
    expect(w.emitted('submit')?.[0]).toEqual([{ name: 'QA team', description: 'testers' }])
    expect(w.find('[role=alert]').text()).toBe('taken')
  })

  it('starts from the team when editing and has no slug field', async () => {
    const w = mount(PynTeamForm, { props: { team: teams[0] } })
    expect(w.findAll('input')).toHaveLength(1)
    await w.find('form').trigger('submit')
    expect(w.emitted('submit')?.[0]).toEqual([
      { name: 'Artists', description: 'Texture and model work.' },
    ])
  })
})

describe('PynTeamDetail', () => {
  const props = { team: teams[0], candidates: ['alice'], owner: true }

  it('shows members and granted repositories with roles', () => {
    const w = mount(PynTeamDetail, { props })
    expect(w.findAll('[data-member] strong').map((e) => e.text())).toEqual(['bob', 'carol'])
    const links = w.findAll('[data-repos] a').map((a) => a.attributes('href'))
    expect(links).toEqual(['/studio/game', '/studio/assets'])
    expect(w.findAll('[data-role]').map((e) => e.text())).toEqual(['writer', 'maintainer'])
  })

  it('lets an owner add from the candidates and remove', async () => {
    const w = mount(PynTeamDetail, { props })
    await w.find('button[aria-expanded]').trigger('click')
    await w.find('select').setValue('alice')
    await w.find('form').trigger('submit')
    expect(w.emitted('add')?.[0]).toEqual(['alice'])
    await w.find('button[aria-label="Remove bob"]').trigger('click')
    expect(w.emitted('remove')?.[0]).toEqual(['bob'])
  })

  it('is read only for a plain member', () => {
    const w = mount(PynTeamDetail, { props: { ...props, owner: false } })
    expect(w.find('form').exists()).toBe(false)
    expect(w.findAll('button')).toHaveLength(0)
  })
})

describe('PynTeamDelete', () => {
  it('enables deletion only once the slug is typed', async () => {
    const w = mount(PynTeamDelete, { props: { slug: 'qa' } })
    const button = w.find('button')
    expect(button.attributes('disabled')).toBeDefined()
    await w.find('input').setValue('qa')
    expect(button.attributes('disabled')).toBeUndefined()
    await w.find('form').trigger('submit')
    expect(w.emitted('remove')).toHaveLength(1)
  })
})

describe('PynTeamGrant', () => {
  it('emits the chosen team and role', async () => {
    const w = mount(PynTeamGrant, {
      props: { teams: ['qa', 'artists'], roles: ['reader', 'writer'] },
    })
    const [team, role] = w.findAll('select')
    await team.setValue('artists')
    await role.setValue('writer')
    await w.find('form').trigger('submit')
    expect(w.emitted('grant')?.[0]).toEqual([{ name: 'artists', role: 'writer' }])
  })

  it('says so when every team has a role', () => {
    const w = mount(PynTeamGrant, { props: { teams: [], roles: ['reader'] } })
    expect(w.find('button').exists()).toBe(false)
    expect(w.text()).toContain('already has a role')
  })
})

describe('team views', () => {
  afterEach(() => vi.unstubAllGlobals())

  const session = { user: ref('alice'), admin: ref(false), expire: () => {} }
  const orgCtx = (role: 'owner' | 'member') => ({
    name: computed(() => 'studio'),
    org: ref({ ...orgs[0], role }),
    frozen: ref(false),
    reload: async () => {},
  })

  function stub(extra: (key: string) => Promise<Response> | undefined = () => undefined) {
    const calls: string[] = []
    stubFetch((url: string, init?: RequestInit) => {
      const key = `${init?.method ?? 'GET'} ${url}`
      calls.push(key)
      return (
        extra(key) ?? (url.endsWith('/teams') && key.startsWith('GET') ? json(teams) : json([]))
      )
    })
    return calls
  }

  it('lists the teams and offers creation to owners only', async () => {
    stub()
    const mountAs = (role: 'owner' | 'member') =>
      mount(OrgTeamsView, {
        global: { provide: { [sessionKey as symbol]: session, [orgKey as symbol]: orgCtx(role) } },
      })
    const owner = mountAs('owner')
    await flushPromises()
    expect(owner.text()).toContain('Artists')
    expect(owner.text()).toContain('New Team')
    const member = mountAs('member')
    await flushPromises()
    expect(member.text()).not.toContain('New Team')
  })

  it('creates a team and goes to it', async () => {
    const calls = stub((k) =>
      k === 'POST /v1/orgs/studio/teams' ? json(teams[1], 201) : undefined,
    )
    const router = makeRouter(createMemoryHistory())
    const w = mount(OrgTeamsView, {
      global: {
        plugins: [router],
        provide: { [sessionKey as symbol]: session, [orgKey as symbol]: orgCtx('owner') },
      },
    })
    await flushPromises()
    await newTeam(w)
    await w.find('input').setValue('QA')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(calls).toContain('POST /v1/orgs/studio/teams')
    const posts = vi
      .mocked(fetch)
      .mock.calls.filter(([, init]) => init?.method === 'POST')
      .map(([, init]) => JSON.parse(String(init?.body)))
    expect(posts).toEqual([{ name: 'QA' }])
    expect(router.currentRoute.value.path).toBe('/studio/-/teams/qa')
  })

  it('shows the server wording of a refused team name', async () => {
    stub((k) =>
      k === 'POST /v1/orgs/studio/teams'
        ? json({ code: 'team_exists', message: 'studio already has a team with the slug qa' }, 409)
        : undefined,
    )
    const w = mount(OrgTeamsView, {
      global: {
        plugins: [makeRouter(createMemoryHistory())],
        provide: { [sessionKey as symbol]: session, [orgKey as symbol]: orgCtx('owner') },
      },
    })
    await flushPromises()
    await newTeam(w)
    await w.find('input').setValue('QA')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.find('[role=alert]').text()).toBe('studio already has a team with the slug qa')
  })

  it('loads a team, adds a member from the organization and deletes with confirmation', async () => {
    const calls = stub((k) => {
      if (k === 'GET /v1/orgs/studio/teams/artists') return json(teams[0])
      if (k.startsWith('GET /v1/orgs/studio/teams/'))
        return json({ code: 'team_not_found', message: 'm' }, 404)
      if (k === 'GET /v1/orgs/studio/members')
        return json({
          members: [
            { user: 'alice', role: 'owner' },
            { user: 'bob', role: 'member' },
          ],
          next_after: null,
        })
      if (k.startsWith('PUT') || k.startsWith('DELETE'))
        return Promise.resolve(new Response(null, { status: 204 }))
      return undefined
    })
    const router = makeRouter(createMemoryHistory())
    await router.push('/studio/-/teams/artists')
    const w = mount(OrgTeamView, {
      global: {
        plugins: [router],
        provide: { [sessionKey as symbol]: session, [orgKey as symbol]: orgCtx('owner') },
      },
    })
    await flushPromises()
    expect(w.text()).toContain('Texture and model work.')
    const detail = w.findComponent(PynTeamDetail)
    await detail.find('button[aria-expanded]').trigger('click')
    const select = detail.find('select')
    expect(select.findAll('option').map((o) => o.text())).toEqual(['Choose a member', 'alice'])
    await select.setValue('alice')
    await detail.find('form').trigger('submit')
    await flushPromises()
    expect(calls).toContain('PUT /v1/orgs/studio/teams/artists/members/alice')
    expect(w.findComponent(PynTeamDetail).props('adding')).toBe(false)

    const del = w.findAllComponents(PynTeamDelete)[0]
    await del.find('input').setValue('artists')
    await del.find('form').trigger('submit')
    await flushPromises()
    expect(calls).toContain('DELETE /v1/orgs/studio/teams/artists')
    expect(router.currentRoute.value.path).toBe('/studio/-/teams')
  })

  it('does not carry form state over to a team recreated under the same slug', async () => {
    let current = teams[0]
    stub((k) => {
      if (k === 'GET /v1/orgs/studio/teams/artists') return json(current)
      if (k === 'GET /v1/orgs/studio/members')
        return json({ members: [{ user: 'alice', role: 'owner' }], next_after: null })
      if (k.startsWith('PUT')) return Promise.resolve(new Response(null, { status: 204 }))
      return undefined
    })
    const router = makeRouter(createMemoryHistory())
    await router.push('/studio/-/teams/artists')
    const w = mount(OrgTeamView, {
      global: {
        plugins: [router],
        provide: { [sessionKey as symbol]: session, [orgKey as symbol]: orgCtx('owner') },
      },
    })
    await flushPromises()
    const form = () => w.findComponent(PynTeamForm)
    await form().find('input').setValue('Draft name')
    expect((form().find('input').element as HTMLInputElement).value).toBe('Draft name')

    current = { ...teams[0], id: 'team-artists-2', name: 'Artists again' }
    const detail = w.findComponent(PynTeamDetail)
    await detail.find('button[aria-expanded]').trigger('click')
    await detail.find('select').setValue('alice')
    await detail.find('form').trigger('submit')
    await flushPromises()
    expect((form().find('input').element as HTMLInputElement).value).toBe('Artists again')
  })

  it('shows not found for an unknown team', async () => {
    stub((k) =>
      k.startsWith('GET /v1/orgs/studio/teams/')
        ? json({ code: 'team_not_found', message: 'm' }, 404)
        : undefined,
    )
    const router = makeRouter(createMemoryHistory())
    await router.push('/studio/-/teams/nope')
    const w = mount(OrgTeamView, {
      global: {
        plugins: [router],
        provide: { [sessionKey as symbol]: session, [orgKey as symbol]: orgCtx('member') },
      },
    })
    await flushPromises()
    expect(w.text()).not.toContain('Members')
  })

  const mountTeam = async (team: object, role: 'owner' | 'member', user = 'alice') => {
    const calls = stub((k) => {
      if (k === 'GET /v1/orgs/studio/teams/artists') return json(team)
      if (k === 'GET /v1/orgs/studio/members')
        return json({ members: [{ user: 'dave', role: 'member' }], next_after: null })
      if (k.startsWith('PUT') || k.startsWith('DELETE'))
        return Promise.resolve(new Response(null, { status: 204 }))
      return undefined
    })
    const router = makeRouter(createMemoryHistory())
    await router.push('/studio/-/teams/artists')
    const provide = {
      [sessionKey as symbol]: { ...session, user: ref(user) },
      [orgKey as symbol]: orgCtx(role),
    }
    const w = mount(OrgTeamView, { global: { plugins: [router], provide } })
    await flushPromises()
    return { w, calls }
  }
  const led = {
    ...teams[0],
    member_roles: [
      { user: 'bob', role: 'lead' },
      { user: 'carol', role: 'member' },
    ],
    can_manage_members: true,
    can_edit: true,
    can_delete: false,
  }

  it('lets a team lead manage members and edit the team, but not delete it', async () => {
    const { w, calls } = await mountTeam(led, 'member', 'bob')
    expect(w.findComponent(PynTeamForm).exists()).toBe(true)
    expect(w.findComponent(PynTeamDelete).exists()).toBe(false)
    const button = w.find('button[aria-label="Make Team Lead: carol"]')
    await button.trigger('click')
    await flushPromises()
    expect(calls).toContain('PUT /v1/orgs/studio/teams/artists/members/carol/role')
    const put = vi.mocked(fetch).mock.calls.find(([url]) => String(url).endsWith('/role'))!
    expect(put[1]?.body).toBe('{"role":"lead"}')
  })

  it('removes the signed-in lead last', async () => {
    const { w, calls } = await mountTeam(led, 'member', 'bob')
    w.findComponent(PynTeamDetail).vm.$emit('removeMany', ['bob', 'carol'])
    await flushPromises()
    expect(calls.filter((c) => c.startsWith('DELETE'))).toEqual([
      'DELETE /v1/orgs/studio/teams/artists/members/carol',
      'DELETE /v1/orgs/studio/teams/artists/members/bob',
    ])
  })

  it('offers no controls to a member the server gives none', async () => {
    const none = { ...led, can_manage_members: false, can_edit: false }
    const { w, calls } = await mountTeam(none, 'member')
    expect(w.findComponent(PynTeamDetail).findAll('button')).toHaveLength(0)
    expect(w.findComponent(PynTeamForm).exists()).toBe(false)
    expect(calls).not.toContain('GET /v1/orgs/studio/members')
  })

  it('keeps owner-only controls on a server without team leads', async () => {
    const asOwner = await mountTeam(teams[0], 'owner')
    expect(asOwner.w.findComponent(PynTeamForm).exists()).toBe(true)
    expect(asOwner.w.findComponent(PynTeamDelete).exists()).toBe(true)
    expect(asOwner.w.find('[data-member-role]').exists()).toBe(false)
    const asMember = await mountTeam(teams[0], 'member')
    expect(asMember.w.findComponent(PynTeamDetail).findAll('button')).toHaveLength(0)
    expect(asMember.w.findComponent(PynTeamForm).exists()).toBe(false)
  })

  describe('repository members', () => {
    const repoCtx = (orgOwned: boolean) => ({
      target: computed(() => ({ owner: 'studio', name: 'game' })),
      repo: ref(null),
      permissions: ref(['read', 'manage_users']),
      org: ref(orgOwned ? orgs[0] : null),
      frozen: ref(false),
      reload: async () => {},
    })
    const routes = (k: string) => {
      if (k === 'GET /v1/repos/studio/game/members')
        return json({
          members: [
            { user: 'alice', role: 'admin', source: 'org_owner' },
            { user: 'bob', role: 'reader', source: 'direct' },
          ],
          next_after: null,
        })
      if (k === 'GET /v1/repos/studio/game/roles')
        return json([
          { role: 'reader', permissions: [] },
          { role: 'writer', permissions: [] },
        ])
      if (k === 'GET /v1/repos/studio/game/teams') return json(repoTeams)
      if (k === 'GET /v1/orgs/studio/teams') return json(teams)
      if (k === 'GET /v1/repos/studio/game/invites') return json([])
      if (k.startsWith('PUT') || k.startsWith('DELETE'))
        return Promise.resolve(new Response(null, { status: 204 }))
      return undefined
    }
    const mountView = (orgOwned: boolean) =>
      mount(RepoMembersView, {
        global: {
          provide: { [sessionKey as symbol]: session, [repoKey as symbol]: repoCtx(orgOwned) },
        },
      })

    it('lists direct grants, org-derived access, invites, and grants and revokes teams', async () => {
      const calls = stub(routes)
      const w = mountView(true)
      await flushPromises()
      expect(calls).toContain('GET /v1/repos/studio/game/invites')
      expect(calls).toContain('GET /v1/repos/studio/game/teams')
      const page = w.findComponent(PynRepoCollaborators)
      expect(
        page.props('rows').map((r: { name: string; kind: string }) => `${r.kind}:${r.name}`),
      ).toEqual(['person:bob', 'team:artists'])
      expect(page.props('teams')).toEqual(['qa'])
      await page.setValue('teams', 'adding')
      expect(page.props('adding')).toBe('teams')
      page.vm.$emit('grant', { name: 'qa', role: 'writer' })
      await flushPromises()
      expect(calls).toContain('PUT /v1/repos/studio/game/teams/qa')
      expect(page.props('adding')).toBeUndefined()
      page.vm.$emit('revoke', 'artists')
      await flushPromises()
      expect(calls).toContain('DELETE /v1/repos/studio/game/teams/artists')
      await w.find('[role=tab][aria-selected=false]').trigger('click')
      expect(w.text()).toContain('Comes from owning the organization')
    })

    it('reads and sets the base role and lists the base role rows', async () => {
      let base: string | null = 'reader'
      const bodies: string[] = []
      stubFetch((url: string, init?: RequestInit) => {
        const key = `${init?.method ?? 'GET'} ${url}`
        if (key === 'PUT /v1/repos/studio/game/base-role') {
          bodies.push(String(init?.body))
          base = JSON.parse(String(init?.body)).role
        }
        if (url === '/v1/repos/studio/game/base-role') return json({ role: base })
        if (key === 'GET /v1/repos/studio/game/members')
          return json({
            members: [
              { user: 'bob', role: 'reader', source: 'direct' },
              ...(base ? [{ user: 'carol', role: base, source: 'base' }] : []),
            ],
            next_after: null,
          })
        return routes(key) ?? json([])
      })
      const w = mountView(true)
      await flushPromises()
      const page = w.findComponent(PynRepoCollaborators)
      expect(page.props('baseRole')).toBe('reader')
      expect(page.props('canSetBaseRole')).toBe(true)
      expect(page.props('orgPeople')).toBe(1)
      await w.find('[role=tab][aria-selected=false]').trigger('click')
      expect(w.text()).toContain("Comes from the repository's base role")
      const select = w.find('select[data-base-role]')
      expect(select.attributes('aria-labelledby')).toBeDefined()
      await select.setValue('writer')
      await flushPromises()
      await select.setValue('')
      await flushPromises()
      expect(bodies).toEqual(['{"role":"writer"}', '{"role":null}'])
      expect(page.props('baseRole')).toBeNull()
      expect(page.props('orgPeople')).toBe(0)
    })

    it('shows a refused base role change', async () => {
      stub((k) =>
        k === 'PUT /v1/repos/studio/game/base-role'
          ? json({ code: 'forbidden', message: 'missing permission' }, 403)
          : routes(k),
      )
      const w = mountView(true)
      await flushPromises()
      w.findComponent(PynRepoCollaborators).vm.$emit('setBaseRole', 'admin')
      await flushPromises()
      expect(w.findComponent(PynRepoCollaborators).props('error')).toBe('missing permission')
    })

    it('has no team section for a user-owned repository', async () => {
      const calls = stub(routes)
      const w = mountView(false)
      await flushPromises()
      expect(w.findComponent(PynRepoCollaborators).props('teams')).toEqual([])
      expect(w.findComponent(PynRepoCollaborators).props('canSetBaseRole')).toBe(false)
      expect(calls.some((c) => c.includes('/teams') || c.includes('/base-role'))).toBe(false)
    })

    it('shows the server refusal next to the grant form', async () => {
      stub((k) =>
        k === 'PUT /v1/repos/studio/game/teams/qa'
          ? json({ code: 'forbidden', message: 'missing permission' }, 403)
          : routes(k),
      )
      const w = mountView(true)
      await flushPromises()
      w.findComponent(PynRepoCollaborators).vm.$emit('grant', { name: 'qa', role: 'writer' })
      await flushPromises()
      expect(w.findComponent(PynRepoCollaborators).props('grantError')).toBe('missing permission')
    })

    it('creates and revokes invitations inside the page', async () => {
      const calls = stub((k) =>
        k === 'POST /v1/repos/studio/game/invites' ? json({ code: 'pyni_x' }) : routes(k),
      )
      const w = mountView(true)
      await flushPromises()
      const page = w.findComponent(PynRepoCollaborators)
      await page.setValue(true, 'inviting')
      expect(page.props('inviting')).toBe(true)
      page.vm.$emit('createInvite', { role: 'reader', hours: 24 })
      await flushPromises()
      expect(calls).toContain('POST /v1/repos/studio/game/invites')
      expect(page.props('inviteCode')).toBe('pyni_x')
      expect(page.props('inviting')).toBe(false)
      page.vm.$emit('revokeInvite', 'i1')
      await flushPromises()
      expect(calls).toContain('DELETE /v1/repos/studio/game/invites/i1')
    })
  })
})

describe('team api', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('puts the role to the encoded repository team path', async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })))
    vi.stubGlobal('fetch', fetchMock)
    await setRepoTeam({ owner: 'studio', name: 'game' }, 'qa', 'writer')
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('/v1/repos/studio/game/teams/qa')
    expect(init.method).toBe('PUT')
    expect(init.body).toBe('{"role":"writer"}')
  })
})
