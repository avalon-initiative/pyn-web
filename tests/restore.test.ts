import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { ApiError } from '../src/api/client'
import { useRestore, type RestoreApi } from '../src/state/restore.state'

function setup(over: Partial<RestoreApi> = {}) {
  const api: RestoreApi = {
    head: vi.fn(async () => ({ id: 3, commit: 'c3' })),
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
        r = useRestore(api, done)
        return () => null
      },
    }),
  )
  return { api, done, r }
}

const lockRequired = new ApiError(409, 'lock_required', 'lock it first')

describe('restore', () => {
  it('replaces the current version and reports done', async () => {
    const { api, done, r } = setup()
    await r.restore('a.bin', 1)
    expect(api.restore).toHaveBeenCalledWith('a.bin', 1, 3)
    expect(api.checkout).not.toHaveBeenCalled()
    expect(done).toHaveBeenCalled()
  })

  it('refuses the current version', async () => {
    const { api, r } = setup()
    await r.restore('a.bin', 3)
    expect(api.restore).not.toHaveBeenCalled()
    expect(r.error.value).toMatch(/already the current/)
    expect(r.failedFor.value).toBe(3)
  })

  it('takes a free lock when one is required, and gives it back if the restore fails', async () => {
    const restore = vi
      .fn()
      .mockRejectedValueOnce(lockRequired)
      .mockRejectedValueOnce(new ApiError(500, 'internal', 'boom'))
    const { api, done, r } = setup({ restore })
    await r.restore('a.bin', 1)
    expect(api.checkout).toHaveBeenCalledWith('a.bin', 'c3')
    expect(api.release).toHaveBeenCalledWith('a.bin')
    expect(r.error.value).toBe('boom')
    expect(done).not.toHaveBeenCalled()
  })

  it('keeps the lock it took when the restore succeeds, and names another holder', async () => {
    const restore = vi.fn().mockRejectedValueOnce(lockRequired).mockResolvedValueOnce(undefined)
    const ok = setup({ restore })
    await ok.r.restore('a.bin', 1)
    expect(ok.api.release).not.toHaveBeenCalled()
    expect(ok.done).toHaveBeenCalled()

    const held = setup({
      restore: vi.fn().mockRejectedValue(lockRequired),
      lockOn: vi.fn(async () => ({ owner: 'carol' })),
    })
    await held.r.restore('a.bin', 1)
    await flushPromises()
    expect(held.api.checkout).not.toHaveBeenCalled()
    expect(held.r.error.value).toBe('carol holds the lock on this file.')
  })
})
