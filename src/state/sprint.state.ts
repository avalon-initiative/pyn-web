import type { BoardCard, Sprint, SprintFilter } from '@avalon-initiative/pyn-common-ui'
import { ref } from 'vue'
import type { Schemas } from '../api/schema'
import type { BoardSource } from '../types/board.types'
import { useAction } from './action.state'

type Wire = Schemas

export const toSprint = (s: Wire['Sprint']): Sprint => ({
  number: s.number,
  title: s.title,
  startsOn: s.starts_on,
  endsOn: s.ends_on,
  state: s.state,
  issues: s.issues,
})

/** The filter an address asks for; anything else is all issues. */
export function sprintFilterOf(value: unknown): SprintFilter {
  if (value === 'current' || value === 'backlog') return value
  return typeof value === 'string' && /^[1-9]\d*$/.test(value) ? Number(value) : 'all'
}

/** The filter as the items query words it. */
export const sprintQuery = (filter: SprintFilter) =>
  filter === 'all' ? undefined : filter === 'backlog' ? 'none' : String(filter)

export const isCompleted = (sprints: Sprint[] | undefined, filter: SprintFilter) =>
  !!sprints?.some((s) => s.number === filter && s.state === 'completed')

/** The status names a completed sprint's items were recorded with, by status id. */
export const recordedNames = (items: Wire['BoardItem'][]) =>
  new Map(items.flatMap((i) => (i.status && i.status_name ? [[i.status, i.status_name]] : [])))

/** The statuses under their recorded names, then those removed since. */
export function recordedStatuses<T extends { id: number; name: string }>(
  statuses: T[],
  names: Map<number, string>,
) {
  const removed = [...names].filter(([id]) => !statuses.some((s) => s.id === id))
  return [
    ...statuses.map((s) => ({ ...s, name: names.get(s.id) ?? s.name })),
    ...removed.map(([id, name]) => ({ id, name, closesAs: null })),
  ]
}

export function inSprintView(card: BoardCard, filter: SprintFilter, sprints: Sprint[] = []) {
  if (filter === 'all') return true
  if (filter === 'backlog') return card.sprint == null
  const number = filter === 'current' ? sprints.find((s) => s.state === 'running')?.number : filter
  return number !== undefined && card.sprint === number
}

/** A board's sprints; `list` stays unset on a server that has none. */
export function useSprints(source: BoardSource) {
  const list = ref<Sprint[]>()
  const error = ref('')
  const reader = useAction()

  const fetch = async () => (await source.sprints()).sprints.map(toSprint)

  async function load() {
    const ok = await reader.attempt(async () => {
      list.value = await fetch()
    })
    if (!ok) list.value = reader.missing.value ? undefined : []
    error.value = ok || reader.missing.value ? '' : reader.error.value
  }

  // The totals after a write; ones that cannot be read stay as they were.
  async function refresh() {
    if (!list.value) return
    try {
      list.value = await fetch()
      error.value = ''
    } catch {
      // The write itself went through.
    }
  }

  function upsert(wire: Wire['Sprint']) {
    const next = toSprint(wire)
    list.value = [...(list.value ?? []).filter((s) => s.number !== next.number), next].sort(
      (a, b) => a.number - b.number,
    )
  }

  const forget = (number: number) => {
    list.value = list.value?.filter((s) => s.number !== number)
  }

  return { list, error, load, refresh, upsert, forget }
}
