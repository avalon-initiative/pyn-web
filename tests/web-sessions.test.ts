import { PynSessionList } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import { setCsrfToken } from '../src/state/csrf.state'
import { sessionKey } from '../src/state/context.state'
import SecurityView from '../src/views/SecurityView.vue'

vi.mock('../src/api/two-factor')
vi.mock('../src/api/admin')

const row = (id: string, current = false) => ({
  id,
  current,
  created_at: '2026-12-01T00:00:00Z',
  last_used_at: '2026-12-02T00:00:00Z',
  expires_at: '2026-12-31T00:00:00Z',
})
const reply = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

let rows = [row('here', true), row('there')]
let sent: { line: string; csrf: string | null }[] = []
let answer: () => Response = () => reply(204)
const signedOut = vi.fn()
const expire = vi.fn()

beforeEach(() => {
  rows = [row('here', true), row('there')]
  sent = []
  answer = () => reply(204)
  signedOut.mockReset()
  expire.mockReset()
  setCsrfToken('tok')
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (!url.startsWith('/v1/me/sessions')) return reply(200, [])
    const method = init.method ?? 'GET'
    if (method === 'GET') {
      sent.push({ line: 'GET', csrf: null })
      return reply(200, rows)
    }
    const csrf = new Headers(init.headers).get('X-Pyn-CSRF')
    sent.push({ line: `${method} ${url}`, csrf })
    return answer()
  })
})

const mounted: ReturnType<typeof mount>[] = []
afterEach(() => {
  mounted.splice(0).forEach((w) => w.unmount())
  setCsrfToken('')
  vi.unstubAllGlobals()
})

async function open() {
  const w = mount(SecurityView, {
    global: {
      provide: {
        [sessionKey as symbol]: { user: ref('wendy'), admin: ref(false), expire, signedOut },
      },
    },
  })
  mounted.push(w)
  await flushPromises()
  const list = w.findComponent(PynSessionList)
  return { w, list }
}

const lines = () => sent.map((s) => s.line)

describe('sessions in account security', () => {
  it('lists the sessions', async () => {
    const { list } = await open()
    expect(list.props('sessions')).toEqual(rows)
  })

  it('ends another session with the CSRF header and reads the list again', async () => {
    const { list } = await open()
    list.vm.$emit('update:ending', 'there')
    rows = [row('here', true)]
    list.vm.$emit('end', { id: 'there', current: false })
    await flushPromises()
    expect(sent[1]).toEqual({ line: 'DELETE /v1/me/sessions/there', csrf: 'tok' })
    expect(list.props('ending')).toBeNull()
    expect(list.props('sessions')).toEqual(rows)
    expect(signedOut).not.toHaveBeenCalled()
  })

  it('goes to sign-in after ending the current session', async () => {
    const { list } = await open()
    list.vm.$emit('end', { id: 'here', current: true })
    await flushPromises()
    expect(signedOut).toHaveBeenCalledOnce()
    expect(lines()).toEqual(['GET', 'DELETE /v1/me/sessions/here'])
  })

  it('signs out everywhere', async () => {
    const { list } = await open()
    list.vm.$emit('end-all')
    await flushPromises()
    expect(sent[1]).toEqual({ line: 'DELETE /v1/me/sessions', csrf: 'tok' })
    expect(signedOut).toHaveBeenCalledOnce()
  })

  it.each([false, true])(
    'reads the list again when the session is already gone (current: %s)',
    async (current) => {
      answer = () => reply(404, { code: 'session_not_found', message: 'no such session' })
      const { list } = await open()
      list.vm.$emit('update:ending', 'there')
      list.vm.$emit('end', { id: 'there', current })
      await flushPromises()
      expect(lines()).toEqual(['GET', 'DELETE /v1/me/sessions/there', 'GET'])
      expect(list.props('ending')).toBeNull()
      expect(list.props('dialogError')).toBe('')
      expect(signedOut).not.toHaveBeenCalled()
    },
  )

  it('keeps the dialog open with the error when ending fails', async () => {
    answer = () => reply(500, { code: 'internal', message: 'broke' })
    const { list } = await open()
    list.vm.$emit('update:ending', 'there')
    await flushPromises()
    list.vm.$emit('end', { id: 'there', current: false })
    await flushPromises()
    expect(list.props('ending')).toBe('there')
    expect(list.props('dialogError')).toBe('broke')
    list.vm.$emit('update:ending', null)
    await flushPromises()
    expect(list.props('dialogError')).toBe('')
  })
})
