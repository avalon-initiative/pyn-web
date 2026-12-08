import { ref } from 'vue'
import { listPeople } from '../api/people'
import { usePagedList } from './paged.state'

export const PEOPLE_SEARCH_MAX = 64

/** Search and paging over the people directory; a failure, a 429 included, is text and leaves the list as it was. */
export function usePeople(pageSize = 30) {
  const query = ref('')
  const { items, next, loaded, busy, error, load, more } = usePagedList((after) =>
    listPeople({ q: query.value.trim() || undefined, after, limit: pageSize }).then((p) => ({
      items: p.people,
      next: p.next_after ?? null,
    })),
  )

  return {
    people: items,
    next,
    query,
    loaded,
    busy,
    error,
    search: (q: string) => ((query.value = q.slice(0, PEOPLE_SEARCH_MAX)), load()),
    more,
  }
}
