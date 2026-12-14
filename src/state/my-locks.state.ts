import type { LockInfo, LockUsage } from '@avalon-initiative/pyn-common-ui'
import { ApiError } from '../api/client'
import type { Translate } from '../types/i18n.types'
import { describeError } from './error.state'
import { translate } from './i18n.state'

const PARALLEL = 4

/** Releases the locks a few at a time and returns the failures in order; a 401 aborts the whole run. */
export async function releaseEach<T>(
  locks: T[],
  release: (lock: T) => Promise<void>,
  t: Translate = translate,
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
        else failed.set(i, describeError(e, t))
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
  t: Translate = translate,
): Promise<string | null> {
  try {
    const { at_limit } = await renew()
    return at_limit.some((l) => l.path === path) ? t('locks.leaseLimit') : null
  } catch (e) {
    if (e instanceof ApiError && e.code === 'lease_limit_reached') return t('locks.leaseLimit')
    throw e
  }
}

/** The result of renewing one lock: text to show for it, from a policy limit or a refusal; a 401 throws. */
export async function tryRenew(
  path: string,
  renew: () => Promise<{ at_limit: { path: string }[] }>,
  t: Translate = translate,
): Promise<string | null> {
  try {
    return await renewOne(path, renew, t)
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) throw e
    return describeError(e, t)
  }
}

/** True when both name the same lock: the same path, holder and start. */
export const sameLock = (
  a: { path: string; owner?: string | null; acquired_at?: string | null },
  b: { path: string; owner?: string | null; acquired_at?: string | null },
) => a.path === b.path && a.owner === b.owner && a.acquired_at === b.acquired_at

/** Whether the viewer's own credential holds the lock: the server's answer, else the names compared. */
export const heldByViewer = (lock: LockInfo & { yours?: boolean | null }, me: string) =>
  lock.yours ?? lock.owner === me

/** Whether the lock counts against the viewer's limit: theirs or one of their agents', which the server counts together. */
export const countsForViewer = (lock: LockInfo & { yours?: boolean | null }, me: string) =>
  !!lock.yours || lock.owner === me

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
    .filter(
      (l) => countsForViewer(l, me) && (!l.expires_at || Date.parse(l.expires_at) > now.getTime()),
    )
    .map((l) => ({ path: l.path, href: href(l.path), ...(l.agent ? { agent: l.agent } : {}) }))
  return { limit, held, locksHref }
}
