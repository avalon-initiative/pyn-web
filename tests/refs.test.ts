import { describe, expect, it } from 'vitest'
import { createMemoryHistory } from 'vue-router'
import { makeRouter } from '../src/router'
import { refHrefFor } from '../src/state/refs.state'

describe('references', () => {
  const at = async (path: string) => {
    const router = makeRouter(createMemoryHistory())
    await router.push(path)
    return refHrefFor(router)
  }

  it('addresses a pull request and an issue of the current repository', async () => {
    const href = await at('/acme/game/history')
    expect(href({ kind: 'pull', number: 4 })).toBe('/acme/game/pulls/4')
    expect(href({ kind: 'issue', number: 4 })).toBe('/acme/game/issues/4')
  })

  it('prefers the repository written in the reference', async () => {
    const href = await at('/acme/game')
    expect(href({ kind: 'pull', number: 2, owner: 'other', name: 'tool' })).toBe(
      '/other/tool/pulls/2',
    )
  })

  it('leaves text alone where the route has no repository', async () => {
    expect((await at('/'))({ kind: 'issue', number: 1 })).toBeUndefined()
  })
})
