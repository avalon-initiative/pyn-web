import {
  PynOrgHeader,
  PynRepoForm,
  PynTopBar,
  PynOrgDelete,
  PynOrgForm,
  PynOrgList,
  PynOrgRepoPolicy,
  PynOrgMembers,
  orgPath,
  orgTabs,
  ownerChoices,
  ruleSubjects,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { describeError, ApiError } from '../src/api/client'
import { makeRouter } from '../src/router'
import { orgKey, sessionKey } from '../src/state/context.state'
import { orgMembers, orgs, repoPolicy, teams } from './fixtures/org-data'
import OrgMembersView from '../src/views/OrgMembersView.vue'
import NewOrgView from '../src/views/NewOrgView.vue'
import OrgPolicyView from '../src/views/OrgPolicyView.vue'

const resolve = (path: string) => makeRouter(createMemoryHistory()).resolve(path)

describe('router', () => {
  it('keeps /_/ pages, repositories and org sub-pages apart from /:owner', () => {
    expect(resolve('/_/new-org').name).toBe('new-org')
    expect(resolve('/_/orgs').name).toBe('orgs')
    expect(resolve('/_/new').name).toBe('new-repo')
    expect(resolve('/studio').name).toBe('owner')
    expect(resolve('/studio/-/members').name).toBe('org-members')
    expect(resolve('/studio/-/teams').name).toBe('org-teams')
    expect(resolve('/studio/-/teams/artists').name).toBe('org-team')
    expect(resolve('/studio/-/settings').name).toBe('org-settings')
    expect(resolve('/studio/-/audit').name).toBe('org-audit')
    expect(resolve('/studio/game').name).toBe('files')
    expect(resolve('/studio/game/settings/members').name).toBe('settings-members')
    expect(resolve('/studio/game/settings').name).toBe('settings')
  })

  it('sends /:owner/- to the profile', async () => {
    const router = makeRouter(createMemoryHistory())
    await router.push('/studio/-')
    expect(router.currentRoute.value.name).toBe('owner')
  })
})

describe('org state', () => {
  it('builds org paths under /-/', () => {
    expect(orgPath('studio')).toBe('/studio')
    expect(orgPath('studio', 'members')).toBe('/studio/-/members')
  })

  it('shows tabs by role', () => {
    const sections = (r: Parameters<typeof orgTabs>[0]) => orgTabs(r).map((t) => t.section)
    expect(sections(null)).toEqual(['', 'repositories'])
    expect(sections('member')).toEqual(['', 'repositories', 'teams', 'members'])
    expect(sections('owner')).toEqual([
      '',
      'repositories',
      'teams',
      'members',
      'usage',
      'audit',
      'settings',
    ])
  })

  it('offers yourself and every organization you belong to', () => {
    expect(ownerChoices('alice', orgs)).toEqual(['alice', 'modding-club', 'studio'])
    expect(ownerChoices('alice', [{ id: 'org-x', name: 'x', created_at: '' }])).toEqual(['alice'])
  })

  it('limits rule subjects and never offers denying owners', () => {
    expect(ruleSubjects('role', 'deny', [], [])).toEqual(['member'])
    expect(ruleSubjects('role', 'allow', [], [])).toEqual(['member', 'owner'])
    expect(ruleSubjects('team', 'allow', ['qa'], ['bob'])).toEqual(['qa'])
    expect(ruleSubjects('user', 'deny', ['qa'], ['bob'])).toEqual(['bob'])
  })

  it('keeps the server message for a forbidden creation and explains a missing rule', () => {
    const msg = 'Members may not create public repositories in studio.'
    expect(describeError(new ApiError(403, 'repo_create_forbidden', msg))).toBe(msg)
    expect(describeError(new ApiError(404, 'creation_rule_not_found', 'x'))).toContain('rule')
  })

  it('explains the last-owner error', () => {
    const e = new ApiError(409, 'last_org_owner', 'x')
    expect(describeError(e)).toContain('at least one owner')
  })
})

describe('PynOrgForm', () => {
  it('emits the trimmed name and shows an error', async () => {
    const w = mount(PynOrgForm, { props: { error: 'taken' } })
    await w.find('input').setValue(' studio ')
    await w.find('form').trigger('submit')
    expect(w.emitted('submit')?.[0]).toEqual(['studio'])
    expect(w.find('[role=alert]').text()).toBe('taken')
  })
})

describe('NewOrgView', () => {
  it('shows the name problem while typing', async () => {
    const router = makeRouter(createMemoryHistory())
    const w = mount(NewOrgView, { global: { plugins: [router] } })
    await w.find('input').setValue('Bad.Name')
    expect(w.text()).toContain('"Bad.Name" is not a valid name.')
    await w.find('input').setValue('Art Studio')
    expect(w.text()).not.toContain('is not a valid name.')
  })

  it('previews the stored form of a valid name', async () => {
    const router = makeRouter(createMemoryHistory())
    const w = mount(NewOrgView, { global: { plugins: [router] } })
    await w.find('input').setValue('Art Studio')
    expect(w.text()).toContain('art-studio')
  })

  it('sends the canonical name and navigates to the name the server returns', async () => {
    const fn = vi.fn(
      async () => new Response(JSON.stringify({ name: 'art-studio' }), { status: 201 }),
    )
    vi.stubGlobal('fetch', fn)
    const router = makeRouter(createMemoryHistory())
    const push = vi.spyOn(router, 'push').mockResolvedValue(undefined)
    const w = mount(NewOrgView, { global: { plugins: [router] } })
    await w.find('input').setValue('  Art Studio ')
    await w.find('form').trigger('submit')
    await flushPromises()
    const call = (fn.mock.calls as unknown as [string, RequestInit][]).find(
      (c) => c[1]?.method === 'POST' && c[0].endsWith('/v1/orgs'),
    )
    expect(JSON.parse(String(call?.[1].body))).toEqual({ name: 'art-studio' })
    expect(push).toHaveBeenCalledWith('/art-studio')
  })

  it('words a taken name against the canonical form', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ code: 'user_exists', message: 'x' }), { status: 409 }),
      ),
    )
    const router = makeRouter(createMemoryHistory())
    const w = mount(NewOrgView, { global: { plugins: [router] } })
    await w.find('input').setValue('Art Studio')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(w.find('[role=alert]').text()).toContain('"art-studio" is already taken')
  })
})

describe('PynOrgList', () => {
  it('links each organization with its role and date', () => {
    const w = mount(PynOrgList, { props: { orgs } })
    expect(w.find('a').attributes('href')).toBe('/studio')
    expect(w.find('[data-role]').text()).toBe('owner')
    expect(w.text()).toContain('Sep 02 2026')
  })

  it('offers to create one when empty', () => {
    expect(
      mount(PynOrgList, { props: { orgs: [] } })
        .find('a')
        .attributes('href'),
    ).toBe('/_/new-org')
  })
})

describe('PynOrgHeader', () => {
  it('marks the organization and links only the tabs the role allows', () => {
    const w = mount(PynOrgHeader, {
      props: { name: 'studio', createdAt: '2026-09-02T08:00:00Z', role: 'member' },
    })
    expect(w.find('[data-kind]').text()).toBe('organization')
    expect(w.findAll('nav a').map((a) => a.attributes('href'))).toEqual([
      '/studio',
      '/studio/-/repositories',
      '/studio/-/teams',
      '/studio/-/members',
    ])
  })
})

describe('PynOrgMembers', () => {
  const props = { members: orgMembers, self: 'alice', owner: true }
  const buttons = (w: ReturnType<typeof mount>, text: string) =>
    w.findAll('button').filter((b) => b.text().startsWith(text))

  it('lets an owner add a member with a role', async () => {
    const w = mount(PynOrgMembers, { props: { ...props, adding: true } })
    const form = w.findAll('form').at(-1)!
    await form.find('input').setValue(' dave ')
    await form.find('select').setValue('owner')
    await form.trigger('submit')
    expect(w.emitted('add')?.[0]).toEqual([{ user: 'dave', role: 'owner' }])
  })

  it('emits a role change', async () => {
    const w = mount(PynOrgMembers, { props })
    await w.find('select[aria-label="Role of bob"]').setValue('owner')
    expect(w.emitted('setRole')?.[0]).toEqual([{ user: 'bob', role: 'owner' }])
  })

  it('confirms before removing and before leaving', async () => {
    const w = mount(PynOrgMembers, { props })
    await buttons(w, 'Remove')[0].trigger('click')
    expect(w.emitted('remove')).toBeUndefined()
    await w.find('form').trigger('submit')
    expect(w.emitted('remove')?.[0]).toEqual(['bob'])
  })

  it('gives a plain member only a Leave button on their own row', () => {
    const w = mount(PynOrgMembers, { props: { ...props, self: 'bob', owner: false } })
    expect(w.findAll('select')).toHaveLength(0)
    expect(w.findAll('button').map((b) => b.text())).toEqual(['Leave'])
    expect(w.text()).not.toContain('Add an existing account')
  })

  it('shows the server error', () => {
    const w = mount(PynOrgMembers, { props: { ...props, error: 'last owner' } })
    expect(w.find('[role=alert]').text()).toBe('last owner')
  })
})

describe('PynOrgDelete', () => {
  it('enables deletion only once the name is typed', async () => {
    const w = mount(PynOrgDelete, { props: { name: 'studio' } })
    const button = w.find('button')
    expect(button.attributes('disabled')).toBeDefined()
    await w.find('input').setValue('studio')
    expect(button.attributes('disabled')).toBeUndefined()
    await w.find('form').trigger('submit')
    expect(w.emitted('remove')).toHaveLength(1)
  })
})

describe('owner picker and headers', () => {
  it('hides the picker without a choice and emits the picked owner', async () => {
    const solo = mount(PynRepoForm, { props: { owner: 'alice', owners: ['alice'] } })
    expect(solo.findAll('select')).toHaveLength(1)
    const w = mount(PynRepoForm, { props: { owner: 'alice', owners: ['alice', 'studio'] } })
    await w.findAll('select')[0].setValue('studio')
    expect(w.findAll('select')).toHaveLength(2)
    expect(w.emitted('update:owner')?.[0]).toEqual(['studio'])
  })

  it('offers organization creation in the create menu', async () => {
    const bar = mount(PynTopBar, { props: { user: 'alice', repos: [], theme: 'system' } })
    await bar.find('[aria-label="Create"]').trigger('click')
    expect(bar.find('a[href="/_/new-org"]').exists()).toBe(true)
  })
})

describe('OrgMembersView', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('loads members and surfaces the last-owner error on remove', async () => {
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        calls.push(`${init?.method ?? 'GET'} ${url}`)
        if (init?.method === 'DELETE')
          return Promise.resolve(
            new Response(JSON.stringify({ code: 'last_org_owner', message: 'm' }), { status: 409 }),
          )
        const body = url.endsWith('/invitations') ? [] : { members: orgMembers, next_after: null }
        return Promise.resolve(new Response(JSON.stringify(body)))
      }),
    )
    const w = mount(OrgMembersView, {
      global: {
        provide: {
          [sessionKey as symbol]: { user: ref('alice'), admin: ref(false), expire: () => {} },
          [orgKey as symbol]: {
            name: computed(() => 'studio'),
            org: ref(orgs[0]),
            frozen: ref(false),
            reload: async () => {},
          },
        },
      },
    })
    await flushPromises()
    expect(calls).toContain('GET /v1/orgs/studio/members')
    await w
      .findAll('button')
      .find((b) => b.text() === 'Leave')!
      .trigger('click')
    await w.find('form').trigger('submit')
    await flushPromises()
    expect(calls).toContain('DELETE /v1/orgs/studio/members/alice')
    expect(w.text()).toContain('at least one owner')
  })
})

describe('PynOrgRepoPolicy', () => {
  const props = { policy: repoPolicy, teams: teams.map((t) => t.slug), members: ['bob', 'carol'] }

  it('lists rules with effect, kind, subject and scope', () => {
    const w = mount(PynOrgRepoPolicy, { props })
    expect(w.findAll('li')).toHaveLength(3)
    expect(w.findAll('li')[1].text()).toContain('deny')
    expect(w.findAll('li')[1].text()).toContain('carol')
    expect(
      (w.find('select[aria-label="Scope of deny user carol"]').element as HTMLSelectElement).value,
    ).toBe('public')
  })

  it('emits the base setting, a scope change and a removal', async () => {
    const w = mount(PynOrgRepoPolicy, { props })
    await w.find('select').setValue('both')
    expect(w.emitted('setBase')?.[0]).toEqual(['both'])
    await w.find('select[aria-label="Scope of deny user carol"]').setValue('both')
    expect(w.emitted('setRule')?.[0]).toEqual([
      { rule: { effect: 'deny', kind: 'user', subject: 'carol', scope: 'public' }, scope: 'both' },
    ])
    await w.find('button[aria-label="Remove deny user carol"]').trigger('click')
    expect(w.emitted('removeRule')?.[0]).toEqual([
      { effect: 'deny', kind: 'user', subject: 'carol', scope: 'public' },
    ])
  })

  it('adds a rule from the form and hides owner for deny', async () => {
    const w = mount(PynOrgRepoPolicy, { props })
    const form = w.find('form')
    const [effect, kind, subject, scope] = form.findAll('select')
    await kind.setValue('user')
    await subject.setValue('bob')
    await scope.setValue('private')
    await form.trigger('submit')
    expect(w.emitted('setRule')?.[0]).toEqual([
      { rule: { effect: 'allow', kind: 'user', subject: 'bob' }, scope: 'private' },
    ])
    await effect.setValue('deny')
    await kind.setValue('role')
    expect(subject.findAll('option').map((o) => o.text())).toEqual(['Choose a role', 'member'])
  })

  it('shows the error', () => {
    const w = mount(PynOrgRepoPolicy, { props: { ...props, error: 'nope' } })
    expect(w.find('[role=alert]').text()).toBe('nope')
  })
})

describe('OrgPolicyView', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('loads the policy for owners and saves the base setting', async () => {
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string, init?: RequestInit) => {
        calls.push(`${init?.method ?? 'GET'} ${url}`)
        if (url.endsWith('/repo-policy'))
          return Promise.resolve(new Response(JSON.stringify(repoPolicy)))
        const body = url.endsWith('/members') ? { members: [], next_after: null } : []
        return Promise.resolve(new Response(JSON.stringify(body)))
      }),
    )
    const w = mount(OrgPolicyView, {
      global: {
        provide: {
          [sessionKey as symbol]: { user: ref('alice'), admin: ref(false), expire: () => {} },
          [orgKey as symbol]: {
            name: computed(() => 'studio'),
            org: ref(orgs[0]),
            frozen: ref(false),
            reload: async () => {},
          },
        },
      },
    })
    await flushPromises()
    expect(calls).toContain('GET /v1/orgs/studio/repo-policy')
    await w.find('select').setValue('both')
    await flushPromises()
    expect(calls).toContain('PUT /v1/orgs/studio/repo-policy')
  })
})

describe('organization settings routes', () => {
  it('routes settings/policy to its own page', () => {
    expect(resolve('/studio/-/settings/policy').name).toBe('org-settings-policy')
  })

  it.each([
    ['members', 'org-settings-members'],
    ['teams', 'org-settings-teams'],
    ['usage', 'org-settings-usage'],
    ['audit', 'org-settings-audit'],
  ])('routes settings/%s to %s and keeps the old page', (section, name) => {
    expect(resolve(`/studio/-/settings/${section}`).name).toBe(name)
    expect(resolve(`/studio/-/${section}`).name).toMatch(/^(owner-usage|org-)/)
  })
})
