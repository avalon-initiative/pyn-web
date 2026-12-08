import { PynViewError } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, ref } from 'vue'
import type { Component } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { orgKey, sessionKey } from '../src/state/context.state'
import AdminAccessView from '../src/views/AdminAccessView.vue'
import AdminTwoFactorView from '../src/views/AdminTwoFactorView.vue'
import OrgMembersView from '../src/views/OrgMembersView.vue'
import { stubFetch } from './helpers/http'

const session = { user: ref('alice'), admin: ref(true), expire: vi.fn() }
const org = {
  name: computed(() => 'studio'),
  org: ref(null),
  frozen: ref(false),
  reload: async () => {},
}

afterEach(() => vi.unstubAllGlobals())

describe('a view that cannot load', () => {
  it.each([
    ['server access', AdminAccessView],
    ['two-factor requirement', AdminTwoFactorView],
    ['organization members', OrgMembersView],
  ] as [string, Component][])('says so for %s', async (_, view) => {
    stubFetch(async () => Response.json({ code: 'error', message: 'it broke' }, { status: 500 }))
    const router = makeRouter(createMemoryHistory())
    const w = mount(view, {
      global: {
        plugins: [router],
        provide: { [sessionKey as symbol]: session, [orgKey as symbol]: org },
      },
    })
    await flushPromises()
    expect(w.findComponent(PynViewError).text()).toContain('it broke')
  })
})
