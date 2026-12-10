import { PynConfirmDialog, PynRepoCollaborators } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { repoKey, sessionKey } from '../src/state/context.state'
import RepoMembersView from '../src/views/RepoMembersView.vue'
import { json, refuse, stubFetch } from './helpers/http'

const grants = [
  { role: 'writer', permissions: ['read', 'lock', 'checkin'] },
  { role: 'admin', permissions: ['read', 'lock', 'checkin', 'manage_users', 'manage_roles'] },
]
const direct = (user: string, role: string) => ({ user, role, source: 'direct' })

interface Setup {
  viewer?: string
  owner?: string
  members?: ReturnType<typeof direct>[]
  admin?: boolean
  mode?: string
}

const mounted: { unmount(): void }[] = []
afterEach(() => {
  mounted.splice(0).forEach((w) => w.unmount())
  vi.unstubAllGlobals()
})

async function open(setup: Setup = {}) {
  const { viewer = 'ann', owner = 'ann', admin = false, mode = 'invite' } = setup
  const members = setup.members ?? [direct('ann', 'admin'), direct('bob', 'admin')]
  const calls: string[] = []
  stubFetch((url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (method !== 'GET') calls.push(`${method} ${url} ${init?.body ?? ''}`)
    const [, , , , , part, name] = url.split('?')[0]!.split('/')
    if (url === '/v1/registration') return json({ registration: mode })
    if (method === 'PUT' && part === 'members') {
      const member = members.find((m) => m.user === name)
      if (!member) return refuse(404, 'user_not_found', 'no such user')
      member.role = JSON.parse(String(init!.body)).role
      return new Response(null, { status: 204 })
    }
    if (method === 'POST' && part === 'users') return json({ user: 'dana', status: 'active' }, 201)
    if (part === 'members') return json({ members, next_after: null })
    if (part === 'roles') return json(grants)
    if (part === 'invites') return json([])
    return json({})
  })
  const router = makeRouter(createMemoryHistory())
  await router.push(`/${owner}/game/settings/members`)
  const permissions = ref(['read', 'manage_users'])
  const reload = vi.fn(async () => {
    const mine = members.find((m) => m.user === viewer)
    if (mine && mine.role !== 'admin') permissions.value = ['read']
  })
  const w = mount(RepoMembersView, {
    attachTo: document.body,
    global: {
      plugins: [router],
      provide: {
        [sessionKey as symbol]: { user: ref(viewer), admin: ref(admin) },
        [repoKey as symbol]: {
          target: computed(() => ({ owner, name: 'game' })),
          repo: ref({ visibility: 'private' }),
          permissions,
          org: ref(null),
          frozen: ref(false),
          reload,
        },
      },
    },
  })
  mounted.push(w)
  await flushPromises()
  const page = w.findComponent(PynRepoCollaborators)
  const dialog = () => w.findComponent(PynConfirmDialog)
  const rowRole = (name: string) =>
    page.props('rows').find((r: { name: string }) => r.name === name)?.role
  const emit = async (event: string, value: unknown) => {
    page.vm.$emit(event, value)
    await flushPromises()
  }
  return { w, page, dialog, calls, router, reload, rowRole, emit }
}

describe('access page of a repository owned by a person', () => {
  it("marks the owner's row and nobody else's", async () => {
    const { page } = await open()
    expect(page.props('rows').map((r: { owner?: boolean }) => !!r.owner)).toEqual([true, false])
  })

  it('changes another role without a confirmation', async () => {
    const { dialog, calls, emit, rowRole } = await open()
    await emit('setRole', { name: 'bob', role: 'writer' })
    expect(dialog().props('open')).toBe(false)
    expect(calls).toEqual(['PUT /v1/repos/ann/game/members/bob {"role":"writer"}'])
    expect(rowRole('bob')).toBe('writer')
  })

  it("confirms a change to the viewer's own role, saying what is lost", async () => {
    const { w, dialog, calls, router, reload, emit, rowRole } = await open({ viewer: 'bob' })
    await emit('setRole', { name: 'bob', role: 'writer' })
    expect(dialog().props('open')).toBe(true)
    expect(document.body.textContent).toContain('your own role from admin to writer')
    expect(document.body.textContent).toContain('Manage people, Manage roles')
    expect(document.body.textContent).toContain('will not be able to manage access')
    expect(calls).toEqual([])
    expect(rowRole('bob')).toBe('writer')

    dialog().vm.$emit('close')
    await flushPromises()
    expect(rowRole('bob')).toBe('admin')
    expect((w.find('select[aria-label="Role of bob"]').element as HTMLSelectElement).value).toBe(
      'admin',
    )
    expect(calls).toEqual([])

    await emit('setRole', { name: 'bob', role: 'writer' })
    dialog().vm.$emit('confirm')
    await flushPromises()
    expect(calls).toHaveLength(1)
    expect(reload).toHaveBeenCalled()
    expect(router.currentRoute.value.path).toBe('/ann/game')
  })

  it('confirms taking the role of the last admin', async () => {
    const members = [direct('cat', 'admin'), direct('bob', 'writer')]
    const { dialog, calls, emit } = await open({ members })
    await emit('setRole', { name: 'cat', role: 'writer' })
    expect(dialog().props('open')).toBe(true)
    expect(document.body.textContent).toContain('the last admin (cat)')
    expect(calls).toEqual([])
  })

  it('adds an existing account by name and role', async () => {
    const members = [direct('ann', 'admin')]
    const { calls, emit, page } = await open({ members })
    await page.setValue('people', 'adding')
    members.push(direct('dana', 'writer'))
    await emit('addUser', { username: 'Dana', password: '', role: 'writer' })
    expect(calls).toEqual(['PUT /v1/repos/ann/game/members/dana {"role":"writer"}'])
    expect(page.props('adding')).toBeUndefined()
  })

  it('confirms before Add a person changes the role you already hold', async () => {
    const { calls, emit, dialog } = await open({ viewer: 'bob' })
    await emit('addUser', { username: 'bob', password: '', role: 'writer' })
    expect(dialog().props('open')).toBe(true)
    expect(calls).toEqual([])
  })

  it.each([
    ['open', false, true],
    ['invite', false, false],
    ['invite', true, true],
  ])(
    'for an unknown name under %s registration (admin %s) offers creation: %s',
    async (mode, admin, canCreate) => {
      const { calls, emit, page } = await open({ mode, admin })
      await page.setValue('people', 'adding')
      await emit('addUser', { username: 'dana', password: '', role: 'writer' })
      expect(page.props('addPersonUnknown')).toBe('dana')
      expect(page.props('addPersonCanCreate')).toBe(canCreate)
      expect(page.props('addPersonError')).toBeFalsy()
      expect(page.props('adding')).toBe('people')
      expect(calls.some((c) => c.startsWith('POST'))).toBe(false)
    },
  )

  it('creates the account once a first password is set', async () => {
    const { calls, emit, page } = await open({ admin: true })
    await page.setValue('people', 'adding')
    await emit('addUser', { username: 'dana', password: 'long enough pw', role: 'writer' })
    expect(calls).toEqual([
      'POST /v1/repos/ann/game/users {"username":"dana","password":"long enough pw","role":"writer"}',
    ])
    expect(page.props('adding')).toBeUndefined()
  })
})
