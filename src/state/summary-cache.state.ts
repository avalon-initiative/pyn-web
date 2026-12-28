import { REFRESH_MS } from './refresh.state'
import { writeCount } from './writes.state'

/** The last summary read per branch, reused until the next poll would be due or anything was written. */
export function summaryCache<T>(read: (branch?: string) => Promise<T>) {
  const kept = new Map<string, { value: T; at: number; writes: number }>()
  let cleared = 0
  return {
    async get(branch?: string): Promise<{ value: T; reused: boolean }> {
      const key = branch ?? ''
      const hit = kept.get(key)
      if (hit && hit.writes === writeCount() && Date.now() - hit.at < REFRESH_MS)
        return { value: hit.value, reused: true }
      const entry = { at: Date.now(), writes: writeCount() }
      const since = cleared
      const value = await read(branch)
      // A read that outlived its repository or account is not kept.
      if (since === cleared) kept.set(key, { ...entry, value })
      return { value, reused: false }
    },
    clear: () => {
      cleared++
      kept.clear()
    },
  }
}
