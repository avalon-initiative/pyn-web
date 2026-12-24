import { afterEach, describe, expect, it, vi } from 'vitest'
import { call, api } from '../src/api/http'
import { describeError } from '../src/state/error.state'
import { reply } from './helpers/http'

const ID = '0123456789abcdef0123456789abcdef'

async function failed(status: number, code: string, headers: Record<string, string>) {
  vi.stubGlobal('fetch', async () => reply(status, { code, message: 'It broke.' }, headers))
  return describeError(await call(api.GET('/v1/repos')).catch((e: unknown) => e))
}

afterEach(() => vi.unstubAllGlobals())

describe('the reference id on errors', () => {
  it('follows the message of a server fault', async () => {
    expect(await failed(500, 'internal', { 'X-Request-Id': ID })).toBe(
      `It broke. (Reference ID: ${ID})`,
    )
  })

  it('is left off a refusal of what was asked', async () => {
    expect(await failed(409, 'brand_new_code', { 'X-Request-Id': ID })).toBe('It broke.')
  })

  it('is left off when the answer has none, or not a plain one', async () => {
    expect(await failed(500, 'internal', {})).toBe('It broke.')
    expect(await failed(500, 'internal', { 'X-Request-Id': 'a b' })).toBe('It broke.')
  })
})
