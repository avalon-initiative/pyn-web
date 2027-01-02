import { computed, inject, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { orgPath } from '@avalon-initiative/pyn-common-ui'
import type { DirectoryCard } from '@avalon-initiative/pyn-common-ui'
import { ApiError } from '../api/client'
import { getDirectoryCard, listDirectoryPeople, listDirectoryTeams } from '../api/directory'
import { sessionKey } from './context.state'
import { describeError } from './error.state'
import { usePagedList } from './paged.state'

export const DIRECTORY_SEARCH_MAX = 64
const PAGE = 30

export const directoryTeamHref = (org: string, slug: string) =>
  `${orgPath(org, 'directory')}/teams/${encodeURIComponent(slug)}`

/** One searchable, paged directory list; a new search drops the old rows and any answer still to come. */
function useSearch<T>(
  read: (q?: string, after?: string) => Promise<{ items: T[]; next: string | null }>,
) {
  let query = ''
  const list = usePagedList<T>((after) => read(query || undefined, after))
  const search = (q: string) => {
    query = q.trim().slice(0, DIRECTORY_SEARCH_MAX)
    list.reset()
    return list.load()
  }
  return { ...list, search }
}

export function useDirectory(org: () => string) {
  const people = useSearch((q, after) =>
    listDirectoryPeople(org(), { q, after, limit: PAGE }).then((p) => ({
      items: p.people,
      next: p.next_after ?? null,
    })),
  )
  const teams = useSearch((q, after) =>
    listDirectoryTeams(org(), { q, after, limit: PAGE }).then((p) => ({
      items: p.teams,
      next: p.next_after ?? null,
    })),
  )
  return { people, teams }
}

/** The contact card dialog; an answer for a card since closed or replaced is dropped. */
export function useContactCard(org: () => string) {
  const session = inject(sessionKey, undefined)
  const route = useRoute()
  const open = ref(false)
  const card = ref<DirectoryCard | null>(null)
  const loading = ref(false)
  const error = ref('')
  let seq = 0

  async function show(user: string) {
    const mine = ++seq
    open.value = true
    card.value = null
    error.value = ''
    loading.value = true
    try {
      const found = await getDirectoryCard(org(), user)
      if (mine === seq) card.value = found
    } catch (e) {
      if (mine !== seq) return
      if (e instanceof ApiError && e.status === 401) session?.expire()
      error.value = describeError(e)
    } finally {
      if (mine === seq) loading.value = false
    }
  }

  function close() {
    seq++
    open.value = false
  }

  watch(() => route.fullPath, close)

  const props = computed(() => ({
    open: open.value,
    card: card.value,
    loading: loading.value,
    error: error.value || undefined,
    teamHref: (slug: string) => directoryTeamHref(org(), slug),
  }))

  return { props, show, close }
}
