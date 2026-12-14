import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { ApiError } from '../src/api/client'
import type { Translate } from '../src/types/i18n.types'
import {
  useRestore,
  withFrom,
  type RestoreApi,
  type RestoreRequest,
} from '../src/state/restore.state'

function setup(over: Partial<RestoreApi> = {}, t?: Translate) {
  const api: RestoreApi = {
    restore: vi.fn(async () => undefined),
    lockOn: vi.fn(async () => null),
    checkout: vi.fn(async () => undefined),
    release: vi.fn(async () => undefined),
    ...over,
  }
  const done = vi.fn()
  let r!: ReturnType<typeof useRestore>
  mount(
    defineComponent({
      setup() {
        r = useRestore(api, done, t)
        return () => null
      },
    }),
  )
  return { api, done, r }
}

const lockRequired = new ApiError(409, 'lock_required', 'lock it first')
const req = (over: Partial<RestoreRequest> = {}): RestoreRequest => ({
  path: 'a.bin',
  branch: 'dev',
  revision: 1,
  head: { id: 3, commit: 'c3' },
  ...over,
})

describe('restore', () => {
  it('sends the head the page showed and reports done with the request', async () => {
    const { api, done, r } = setup()
    await r.restore(req())
    expect(api.restore).toHaveBeenCalledWith(req())
    expect(api.checkout).not.toHaveBeenCalled()
    expect(done).toHaveBeenCalledWith(req())
  })

  it('refuses the current version', async () => {
    const { api, r } = setup()
    await r.restore(req({ revision: 3 }))
    expect(api.restore).not.toHaveBeenCalled()
    expect(r.error.value).toMatch(/already the current/)
    expect(r.failedFor.value).toBe(3)
  })

  it('flags a newer version as stale, and clears the error', async () => {
    const { r } = setup({
      restore: vi.fn().mockRejectedValue(new ApiError(409, 'stale_base', 'newer')),
    })
    await r.restore(req())
    expect(r.stale.value).toBe(true)
    expect(r.error.value).not.toBe('')
    r.clear()
    expect(r.stale.value).toBe(false)
    expect(r.error.value).toBe('')
  })

  it('takes a free lock when one is required, and gives it back if the restore fails', async () => {
    const restore = vi
      .fn()
      .mockRejectedValueOnce(lockRequired)
      .mockRejectedValueOnce(new ApiError(500, 'internal', 'boom'))
    const { api, done, r } = setup({ restore })
    await r.restore(req())
    expect(api.checkout).toHaveBeenCalledWith(req())
    expect(api.release).toHaveBeenCalledWith('a.bin')
    expect(r.error.value).toBe('boom')
    expect(done).not.toHaveBeenCalled()
  })

  it('leaves the lock to the server after a restore, and names another holder', async () => {
    const restore = vi.fn().mockRejectedValueOnce(lockRequired).mockResolvedValueOnce(undefined)
    const ok = setup({ restore })
    await ok.r.restore(req())
    expect(ok.api.release).not.toHaveBeenCalled()
    expect(ok.done).toHaveBeenCalled()

    const held = setup({
      restore: vi.fn().mockRejectedValue(lockRequired),
      lockOn: vi.fn(async () => ({ owner: 'carol' })),
    })
    await held.r.restore(req())
    await flushPromises()
    expect(held.api.checkout).not.toHaveBeenCalled()
    expect(held.r.error.value).toBe('carol holds the lock on this file.')
  })

  it('words its own errors from the message files', async () => {
    const fake = ((key: string, named?: { owner?: string }) =>
      `<${key} ${named?.owner ?? ''}>`) as unknown as Translate
    const current = setup({}, fake)
    await current.r.restore({ ...req(), revision: 3, head: { id: 3 } })
    expect(current.r.error.value).toBe('<errors.alreadyCurrent >')
    const held = setup(
      {
        restore: vi.fn().mockRejectedValue(lockRequired),
        lockOn: vi.fn(async () => ({ owner: 'carol' })),
      },
      fake,
    )
    await held.r.restore(req())
    expect(held.r.error.value).toBe('<errors.lockHeldBy carol>')
  })

  it('links a commit view back to the branch it came from', () => {
    expect(withFrom('/a/b/blob/x?branch=abc', 'dev')).toBe('/a/b/blob/x?branch=abc&from=dev')
    expect(withFrom('/a/b/blob/x', 'dev/x')).toBe('/a/b/blob/x?from=dev%2Fx')
    expect(withFrom('/a/b/blob/x', undefined)).toBe('/a/b/blob/x')
  })
})
