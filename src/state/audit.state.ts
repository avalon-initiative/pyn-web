import type { AuditEntry } from '@avalon-initiative/pyn-common-ui'
import type { AuditPage } from '../types/repo.types'
import { withFreshCheck } from './fresh.state'
import { usePagedList } from './paged.state'

/** One audit log, newest first. */
export function useAuditLog(read: (before?: number) => Promise<AuditPage>) {
  const { items, next, busy, error, load, more } = usePagedList<AuditEntry, number>((before) =>
    withFreshCheck(() => read(before)).then((p) => ({
      items: p.entries,
      next: p.next_before ?? null,
    })),
  )

  return { entries: items, next, busy, error, load, more }
}
