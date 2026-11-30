import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../src/api/preferences'
import {
  commentOrder,
  ensurePreferences,
  preferences,
  resetPreferences,
} from '../src/state/preferences.state'
import { clearSessionData } from '../src/state/session-data.state'

vi.mock('../src/api/preferences')
vi.mock('../src/api/repos')
vi.mock('../src/api/orgs')

beforeEach(() => {
  vi.resetAllMocks()
  resetPreferences()
})

describe('account preferences', () => {
  it('loads once while a load is in flight and after it lands', async () => {
    vi.mocked(api.fetchPreferences).mockResolvedValue({ comment_order: 'newest_first' })
    await Promise.all([ensurePreferences('al'), ensurePreferences('al')])
    await ensurePreferences('al')
    expect(api.fetchPreferences).toHaveBeenCalledTimes(1)
    expect(commentOrder.value).toBe('newest_first')
  })

  it('retries after a failure', async () => {
    vi.mocked(api.fetchPreferences).mockRejectedValueOnce(new Error('down'))
    await ensurePreferences('al')
    expect(preferences.value).toBeNull()
    vi.mocked(api.fetchPreferences).mockResolvedValue({ comment_order: 'newest_first' })
    await ensurePreferences('al')
    expect(commentOrder.value).toBe('newest_first')
  })

  it('loads again for another account', async () => {
    vi.mocked(api.fetchPreferences).mockResolvedValueOnce({ comment_order: 'newest_first' })
    await ensurePreferences('al')
    vi.mocked(api.fetchPreferences).mockResolvedValueOnce({ comment_order: 'oldest_first' })
    await ensurePreferences('bo')
    expect(api.fetchPreferences).toHaveBeenCalledTimes(2)
    expect(commentOrder.value).toBe('oldest_first')
  })

  it('drops the preferences on sign-out, including a load still in flight', async () => {
    let answer: (p: api.Preferences) => void = () => undefined
    vi.mocked(api.fetchPreferences).mockReturnValue(new Promise((r) => (answer = r)))
    const pending = ensurePreferences('al')
    clearSessionData()
    answer({ comment_order: 'newest_first' })
    await pending
    await flushPromises()
    expect(preferences.value).toBeNull()
    expect(commentOrder.value).toBe('oldest_first')
  })
})
