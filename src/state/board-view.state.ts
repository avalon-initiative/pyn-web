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

/** A view as saved: how it shows and what it filters. */
export interface BoardViewSaved extends BoardViewState {
  filter: string
}

export const DEFAULT_VIEW: BoardViewSaved = {
  layout: 'table',
  group: null,
  sort: null,
  hidden: [],
  order: [],
  filter: '',
}

/** The view's parameters in the address. */
export const VIEW_KEYS = ['q', 'layout', 'group', 'sort', 'hidden', 'order'] as const
export type ViewWords = Record<(typeof VIEW_KEYS)[number], string>

const list = (value: string) => value.split(',').filter(Boolean)

export const sortText = (sort: BoardViewSort | null) =>
  sort ? `${sort.direction === 'desc' ? '-' : ''}${sort.key}` : ''

export const sortOf = (text: string): BoardViewSort | null =>
  text ? { key: text.replace(/^-/, ''), direction: text.startsWith('-') ? 'desc' : 'asc' } : null

export const wordsOf = (v: BoardViewSaved): ViewWords => ({
  q: v.filter,
  layout: v.layout,
  group: v.group ?? '',
  sort: sortText(v.sort),
  hidden: v.hidden.join(','),
  order: v.order.join(','),
})

/** What the address says over the saved view; a parameter that is there, even empty, wins. */
export function addressWords(query: LocationQuery, saved: BoardViewSaved): ViewWords {
  const words = wordsOf(saved)
  for (const key of VIEW_KEYS) {
    const value = query[key]
    if (typeof value === 'string') words[key] = value
  }
  return words
}

export const stateOf = (words: ViewWords): BoardViewState => ({
  layout: words.layout === 'board' || words.layout === 'roadmap' ? words.layout : 'table',
  group: words.group || null,
  sort: sortOf(words.sort),
  hidden: list(words.hidden),
  order: list(words.order),
})

const same = (key: keyof ViewWords, a: string, b: string) => {
  if (key === 'q') return a.trim() === b.trim()
  if (key === 'hidden') return list(a).sort().join() === list(b).sort().join()
  return a === b
}

/** The parameters that differ from the saved view. */
export const changed = (words: ViewWords, saved: BoardViewSaved) => {
  const held = wordsOf(saved)
  return VIEW_KEYS.filter((key) => !same(key, words[key], held[key]))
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

/** The view of a board and its filter: a saved view with the address's changes over it. */
export function useBoardView(saved: () => BoardViewSaved, id: () => string | undefined) {
  const route = useRoute()
  const router = useRouter()

  const words = computed(() => addressWords(route.query, saved()))
  const q = ref(words.value.q)
  /** The filter the items are read with, behind `q` while it is typed. */
  const applied = ref(q.value)
  let timer: ReturnType<typeof setTimeout> | undefined
  const apply = () => {
    clearTimeout(timer)
    applied.value = q.value
  }
  onScopeDispose(() => clearTimeout(timer))

  // A parameter the saved view already says is left out of the address.
  function put(patch: Partial<ViewWords>) {
    const held = wordsOf(saved())
    const query = { ...route.query }
    for (const [key, value] of Object.entries(patch) as [keyof ViewWords, string][]) {
      if (same(key, value, held[key])) delete query[key]
      else query[key] = value
    }
    const view = id()
    if (view) query.view = view
    return router.replace({ query })
  }

  function setQuery(next: string) {
    q.value = next
    clearTimeout(timer)
    if (next) timer = setTimeout(apply, FILTER_DEBOUNCE_MS)
    else apply()
    void put({ q: next })
  }

  // Changed from outside: a link, going back or another view.
  watch(
    () => words.value.q,
    (next) => {
      if (next.trim() === q.value.trim()) return
      q.value = next
      apply()
    },
  )

  const view = computed(() => stateOf(words.value))

  function setView(next: Partial<BoardViewState>) {
    const shown: Partial<ViewWords> = wordsOf({ ...view.value, ...next, filter: '' })
    // The filter has its own setter.
    delete shown.q
    void put(shown)
  }

  const table = computed<BoardTableView>({
    get: () => view.value,
    set: ({ order, hidden, sort, group }) => setView({ order, hidden, sort, group }),
  })
  const menu = computed<BoardViewSettings>({
    get: () => ({ ...view.value, slice: null }),
    set: ({ layout, group, sort, hidden }) => setView({ layout, group, sort, hidden }),
  })
  const dirty = computed(() => changed({ ...words.value, q: q.value }, saved()).length > 0)

  return { q, applied, setQuery, words, view, table, menu, dirty }
}
