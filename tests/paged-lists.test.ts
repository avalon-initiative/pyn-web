import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { useAuditLog } from '../src/state/audit.state'
import { sessionKey } from '../src/state/context.state'
import { useExplore } from '../src/state/explore.state'
import { freshPrompt } from '../src/state/fresh.state'
import { usePeople } from '../src/state/people.state'

const session = { user: ref('alice'), admin: ref(false), expire: vi.fn() }

function inView<T>(use: () => T): T {
  let made!: T
  const View = defineComponent({
    setup() {
      made = use()
      return () => h('div')
    },
  })
  mount(View, { global: { provide: { [sessionKey as symbol]: session } } })
  return made
}

/** Holds every request until the test answers it. */
function held() {
  const requests: { url: string; answer: (body: unknown, status?: number) => void }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(
      (url: string) =>
        new Promise<Response>((resolve) => {
          requests.push({
            url,
            answer: (body, status = 200) => resolve(Response.json(body, { status })),
          })
        }),
    ),
  )
  return requests
}

const sent = (requests: unknown[], n: number) => vi.waitFor(() => expect(requests).toHaveLength(n))
const ended = { code: 'unauthenticated', message: 'x' }
const entry = (id: number) => ({ id, action: 'lock', actor: 'bob', at: '2026-10-01T09:00:00Z' })

afterEach(() => {
  vi.unstubAllGlobals()
  session.expire.mockClear()
  freshPrompt.value = null
})

describe('explore', () => {
  it('turns a 401 into a refusal without ending the session', async () => {
    const requests = held()
    const list = inView(() => useExplore())
    const loading = list.load()
    await sent(requests, 1)
    requests[0]!.answer(ended, 401)
    await loading
    expect(list.refused.value).toBe(true)
    expect(session.expire).not.toHaveBeenCalled()
  })

  it('drops the answer to an older request', async () => {
    const requests = held()
    const list = inView(() => useExplore())
    const first = list.load()
    const second = list.load()
    await sent(requests, 2)
    requests[1]!.answer({ repos: [{ name: 'new' }], next_after: null })
    await second
    requests[0]!.answer({ repos: [{ name: 'old' }], next_after: 'old' })
    await first
    expect(list.repos.value.map((r) => r.name)).toEqual(['new'])
    expect(list.next.value).toBeNull()
  })
})

describe('people', () => {
  it('drops the answer to an older search', async () => {
    const requests = held()
    const list = inView(() => usePeople())
    const first = list.search('a')
    const second = list.search('ab')
    await sent(requests, 2)
    requests[1]!.answer({ people: [{ identity: { user: 'abe' } }] })
    await second
    requests[0]!.answer({ people: [{ identity: { user: 'amy' } }], next_after: 'amy' })
    await first
    expect(list.people.value.map((p) => p.identity.user)).toEqual(['abe'])
    expect(list.next.value).toBeNull()
  })

  it('ends the session on a 401', async () => {
    const requests = held()
    const list = inView(() => usePeople())
    const loading = list.search('')
    await sent(requests, 1)
    requests[0]!.answer(ended, 401)
    await loading
    expect(session.expire).toHaveBeenCalledOnce()
  })
})

describe('audit log', () => {
  it('drops the answer to an older filter', async () => {
    const answers: ((id: number) => void)[] = []
    const log = inView(() =>
      useAuditLog(
        () =>
          new Promise((resolve) => {
            answers.push((id) => resolve({ entries: [entry(id)], next_before: id } as never))
          }),
      ),
    )
    const first = log.load()
    const second = log.load()
    answers[1]!(2)
    await second
    answers[0]!(1)
    await first
    expect(log.entries.value.map((e) => (e as unknown as { id: number }).id)).toEqual([2])
    expect(log.next.value).toBe(2)
  })

  it('appends older entries, and asks for a second factor when the server wants one', async () => {
    const requests = held()
    const { listServerAudit } = await import('../src/api/admin')
    const log = inView(() => useAuditLog(listServerAudit))
    const loading = log.load()
    await sent(requests, 1)
    requests[0]!.answer({ code: 'fresh_check_required', message: 'x' }, 403)
    await vi.waitFor(() => expect(freshPrompt.value).not.toBeNull())
    freshPrompt.value!.settle(true)
    await sent(requests, 2)
    requests[1]!.answer({ entries: [entry(9)], next_before: 9 })
    await loading
    const older = log.more()
    await sent(requests, 3)
    expect(requests[2]!.url).toContain('before=9')
    requests[2]!.answer({ entries: [entry(8)], next_before: null })
    await older
    expect(log.entries.value).toHaveLength(2)
    expect(log.next.value).toBeNull()
  })
})
