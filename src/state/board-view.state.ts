import { FILTER_DEBOUNCE_MS } from '@avalon-initiative/pyn-common-ui'
import type {
  BoardTableView,
  BoardViewLayout,
  BoardViewSettings,
  BoardViewSort,
} from '@avalon-initiative/pyn-common-ui'
import { computed, onScopeDispose, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import type { LocationQuery } from 'vue-router'

export interface BoardViewState {
  layout: BoardViewLayout
  group: string | null
  sort: BoardViewSort | null
  hidden: string[]
  order: string[]
}

const text = (value: unknown) => (typeof value === 'string' ? value : '')
const list = (value: unknown) => text(value).split(',').filter(Boolean)

export function viewOf(query: LocationQuery): BoardViewState {
  const layout = text(query.layout)
  const sort = text(query.sort)
  return {
    layout: layout === 'board' || layout === 'roadmap' ? layout : 'table',
    group: text(query.group) || null,
    sort: sort
      ? { key: sort.replace(/^-/, ''), direction: sort.startsWith('-') ? 'desc' : 'asc' }
      : null,
    hidden: list(query.hidden),
    order: list(query.order),
  }
}

// The server's sort keys; another is left to the table.
const SORTS = ['number', 'title', 'status', 'type', 'repo', 'sprint', 'milestone', 'assignee']

/** The `sort` of the items request; a grouped view without one is sorted by its group, so groups stay whole. */
export function serverSort({ sort, group }: Pick<BoardViewState, 'sort' | 'group'>) {
  if (sort && SORTS.includes(sort.key)) return `${sort.direction === 'desc' ? '-' : ''}${sort.key}`
  return !sort && group && SORTS.includes(group) ? group : undefined
}

// The server's group keys.
const GROUPS = ['status', 'assignee', 'label', 'repo', 'sprint', 'milestone', 'type']
export const serverGroup = ({ group }: Pick<BoardViewSettings, 'group'>) =>
  group && GROUPS.includes(group) ? group : undefined

/** The statuses a filter leaves no room for; `none` is "No status". Values it does not know hide nothing. */
export function hiddenStatuses(q: string, statuses: { id: number; name: string }[]) {
  let shown = new Set<number | 'none'>(['none', ...statuses.map((s) => s.id)])
  for (const token of q.match(/(?:[^\s"]|"[^"]*"?)+/g) ?? []) {
    const found = /^(-?)(status|no|has):(.+)$/i.exec(token)
    if (!found) continue
    const [, minus, key = '', rest = ''] = found
    const values = rest.replaceAll('"', '').toLowerCase().split(',').filter(Boolean)
    let named: (number | 'none')[]
    let negated = minus === '-'
    if (key.toLowerCase() === 'status') {
      const ids = values.map((v) => statuses.find((s) => s.name.toLowerCase() === v)?.id)
      if (ids.includes(undefined)) continue
      named = ids as number[]
    } else if (values.length === 1 && values[0] === 'status') {
      named = ['none']
      negated = negated !== (key.toLowerCase() === 'has')
    } else continue
    shown = new Set([...shown].filter((id) => named.includes(id) !== negated))
  }
  const all: (number | 'none')[] = ['none', ...statuses.map((s) => s.id)]
  return new Set(all.filter((id) => !shown.has(id)))
}

/** The view of a board and its filter, kept in the address. */
export function useBoardView() {
  const route = useRoute()
  const router = useRouter()

  const q = ref(text(route.query.q))
  /** The filter the items are read with, behind `q` while it is typed. */
  const applied = ref(q.value)
  let timer: ReturnType<typeof setTimeout> | undefined
  const apply = () => {
    clearTimeout(timer)
    applied.value = q.value
  }
  onScopeDispose(() => clearTimeout(timer))

  const put = (patch: Record<string, string | undefined>) =>
    router.replace({ query: { ...route.query, ...patch } })

  function setQuery(next: string) {
    q.value = next
    clearTimeout(timer)
    if (next) timer = setTimeout(apply, FILTER_DEBOUNCE_MS)
    else apply()
    void put({ q: next || undefined })
  }

  // An address changed from outside, such as a link or going back.
  watch(
    () => text(route.query.q),
    (next) => {
      if (next === q.value) return
      q.value = next
      apply()
    },
  )

  const view = computed(() => viewOf(route.query))

  function setView(next: Partial<BoardViewState>) {
    const { layout, group, sort, hidden, order } = { ...view.value, ...next }
    void put({
      layout: layout === 'table' ? undefined : layout,
      group: group ?? undefined,
      sort: sort ? `${sort.direction === 'desc' ? '-' : ''}${sort.key}` : undefined,
      hidden: hidden.join(',') || undefined,
      order: order.join(',') || undefined,
    })
  }

  const table = computed<BoardTableView>({
    get: () => view.value,
    set: ({ order, hidden, sort, group }) => setView({ order, hidden, sort, group }),
  })
  const menu = computed<BoardViewSettings>({
    get: () => ({ ...view.value, slice: null }),
    set: ({ layout, group, sort, hidden }) => setView({ layout, group, sort, hidden }),
  })

  return { q, applied, setQuery, view, table, menu }
}
