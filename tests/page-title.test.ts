import { describe, expect, it } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { pageName, pageTitle, usePageTitle } from '../src/state/page-title.state'

const router = makeRouter(createMemoryHistory())
const title = (path: string) => pageTitle(pageName(router.resolve(path)), 'PYN')

describe('page title', () => {
  it.each([
    // Account
    ['/_/locks', 'Your locks · PYN'],
    ['/_/explore', 'Explore · PYN'],
    ['/_/settings/keys', 'SSH keys · PYN'],
    ['/_/settings/tokens/new', 'New token · PYN'],
    // Administration
    ['/_/admin/access', 'Server access · PYN'],
    ['/_/admin/audit', 'Audit log · PYN'],
    // Owners and organizations
    ['/alice', 'alice · PYN'],
    ['/acme/-/members', 'People · PYN'],
    ['/acme/-/teams/art', 'art · PYN'],
    ['/acme/-/settings/policy', 'Repository policy · PYN'],
    // Repositories
    ['/studio/game', 'studio/game · PYN'],
    ['/studio/game/blob/src/a.txt', 'studio/game · PYN'],
    ['/studio/game/pulls/7', 'studio/game · PYN'],
    ['/studio/game/settings/rules', 'studio/game · PYN'],
  ])('%s reads %s', (path, expected) => {
    expect(title(path)).toBe(expected)
  })

  it.each([
    ['/platform', 'Platform · PYN'],
    ['/about', 'About · PYN'],
    ['/verify-email', 'Verify email · PYN'],
    ['/a/b/c', 'Page not found · PYN'],
  ])('names %s, which has no trail, as %s', (path, expected) => {
    expect(title(path)).toBe(expected)
  })

  it('keeps the plain base title on the dashboard', () => {
    expect(title('/')).toBe('PYN')
  })

  it('names the sign-in pages, and a page gets its own title back after them', async () => {
    document.title = 'PYN'
    const r = makeRouter(createMemoryHistory())
    const named = ref<string>()
    const scope = effectScope()
    scope.run(() => usePageTitle(() => r.currentRoute.value, named))

    await r.push('/_/explore')
    await nextTick()
    expect(document.title).toBe('Explore · PYN')

    named.value = 'Sign In'
    await nextTick()
    expect(document.title).toBe('Sign In · PYN')

    named.value = undefined
    await r.push('/studio/game')
    await nextTick()
    expect(document.title).toBe('studio/game · PYN')
    scope.stop()
  })
})
