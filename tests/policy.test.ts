import { afterEach, describe, expect, it, vi } from 'vitest'
import { checkin, checkout, putObject } from '../src/api/repos'
import { POLICY_PATH } from '../src/state/policy.state'
import { reply } from './helpers/http'

describe('commit api calls', () => {
  const r = { owner: 'o', name: 'n' }
  afterEach(() => vi.unstubAllGlobals())

  it('sends the base commit and branch when locking, and neither when absent', async () => {
    const fn = vi.fn().mockImplementation(() => Promise.resolve(reply(200, {})))
    vi.stubGlobal('fetch', fn)
    await checkout(r, 'a.bin', 'abc123', 'dev')
    await checkout(r, 'a.bin', null)
    const body = (i: number) => JSON.parse(fn.mock.calls[i][1].body)
    expect(body(0)).toEqual({ path: 'a.bin', base_commit: 'abc123', branch: 'dev' })
    expect(body(1)).toEqual({ path: 'a.bin' })
  })

  it('uploads the text and checks in, surfacing the error code', async () => {
    const fn = vi
      .fn()
      .mockResolvedValueOnce(reply(200, { content: 'b1' }))
      .mockResolvedValueOnce(reply(409, { code: 'stale_base', message: 'moved' }))
    vi.stubGlobal('fetch', fn)
    expect(await putObject(r, 'x')).toBe('b1')
    expect(fn.mock.calls[0][1]).toMatchObject({ method: 'PUT' })
    expect(Array.from(new Uint8Array(fn.mock.calls[0][1].body))).toEqual([120])
    const e = await checkin(r, { path: POLICY_PATH, content: 'b1', message: 'm' }).catch((x) => x)
    expect(e).toMatchObject({ code: 'stale_base', message: 'moved' })
  })
})
