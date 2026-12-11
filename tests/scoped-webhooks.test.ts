import {
  PynButton,
  PynDrawer,
  PynViewNotice,
  PynWebhookDetail,
  PynWebhookForm,
  PynWebhooks,
} from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import { orgKey, repoKey, sessionKey } from '../src/state/context.state'
import OrgWebhooksView from '../src/views/OrgWebhooksView.vue'
import RepoWebhooksView from '../src/views/RepoWebhooksView.vue'
import { json, stubFetch } from './helpers/http'

const SCOPES = [
  {
    scope: 'repository',
    BASE: '/v1/repos/acme/game/webhooks',
    View: RepoWebhooksView,
    needs: 'server 0.4.4 or later',
  },
  {
    scope: 'organization',
    BASE: '/v1/orgs/acme/webhooks',
    View: OrgWebhooksView,
    needs: 'a server newer than 0.4.5',
  },
] as const
const hook = (over = {}) => ({
  id: 1,
  name: 'ci',
  url: 'https://example.com/h',
  enabled: true,
  event_types: [],
  secrets: [{ id: 11, created_at: '2026-10-01T00:00:00Z', encrypted: true }],
  created_by: 'ann',
  created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-01T00:00:00Z',
  ...over,
})

type Sent = { method: string; url: string; body: string }

afterEach(() => {
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe.each(SCOPES)('$scope webhooks', ({ BASE, View, needs }) => {
  async function open(handler: (s: Sent) => Response | undefined = () => undefined) {
    const sent: Sent[] = []
    stubFetch(async (url: string, init: RequestInit) => {
      const s = { method: init?.method ?? 'GET', url, body: String(init?.body ?? '') }
      sent.push(s)
      const own = handler(s)
      if (own) return own
      if (url === BASE && s.method === 'GET') return json([hook()])
      if (url === BASE) return json({ webhook: hook({ id: 2 }), secret: 'pyn_whsec_x' }, 201)
      if (url === `${BASE}/event-types`) return json([{ name: 'lock.acquired', description: 'd' }])
      if (/\/deliveries(\?|$)/.test(url)) return json({ deliveries: [], next_before: null })
      if (url === `${BASE}/1/secrets`) return json({ secret_id: 12, secret: 'pyn_whsec_y' }, 201)
      if (url === `${BASE}/1/ping`) return json({ id: 'p', status: 'pending', event_id: 1 }, 202)
      return json(hook())
    })
    const w = mount(View, {
      attachTo: document.body,
      global: {
        provide: {
          [sessionKey as symbol]: { user: ref('ann'), admin: ref(false), expire: vi.fn() },
          [repoKey as symbol]: { target: computed(() => ({ owner: 'acme', name: 'game' })) },
          [orgKey as symbol]: { name: computed(() => 'acme'), org: ref({ role: 'owner' }) },
        },
      },
    })
    await flushPromises()
    const calls = () => sent.map((s) => `${s.method} ${s.url}`)
    const select = async () => {
      w.findComponent(PynWebhooks).vm.$emit('select', 1)
      await flushPromises()
    }
    const detail = () => w.findComponent(PynWebhookDetail)
    const ping = () =>
      w.findAllComponents(PynButton).find((b) => b.props('label') === 'Send test ping')
    const emit = async (event: string, ...args: unknown[]) => {
      detail().vm.$emit(event, ...args)
      await flushPromises()
    }
    return { w, sent, calls, select, detail, ping, emit }
  }

  it('lists the webhooks and event types of its scope', async () => {
    const { w, calls } = await open()
    expect(calls()).toEqual([`GET ${BASE}`, `GET ${BASE}/event-types`])
    expect(w.findComponent(PynWebhooks).props('webhooks')).toHaveLength(1)
    expect(w.findComponent(PynViewNotice).exists()).toBe(false)
  })

  it('creates a webhook and shows the secret once', async () => {
    const { w, sent } = await open((s) =>
      s.url === `${BASE}/2` ? json(hook({ id: 2 })) : undefined,
    )
    w.findComponent(PynWebhooks).vm.$emit('create')
    await flushPromises()
    w.findComponent(PynWebhookForm).vm.$emit('submit', {
      name: 'ci',
      url: 'https://example.com/h',
      event_types: ['lock.acquired'],
      enabled: true,
    })
    await flushPromises()
    const post = sent.find((s) => s.method === 'POST')!
    expect(post.url).toBe(BASE)
    expect(JSON.parse(post.body).event_types).toEqual(['lock.acquired'])
    expect(w.findComponent(PynWebhookForm).props('secret')).toBe('pyn_whsec_x')
    w.findComponent(PynDrawer).vm.$emit('close')
    await flushPromises()
    expect(w.findComponent(PynWebhookForm).exists()).toBe(false)
  })

  it('edits, rotates, retires, redelivers and deletes in its scope', async () => {
    const { select, emit, calls, detail } = await open()
    await select()
    await emit('update', { enabled: false })
    await emit('rotate-secret', 1)
    expect(detail().props('secret')).toBe('pyn_whsec_y')
    await emit('retire-secret', 11)
    await emit('redeliver', 'd1')
    await emit('delete', 1)
    expect(calls()).toEqual(
      expect.arrayContaining([
        `PATCH ${BASE}/1`,
        `POST ${BASE}/1/secrets`,
        `DELETE ${BASE}/1/secrets/11`,
        `POST ${BASE}/1/deliveries/d1/redeliver`,
        `DELETE ${BASE}/1`,
      ]),
    )
  })

  it('sends a test ping and rereads the delivery log', async () => {
    const { w, select, ping, calls } = await open()
    await select()
    ping()!.find('button').trigger('click')
    await flushPromises()
    expect(calls().slice(-2)).toEqual([`POST ${BASE}/1/ping`, `GET ${BASE}/1/deliveries`])
    expect(w.findComponent(PynViewNotice).text()).toContain('Test delivery queued')
  })

  it('says why a ping was refused', async () => {
    const { w, select, ping, detail } = await open((s) =>
      s.url.endsWith('/ping')
        ? json({ code: 'webhook_disabled', message: 'enable it first' }, 409)
        : undefined,
    )
    await select()
    ping()!.find('button').trigger('click')
    await flushPromises()
    expect(detail().props('error')).toContain('enable it first')
    expect(w.findComponent(PynViewNotice).exists()).toBe(false)
  })

  it('says so instead of failing on a server without the routes', async () => {
    const { w, calls } = await open((s) =>
      s.url === BASE ? json({ code: 'not_found', message: 'no such route' }, 404) : undefined,
    )
    expect(w.findComponent(PynViewNotice).text()).toContain(needs)
    expect(w.findComponent(PynWebhooks).exists()).toBe(false)
    expect(calls()).toEqual([`GET ${BASE}`])
  })

  it('keeps other list errors', async () => {
    const { w } = await open((s) =>
      s.url === BASE ? json({ code: 'forbidden', message: 'not yours' }, 403) : undefined,
    )
    expect(w.findComponent(PynWebhooks).props('error')).toContain('not yours')
  })
})
