import { orgSettingsNav, PynOrgSettingsLayout } from '@avalon-initiative/pyn-common-ui'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { orgKey } from '../src/state/context.state'
import { withOrgWebhooks } from '../src/state/repo-tabs.state'
import OrgSettingsLayout from '../src/views/OrgSettingsLayout.vue'

describe('organization webhooks section', () => {
  it('is listed for owners only, before storage and audit', () => {
    expect(withOrgWebhooks(orgSettingsNav('owner')).map((i) => i.section)).toEqual([
      'settings',
      'members',
      'teams',
      'policy',
      'webhooks',
      'usage',
      'audit',
    ])
    expect(withOrgWebhooks(orgSettingsNav('member'))).toEqual([])
  })

  it('has its own settings route', () => {
    const router = makeRouter(createMemoryHistory())
    expect(router.resolve('/acme/-/settings/webhooks').name).toBe('org-settings-webhooks')
  })

  it('links to it from organization settings', async () => {
    const router = makeRouter(createMemoryHistory())
    await router.push('/acme/-/settings/webhooks')
    const w = mount(OrgSettingsLayout, {
      global: {
        plugins: [router],
        stubs: { RouterView: true },
        provide: { [orgKey as symbol]: { name: ref('acme'), org: ref({ role: 'owner' }) } },
      },
    })
    await flushPromises()
    const layout = w.findComponent(PynOrgSettingsLayout)
    expect(layout.props('current')).toBe('webhooks')
    expect(layout.props('sections')).toContainEqual(
      expect.objectContaining({ id: 'webhooks', href: '/acme/-/settings/webhooks' }),
    )
    expect(w.find('[aria-current="page"]').text()).toBe('Webhooks')
  })
})
