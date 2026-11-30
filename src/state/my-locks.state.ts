import type { LockInfo, LockUsage } from '@avalon-initiative/pyn-common-ui'
import { ApiError, describeError } from '../api/client'

export const LEASE_LIMIT_NOTE = 'Held as long as the policy allows; commit or unlock.'

const PARALLEL = 4

/** Releases the locks a few at a time and returns the failures in order; a 401 aborts the whole run. */
export async function releaseEach<T>(
  locks: T[],
  release: (lock: T) => Promise<void>,
): Promise<{ lock: T; message: string }[]> {
  const failed = new Map<number, string>()
  let next = 0
  let expired: ApiError | undefined
  const worker = async () => {
    while (!expired && next < locks.length) {
      const i = next++
      try {
        await release(locks[i])
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) expired = e
        else failed.set(i, describeError(e))
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(PARALLEL, locks.length) }, worker))
  if (expired) throw expired
  return [...failed].sort(([a], [b]) => a - b).map(([i, message]) => ({ lock: locks[i], message }))
}

/** Renews one lock; the note to show beside it when the policy's lease limit holds it back, else null. */
export async function renewOne(
  path: string,
  renew: () => Promise<{ at_limit: { path: string }[] }>,
): Promise<string | null> {
  try {
    const { at_limit } = await renew()
    return at_limit.some((l) => l.path === path) ? LEASE_LIMIT_NOTE : null
  } catch (e) {
    if (e instanceof ApiError && e.code === 'lease_limit_reached') return LEASE_LIMIT_NOTE
    throw e
  }
}

/** The viewer's live locks in one repository against its limit; undefined until both are known. */
export function lockUsage(
  limit: number | undefined,
  locks: LockInfo[] | null,
  me: string,
  now: Date,
  href: (path: string) => string,
  locksHref?: string,
): LockUsage | undefined {
  if (limit === undefined || !locks || !me) return undefined
  const held = locks
    .filter((l) => l.owner === me && (!l.expires_at || Date.parse(l.expires_at) > now.getTime()))
    .map((l) => ({ path: l.path, href: href(l.path) }))
  return { limit, held, locksHref }
}
