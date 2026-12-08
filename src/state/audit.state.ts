import { ref } from 'vue'
import type { AuditEntry } from '@avalon-initiative/pyn-common-ui'
import type { AuditPage } from '../types/repo.types'
import { useAction } from './action.state'

/** One audit log, newest first; `load(true)` appends the next page. */
export function useAuditLog(read: (before?: number) => Promise<AuditPage>) {
  const entries = ref<AuditEntry[]>([])
  const next = ref<number | null>(null)
  const { busy, error, attempt } = useAction()

  const load = (more = false) =>
    attempt(async () => {
      const page = await read(more ? (next.value ?? undefined) : undefined)
      entries.value = more ? [...entries.value, ...page.entries] : page.entries
      next.value = page.next_before
    })

  return { entries, next, busy, error, load }
}
